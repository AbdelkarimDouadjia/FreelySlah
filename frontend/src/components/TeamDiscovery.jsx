// Team discovery before proposals: suggested → interested → confirmed.
// ClientDiscovery: the client (or supervisor) sees who the platform suggests per role, who said they
// are interested, candidate teams, and proposes a team. FreelancerDiscovery: a freelancer says they'd
// take a role, answers a proposed team, and once it is confirmed sends their proposal.
import TeamTimeline from "./TeamTimeline.jsx";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { Card, EmptyState, ErrorState, Field, Spinner } from "./ui";
import newRequest, { getErrorMessage } from "../utils/newRequest";
import { formatDZD, formatDate, userName } from "../utils/format";
import { roleOpen } from "../utils/roles";
import { t, N_ } from "../i18n";

const STATUS = {
  suggested: { label: N_("Suggested"), color: "bg-gray-100 text-gray-700" },
  interested: { label: N_("Interested"), color: "bg-blue-50 text-blue-800" },
  confirmed: { label: N_("Confirmed"), color: "bg-green-100 text-green-800" },
};
const DRAFT = {
  proposed: N_("Waiting for the members"),
  confirmed: N_("Confirmed by every member"),
  declined: N_("Declined by a member"),
  cancelled: N_("Cancelled"),
};
const RESPONSE = { pending: N_("waiting"), accepted: N_("accepted"), declined: N_("declined") };
const Badge = ({ status }) => <span className={`text-xs rounded-full px-2 py-0.5 ${STATUS[status].color}`}>{t(STATUS[status].label)}</span>;

export const ClientDiscovery = ({ project, isOwner }) => {
  const qc = useQueryClient();
  const [busy, setBusy] = useState("");
  const q = useQuery({ queryKey: ["discovery", project._id], queryFn: async () => (await newRequest.get(`/projects/${project._id}/discovery`)).data });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const { roles, candidates, interestedTeams, suggestedTeams, drafts } = q.data;
  if (!roles.length) return <EmptyState title={t("Every role is filled or being hired")} />;
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const roleTitle = (id) => roles.find((r) => r.id === id)?.title || project.roles.find((r) => r._id === id)?.title;
  const refresh = () => qc.invalidateQueries({ queryKey: ["discovery", project._id] });
  const run = async (key, fn, ok) => {
    setBusy(key);
    try {
      await fn();
      toast.success(t(ok));
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy("");
    }
  };
  const propose = (o) =>
    run("p" + o.kind, () => newRequest.post(`/projects/${project._id}/teams`, { members: o.picks.map((x) => ({ roleId: x.roleId, freelancerId: x.freelancerId })) }), t("Team proposed: each member is asked to accept."));
  const best = interestedTeams.options.find((o) => o.kind === "best") || interestedTeams.options[0];
  const suggested = suggestedTeams.options.find((o) => o.kind === "best");
  const active = drafts.filter((d) => ["proposed", "confirmed"].includes(d.status));

  return (
    <div data-testid="team-discovery" className="space-y-4">
      <nav className="role-index" aria-label={t("Project structure")}>
        {roles.map((r, i) => (
          <a href={"#candidate-" + r.id} key={r.id}>
            <span>{String(i + 1).padStart(2, "0")}</span>
            <strong><bdi>{r.title}</bdi></strong>
            <small>{t("Interested")} · {candidates.filter(c => c.roleId === r.id && c.status === "interested").length}</small>
            <small>{t("Confirmed")} · {candidates.filter(c => c.roleId === r.id && c.status === "confirmed").length}</small>
          </a>
        ))}
      </nav>
      <p className="text-sm text-gray-600">
        {t("Build a team before anyone bids. Suggested freelancers are the platform's matches; interested ones told you their price and schedule; a team is confirmed only when every member accepts. Nobody is hired and no money moves until you hire each member's proposal.")}
      </p>
      {active.map((d) => (
        <Card key={d._id} data-testid={`team-draft-${d.status}`}>
          <div className="flex justify-between gap-2">
            <p className="font-semibold">{t(DRAFT[d.status])}</p>
            {isOwner && (
              <button className="text-sm text-red-600" disabled={!!busy} onClick={() => run("c", () => newRequest.post(`/projects/teams/${d._id}/cancel`), t("Team cancelled"))}>
                {t("Cancel the team")}
              </button>
            )}
          </div>
          {d.version > 1 && d.status === "proposed" && (
            <p className="text-sm text-orange-700 mt-1" data-testid="team-terms-changed">
              {t("A member changed their price or schedule (version {{version}}). Everyone confirms the new terms again.", { version: d.version })}
            </p>
          )}
          {isOwner && d.status === "proposed" && d.clientVersion !== d.version && (
            <button className="btn-primary !py-1.5 !text-sm mt-2" disabled={!!busy} onClick={() => run("r", () => newRequest.post(`/projects/teams/${d._id}/reconfirm`, { version: d.version }), t("You confirmed the new terms."))}>
              {t("Confirm the new terms")}
            </button>
          )}
          <ul className="text-sm mt-2 space-y-1">
            {d.members.map((m) => (
              <li key={m.freelancerId}>
                {roleTitle(m.roleId)}: {userName(byId.get(`${m.roleId}:${m.freelancerId}`)?.freelancer) || t("member")} · {formatDZD(m.price)} · {t(RESPONSE[m.response])}
                {m.proposalId && ` · ${t("proposal sent")}`}
              </li>
            ))}
          </ul>
        </Card>
      ))}
      {best ? (
        <Card data-testid="discovery-team">
          <p className="font-semibold">{t("Best team from the interested freelancers")}</p>
          <p className="text-xs text-gray-500">
            {formatDZD(best.total)} · {best.finishDate ? t("Done by {{date}}", { date: formatDate(best.finishDate) }) : t("Finish date unknown")}
            {best.picks.length < roles.length && ` · ${t("Not covered:")} ${roles.filter((r) => !best.picks.some((x) => x.roleId === r.id)).map((r) => r.title).join(", ")}`}
          </p>
          <TeamTimeline roles={project.roles} option={best} roleTitle={roleTitle} />
          <ul className="text-sm mt-2 space-y-1">
            {best.picks.map((x) => (
              <li key={x.candidateId}>
                {roleTitle(x.roleId)}: <Link className="font-medium hover:underline" to={`/profile/${x.freelancerId}`}><bdi>{userName(byId.get(x.candidateId)?.freelancer)}</bdi></Link> · {formatDZD(x.price)}
                {x.startDate && ` · ${t("{{from}} → {{to}}", { from: formatDate(x.startDate), to: formatDate(x.finishDate) })}`}
              </li>
            ))}
          </ul>
          {isOwner && !active.some((d) => d.status === "confirmed") && (
            <button className="btn-primary mt-3" disabled={!!busy} onClick={() => propose(best)}>
              {t("Propose this team")}
            </button>
          )}
        </Card>
      ) : (
        <Card>
          <p className="text-sm text-gray-600">{t("Nobody has said they are interested yet. Invite the suggested freelancers below.")}</p>
          {suggested && (
            <p className="text-xs text-gray-500 mt-1">
              {t("A team of suggested freelancers would cost about {{amount}} (role budgets used where nobody quoted).", { amount: formatDZD(suggested.total) })}
            </p>
          )}
        </Card>
      )}
      <p className="text-sm">{t("Scores compare suitability. They do not predict the chance of success.")}</p>
      {roles.map((r) => {
        const list = candidates.filter((c) => c.roleId === r.id).sort((a, b) => ["confirmed", "interested", "suggested"].indexOf(a.status) - ["confirmed", "interested", "suggested"].indexOf(b.status) || b.quality - a.quality);
        return (
          <Card id={"candidate-" + r.id} key={r.id} className="candidate-list" tabIndex={-1}>
            <h3 className="font-semibold"><bdi>{r.title}</bdi></h3>
            {!list.length && <p className="text-sm text-gray-500 mt-1">{t("No match yet.")}</p>}
            <ul className="text-sm mt-2 space-y-2">
              {list.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2" data-testid={`discovery-${c.status}`}>
                  <Badge status={c.status} />
                  <Link className="font-medium hover:underline" to={`/profile/${c.freelancerId}`}><bdi>{userName(c.freelancer)}</bdi></Link>
                  <span className="text-gray-500">
                    {c.priceEstimated ? t("no price yet") : formatDZD(c.price)} · {c.quality}/100
                    {c.timing?.blocked && ` · ${t("fully booked")}`}
                    {c.status !== "suggested" && c.note && ` · “${c.note.slice(0, 120)}”`}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
    </div>
  );
};

export const FreelancerDiscovery = ({ project, currentUser }) => {
  const qc = useQueryClient();
  const open = project.roles.filter(roleOpen);
  const [f, setF] = useState({ roleId: open[0]?._id || "", price: open[0]?.budget || "", note: "", startDate: "", durationDays: "", weeklyHours: "" });
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ["discovery-mine", project._id], queryFn: async () => (await newRequest.get(`/projects/${project._id}/discovery/mine`)).data, enabled: Boolean(currentUser) });
  if (!currentUser?.isSeller || !open.length || String(project.userId) === currentUser._id) return null;
  if (q.isLoading) return null;
  const mine = q.data || {};
  const refresh = () => qc.invalidateQueries({ queryKey: ["discovery-mine", project._id] });
  const act = async (fn, ok) => {
    setBusy(true);
    try {
      await fn();
      toast.success(t(ok));
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const plan = Object.fromEntries(["startDate", "durationDays", "weeklyHours"].filter((k) => f[k] !== "").map((k) => [k, k === "startDate" ? f[k] : Number(f[k])]));
  const send = (e) => {
    e.preventDefault();
    act(() => newRequest.post(`/projects/${project._id}/interest`, { roleId: f.roleId, price: Number(f.price), note: f.note, plan }), t("The client sees you are interested."));
  };
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  return (
    <Card className="mb-6" data-testid="freelancer-discovery">
      <p className="font-semibold">{t("Join the team")}</p>
      {(mine.teams || []).map((d) => {
        const me = d.members.find((m) => m.freelancerId === currentUser._id);
        return (
          <div key={d._id} className="border rounded-xl p-3 mt-3 text-sm" data-testid={`my-team-${d.status}`}>
            <p>{t(DRAFT[d.status])} · {t("{{count}} member", { count: d.members.length })}</p>
            {d.version > 1 && d.status === "proposed" && (
              <p className="text-orange-700 mt-1">{t("A member changed their price or schedule (version {{version}}). Everyone confirms the new terms again.", { version: d.version })}</p>
            )}
            {d.status === "proposed" && me.response === "pending" && (
              <div className="flex gap-2 mt-2">
                <button className="btn-primary !py-1.5 !text-sm" disabled={busy} onClick={() => act(() => newRequest.post(`/projects/teams/${d._id}/respond`, { accept: true, version: d.version }), t("You accepted the team."))}>
                  {t("Accept the team")}
                </button>
                <button className="btn-outline !py-1.5 !text-sm" disabled={busy} onClick={() => act(() => newRequest.post(`/projects/teams/${d._id}/respond`, { accept: false, version: d.version }), t("You declined the team."))}>
                  {t("Decline")}
                </button>
              </div>
            )}
            {d.status === "confirmed" && !me.proposalId && (
              <button className="btn-primary !py-1.5 !text-sm mt-2" disabled={busy} onClick={() => act(() => newRequest.post(`/projects/teams/${d._id}/proposal`), t("Proposal sent. The client can now hire you."))}>
                {t("Send my proposal")}
              </button>
            )}
            {me.proposalId && <p className="text-green-700 mt-1">{t("Your proposal was sent.")}</p>}
          </div>
        );
      })}
      {mine.interest ? (
        <div className="text-sm mt-2">
          <p>
            {t("You told the client you are interested in “{{role}}” for {{amount}}.", { role: project.roles.find((r) => r._id === mine.interest.roleId)?.title, amount: formatDZD(mine.interest.price) })}
          </p>
          <button className="text-red-600 mt-1" disabled={busy} onClick={() => act(() => newRequest.delete(`/projects/${project._id}/interest`), t("Interest withdrawn"))}>
            {t("Withdraw my interest")}
          </button>
        </div>
      ) : (
        <form onSubmit={send} className="mt-2">
          <p className="text-xs text-gray-500 mb-2">{t("Not a bid: tell the client you'd take a role, at about what price and when. If they put you in a team and everyone accepts, you then send a proposal.")}</p>
          <div className="grid sm:grid-cols-2 gap-x-4">
            <Field label={t("Role")}>
              <select className="form-input" name="interestRole" value={f.roleId} onChange={set("roleId")}>
                {open.map((r) => (
                  <option key={r._id} value={r._id}>{r.title}</option>
                ))}
              </select>
            </Field>
            <Field label={t("Indicative price (DA)")}>
              <input className="form-input" type="number" min="1" required name="interestPrice" value={f.price} onChange={set("price")} />
            </Field>
          </div>
          <Field label={t("Why you fit this role")}>
            <textarea className="form-input" rows={2} required minLength={20} name="interestNote" value={f.note} onChange={set("note")} />
          </Field>
          <div className="grid sm:grid-cols-3 gap-x-4">
            <Field label={t("Can start on")}>
              <input className="form-input" type="date" value={f.startDate} onChange={set("startDate")} />
            </Field>
            <Field label={t("Days needed")}>
              <input className="form-input" type="number" min="1" max="730" value={f.durationDays} onChange={set("durationDays")} />
            </Field>
            <Field label={t("Hours a week")}>
              <input className="form-input" type="number" min="1" max="80" value={f.weeklyHours} onChange={set("weeklyHours")} />
            </Field>
          </div>
          <button className="btn-outline" disabled={busy}>{t("I'm interested")}</button>
        </form>
      )}
    </Card>
  );
};
