import { FiLink, FiPaperclip } from "react-icons/fi";
// Shared project workspace: board of tasks with dependencies and reviews, documents,
// scope changes, risks and the activity log.
import "./workspace.css";
import { useContext, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import PropTypes from "prop-types";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { AuthContext } from "../../context/AuthContext.jsx";
import { BackLink, Card, Container, EmptyState, ErrorState, Field, Modal, Spinner, StatusBadge, Tabs } from "../../components/ui";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { uploadMany } from "../../utils/upload";
import { avatar, codeLabel, formatDate, formatDateTime, formatDZD, timeAgo, userName } from "../../utils/format";
import { agentRunPath, agentToRun, roleOpen } from "../../utils/roles";
import AgentRoles from "../../components/AgentRoles.jsx";
import { t as tr, N_ } from "../../i18n";
import { useServerText } from "../../i18n/serverText";
import { askText } from "../../components/Dialogs/dialogs";
import PageError from "../../components/PageError.jsx";

// What stops the client from accepting the project, and what stays open after (from the API's
// lifecycle: work sign-off and money are separate, and acceptance never moves money).
const DOC_KINDS = {
  brief: N_("Brief"), spec: N_("Specification"), design: N_("Design"), contract: N_("Contract"),
  report: N_("Report"), deliverable: N_("Deliverable"), other: N_("Other"),
};
const LIFECYCLE_TEXT = {
  NO_TASKS: N_("There are no tasks to accept yet."),
  ROLE_UNFILLED: N_("Nobody is hired for: {{roles}}. Hire someone, or remove the role with a scope change you approve."),
  AGENT_WORK_OPEN: N_("No agent result accepted yet for: {{roles}}. Run the agent and accept its result, or give the role back to people."),
  SUPERVISOR_UNFILLED: N_("The supervisor seat is empty. Hire a supervisor, or remove the seat with a scope change you approve."),
  TASKS_OPEN: N_("{{count}} task is not done yet."),
  SCOPE_OPEN: N_("Decide the open scope changes first."),
  AMENDMENT_OPEN: N_("Answer the proposed contract amendments first."),
  PAYMENT_PENDING: N_("A payment is still in progress: finish it or cancel it first."),
  WORK_UNDELIVERED: N_("{{count}} paid order or milestone has not been delivered yet."),
  MILESTONE_UNFUNDED: N_("{{count}} agreed milestone was never funded: fund it, or cancel it with an amendment."),
  CANCEL_REQUEST_OPEN: N_("A milestone cancellation is waiting for an answer."),
  DISPUTE_OPEN: N_("A dispute is open: it must be resolved before the project is accepted."),
  AWAITING_RELEASE: N_("Delivered work is waiting for you to release its payment."),
  SUPERVISOR_OPEN: N_("The supervisor's order is still open; release it once their work is done."),
  REFUND_PENDING: N_("A refund is on its way back to you."),
};
const MONEY_TEXT = {
  none: N_("No hires yet"),
  awaiting_funding: N_("Waiting for funding"),
  in_escrow: N_("Held in escrow"),
  awaiting_release: N_("Waiting for release"),
  refund_pending: N_("Refund on its way"),
  disputed: N_("In dispute"),
  settled: N_("Settled"),
};
const lifecycleText = (x) => tr(LIFECYCLE_TEXT[x.code] || x.message, { count: x.count, roles: (x.roles || []).join(", ") });

const LifecyclePanel = ({ lifecycle, canDecide }) => {
  if (!lifecycle) return null;
  const { work, money, blockers, pending } = lifecycle;
  const show = (canDecide && work !== "accepted" && blockers.length > 0) || (work === "accepted" && pending.length > 0);
  return (
    <Card className="mb-6" data-testid="lifecycle">
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <span>
          {tr("Work")}: <b data-testid="lifecycle-work">{tr(work === "accepted" ? N_("Accepted") : work === "ready_for_acceptance" ? N_("Ready for your acceptance") : N_("In progress"))}</b>
        </span>
        <span>
          {tr("Payments")}: <b data-testid="lifecycle-money">{tr(MONEY_TEXT[money] || money)}</b>
        </span>
      </div>
      {show && (
        <div className="mt-3 text-sm">
          <p className="font-medium">{work === "accepted" ? tr("Still open after acceptance") : tr("Before the project can be accepted")}</p>
          <ul className="list-disc ms-5 text-gray-700" data-testid={work === "accepted" ? "lifecycle-pending" : "lifecycle-blockers"}>
            {(work === "accepted" ? pending : blockers).map((x) => (
              <li key={x.code}>{lifecycleText(x)}</li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
};
LifecyclePanel.propTypes = { lifecycle: PropTypes.object, canDecide: PropTypes.bool };

/**
 * The single most useful thing for this person to do now, from the workspace data and their
 * permissions, highest priority first. Counts only (never task titles), with a link to the right view.
 */
const nextSteps = (ws, me) => {
  const has = (p) => ws.permissions.includes(p);
  const live = ws.tasks.filter((t) => t.status !== "cancelled");
  const open = (t) => !["done", "cancelled"].includes(t.status);
  const late = (t) => t.dueDate && Date.parse(t.dueDate) < Date.now() && open(t);
  const lookup = new Map(ws.tasks.map((t) => [t._id, t]));
  const ready = (t) => t.dependsOn.every((id) => !lookup.get(id) || ["done", "cancelled"].includes(lookup.get(id).status));
  const steps = [];
  if (has("accept") && ws.lifecycle?.canAccept) steps.push({ tone: "go", text: tr("Everything is delivered. Check the work, then accept the project with the button at the top.") });
  const toReview = live.filter((t) => t.status === "review" && t.submissions?.at(-1)?.by !== me);
  if (has("task.review") && toReview.length) steps.push({ text: tr("{{count}} task waits for your review", { count: toReview.length }), to: { tab: "board", filter: "review" }, action: tr("Open the tasks to review") });
  const agents = (ws.project.roles || []).filter(agentToRun);
  if (has("accept") && !ws.project.acceptance?.at && agents.length) steps.push({ text: tr("{{count}} role is held by an AI agent and waits for you to run it", { count: agents.length }), href: agentRunPath(ws.project._id, agents[0]), action: tr("Run the agent") });
  const empty = (ws.project.roles || []).filter(roleOpen);
  if (has("accept") && !ws.project.acceptance?.at && empty.length) steps.push({ text: tr("{{count}} role has nobody yet", { count: empty.length }), href: `/manageprojects/${ws.project._id}`, action: tr("Find someone") });
  const proposed = ws.scopeChanges.filter((c) => c.status === "proposed");
  if (has("scope.decide") && proposed.length) steps.push({ text: tr("{{count}} change to the scope waits for your decision", { count: proposed.length }), to: { tab: "scope" }, action: tr("Decide now") });
  const unread = (ws.reports || []).filter((r) => !r.acknowledgedAt);
  if (has("report.ack") && unread.length) steps.push({ text: tr("{{count}} supervisor report to read", { count: unread.length }), to: { tab: "reports" }, action: tr("Read the reports") });
  const mine = live.filter((t) => t.assigneeId === me && open(t));
  const mineLate = mine.filter(late);
  if (mineLate.length) steps.push({ tone: "late", text: tr("{{count}} of your tasks is overdue", { count: mineLate.length }), to: { tab: "board", owner: me, filter: "overdue" }, action: tr("See my late tasks") });
  const mineReady = mine.filter((t) => ["todo", "in_progress"].includes(t.status) && ready(t));
  if (mineReady.length) steps.push({ text: tr("{{count}} task is yours to work on", { count: mineReady.length }), to: { tab: "board", owner: me }, action: tr("See my tasks") });
  const risks = ws.risks.filter((r) => r.status === "open");
  if (has("risk.manage") && risks.length) steps.push({ text: tr("{{count}} open risk has no mitigation yet", { count: risks.length }), to: { tab: "risks" }, action: tr("Look at the risks") });
  if (has("report.write") && live.length) {
    const last = Math.max(0, ...(ws.reports || []).map((r) => Date.parse(r.createdAt) || 0));
    if (Date.now() - last > 7 * 86400000) steps.push({ text: tr("No status report this week"), to: { tab: "reports" }, action: tr("Write one") });
  }
  return steps;
};

const NextStep = ({ ws, me, onGo }) => {
  const scope = useRef(null);
  const steps = ws.role === "admin" ? [] : nextSteps(ws, me);
  const [first, ...rest] = steps;
  // Replays when the top step changes, so finishing one task visibly hands over to the next.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(".ticket-stub i", { rotation: -135, scale: 0.4 }, { rotation: 45, scale: 1, duration: 0.9, ease: "back.out(1.8)" });
        gsap.fromTo(".work-next-main", { x: -14, opacity: 0 }, { x: 0, opacity: 1, duration: 0.6, ease: "power3.out", delay: 0.15 });
      });
      return () => mm.revert();
    },
    { scope, dependencies: [first?.text] }
  );
  if (ws.role === "admin") return null;
  return (
    <section ref={scope} className={"ticket work-next" + (first?.tone ? " is-" + first.tone : "")} aria-label={tr("What to do next")} data-testid="next-step">
      <span className="ticket-stub" aria-hidden="true"><i /></span>
      <div className="ticket-body">
      <p className="ticket-label">{tr("What to do next")}</p>
      {first ? (
        <>
          <div className="work-next-main">
            <p dir="auto">{first.text}</p>
            {first.to && <button type="button" onClick={() => onGo(first.to)}>{first.action}</button>}
            {first.href && <Link to={first.href}>{first.action}</Link>}
          </div>
          {rest.length > 0 && (
            <ul>
              {rest.map((x) => (
                <li key={x.text}>
                  <span dir="auto">{x.text}</span>
                  {x.to && <button type="button" onClick={() => onGo(x.to)}>{x.action}</button>}
                  {x.href && <Link to={x.href}>{x.action}</Link>}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <div className="work-next-main"><p>{tr("Nothing is waiting for you right now.")}</p></div>
      )}
      </div>
    </section>
  );
};
NextStep.propTypes = { ws: PropTypes.object.isRequired, me: PropTypes.string, onGo: PropTypes.func.isRequired };

const ROLE_LABEL = { client: N_("client"), supervisor: N_("supervisor"), member: N_("freelancer"), admin: N_("administrator") };

const COLUMNS = [
  ["todo", "To do"],
  ["in_progress", "In progress"],
  ["review", "In review"],
  ["done", N_("Done")],
];
const TASK_STATUS = {
  todo: { label: N_("To do"), color: "bg-gray-100 text-gray-700" },
  in_progress: { label: N_("In progress"), color: "bg-blue-100 text-blue-800" },
  review: { label: N_("In review"), color: "bg-purple-100 text-purple-800" },
  done: { label: N_("Done"), color: "bg-green-100 text-green-800" },
  blocked: { label: N_("Blocked"), color: "bg-red-100 text-red-700" },
  cancelled: { label: N_("Cancelled"), color: "bg-gray-100 text-gray-500" },
};
const SCOPE_STATUS = {
  proposed: { label: N_("Waiting for the client"), color: "bg-yellow-100 text-yellow-800" },
  approved: { label: N_("Approved"), color: "bg-green-100 text-green-800" },
  rejected: { label: N_("Rejected"), color: "bg-red-100 text-red-700" },
  withdrawn: { label: N_("Withdrawn"), color: "bg-gray-100 text-gray-500" },
};
const RISK_STATUS = {
  open: { label: N_("Open"), color: "bg-red-100 text-red-700" },
  mitigating: { label: N_("Mitigating"), color: "bg-yellow-100 text-yellow-800" },
  closed: { label: N_("Closed"), color: "bg-gray-100 text-gray-500" },
};
const PRIORITY_LABEL = { high: N_("High"), medium: N_("Medium"), low: N_("Low") };
const PRIORITY = { high: "text-red-600", medium: "text-yellow-700", low: "text-gray-500" };

const useAct = (refresh) => {
  const [busy, setBusy] = useState(false);
  const act = async (fn, ok) => {
    setBusy(true);
    try {
      const r = await fn();
      if (ok) toast.success(tr(ok));
      refresh();
      return r;
    } catch (err) {
      toast.error(getErrorMessage(err));
      return null;
    } finally {
      setBusy(false);
    }
  };
  return [busy, act];
};

// ---------- tasks ----------

/** Each task drawn from when it was created to its due date (or to when it was done). */
const TaskTimeline = ({ tasks, member, onOpen }) => {
  const dated = tasks.filter((t) => t.dueDate || t.completedAt);
  const undated = tasks.filter((t) => !dated.includes(t));
  const now = Date.now();
  const startOf = (t) => Date.parse(t.createdAt) || now;
  const endOf = (t) => Date.parse(t.status === "done" && t.completedAt ? t.completedAt : t.dueDate) || now;
  const from = Math.min(now, ...dated.map(startOf));
  const to = Math.max(now, ...dated.map(endOf));
  const span = Math.max(1, to - from);
  const at = (v) => `${((v - from) / span) * 100}%`;
  const rows = [...dated].sort((a, b) => endOf(a) - endOf(b));
  const scope = useRef(null);
  // Opening the timeline draws each bar from its start date, so the eye reads the schedule left to right.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const origin = document.documentElement.dir === "rtl" ? "100% 50%" : "0% 50%";
        gsap.fromTo(".work-timeline-track > i", { scaleX: 0, transformOrigin: origin }, { scaleX: 1, duration: 0.8, ease: "expo.out", stagger: 0.06 });
      });
      return () => mm.revert();
    },
    { scope }
  );
  return (
    <div className="work-timeline" ref={scope}>
      <p className="work-timeline-scale"><span>{formatDate(from)}</span><span>{formatDate(to)}</span></p>
      {rows.length > 0 && (
        <ol style={{ "--today": at(now) }}>
          {rows.map((t) => {
            const late = t.dueDate && Date.parse(t.dueDate) < now && t.status !== "done";
            const a = member(t.assigneeId);
            return (
              <li key={t._id}>
                <button type="button" onClick={() => onOpen(t._id)}>
                  <span className="work-timeline-name">
                    <bdi>{t.title}</bdi>
                    <small>{a ? userName(a) : tr("unassigned")} · {t.status === "done" && t.completedAt ? tr("done {{date}}", { date: formatDate(t.completedAt) }) : t.dueDate ? tr("due {{date}}", { date: formatDate(t.dueDate) }) : ""}</small>
                  </span>
                  <span className="work-timeline-track" aria-hidden="true">
                    <i className={`is-${t.status}${late ? " is-late" : ""}`} style={{ insetInlineStart: at(startOf(t)), inlineSize: `max(.5rem, ${((Math.max(endOf(t), startOf(t)) - startOf(t)) / span) * 100}%)` }} />
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
      <p className="work-timeline-key">{tr("Bars run from when a task was created to its due date, or to when it was done. The line marks today.")}</p>
      {undated.length > 0 && <p className="work-timeline-key">{tr("No due date:")} <bdi>{undated.map((t) => t.title).join(" · ")}</bdi></p>}
    </div>
  );
};
TaskTimeline.propTypes = { tasks: PropTypes.array.isRequired, member: PropTypes.func.isRequired, onOpen: PropTypes.func.isRequired };

const TaskForm = ({ ws, task, onDone }) => {
  const { currentUser } = useContext(AuthContext);
  const manager = ws.permissions.includes("task.manage");
  const assignable = ws.members.filter((m) => m.workspaceRole !== "client" && (manager || m._id === currentUser._id));
  const [f, setF] = useState({
    title: task?.title || "",
    description: task?.description || "",
    criteria: (task?.acceptanceCriteria || []).join("\n"),
    assigneeId: task ? task.assigneeId || "" : manager ? "" : currentUser._id,
    dependsOn: task?.dependsOn || [],
    priority: task?.priority || "medium",
    dueDate: task?.dueDate ? task.dueDate.slice(0, 10) : "",
    milestone: task?.milestoneId ? `${task.contractId}:${task.milestoneId}` : "",
  });
  const [busy, act] = useAct(onDone);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = () => {
    const [contractId, milestoneId] = f.milestone ? f.milestone.split(":") : [];
    const body = {
      title: f.title,
      description: f.description,
      acceptanceCriteria: f.criteria.split("\n").map((s) => s.trim()).filter(Boolean),
      assigneeId: f.assigneeId || null,
      dependsOn: f.dependsOn,
      priority: f.priority,
      dueDate: f.dueDate || null,
      milestone: f.milestone ? { contractId, milestoneId } : null,
    };
    act(() => (task ? newRequest.patch(`/workspace/${ws.project._id}/tasks/${task._id}`, body) : newRequest.post(`/workspace/${ws.project._id}/tasks`, body)), task ? N_("Task updated") : N_("Task created"));
  };
  const others = ws.tasks.filter((t) => t._id !== task?._id && t.status !== "cancelled");
  return (
    <div>
      <Field label={tr("Title")}>
        <input className="input" value={f.title} onChange={set("title")} name="title" />
      </Field>
      <Field label={tr("Description")}>
        <textarea className="input" rows={3} value={f.description} onChange={set("description")} />
      </Field>
      <Field label={tr("Acceptance criteria")} hint={tr("One per line. The reviewer checks these before approving.")}>
        <textarea className="input" rows={3} value={f.criteria} onChange={set("criteria")} />
      </Field>
      <div className="grid sm:grid-cols-3 gap-3">
        <Field label={tr("Assignee")}>
          <select className="input" value={f.assigneeId} onChange={set("assigneeId")} name="assignee">
            {manager && <option value="">{tr("Nobody yet")}</option>}
            {assignable.map((m) => (
              <option key={m._id} value={m._id}>
                {userName(m)} ({codeLabel(m.workspaceRole)})
              </option>
            ))}
          </select>
        </Field>
        <Field label={tr("Priority")}>
          <select className="input" value={f.priority} onChange={set("priority")}>
            <option value="low">{tr("Low")}</option>
            <option value="medium">{tr("Medium")}</option>
            <option value="high">{tr("High")}</option>
          </select>
        </Field>
        <Field label={tr("Due date")}>
          <input className="input" type="date" value={f.dueDate} onChange={set("dueDate")} />
        </Field>
      </div>
      {ws.milestones.length > 0 && (
        <Field label={tr("Part of milestone")}>
          <select className="input" value={f.milestone} onChange={set("milestone")}>
            <option value="">{tr("None")}</option>
            {ws.milestones.map((m) => (
              <option key={m.milestoneId} value={`${m.contractId}:${m.milestoneId}`}>
                {m.title}
              </option>
            ))}
          </select>
        </Field>
      )}
      {others.length > 0 && (
        <Field label={tr("Can start after")} hint={tr("The task can't start or be submitted until these are done.")}>
          <div className="max-h-32 overflow-y-auto border rounded-lg p-2 space-y-1">
            {others.map((t) => (
              <label key={t._id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={f.dependsOn.includes(t._id)}
                  onChange={(e) => setF({ ...f, dependsOn: e.target.checked ? [...f.dependsOn, t._id] : f.dependsOn.filter((x) => x !== t._id) })}
                />
                {t.title}
              </label>
            ))}
          </div>
        </Field>
      )}
      <button className="btn-primary w-full" disabled={busy || f.title.trim().length < 2} onClick={save}>
        {task ? tr("Save task") : tr("Create task")}
      </button>
    </div>
  );
};
TaskForm.propTypes = { ws: PropTypes.object.isRequired, task: PropTypes.object, onDone: PropTypes.func.isRequired };

const TaskDetail = ({ ws, task, refresh, onEdit }) => {
  const { currentUser } = useContext(AuthContext);
  const [busy, act] = useAct(refresh);
  const [note, setNote] = useState("");
  const [files, setFiles] = useState([]);
  const [link, setLink] = useState("");
  const pid = ws.project._id;
  const mine = task.assigneeId === currentUser._id;
  const manager = ws.permissions.includes("task.manage");
  const reviewer = ws.permissions.includes("task.review");
  const byId = Object.fromEntries(ws.tasks.map((t) => [t._id, t]));
  const member = (id) => ws.members.find((m) => m._id === id);
  const waitingFor = task.dependsOn.map((d) => byId[d]).filter((d) => d && !["done", "cancelled"].includes(d.status));

  const move = async (to) => {
    const reason = to === "blocked" ? await askText(tr("What blocks this task?"), "", { title: tr("Mark as blocked"), required: true }) : "";
    if (reason === null) return;
    act(() => newRequest.post(`/workspace/${pid}/tasks/${task._id}/move`, { to, reason }), tr("Moved to {{status}}", { status: tr(TASK_STATUS[to].label) }));
  };
  const submit = () =>
    act(async () => {
      const uploaded = files.length ? await uploadMany(files, "workspace") : [];
      await newRequest.post(`/workspace/${pid}/tasks/${task._id}/submit`, { note, files: uploaded, links: link ? [link] : [] });
      setNote("");
      setFiles([]);
      setLink("");
    }, "Submitted for review");
  const review = (decision) => {
    if (decision === "changes" && note.trim().length < 3) return toast.error(tr("Explain what should change."));
    act(async () => {
      await newRequest.post(`/workspace/${pid}/tasks/${task._id}/review`, { decision, note });
      setNote("");
    }, decision === "approve" ? N_("Approved") : N_("Changes requested"));
  };

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={task.status} map={TASK_STATUS} />
        <span className={PRIORITY[task.priority]}>{tr(PRIORITY_LABEL[task.priority])} {tr("priority")}</span>
        {task.dueDate && <span className="text-gray-500">{tr("· due")} {formatDate(task.dueDate)}</span>}
        {task.revisionCount > 0 && <span className="text-gray-500">· {task.revisionCount} {tr("revision(s)")}</span>}
      </div>
      <p>
        {tr("Assignee:")} <b>{task.assigneeId ? userName(member(task.assigneeId)) || tr("former member") : tr("nobody yet")}</b>
      </p>
      {task.description && <p dir="auto" className="whitespace-pre-line text-gray-700">{task.description}</p>}
      {task.blockedReason && <p className="text-red-700 bg-red-50 rounded p-2">{tr("Blocked:")} {task.blockedReason}</p>}
      {task.acceptanceCriteria.length > 0 && (
        <div>
          <p className="font-medium">{tr("Acceptance criteria")}</p>
          <ul className="list-disc ms-5">{task.acceptanceCriteria.map((c) => <li key={c}>{c}</li>)}</ul>
        </div>
      )}
      {task.dependsOn.length > 0 && (
        <p>
          {tr("Can start after:")}{" "}
          {task.dependsOn.map((d) => byId[d]).filter(Boolean).map((d) => (
            <span key={d._id} className={`me-2 ${["done", "cancelled"].includes(d.status) ? "line-through text-gray-400" : "font-medium"}`}>
              {d.title}
            </span>
          ))}
        </p>
      )}
      {task.submissions.length > 0 && (
        <div>
          <p className="font-medium mb-1">{tr("Submissions")}</p>
          <ol className="space-y-2">
            {task.submissions.map((s, i) => (
              <li key={i} className="border rounded-lg p-2">
                <p className="text-xs text-gray-500">
                  #{i + 1} {tr("by")} <bdi>{userName(member(s.by)) || tr("former member")}</bdi> · {formatDateTime(s.at)}
                </p>
                {s.note && <p dir="auto" className="whitespace-pre-line">{s.note}</p>}
                {[...s.files.map((f) => [f.url, f.fileName, FiPaperclip]), ...s.links.map((l) => [l, l, FiLink])].map(([url, label, Icon]) => (
                  <a key={url} href={url} target="_blank" rel="noreferrer" className="block text-fs-brand underline truncate">
                    <Icon aria-hidden="true" className="inline me-1" />{label}
                  </a>
                ))}
                {s.review?.decision && (
                  <p className={`mt-1 ${s.review.decision === "approved" ? "text-green-700" : "text-orange-700"}`}>
                    {s.review.decision === "approved" ? tr("✓ Approved") : tr("↺ Changes requested")} {tr("by")} <bdi>{userName(member(s.review.by)) || tr("reviewer")}</bdi>
                    {s.review.note ? `: ${s.review.note}` : ""}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}

      {mine && ["todo", "in_progress"].includes(task.status) && (
        <div className="border-t pt-3 space-y-2">
          <p className="font-medium">{tr("Submit your work")}</p>
          {waitingFor.length > 0 ? (
            <p className="text-orange-700">{tr("Waiting for:")} {waitingFor.map((d) => d.title).join(", ")}</p>
          ) : (
            <>
              <textarea className="input" rows={3} placeholder={tr("What did you do?")} value={note} onChange={(e) => setNote(e.target.value)} name="submission" />
              <input className="input" placeholder={tr("Link (optional)")} value={link} onChange={(e) => setLink(e.target.value)} />
              <input type="file" multiple onChange={(e) => setFiles(Array.from(e.target.files))} />
              <button className="btn-primary w-full" disabled={busy} onClick={submit}>
                {tr("Submit for review")}
              </button>
            </>
          )}
        </div>
      )}
      {reviewer && task.status === "review" && task.submissions.at(-1)?.by !== currentUser._id && (
        <div className="border-t pt-3 space-y-2">
          <p className="font-medium">{tr("Review")}</p>
          <textarea className="input" rows={2} placeholder={tr("Feedback (required to ask for changes)")} value={note} onChange={(e) => setNote(e.target.value)} name="review" />
          <div className="flex gap-2">
            <button className="btn-primary flex-1" disabled={busy} onClick={() => review("approve")}>
              {tr("Approve")}
            </button>
            <button className="btn-outline flex-1" disabled={busy} onClick={() => review("changes")}>
              {tr("Ask for changes")}
            </button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-2 border-t pt-3">
        {(mine || manager) && task.status === "todo" && (
          <button className="btn-outline !py-1" disabled={busy || waitingFor.length > 0} onClick={() => move("in_progress")}>
            {tr("Start")}
          </button>
        )}
        {(mine || manager) && ["todo", "in_progress"].includes(task.status) && (
          <button className="btn-outline !py-1" disabled={busy} onClick={() => move("blocked")}>
            {tr("Mark blocked")}
          </button>
        )}
        {(mine || manager) && task.status === "blocked" && (
          <button className="btn-outline !py-1" disabled={busy} onClick={() => move("todo")}>
            {tr("Unblock")}
          </button>
        )}
        {manager && task.status === "done" && (
          <button className="btn-outline !py-1" disabled={busy} onClick={() => move("in_progress")}>
            {tr("Reopen")}
          </button>
        )}
        {(manager || task.createdBy === currentUser._id || mine) && !["done", "cancelled"].includes(task.status) && (
          <button className="btn-outline !py-1" onClick={onEdit}>
            {tr("Edit")}
          </button>
        )}
        {manager && !["done", "cancelled"].includes(task.status) && (
          <button className="btn-outline !py-1 !text-red-600" disabled={busy} onClick={() => move("cancelled")}>
            {tr("Cancel task")}
          </button>
        )}
      </div>
    </div>
  );
};
TaskDetail.propTypes = { ws: PropTypes.object.isRequired, task: PropTypes.object.isRequired, refresh: PropTypes.func.isRequired, onEdit: PropTypes.func.isRequired };

const Board = ({ ws, refresh }) => {
  const [openId, setOpenId] = useState(null);
  const [editing, setEditing] = useState(null); // task, or "new"
  const open = ws.tasks.find((t) => t._id === openId);
  const member = (id) => ws.members.find((m) => m._id === id);
  // View, status filter and owner live in the URL, so "what to do next" can link straight to them
  const [params, setParams] = useSearchParams();
  const view = params.get("view") || "board";
  const owner = params.get("owner") || "";
  const filter = params.get("filter") || "";
  const setParam = (key, value) => setParams((prev) => { const next = new URLSearchParams(prev); value ? next.set(key, value) : next.delete(key); return next; }, { replace: true });
  const setOwner = (v) => setParam("owner", v);
  const setFilter = (v) => setParam("filter", v);
  const agenda = view === "dates";
  const lookup = new Map(ws.tasks.map(task => [task._id, task]));
  const dependencies = task => task.dependsOn.map(id => lookup.get(id)).filter(dep => dep && !["done", "cancelled"].includes(dep.status));
  const overdue = task => task.dueDate && Date.parse(task.dueDate) < Date.now() && task.status !== "done";
  const tasks = ws.tasks.filter(task =>
    task.status !== "cancelled" &&
    (!owner || (owner === "none" ? !task.assigneeId : task.assigneeId === owner)) &&
    (!filter || (filter === "overdue" ? overdue(task) : task.status === filter))
  );
  const sorted = [...tasks].sort((a,b) => (Date.parse(a.dueDate) || Infinity) - (Date.parse(b.dueDate) || Infinity));
  const cards = (status) => tasks.filter((t) => (status === "todo" ? ["todo", "blocked"].includes(t.status) : t.status === status));
  const close = () => {
    setEditing(null);
    refresh();
  };
  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <p className="text-sm text-gray-500">
          {ws.progress.done} {tr("of")} {ws.progress.total} {tr("tasks done")}
          {ws.progress.blocked > 0 && ` · ${tr("{{count}} blocked", { count: ws.progress.blocked })}`}
          {ws.progress.overdue > 0 && <span className="text-red-600"> · {ws.progress.overdue} {tr("overdue")}</span>}
        </p>
        {ws.permissions.includes("task.create") && (
          <button className="btn-primary" onClick={() => setEditing("new")} data-testid="new-task">
            {tr("New task")}
          </button>
        )}
      </div>
      {ws.progress.total > 0 && (
        <div className="work-tools">
          <div role="group" aria-label={tr("Task view")}>
            <button type="button" aria-pressed={view === "board"} onClick={() => setParam("view", "")}>{tr("Board")}</button>
            <button type="button" aria-pressed={agenda} onClick={() => setParam("view", "dates")}>{tr("Due dates")}</button>
            <button type="button" aria-pressed={view === "timeline"} onClick={() => setParam("view", "timeline")}>{tr("Timeline")}</button>
          </div>
          <select aria-label={tr("Filter by status")} className="input" value={filter} onChange={event => setFilter(event.target.value)}>
            <option value="">{tr("Show all tasks")}</option>
            {Object.entries(TASK_STATUS).filter(([key]) => key !== "cancelled").map(([key,status]) => <option key={key} value={key}>{tr(status.label)}</option>)}
            <option value="overdue">{tr("Overdue")}</option>
          </select>
          <select aria-label={tr("Task owner")} className="input" value={owner} onChange={event => setOwner(event.target.value)}>
            <option value="">{tr("All members")}</option>
            <option value="none">{tr("unassigned")}</option>
            {ws.members.map(m => <option key={m._id} value={m._id}>{userName(m)}</option>)}
          </select>
        </div>
      )}
      {!ws.progress.total ? (
        <EmptyState title={tr("No tasks yet")} text={tr("Break the project into tasks, assign them and link them to milestones.")} />
      ) : !tasks.length ? (
        <EmptyState title={tr("No matching tasks")} action={<button className="btn-outline" onClick={() => setParams((prev) => { const next = new URLSearchParams(prev); next.delete("owner"); next.delete("filter"); return next; }, { replace: true })}>{tr("Clear filters")}</button>} />
      ) : view === "timeline" ? (
        <TaskTimeline tasks={tasks} member={member} onOpen={setOpenId} />
      ) : agenda ? (
        <ol className="work-agenda">
          {sorted.map(task => (
            <li key={task._id}>
              <button onClick={() => setOpenId(task._id)}>
                <span className={overdue(task) ? "work-late" : ""}>
                  {task.dueDate ? formatDate(task.dueDate) : tr("No due date")}
                  {overdue(task) && <small>{tr("overdue")}</small>}
                </span>
                <span>
                  <strong><bdi>{task.title}</bdi></strong>
                  {dependencies(task).length > 0 && <small>{tr("Waiting for")} · <bdi>{dependencies(task).map(d => d.title).join(" · ")}</bdi></small>}
                </span>
                <span>{member(task.assigneeId) ? userName(member(task.assigneeId)) : tr("unassigned")}</span>
                <StatusBadge status={task.status} map={TASK_STATUS} />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <div className="work-board">
          {COLUMNS.map(([status, label]) => (
            <div key={status} className="bg-gray-50 rounded-xl p-3 min-h-[160px]" data-testid={`column-${status}`}>
              <p className="text-sm font-semibold mb-3">
                {tr(label)} <span className="text-gray-400">({cards(status).length})</span>
              </p>
              <div className="space-y-2">
                {cards(status).map((t) => {
                  const a = member(t.assigneeId);
                  return (
                    <button key={t._id} onClick={() => setOpenId(t._id)} className="w-full text-start bg-white border rounded-lg p-3 hover:border-fs-brand">
                      <p className="text-sm font-medium" dir="auto">{t.title}</p>
                      {dependencies(t).length > 0 && <p className="work-waits" title={dependencies(t).map(d => d.title).join(" · ")}>{tr("Has dependencies")} · {dependencies(t).length}</p>}
                      {t.status === "blocked" && t.blockedReason && <p className="work-waits">{t.blockedReason}</p>}
                      <div className="flex items-center justify-between mt-2 text-xs text-gray-500">
                        <span className={PRIORITY[t.priority]}>{tr(PRIORITY_LABEL[t.priority])}</span>
                        {t.status === "blocked" && <span className="text-red-600">{tr("blocked")}</span>}
                        {overdue(t) && <span className="work-late">{tr("overdue")}</span>}
                        {t.dueDate && <span>{formatDate(t.dueDate, { month: "short", day: "numeric" })}</span>}
                      </div>
                      <div className="work-owner">
                        {a ? <><img src={avatar(a)} alt="" className="w-6 h-6 rounded-full" /><bdi>{userName(a)}</bdi></> : <span>{tr("unassigned")}</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
      <Modal open={!!open && !editing} onClose={() => setOpenId(null)} title={open?.title} width="max-w-2xl">
        {open && <TaskDetail ws={ws} task={open} refresh={refresh} onEdit={() => setEditing(open)} />}
      </Modal>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? tr("New task") : tr("Edit task")} width="max-w-2xl">
        {editing && <TaskForm ws={ws} task={editing === "new" ? null : editing} onDone={close} />}
      </Modal>
    </div>
  );
};
Board.propTypes = { ws: PropTypes.object.isRequired, refresh: PropTypes.func.isRequired };

// ---------- documents ----------

const Documents = ({ ws, refresh }) => {
  const { currentUser } = useContext(AuthContext);
  const [busy, act] = useAct(refresh);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("other");
  const [file, setFile] = useState(null);
  const pid = ws.project._id;
  const can = ws.permissions.includes("doc.write");
  const member = (id) => ws.members.find((m) => m._id === id);
  const add = () =>
    act(async () => {
      const [f] = await uploadMany([file], "workspace");
      await newRequest.post(`/workspace/${pid}/documents`, { title, kind, file: f });
      setTitle("");
      setFile(null);
    }, "Document added");
  const newVersion = (doc, f) =>
    act(async () => {
      const note = (await askText(tr("What changed in this version?"), "", { title: tr("New version") })) ?? "";
      const [up] = await uploadMany([f], "workspace");
      await newRequest.post(`/workspace/${pid}/documents/${doc._id}/versions`, { file: up, note });
    }, "New version uploaded");
  return (
    <div className="space-y-4">
      {can && (
        <Card className="flex flex-wrap gap-2 items-end">
          <input className="input flex-1 min-w-[180px]" placeholder={tr("Document title")} value={title} onChange={(e) => setTitle(e.target.value)} />
          <select className="input !w-auto" value={kind} onChange={(e) => setKind(e.target.value)}>
            {Object.keys(DOC_KINDS).map((k) => (
              <option key={k} value={k}>{tr(DOC_KINDS[k])}</option>
            ))}
          </select>
          <input type="file" onChange={(e) => setFile(e.target.files[0] || null)} />
          <button className="btn-primary" disabled={busy || !file || title.trim().length < 2} onClick={add}>
            {tr("Add")}
          </button>
        </Card>
      )}
      {ws.documents.length === 0 ? (
        <EmptyState title={tr("No documents yet")} text={tr("Share the brief, specs, designs and reports here. Every upload keeps its history.")} />
      ) : (
        ws.documents.map((d) => {
          const latest = d.versions.at(-1);
          return (
            <Card key={d._id}>
              <div className="flex flex-wrap justify-between gap-2">
                <div>
                  <p className="font-medium">
                    {d.title} <span className="text-xs text-gray-500">· {tr(DOC_KINDS[d.kind] || d.kind)} · v{d.versions.length}</span>
                  </p>
                  <a href={latest.file.url} target="_blank" rel="noreferrer" className="text-sm text-fs-brand underline">
                    <FiPaperclip aria-hidden="true" className="inline me-1" />{latest.file.fileName}
                  </a>
                </div>
                {can && (
                  <div className="flex gap-2 items-center text-sm">
                    <label className="btn-outline !py-1 cursor-pointer relative focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-fs-brand">
                      {tr("New version")}
                      <input type="file" className="sr-only" onChange={(e) => e.target.files[0] && newVersion(d, e.target.files[0])} />
                    </label>
                    {(d.createdBy === currentUser._id || ws.role === "client") && (
                      <button className="text-gray-500 underline" onClick={() => act(() => newRequest.post(`/workspace/${pid}/documents/${d._id}/archive`), N_("Archived"))}>
                        {tr("Archive")}
                      </button>
                    )}
                  </div>
                )}
              </div>
              {d.versions.length > 1 && (
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer text-gray-500">{tr("History")}</summary>
                  <ol className="mt-1 space-y-1">
                    {d.versions
                      .map((v, i) => (
                        <li key={v._id}>
                          v{i + 1} ·{" "}
                          <a href={v.file.url} target="_blank" rel="noreferrer" className="underline">
                            {v.file.fileName}
                          </a>{" "}
                          · <bdi>{userName(member(v.by)) || tr("former member")}</bdi> · {formatDateTime(v.at)}
                          {v.note && ` · ${v.note}`}
                        </li>
                      ))
                      .reverse()}
                  </ol>
                </details>
              )}
            </Card>
          );
        })
      )}
    </div>
  );
};
Documents.propTypes = { ws: PropTypes.object.isRequired, refresh: PropTypes.func.isRequired };

// ---------- scope changes ----------

const Scope = ({ ws, refresh }) => {
  const { currentUser } = useContext(AuthContext);
  const [busy, act] = useAct(refresh);
  const empty = { title: "", description: "", costImpact: "", daysImpact: "", seat: "" };
  const [f, setF] = useState(empty);
  const pid = ws.project._id;
  const member = (id) => ws.members.find((m) => m._id === id);
  // Seats nobody holds can be dropped, through this change, once the client approves it
  const emptySeats = [
    ...(ws.project.roles || []).filter(roleOpen).map((r) => ({ value: `role:${r._id}`, label: r.title })),
    ...(ws.project.supervisorSeat && !ws.project.supervisorSeat.filled ? [{ value: "supervisor", label: tr("Supervisor") }] : []),
  ];
  const propose = () =>
    act(async () => {
      const { seat, ...rest } = f;
      const action = seat === "supervisor" ? { kind: "remove_supervisor" } : seat ? { kind: "remove_role", roleId: seat.slice(5) } : undefined;
      await newRequest.post(`/workspace/${pid}/scope`, { ...rest, costImpact: Number(f.costImpact) || 0, daysImpact: Number(f.daysImpact) || 0, ...(action && { action }) });
      setF(empty);
    }, "Scope change proposed");
  const decide = async (sc, decision) => {
    const note = await askText(tr("Note for this decision (optional)"), "", { title: tr("Decide on the scope change") });
    if (note === null) return;
    act(() => newRequest.post(`/workspace/${pid}/scope/${sc._id}/decide`, { decision, note }), N_("Done"));
  };
  const advise = async (sc, recommendation) => {
    const note = await askText(tr("Your advice to the client (optional)"), "", { title: tr("Advise the client") });
    if (note === null) return;
    act(() => newRequest.post(`/workspace/${pid}/scope/${sc._id}/advise`, { recommendation, note }), N_("Advice sent to the client"));
  };
  return (
    <div className="space-y-4">
      {ws.permissions.includes("scope.propose") && (
        <Card>
          <p className="font-medium mb-3">{tr("Propose a scope change")}</p>
          <input className="input mb-2" placeholder={tr("What should change?")} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} name="scope-title" />
          <textarea className="input mb-2" rows={2} placeholder={tr("Details")} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          <div className="grid grid-cols-2 gap-2 mb-3">
            <input className="input" type="number" placeholder={tr("Extra cost (DZD)")} value={f.costImpact} onChange={(e) => setF({ ...f, costImpact: e.target.value })} />
            <input className="input" type="number" placeholder={tr("Extra days")} value={f.daysImpact} onChange={(e) => setF({ ...f, daysImpact: e.target.value })} />
          </div>
          {emptySeats.length > 0 && (
            <label className="block text-sm mb-3">
              {tr("Also remove a seat nobody holds (applied when the client approves)")}
              <select className="input mt-1" value={f.seat} onChange={(e) => setF({ ...f, seat: e.target.value })} data-testid="scope-seat">
                <option value="">{tr("No seat change")}</option>
                {emptySeats.map((x) => (
                  <option key={x.value} value={x.value}>
                    {x.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button className="btn-primary" disabled={busy || f.title.trim().length < 3} onClick={propose}>
            {tr("Propose")}
          </button>
          <p className="text-xs text-gray-500 mt-2">
            {tr("Approving a change doesn't move money: extra cost is agreed through a milestone change on the contract or a new hire, within the budget.")}
          </p>
        </Card>
      )}
      {ws.scopeChanges.length === 0 ? (
        <EmptyState title={tr("No scope changes")} />
      ) : (
        ws.scopeChanges.map((sc) => (
          <Card key={sc._id}>
            <div className="flex flex-wrap justify-between gap-2">
              <div>
                <p dir="auto" className="font-medium">{sc.title}</p>
                <p className="text-xs text-gray-500">
                  {tr("by")} <bdi>{userName(member(sc.proposedBy)) || tr("former member")}</bdi> · {timeAgo(sc.createdAt)}
                  {sc.costImpact ? ` · ${sc.costImpact > 0 ? "+" : ""}${formatDZD(sc.costImpact)}` : ""}
                  {sc.daysImpact ? ` · ${sc.daysImpact > 0 ? "+" : ""}${sc.daysImpact} ${tr("days")}` : ""}
                </p>
              </div>
              <StatusBadge status={sc.status} map={SCOPE_STATUS} />
            </div>
            {sc.description && <p dir="auto" className="text-sm mt-2 whitespace-pre-line">{sc.description}</p>}
            {sc.action?.kind && (
              <p className="text-sm mt-2 bg-amber-50 rounded p-2">
                {tr(sc.status === "approved" ? N_("Seat removed: {{seat}}") : N_("Removes the empty seat: {{seat}}"), { seat: sc.action.roleTitle })}
              </p>
            )}
            {sc.supervisorAdvice?.recommendation && (
              <p className="text-sm mt-2 bg-green-50 rounded p-2">
                {tr("Supervisor recommends to")} <b>{sc.supervisorAdvice.recommendation}</b>
                {sc.supervisorAdvice.note ? `: “${sc.supervisorAdvice.note}”` : ""}
              </p>
            )}
            {sc.decisionNote && <p className="text-sm mt-2 text-gray-600">{tr("Decision note:")} {sc.decisionNote}</p>}
            {sc.status === "proposed" && (
              <div className="flex flex-wrap gap-2 mt-3">
                {ws.permissions.includes("scope.decide") && (
                  <>
                    <button className="btn-primary !py-1" disabled={busy} onClick={() => decide(sc, "approve")}>
                      {tr("Approve")}
                    </button>
                    <button className="btn-outline !py-1" disabled={busy} onClick={() => decide(sc, "reject")}>
                      {tr("Reject")}
                    </button>
                  </>
                )}
                {ws.permissions.includes("scope.advise") && (
                  <>
                    <button className="btn-outline !py-1" disabled={busy} onClick={() => advise(sc, "approve")}>
                      {tr("Advise approval")}
                    </button>
                    <button className="btn-outline !py-1" disabled={busy} onClick={() => advise(sc, "reject")}>
                      {tr("Advise rejection")}
                    </button>
                  </>
                )}
                {sc.proposedBy === currentUser._id && (
                  <button className="text-sm text-gray-500 underline" disabled={busy} onClick={() => decide(sc, "withdraw")}>
                    {tr("Withdraw")}
                  </button>
                )}
              </div>
            )}
          </Card>
        ))
      )}
    </div>
  );
};
Scope.propTypes = { ws: PropTypes.object.isRequired, refresh: PropTypes.func.isRequired };

// ---------- risks ----------

const Risks = ({ ws, refresh }) => {
  const { currentUser } = useContext(AuthContext);
  const [busy, act] = useAct(refresh);
  const [f, setF] = useState({ title: "", likelihood: 3, impact: 3, mitigation: "", ownerId: "" });
  const pid = ws.project._id;
  const member = (id) => ws.members.find((m) => m._id === id);
  const manage = ws.permissions.includes("risk.manage");
  const raise = () =>
    act(async () => {
      await newRequest.post(`/workspace/${pid}/risks`, { ...f, ownerId: f.ownerId || null });
      setF({ title: "", likelihood: 3, impact: 3, mitigation: "", ownerId: "" });
    }, "Risk raised");
  const scoreColor = (s) => (s >= 15 ? "bg-red-100 text-red-700" : s >= 8 ? "bg-yellow-100 text-yellow-800" : "bg-gray-100 text-gray-700");
  return (
    <div className="space-y-4">
      {ws.permissions.includes("risk.write") && (
        <Card>
          <p className="font-medium mb-3">{tr("Raise a risk")}</p>
          <input className="input mb-2" placeholder={tr("What could go wrong?")} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} name="risk-title" />
          <div className="grid sm:grid-cols-3 gap-2 mb-2 text-sm">
            <label>
              {tr("Likelihood (1–5)")}
              <input className="input" type="number" min="1" max="5" value={f.likelihood} onChange={(e) => setF({ ...f, likelihood: Number(e.target.value) })} />
            </label>
            <label>
              {tr("Impact (1–5)")}
              <input className="input" type="number" min="1" max="5" value={f.impact} onChange={(e) => setF({ ...f, impact: Number(e.target.value) })} />
            </label>
            <label>
              {tr("Owner")}
              <select className="input" value={f.ownerId} onChange={(e) => setF({ ...f, ownerId: e.target.value })}>
                <option value="">{tr("Nobody yet")}</option>
                {ws.members.map((m) => (
                  <option key={m._id} value={m._id}>
                    <bdi>{userName(m)}</bdi>
                  </option>
                ))}
              </select>
            </label>
          </div>
          <textarea className="input mb-3" rows={2} placeholder={tr("Mitigation plan")} value={f.mitigation} onChange={(e) => setF({ ...f, mitigation: e.target.value })} />
          <button className="btn-primary" disabled={busy || f.title.trim().length < 3} onClick={raise}>
            {tr("Raise risk")}
          </button>
        </Card>
      )}
      {ws.risks.length === 0 ? (
        <EmptyState title={tr("No risks recorded")} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-start text-gray-500">
              <tr>
                <th className="py-2">{tr("Risk")}</th>
                <th>{tr("Score")}</th>
                <th>{tr("Owner")}</th>
                <th>{tr("Mitigation")}</th>
                <th>{tr("Status")}</th>
              </tr>
            </thead>
            <tbody>
              {ws.risks.map((r) => {
                const editable = manage || [r.raisedBy, r.ownerId].includes(currentUser._id);
                return (
                  <tr key={r._id} className="border-t align-top">
                    <td dir="auto" className="py-2 font-medium">{r.title}</td>
                    <td>
                      <span className={`px-2 py-0.5 rounded-full text-xs ${scoreColor(r.score)}`}>
                        {r.score} ({r.likelihood}×{r.impact})
                      </span>
                    </td>
                    <td>{r.ownerId ? userName(member(r.ownerId)) : "—"}</td>
                    <td className="max-w-xs">{r.mitigation || "—"}</td>
                    <td>
                      {editable ? (
                        <select
                          className="input !py-1"
                          value={r.status}
                          disabled={busy}
                          onChange={(e) => act(() => newRequest.patch(`/workspace/${pid}/risks/${r._id}`, { status: e.target.value }), N_("Risk updated"))}
                        >
                          <option value="open">{tr("Open")}</option>
                          <option value="mitigating">{tr("Mitigating")}</option>
                          <option value="closed">{tr("Closed")}</option>
                        </select>
                      ) : (
                        <StatusBadge status={r.status} map={RISK_STATUS} />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
Risks.propTypes = { ws: PropTypes.object.isRequired, refresh: PropTypes.func.isRequired };

// ---------- supervisor reports ----------

const HEALTH = {
  on_track: { label: N_("On track"), cls: "bg-green-100 text-green-800" },
  at_risk: { label: N_("At risk"), cls: "bg-yellow-100 text-yellow-800" },
  off_track: { label: N_("Off track"), cls: "bg-red-100 text-red-800" },
};
const emptyReport = { health: "on_track", progressPercent: 0, summary: "", done: "", next: "", blockers: "", recommendations: "" };

const Reports = ({ ws, refresh }) => {
  const pid = ws.project._id;
  const [busy, act] = useAct(refresh);
  const [form, setForm] = useState(null);
  const write = ws.permissions.includes("report.write");
  const ack = ws.permissions.includes("report.ack");
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const send = (e) => {
    e.preventDefault();
    act(async () => {
      await newRequest.post(`/workspace/${pid}/reports`, form);
      setForm(null);
    }, "Report sent to the client");
  };
  const acknowledge = async (r) => {
    const note = await askText(tr("Reply to the supervisor (optional):"), "", { title: tr("Acknowledge the report") });
    if (note === null) return;
    act(() => newRequest.post(`/workspace/${pid}/reports/${r._id}/ack`, { note }), N_("Report acknowledged"));
  };
  return (
    <div>
      <p className="text-sm text-gray-500 mb-4">
        {tr("Status reports from the independent supervisor the client hired. The supervisor advises; the client decides.")}
      </p>
      {write && !form && (
        <button className="btn-primary mb-4" onClick={() => setForm({ ...emptyReport, progressPercent: ws.progress.total ? Math.round((ws.progress.done / ws.progress.total) * 100) : 0 })}>
          {tr("Write a status report")}
        </button>
      )}
      {form && (
        <Card className="mb-6">
          <form onSubmit={send} className="space-y-3">
            <div className="flex flex-wrap gap-3">
              <label className="text-sm">
                {tr("Health")}
                <select className="input block" name="health" value={form.health} onChange={set("health")}>
                  {Object.entries(HEALTH).map(([k, v]) => (
                    <option key={k} value={k}>{tr(v.label)}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                {tr("Progress %")}
                <input className="input block w-24" type="number" min="0" max="100" name="progressPercent" value={form.progressPercent} onChange={set("progressPercent")} />
              </label>
            </div>
            {[
              ["summary", N_("Summary of the period (required)")],
              ["done", N_("Done")],
              ["next", N_("Next")],
              ["blockers", N_("Blockers")],
              ["recommendations", N_("Recommendations to the client")],
            ].map(([k, label]) => (
              <label key={k} className="block text-sm">
                {tr(label)}
                <textarea className="form-input" rows={k === "summary" ? 3 : 2} name={k} value={form[k]} onChange={set(k)} required={k === "summary"} minLength={k === "summary" ? 20 : undefined} />
              </label>
            ))}
            <div className="flex gap-2">
              <button className="btn-primary" disabled={busy}>{tr("Send report")}</button>
              <button type="button" className="btn-outline" onClick={() => setForm(null)}>{tr("Cancel")}</button>
            </div>
          </form>
        </Card>
      )}
      {!ws.reports?.length ? (
        <EmptyState title={tr("No reports yet")} text={ws.hasSupervisor === false ? tr("This project has no supervisor.") : tr("The supervisor's status reports appear here.")} />
      ) : (
        <ol className="space-y-4">
          {ws.reports.map((r) => (
            <li key={r._id} data-testid="report">
              <Card>
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span className={`px-2 py-0.5 rounded-full text-xs ${HEALTH[r.health].cls}`}>{tr(HEALTH[r.health].label)}</span>
                  <span className="text-sm text-gray-500">{r.progressPercent}{tr("% done ·")} {formatDateTime(r.createdAt)}</span>
                </div>
                <p dir="auto" className="text-sm whitespace-pre-line">{r.summary}</p>
                {["done", "next", "blockers", "recommendations"].map(
                  (k) =>
                    r[k] && (
                      <p key={k} className="text-sm mt-2 whitespace-pre-line">
                        <b className="capitalize">{k}:</b> {r[k]}
                      </p>
                    )
                )}
                {r.acknowledgedAt ? (
                  <p className="text-xs text-green-700 mt-3">
                    {tr("✓ Read by the client")} {formatDateTime(r.acknowledgedAt)}{r.clientNote ? `: “${r.clientNote}”` : ""}
                  </p>
                ) : (
                  ack && (
                    <button className="btn-outline !py-1.5 mt-3" disabled={busy} onClick={() => acknowledge(r)}>
                      {tr("Acknowledge")}
                    </button>
                  )
                )}
              </Card>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
};
Reports.propTypes = { ws: PropTypes.object.isRequired, refresh: PropTypes.func.isRequired };

// ---------- activity ----------

const ActivityLog = ({ ws }) => {
  const say = useServerText();
  const { data, isLoading, isLoadingError, error, refetch } = useQuery({
    queryKey: ["workspace-activity", ws.project._id],
    queryFn: async () => (await newRequest.get(`/workspace/${ws.project._id}/activity`)).data,
    refetchOnMount: "always",
  });
  const member = (id) => ws.members.find((m) => m._id === id);
  if (isLoading) return <Spinner />;
  if (isLoadingError) return <ErrorState error={error} onRetry={refetch} />;
  if (!data?.length) return <EmptyState title={tr("Nothing yet")} />;
  return (
    <ol className="space-y-3">
      {data.map((a) => (
        <li key={a._id} className="flex gap-3 text-sm">
          <span className="text-gray-400 w-32 shrink-0">{formatDateTime(a.createdAt)}</span>
          <span>
            <b>{a.actorId ? userName(member(a.actorId)) || tr("Former member") : tr("FreelySlah")}</b> <bdi>{say(a.message)}</bdi>
          </span>
        </li>
      ))}
    </ol>
  );
};
ActivityLog.propTypes = { ws: PropTypes.object.isRequired };

// ---------- page ----------

const Workspace = () => {
  const { id } = useParams();
  const { currentUser } = useContext(AuthContext);
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "board";
  const qc = useQueryClient();
  const { data: ws, isLoading, error } = useQuery({
    queryKey: ["workspace", id],
    queryFn: async () => (await newRequest.get(`/workspace/${id}`)).data,
    refetchOnMount: "always",
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["workspace", id] });
    qc.invalidateQueries({ queryKey: ["workspace-activity", id] });
  };
  const [busy, act] = useAct(refresh);
  if (isLoading) return <Spinner full />;
  if (error) return <PageError error={error} />;

  const p = ws.progress;
  const canAccept = ws.permissions.includes("accept") && !!ws.lifecycle?.canAccept;
  const accept = async () => {
    const note = await askText(tr("Accept the delivered project? A short note for the team (optional):"), "", { title: tr("Accept the project"), confirmLabel: tr("Accept the project") });
    if (note === null) return;
    act(() => newRequest.post(`/workspace/${id}/accept`, { note }), N_("Project accepted"));
  };
  return (
    <Container className="py-10 work-shell">
      <BackLink to={`/project/${id}`}>{tr("Project")}</BackLink>
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 dir="auto" className="text-2xl md:text-3xl font-semibold">{ws.project.title}</h1>
          <p className="text-gray-500 mt-1">
            {tr("Workspace · you are the")} {tr(ROLE_LABEL[ws.role] || ws.role)}
            {ws.role === "admin" && tr(" (read-only)")}
          </p>
          <div className="flex -space-x-2 rtl:space-x-reverse mt-3">
            {ws.members.map((m) => (
              <img key={m._id} src={avatar(m)} alt={userName(m)} title={`${userName(m)} · ${codeLabel(m.workspaceRole)}`} className="w-8 h-8 rounded-full border-2 border-white" />
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {ws.project.hasTeamChat && (
            <Link to={`/message?c=project_${id}`} className="btn-outline">
              {tr("Team chat")}
            </Link>
          )}
          {canAccept && (
            <button className="btn-primary" disabled={busy} onClick={accept}>
              {tr("Accept the project")}
            </button>
          )}
        </div>
      </div>
      {ws.project.acceptance?.at && (
        <Card className="mb-6 !bg-green-50 !border-green-200">
          <p className="text-sm">
            {tr("✓ The client accepted this project on")} {formatDate(ws.project.acceptance.at)}
            {ws.project.acceptance.note ? `: “${ws.project.acceptance.note}”` : "."}
          </p>
        </Card>
      )}
      <NextStep ws={ws} me={currentUser?._id} onGo={(to) => setParams(to)} />
      <AgentRoles projectId={id} roles={ws.project.roles || []} isOwner={ws.role === "client"} />
      <LifecyclePanel lifecycle={ws.lifecycle} canDecide={ws.permissions.includes("accept")} />
      <dl className="work-summary" aria-label={tr("Team progress")}>
        {[[tr("Tasks completed"), p.done + " / " + p.total], [tr("In progress"), p.inProgress], [tr("Needs review"), p.review], [tr("Blocked"), p.blocked], [tr("Overdue"), p.overdue]].map(([label, count]) => (
          <div key={label}><dt>{label}</dt><dd dir="auto">{count}</dd></div>
        ))}
      </dl>
      <div aria-hidden="true" className="work-track h-2 rounded-full bg-gray-100 overflow-hidden flex mb-6">
        <div className="bg-fs-ink" style={{ width: `${p.total ? (p.done / p.total) * 100 : 0}%` }} />
        <div className="bg-purple-400" style={{ width: `${p.total ? (p.review / p.total) * 100 : 0}%` }} />
        <div className="bg-blue-400" style={{ width: `${p.total ? (p.inProgress / p.total) * 100 : 0}%` }} />
      </div>
      <div className="work-layout">
      <Tabs
        value={tab}
        onChange={(t) => setParams({ tab: t }, { replace: true })}
        tabs={[
          { value: "board", label: tr("Tasks"), count: p.total },
          { value: "documents", label: tr("Documents"), count: ws.documents.length },
          { value: "scope", label: tr("Scope changes"), count: ws.scopeChanges.filter((s) => s.status === "proposed").length },
          { value: "risks", label: tr("Risks"), count: ws.risks.filter((r) => r.status !== "closed").length },
          ...(ws.reports?.length || ws.permissions.includes("report.write")
            ? [{ value: "reports", label: tr("Supervisor reports"), count: (ws.reports || []).filter((r) => !r.acknowledgedAt).length }]
            : []),
          { value: "activity", label: tr("Activity") },
        ]}
      />
      {tab === "board" && <div className="work-pane"><Board ws={ws} refresh={refresh} /></div>}
      {tab === "documents" && <div className="work-pane"><Documents ws={ws} refresh={refresh} /></div>}
      {tab === "scope" && <div className="work-pane"><Scope ws={ws} refresh={refresh} /></div>}
      {tab === "risks" && <div className="work-pane"><Risks ws={ws} refresh={refresh} /></div>}
      {tab === "reports" && <div className="work-pane"><Reports ws={ws} refresh={refresh} /></div>}
      {tab === "activity" && <div className="work-pane"><ActivityLog ws={ws} /></div>}
      </div>
    </Container>
  );
};

export default Workspace;
