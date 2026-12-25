import "./project-studio.css";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { CATEGORIES, WILAYAS } from "../../constants/catalog";
import { formatDZD, formatDate } from "../../utils/format";
import { roleOpen } from "../../utils/roles";
import { FORM_QUERY } from "../../utils/formQuery";
import { Card, Container, Field, PageHeader, Spinner, BackLink } from "../../components/ui";
import { t as tr, N_ } from "../../i18n";
import PageError from "../../components/PageError.jsx";
import useDraft from "../../hooks/useDraft";
import DraftNotice from "../../components/DraftNotice.jsx";

const LEVELS = { entry: N_("Entry level"), intermediate: N_("Intermediate level"), expert: N_("Expert level") };
const DURATIONS = [N_("Less than 1 month"), N_("1 to 3 months"), N_("3 to 6 months"), N_("More than 6 months")];
const HIRING = [N_("Not planning to hire full time"), N_("Planning to hire full time")];
const emptyRole = () => ({ key: Math.random().toString(36).slice(2), title: "", skills: "", budget: "", dependsOn: [] });
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "");

const SkillInput = ({ value, onChange, placeholder = "Type a skill and press Enter" }) => {
  const [text, setText] = useState("");
  const add = () => {
    const parts = text.split(",").map((s) => s.trim()).filter(Boolean);
    const next = [...value];
    parts.forEach((p) => !next.some((s) => s.toLowerCase() === p.toLowerCase()) && next.push(p));
    onChange(next.slice(0, 15));
    setText("");
  };
  return (
    <div className="form-input flex flex-wrap gap-2 items-center min-h-[46px]">
      {value.map((s) => (
        <span key={s} className="flex items-center gap-1 bg-green-50 text-fs-ink border border-green-200 rounded-full px-3 py-0.5 text-sm">
          {s}
          <button type="button" aria-label={tr("Remove {{name}}", { name: s })} className="text-gray-500 hover:text-red-500" onClick={() => onChange(value.filter((x) => x !== s))}>
            ×
          </button>
        </span>
      ))}
      <input
        className="flex-1 min-w-[160px] outline-none bg-transparent text-sm"
        value={text}
        placeholder={value.length ? "" : tr(placeholder)}
        onChange={(e) => setText(e.target.value)}
        onBlur={add}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add();
          } else if (e.key === "Backspace" && !text && value.length) onChange(value.slice(0, -1));
        }}
      />
    </div>
  );
};

const CHECK_LABELS = { need: N_("Kind of professional"), deliverables: N_("What will be delivered"), budget: N_("Budget"), deadline: N_("Deadline"), location: N_("Wilaya (work on site)") };
const LANGUAGE_LABELS = { en: N_("English"), fr: N_("French"), ar: N_("Arabic"), darija: N_("Darija") };

/**
 * Requirements analysis (AI when configured, otherwise built-in rules): needs, team and budget split,
 * clarification questions in the client's language, risks. Answers are sent back to refine it.
 */
const AiPanel = ({ plan, answers, setAnswer, busy, onRefine, onAddToDescription, onApplySkills, onApplyTeam, onApplyFacts, onClose }) => {
  const answered = plan.questions.filter((q) => answers[q.id]?.trim());
  const facts = [
    plan.constraints.budget && tr("budget {{amount}}", { amount: formatDZD(plan.constraints.budget) }),
    plan.constraints.location && tr("wilaya {{name}}", { name: tr(plan.constraints.location) }),
  ].filter(Boolean);
  return (
    <Card className="studio-analysis mb-6" data-testid="ai-panel">
      <div className="flex items-start justify-between gap-4 mb-3">
        <div>
          <h3 className="font-semibold text-[#222]">{tr("Analysis of your project")}</h3>
          <p className="my-2 text-sm">{tr("Suggestions only. You choose what to apply. Publishing does not hire anyone or release funds.")}</p>
          <p className="text-xs text-gray-500">
            {plan.source === "ai" ? tr("Written by AI from your brief") : tr("From the words in your brief (built-in rules, no AI)")} ·{" "}
            {tr("read as {{language}}. You decide what to use.", { language: tr(LANGUAGE_LABELS[plan.language] || plan.language) })}
          </p>
        </div>
        <button type="button" className="text-gray-400 hover:text-gray-700 text-xl" onClick={onClose} aria-label={tr("Close")}>
          ×
        </button>
      </div>

      {plan.summary && (
        <p className="text-sm mb-3" dir="auto">
          {plan.summary}
        </p>
      )}

      <ul className="flex flex-wrap gap-2 mb-4 text-xs" aria-label={tr("Brief checklist")}>
        {plan.checklist.map((c) => (
          <li key={c.id} className={`px-2 py-0.5 rounded-full ${c.ok ? "bg-green-100 text-green-800" : "bg-yellow-100 text-yellow-800"}`}>
            {c.ok ? "✓" : "?"} {tr(CHECK_LABELS[c.id] || c.id)}
          </li>
        ))}
      </ul>

      {plan.questions.length > 0 && (
        <div className="mb-5" data-testid="ai-questions">
          <p className="text-sm font-medium mb-2">{tr("A few questions to complete your brief")}</p>
          <ol className="space-y-3">
            {plan.questions.map((q) => (
              <li key={q.id} className="bg-white border rounded-xl p-3">
                <p className="text-sm font-medium" dir="auto">
                  {q.question}
                </p>
                {q.why && (
                  <p className="text-xs text-gray-500 mt-0.5" dir="auto">
                    {q.why}
                  </p>
                )}
                {q.options.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {q.options.map((o) => (
                      <button
                        type="button"
                        key={o}
                        dir="auto"
                        onClick={() => setAnswer(q.id, o)}
                        className={`px-3 py-1 rounded-full border text-xs ${answers[q.id] === o ? "border-fs-brand bg-green-50" : "bg-white"}`}
                      >
                        {o}
                      </button>
                    ))}
                  </div>
                )}
                <input
                  className="form-input mt-2 !py-1.5 text-sm"
                  dir="auto"
                  aria-label={q.question}
                  name={`answer-${q.id}`}
                  placeholder={tr("Your answer")}
                  value={answers[q.id] || ""}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                />
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-2 mt-3">
            <button type="button" className="btn-primary !py-1.5 !text-sm" disabled={busy || !answered.length} onClick={onRefine}>
              {busy ? tr("Updating…") : tr("Update the analysis")}
            </button>
            <button type="button" className="btn-outline !py-1.5 !text-sm" disabled={!answered.length} onClick={() => onAddToDescription(answered)}>
              {tr("Add my answers to the description")}
            </button>
          </div>
        </div>
      )}

      {facts.length > 0 && (
        <p className="text-sm mb-4">
          {tr("Found in your brief:")} {facts.join(", ")}.{" "}
          <button type="button" className="underline text-fs-brand" onClick={onApplyFacts}>
            {tr("Fill these in")}
          </button>
        </p>
      )}

      {plan.skills.length > 0 && (
        <div className="mb-4">
          <p className="text-sm font-medium mb-2">{tr("Skills to look for")}</p>
          <div className="flex flex-wrap gap-2 mb-2">
            {plan.skills.map((s) => (
              <span key={s} className="bg-white border rounded-full px-3 py-0.5 text-sm">
                {s}
              </span>
            ))}
          </div>
          <button type="button" className="btn-outline !py-1.5 !text-sm" onClick={onApplySkills}>
            {plan.category ? tr("Use these skills and “{{category}}”", { category: tr(plan.category) }) : tr("Use these skills")}
          </button>
        </div>
      )}
      {plan.roles.length > 1 && (
        <div className="mb-4">
          <p className="text-sm font-medium mb-1">
            {plan.teamRecommended ? tr("This project needs several specialists. Suggested team:") : tr("Possible team:")}
          </p>
          <ul className="studio-roles" aria-label={tr("Suggested split")}>
            {plan.roles.map((r) => (
              <li key={r.title} dir="auto">
                <div><strong dir="auto">{r.title}</strong><span>{r.budgetShare}{tr("% of the budget")}</span></div>
                <div className="studio-meter" aria-hidden="true"><i style={{inlineSize: Math.min(100, r.budgetShare) + "%"}} /></div>
                <div><span>{r.skills.join(", ")}</span>{!!r.budget && <b>{formatDZD(r.budget)}</b>}</div>
              </li>
            ))}
          </ul>
          {plan.supervisorRecommended && <p className="text-sm text-gray-600 mb-2">{tr("A supervisor is recommended to coordinate this team.")}</p>}
          <button type="button" className="btn-outline !py-1.5 !text-sm" onClick={onApplyTeam}>
            {tr("Build this team")}
          </button>
        </div>
      )}
      {plan.risks?.length > 0 && (
        <div>
          <p className="text-sm font-medium mb-1">{tr("Watch out for")}</p>
          <ul className="text-sm text-gray-700 list-disc list-inside space-y-1">
            {plan.risks.map((t) => (
              <li key={t} dir="auto">
                {t}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
};

const STAGES = [N_("Your brief"), N_("Skills and schedule"), N_("Budget"), N_("Team and supervision"), N_("Review before publishing")];

const ProjectForm = () => {
  const { id } = useParams();
  // "Start with an idea" on the home page hands the visitor's words over as the first draft
  const [params] = useSearchParams();
  const { state } = useLocation();
  const draft = typeof state?.studioIdea === "string" ? state.studioIdea : params.get("idea");
  const editing = Boolean(id);
  const navigate = useNavigate();
  const qc = useQueryClient();

  const existing = useQuery({
    queryKey: ["project-edit", id],
    queryFn: () => newRequest.get(`/projects/single/${id}`).then((r) => r.data),
    enabled: editing,
    ...FORM_QUERY,
  });

  const [files, setFiles] = useState([]);
  const [f, setF, unsent] = useDraft(`project:${id || "new"}`, () => ({
    title: "",
    description: id ? "" : (draft || "").slice(0, 2000),
    category: "Programming & Tech",
    subCategory: CATEGORIES["Programming & Tech"][0],
    skills: [],
    budgetType: "fixed",
    fixedPrice: "",
    hourlyRateFrom: "",
    hourlyRateTo: "",
    budget: "",
    scopeDuration: "1 to 3 months",
    scopeLevel: "Intermediate level",
    scopeHiring: HIRING[0],
    location: "",
    startDate: "",
    deadline: "",
    isTeam: false,
    roles: [emptyRole(), emptyRole()],
    supervisorEnabled: false,
    feePercent: 10,
    requireVerified: false,
    keep: null, // the saved files that stay
  }), { loading: editing, strict: Boolean(draft), files: files.length });
  const { keep } = f;
  const setKeep = (next) => setF((s) => ({ ...s, keep: next(s.keep) }));
  const [plan, setPlan] = useState(null);
  const [analysed, setAnalysed] = useState(null);
  const [stage, setStage] = useState(0);
  const [answers, setAnswers] = useState({});
  const [planning, setPlanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e?.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e }));

  useEffect(() => {
    const p = existing.data;
    if (!p) return;
    unsent.load({
      title: p.title,
      description: p.description,
      category: p.category,
      subCategory: p.subCategory || "",
      skills: p.skills || [],
      budgetType: p.budgetType,
      fixedPrice: p.fixedPrice ?? "",
      hourlyRateFrom: p.hourlyRateFrom ?? "",
      hourlyRateTo: p.hourlyRateTo ?? "",
      budget: p.budget ?? "",
      scopeDuration: p.scopeDuration || "1 to 3 months",
      scopeLevel: p.scopeLevel || "Intermediate level",
      scopeHiring: p.scopeHiring || HIRING[0],
      location: p.location || "",
      startDate: day(p.startDate),
      deadline: day(p.deadline),
      isTeam: Boolean(p.isTeam),
      roles: p.roles?.length
        ? p.roles.map((r) => ({ key: r._id, _id: r._id, title: r.title, skills: (r.skills || []).join(", "), budget: r.budget, dependsOn: r.dependsOn || [], filled: !roleOpen(r), agent: Boolean(r.agent) }))
        : [emptyRole(), emptyRole()],
      supervisorEnabled: Boolean(p.supervisor?.enabled),
      feePercent: p.supervisor?.feePercent || 10,
      requireVerified: Boolean(p.supervisor?.requireVerified),
      supervisorHired: Boolean(p.supervisor?.userId),
      keep: (p.attachments || []).map((a) => a._id),
    });
  }, [existing.data]); // eslint-disable-line react-hooks/exhaustive-deps -- once per answer

  // A fixed price is the budget unless the client sets a different total
  const totalBudget = Number(f.budget) || (f.budgetType === "fixed" ? Number(f.fixedPrice) || 0 : 0);
  const fee = f.supervisorEnabled && totalBudget ? Math.round((totalBudget * Number(f.feePercent || 0)) / 100) : 0;
  const allocated = useMemo(() => (f.isTeam ? f.roles.reduce((s, r) => s + (Number(r.budget) || 0), 0) : 0), [f.isTeam, f.roles]);
  const overBudget = f.isTeam && totalBudget > 0 && allocated + fee > totalBudget;

  useEffect(() => {
    const sections = STAGES.map((_, i) => document.getElementById("brief-" + i));
    if (!sections.every(Boolean)) return;
    const track = () => {
      const current = sections.filter(section => section.getBoundingClientRect().top < window.innerHeight * 0.4).length - 1;
      setStage(Math.max(0, current));
    };
    track();
    window.addEventListener("scroll", track, { passive: true });
    return () => window.removeEventListener("scroll", track);
  }, [existing.isLoading, existing.error, editing]);

  const askAi = async (withAnswers = false) => {
    if (f.title.trim().length < 3) return toast.info(tr("Write a project title first."));
    setPlanning(true);
    try {
      const sent = withAnswers ? Object.entries(answers).filter(([, a]) => a.trim()).map(([qid, answer]) => ({ id: qid, answer })) : [];
      if (!withAnswers) setAnswers({});
      const { data } = await newRequest.post("/ai/analyze", {
        title: f.title,
        description: f.description,
        ...(totalBudget && { budget: totalBudget }),
        answers: sent,
      });
      setPlan(data);
      setAnalysed({ title: f.title, description: f.description, totalBudget });
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setPlanning(false);
    }
  };
  const addAnswersToDescription = (questions) => {
    const lines = questions.map((q) => `${q.question}\n→ ${answers[q.id].trim()}`);
    setF((s) => ({ ...s, description: `${s.description.trim()}\n\n${lines.join("\n")}` }));
    toast.success(tr("Added to the description"));
  };
  const applyFacts = () => {
    const c = plan.constraints;
    setF((s) => ({
      ...s,
      ...(c.location && { location: c.location }),
      ...(c.budget && !totalBudget && (s.budgetType === "fixed" ? { fixedPrice: c.budget } : { budget: c.budget })),
    }));
    toast.success(tr("Filled in"));
  };
  const applySkills = () => {
    setF((s) => ({
      ...s,
      skills: [...new Set([...s.skills, ...plan.skills])].slice(0, 15),
      ...(plan.category && { category: plan.category, subCategory: plan.subCategory || CATEGORIES[plan.category][0] }),
      ...(LEVELS[plan.scopeLevel] && { scopeLevel: LEVELS[plan.scopeLevel] }),
    }));
    toast.success(tr("Skills added"));
  };
  const applyTeam = () => {
    const supervisor = plan.supervisorRecommended;
    const pct = supervisor || f.supervisorEnabled ? Number(f.feePercent || 10) : 0;
    // Leave room for the supervisor's percentage when splitting the budget
    const forRoles = totalBudget ? totalBudget * (1 - pct / 100) : 0;
    setF((s) => ({
      ...s,
      isTeam: true,
      supervisorEnabled: s.supervisorEnabled || supervisor,
      roles: plan.roles.map((r) => ({
        ...emptyRole(),
        title: r.title,
        skills: r.skills.join(", "),
        budget: forRoles ? Math.floor((forRoles * r.budgetShare) / 100 / 100) * 100 : "",
      })),
    }));
    applySkills();
  };

  const updateRole = (key, field, value) => setF((s) => ({ ...s, roles: s.roles.map((r) => (r.key === key ? { ...r, [field]: value } : r)) }));

  const submit = async (e) => {
    e.preventDefault();
    if (f.skills.length < 1) return toast.error(tr("Add at least one skill so the right freelancers find your project."));
    if (f.budgetType === "fixed" && !(Number(f.fixedPrice) > 0)) return toast.error(tr("Enter the fixed price."));
    if (f.budgetType === "hourly" && !(Number(f.hourlyRateFrom) > 0 && Number(f.hourlyRateTo) >= Number(f.hourlyRateFrom))) {
      return toast.error(tr("Enter a valid hourly rate range."));
    }
    if ((f.isTeam || f.supervisorEnabled) && !totalBudget) return toast.error(tr("Set a total budget to build a team or add a supervisor."));
    if (overBudget) return toast.error(tr("The roles and the supervisor fee exceed your budget."));

    const form = new FormData();
    const fields = {
      title: f.title,
      description: f.description,
      category: f.category,
      subCategory: f.subCategory,
      budgetType: f.budgetType,
      scopeDuration: f.scopeDuration,
      scopeLevel: f.scopeLevel,
      scopeHiring: f.scopeHiring,
      location: f.location,
      startDate: f.startDate,
      deadline: f.deadline,
      isTeam: f.isTeam,
      budget: totalBudget || "",
      ...(f.budgetType === "fixed" ? { fixedPrice: f.fixedPrice } : { hourlyRateFrom: f.hourlyRateFrom, hourlyRateTo: f.hourlyRateTo }),
    };
    Object.entries(fields).forEach(([k, v]) => form.append(k, v ?? ""));
    form.append("skills", JSON.stringify(f.skills));
    form.append(
      "roles",
      JSON.stringify(
        f.isTeam
          ? f.roles.map((r) => ({
              ...(r._id && { _id: r._id }),
              title: r.title,
              skills: r.skills,
              budget: Number(r.budget) || 0,
              // Saved roles by id; new ones by their position in this list
              dependsOn: (r.dependsOn || [])
                .map((k) => f.roles.findIndex((x) => x.key === k))
                .filter((j) => j >= 0)
                .map((j) => f.roles[j]._id || String(j)),
            }))
          : []
      )
    );
    if (!f.supervisorHired) form.append("supervisor", JSON.stringify({ enabled: f.supervisorEnabled, feePercent: Number(f.feePercent), requireVerified: f.requireVerified }));
    if (editing && keep) form.append("keepAttachments", JSON.stringify(keep));
    files.forEach((file) => form.append("files", file));

    setBusy(true);
    try {
      const { data } = editing ? await newRequest.put(`/projects/${id}`, form) : await newRequest.post("/projects", form);
      unsent.sent();
      qc.invalidateQueries({ queryKey: ["project", data._id] });
      qc.invalidateQueries({ queryKey: ["my-projects"] });
      toast.success(editing ? tr("Project updated") : tr("Project posted! Matching freelancers have been notified."));
      navigate(`/manageprojects/${data._id}`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (editing && existing.isLoading) return <Spinner full />;
  if (editing && existing.error) return <PageError error={existing.error} onRetry={existing.refetch} />;

  return (
    <Container className="py-10 project-studio">
      <BackLink to="/manageprojects">{tr("My projects")}</BackLink>
      <PageHeader
        title={editing ? tr("Edit project") : tr("Post a project")}
        subtitle={tr("Describe what you need and set your budget. We present it to the freelancers who have the right skills.")}
      />
      <DraftNotice draft={unsent} />
      <form onSubmit={submit} className="brief-flow">
        <aside className="studio-rail">
          <h2>{tr("Project outline")}</h2>
          <nav aria-label={tr("Project stages")}>
            {STAGES.map((label, index) => (
              <a key={label} href={"#brief-" + index} aria-current={index === stage ? "step" : undefined}>
                <b>{String(index + 1).padStart(2, "0")}</b><span>{tr(label)}</span>
              </a>
            ))}
          </nav>
          <div className="studio-total">
            <span>{tr("Draft budget")}</span>
            <strong>{totalBudget > 0 ? formatDZD(totalBudget) : tr("No budget set")}</strong>
            <span>{f.deadline ? formatDate(f.deadline) : tr("No deadline set")}</span>
            {f.isTeam && <span>{tr("Team of {{count}}", { count: f.roles.length })}</span>}
          </div>
        </aside>
        <div className="studio-editor">
        <Card id="brief-0" className="mb-6">
          <h2 className="text-lg font-semibold mb-4">{tr("Your brief")}</h2>
          <Field label={tr("Project title")}>
            <input className="form-input" required minLength={5} maxLength={200} value={f.title} onChange={set("title")} placeholder={tr("e.g. Online store for my tailoring shop")} />
          </Field>
          <Field label={tr("Description")} hint={tr("What should be delivered, by when, and what you will provide.")}>
            <textarea dir="auto" className="form-input min-h-[160px]" required minLength={30} value={f.description} onChange={set("description")} />
          </Field>
          <button type="button" className="btn-primary studio-analyse" aria-busy={planning} onClick={() => askAi(false)} disabled={planning}>
            {planning && !plan ? tr("Analysing your project…") : tr("Analyse my project")}
          </button>
          <p className="text-xs text-gray-500 mt-2">{tr("Write in English, French, Arabic or Darija. We suggest skills, a team and the questions freelancers will ask.")}</p>
        </Card>

        {analysed && plan && (analysed.title !== f.title || analysed.description !== f.description || analysed.totalBudget !== totalBudget) && (
          <p role="status" className="studio-stale">{tr("Your brief has changed. Update the analysis to refresh these suggestions.")}</p>
        )}
        {plan && (
          <AiPanel
            plan={plan}
            answers={answers}
            setAnswer={(qid, value) => setAnswers((a) => ({ ...a, [qid]: value }))}
            busy={planning}
            onRefine={() => askAi(true)}
            onAddToDescription={addAnswersToDescription}
            onApplySkills={applySkills}
            onApplyTeam={applyTeam}
            onApplyFacts={applyFacts}
            onClose={() => setPlan(null)}
          />
        )}

        <Card id="brief-1" className="mb-6">
          <h2 className="text-lg font-semibold mb-4">{tr("Skills and schedule")}</h2>
          <div className="grid md:grid-cols-2 gap-x-4">
            <Field label={tr("Category")}>
              <select
                className="form-input"
                value={f.category}
                onChange={(e) => setF((s) => ({ ...s, category: e.target.value, subCategory: CATEGORIES[e.target.value][0] }))}
              >
                {Object.keys(CATEGORIES).map((c) => (
                  <option key={c} value={c}>{tr(c)}</option>
                ))}
              </select>
            </Field>
            <Field label={tr("Specialty")}>
              <select className="form-input" value={f.subCategory} onChange={set("subCategory")}>
                {(CATEGORIES[f.category] || []).map((c) => (
                  <option key={c} value={c}>{tr(c)}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label={tr("Skills needed")}>
            <SkillInput value={f.skills} onChange={set("skills")} />
          </Field>
          <div className="grid md:grid-cols-3 gap-x-4">
            <Field label={tr("Duration")}>
              <select className="form-input" value={f.scopeDuration} onChange={set("scopeDuration")}>
                {DURATIONS.map((d) => (
                  <option key={d} value={d}>{tr(d)}</option>
                ))}
              </select>
            </Field>
            <Field label={tr("Start date (optional)")}>
              <input className="form-input" type="date" name="startDate" value={f.startDate} onChange={set("startDate")} />
            </Field>
            <Field label={tr("Deadline (optional)")} hint={tr("Team options must finish by this day.")}>
              <input className="form-input" type="date" name="deadline" value={f.deadline} min={f.startDate || undefined} onChange={set("deadline")} />
            </Field>
            <Field label={tr("Experience level")}>
              <select className="form-input" value={f.scopeLevel} onChange={set("scopeLevel")}>
                {Object.values(LEVELS).map((d) => (
                  <option key={d} value={d}>{tr(d)}</option>
                ))}
              </select>
            </Field>
            <Field label={tr("Location")} hint={tr("Freelancers nearby are favoured when matching.")}>
              <select className="form-input" value={f.location} onChange={set("location")}>
                <option value="">{tr("Anywhere (remote)")}</option>
                {WILAYAS.map((w) => (
                  <option key={w} value={w}>{tr(w)}</option>
                ))}
              </select>
            </Field>
          </div>
        </Card>

        <Card id="brief-2" className="mb-6">
          <h2 className="text-lg font-semibold mb-4">{tr("Budget")}</h2>
          <div className="flex gap-3 mb-4">
            {[
              ["fixed", N_("Fixed price")],
              ["hourly", N_("Hourly rate")],
            ].map(([v, label]) => (
              <label key={v} className={`flex-1 border rounded-xl p-3 cursor-pointer ${f.budgetType === v ? "border-fs-brand bg-green-50" : ""}`}>
                <input type="radio" name="budgetType" className="me-2 accent-fs-brand" checked={f.budgetType === v} onChange={() => setF((s) => ({ ...s, budgetType: v }))} />
                {tr(label)}
              </label>
            ))}
          </div>
          {f.budgetType === "fixed" ? (
            <Field label={tr("Fixed price (DZD)")}>
              <input type="number" min="0" step="100" className="form-input" value={f.fixedPrice} onChange={set("fixedPrice")} />
            </Field>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <Field label={tr("From (DZD / hour)")}>
                <input type="number" min="0" className="form-input" value={f.hourlyRateFrom} onChange={set("hourlyRateFrom")} />
              </Field>
              <Field label={tr("To (DZD / hour)")}>
                <input type="number" min="0" className="form-input" value={f.hourlyRateTo} onChange={set("hourlyRateTo")} />
              </Field>
            </div>
          )}
          <Field
            label={tr("Total budget (DZD)")}
            hint={f.budgetType === "fixed" ? tr("Leave empty to use the fixed price. Hires can never exceed this amount.") : tr("Hires can never exceed this amount. Required for teams and supervisors.")}
          >
            <input type="number" min="0" step="100" className="form-input" value={f.budget} onChange={set("budget")} placeholder={f.budgetType === "fixed" && f.fixedPrice ? String(f.fixedPrice) : ""} />
          </Field>
        </Card>

        <Card id="brief-3" className="mb-6">
          <h2 className="text-lg font-semibold mb-4">{tr("Team and supervision")}</h2>
          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" className="mt-1 accent-fs-brand" checked={f.isTeam} onChange={set("isTeam")} disabled={f.roles.some((r) => r.filled)} />
            <span>
              <span className="font-semibold block">{tr("Build a team of freelancers")}</span>
              <span className="text-sm text-gray-500">{tr("Split a large project into roles with their share of your budget. You hire one freelancer per role and the team works together in a group chat.")}</span>
            </span>
          </label>
          {f.isTeam && (
            <div className="mt-5 space-y-3">
              {f.roles.map((r, i) => (
                <div key={r.key} className="grid md:grid-cols-[1fr_1.3fr_150px_auto] gap-2 items-start border rounded-xl p-3">
                  <input className="form-input" aria-label={tr("Role {{n}}", { n: i + 1 })} placeholder={tr("Role {{n}}, e.g. Web developer", { n: i + 1 })} value={r.title} disabled={r.filled} onChange={(e) => updateRole(r.key, "title", e.target.value)} required />
                  <input className="form-input" aria-label={tr("Skills, comma separated")} placeholder={tr("Skills, comma separated")} value={r.skills} disabled={r.filled} onChange={(e) => updateRole(r.key, "skills", e.target.value)} />
                  <input className="form-input" type="number" min="0" step="100" aria-label={tr("Budget DZD")} placeholder={tr("Budget DZD")} value={r.budget} disabled={r.filled} onChange={(e) => updateRole(r.key, "budget", e.target.value)} required />
                  {r.filled ? (
                    <span className="text-xs text-green-700 self-center px-2">{r.agent ? tr("Held by an AI agent") : tr("Filled")}</span>
                  ) : (
                    <button type="button" className="text-gray-400 hover:text-red-500 self-center px-2 text-xl" aria-label={tr("Remove role")} disabled={f.roles.length <= 2} onClick={() => setF((s) => ({ ...s, roles: s.roles.filter((x) => x.key !== r.key).map((x) => ({ ...x, dependsOn: (x.dependsOn || []).filter((k) => k !== r.key) })) }))}>
                      ×
                    </button>
                  )}
                  {f.roles.length > 1 && (
                    <div className="md:col-span-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600" data-testid={`role-deps-${i}`}>
                      <span>{tr("Starts after:")}</span>
                      {f.roles
                        .filter((x) => x.key !== r.key)
                        .map((x) => (
                          <label key={x.key} className="flex items-center gap-1.5 min-h-7 cursor-pointer">
                            <input
                              type="checkbox"
                              className="w-6 h-6 accent-fs-brand"
                              checked={(r.dependsOn || []).includes(x.key)}
                              onChange={(e) =>
                                updateRole(r.key, "dependsOn", e.target.checked ? [...(r.dependsOn || []), x.key] : (r.dependsOn || []).filter((k) => k !== x.key))
                              }
                            />
                            {x.title || tr("Role {{n}}", { n: f.roles.indexOf(x) + 1 })}
                          </label>
                        ))}
                    </div>
                  )}
                </div>
              ))}
              {f.roles.length < 12 && (
                <button type="button" className="text-sm text-fs-ink font-medium" onClick={() => setF((s) => ({ ...s, roles: [...s.roles, emptyRole()] }))}>
                  {tr("+ Add a role")}
                </button>
              )}
            </div>
          )}

          <hr className="my-5" />
          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" className="mt-1 accent-fs-brand" checked={f.supervisorEnabled} onChange={set("supervisorEnabled")} disabled={f.supervisorHired} />
            <span>
              <span className="font-semibold block">{tr("Hire a supervisor (third party)")}</span>
              <span className="text-sm text-gray-500">{tr("An experienced professional reviews the proposals, recommends the best freelancers and coordinates the work for a percentage of your budget. You keep the final decision.")}</span>
            </span>
          </label>
          {f.supervisorEnabled && (
            <div className="mt-4 flex items-center gap-3">
              <input type="number" aria-label={tr("% of the budget")} min="1" max="30" className="form-input !w-24" value={f.feePercent} disabled={f.supervisorHired} onChange={set("feePercent")} />
              <span className="text-sm text-gray-600">{fee ? tr("% of the budget = {{amount}}", { amount: formatDZD(fee) }) : tr("% of the budget")}</span>
            </div>
          )}
          {f.supervisorEnabled && (
            <label className="mt-3 flex items-start gap-3 cursor-pointer text-sm">
              <input type="checkbox" className="mt-1 accent-fs-brand" checked={f.requireVerified} onChange={set("requireVerified")} disabled={f.supervisorHired} />
              <span>
                <span className="font-medium block">{tr("Only supervisors with a verified qualification")}</span>
                <span className="text-gray-500">{tr("Our team checked one of their certificates or diplomas. Others can't apply or be invited.")}</span>
              </span>
            </label>
          )}

          {(f.isTeam || f.supervisorEnabled) && totalBudget > 0 && (
            <div className="mt-5">
              <div className="flex justify-between text-sm mb-1">
                <span>
                  {tr("Planned: {{planned}} of {{total}}", { planned: formatDZD(allocated + fee), total: formatDZD(totalBudget) })}
                </span>
                <span className={overBudget ? "text-red-600 font-medium" : "text-gray-500"}>
                  {overBudget ? tr("Over budget by {{amount}}", { amount: formatDZD(allocated + fee - totalBudget) }) : tr("{{amount}} unallocated", { amount: formatDZD(totalBudget - allocated - fee) })}
                </span>
              </div>
              <div className="studio-meter studio-split" aria-hidden="true">
                {f.isTeam && f.roles.map(r => <i key={r.key} style={{ inlineSize: Math.max(0, Number(r.budget) / Math.max(totalBudget, allocated + fee)) * 100 + "%" }} />)}
                {fee > 0 && <i className="studio-fee" style={{ inlineSize: fee / Math.max(totalBudget, allocated + fee) * 100 + "%" }} />}
              </div>
              <dl className="studio-ledger" aria-label={tr("Budget split")}>
                {f.isTeam && f.roles.map((r, i) => (
                  <div key={r.key}><dt><bdi>{r.title || tr("Role {{n}}", { n: i + 1 })}</bdi></dt><dd>{formatDZD(r.budget)}</dd></div>
                ))}
                {fee > 0 && <div className="studio-fee"><dt>{tr("Supervisor")}</dt><dd>{formatDZD(fee)}</dd></div>}
              </dl>
            </div>
          )}
        </Card>

        <Card id="brief-4" className="mb-6">
          <h2 className="text-lg font-semibold mb-4">{tr("Review before publishing")}</h2>
          <div className="brief-summary">
            <strong dir="auto">{f.title}</strong>
            <span>{tr("Planned spending")} · {totalBudget ? formatDZD(totalBudget) : tr("No budget set")}</span>
            <span>{f.deadline ? formatDate(f.deadline) : tr("No deadline set")}</span>
            {f.skills.length > 0 && <span>{tr("Skills needed")} · <bdi>{f.skills.join(" · ")}</bdi></span>}
            {f.isTeam && f.roles.map(role => (
              <div key={role.key}>
                <strong><bdi>{role.title}</bdi> · {formatDZD(role.budget)}</strong>
                {!!role.dependsOn?.length && <p>{tr("Starts after:")} <bdi>{role.dependsOn.map(k => f.roles.find(r => r.key === k)?.title).filter(Boolean).join(" · ")}</bdi></p>}
              </div>
            ))}
            {f.supervisorEnabled && <span>{tr("Supervisor")} · {formatDZD(fee)}</span>}
          </div>
          <p className="my-4 text-sm">{tr("Suggestions only. You choose what to apply. Publishing does not hire anyone or release funds.")}</p>
          <Field label={tr("Attachments (optional)")} hint={tr("Briefs, examples, plans… up to 10 files. Only signed-in freelancers can open them while the project is open, then only your team.")}>
            <input type="file" multiple onChange={(e) => setFiles([...e.target.files])} className="text-sm" />
          </Field>
          {editing && existing.data?.attachments?.length > 0 && (
            <ul className="text-sm space-y-1">
              {existing.data.attachments.map((a) => (
                <li key={a._id} className="flex items-center gap-2">
                  <input type="checkbox" aria-label={a.fileName} className="w-6 h-6 accent-fs-brand" checked={keep?.includes(a._id)} onChange={(e) => setKeep((k) => (e.target.checked ? [...k, a._id] : k.filter((x) => x !== a._id)))} />
                  <a href={a.url} target="_blank" rel="noreferrer" className="underline">
                    {a.fileName}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="flex justify-end gap-3">
          <button type="button" className="btn-outline" onClick={() => navigate(-1)}>
            {tr("Cancel")}
          </button>
          <button className="btn-primary" disabled={busy || overBudget}>
            {busy ? tr("Saving…") : editing ? tr("Save changes") : tr("Post project")}
          </button>
        </div>
        </div>
      </form>
    </Container>
  );
};

export default ProjectForm;
