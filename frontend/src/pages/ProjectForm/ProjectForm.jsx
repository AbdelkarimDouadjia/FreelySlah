import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { CATEGORIES, WILAYAS } from "../../constants/catalog";
import { formatDZD } from "../../utils/format";
import { Card, Container, Field, PageHeader, Spinner, ErrorState, BackLink } from "../../components/ui";

const LEVELS = { entry: "Entry level", intermediate: "Intermediate level", expert: "Expert level" };
const DURATIONS = ["Less than 1 month", "1 to 3 months", "3 to 6 months", "More than 6 months"];
const HIRING = ["Not planning to hire full time", "Planning to hire full time"];
const emptyRole = () => ({ key: Math.random().toString(36).slice(2), title: "", skills: "", budget: "" });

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
        <span key={s} className="flex items-center gap-1 bg-green-50 text-[#1F4B3F] border border-green-200 rounded-full px-3 py-0.5 text-sm">
          {s}
          <button type="button" aria-label={`Remove ${s}`} className="text-gray-500 hover:text-red-500" onClick={() => onChange(value.filter((x) => x !== s))}>
            ×
          </button>
        </span>
      ))}
      <input
        className="flex-1 min-w-[160px] outline-none bg-transparent text-sm"
        value={text}
        placeholder={value.length ? "" : placeholder}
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

const CHECK_LABELS = { need: "Kind of professional", deliverables: "What will be delivered", budget: "Budget", deadline: "Deadline", location: "Wilaya (work on site)" };
const LANGUAGE_LABELS = { en: "English", fr: "French", ar: "Arabic", darija: "Darija" };

/**
 * Requirements analysis (AI when configured, otherwise built-in rules): needs, team and budget split,
 * clarification questions in the client's language, risks. Answers are sent back to refine it.
 */
const AiPanel = ({ plan, answers, setAnswer, busy, onRefine, onAddToDescription, onApplySkills, onApplyTeam, onApplyFacts, onClose }) => {
  const answered = plan.questions.filter((q) => answers[q.id]?.trim());
  const facts = [
    plan.constraints.budget && `budget ${formatDZD(plan.constraints.budget)}`,
    plan.constraints.location && `wilaya ${plan.constraints.location}`,
  ].filter(Boolean);
  return (
    <Card className="border-[#5BBB7B] bg-green-50/40 mb-6" data-testid="ai-panel">
      <div className="flex items-start justify-between gap-4 mb-3">
        <div>
          <h3 className="font-semibold text-[#222]">✨ Analysis of your project</h3>
          <p className="text-xs text-gray-500">
            {plan.source === "ai" ? "Written by AI from your brief" : "From the words in your brief (built-in rules, no AI)"} · read as{" "}
            {LANGUAGE_LABELS[plan.language] || plan.language}. You decide what to use.
          </p>
        </div>
        <button type="button" className="text-gray-400 hover:text-gray-700 text-xl" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>

      {plan.summary && (
        <p className="text-sm mb-3" dir="auto">
          {plan.summary}
        </p>
      )}

      <ul className="flex flex-wrap gap-2 mb-4 text-xs" aria-label="Brief checklist">
        {plan.checklist.map((c) => (
          <li key={c.id} className={`px-2 py-0.5 rounded-full ${c.ok ? "bg-green-100 text-green-800" : "bg-yellow-100 text-yellow-800"}`}>
            {c.ok ? "✓" : "?"} {CHECK_LABELS[c.id] || c.id}
          </li>
        ))}
      </ul>

      {plan.questions.length > 0 && (
        <div className="mb-5" data-testid="ai-questions">
          <p className="text-sm font-medium mb-2">A few questions to complete your brief</p>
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
                        className={`px-3 py-1 rounded-full border text-xs ${answers[q.id] === o ? "border-[#5BBB7B] bg-green-50" : "bg-white"}`}
                      >
                        {o}
                      </button>
                    ))}
                  </div>
                )}
                <input
                  className="form-input mt-2 !py-1.5 text-sm"
                  dir="auto"
                  name={`answer-${q.id}`}
                  placeholder="Your answer"
                  value={answers[q.id] || ""}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                />
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-2 mt-3">
            <button type="button" className="btn-primary !py-1.5 !text-sm" disabled={busy || !answered.length} onClick={onRefine}>
              {busy ? "Updating…" : "Update the analysis"}
            </button>
            <button type="button" className="btn-outline !py-1.5 !text-sm" disabled={!answered.length} onClick={() => onAddToDescription(answered)}>
              Add my answers to the description
            </button>
          </div>
        </div>
      )}

      {facts.length > 0 && (
        <p className="text-sm mb-4">
          Found in your brief: {facts.join(", ")}.{" "}
          <button type="button" className="underline text-[#0E9F6E]" onClick={onApplyFacts}>
            Fill these in
          </button>
        </p>
      )}

      {plan.skills.length > 0 && (
        <div className="mb-4">
          <p className="text-sm font-medium mb-2">Skills to look for</p>
          <div className="flex flex-wrap gap-2 mb-2">
            {plan.skills.map((s) => (
              <span key={s} className="bg-white border rounded-full px-3 py-0.5 text-sm">
                {s}
              </span>
            ))}
          </div>
          <button type="button" className="btn-outline !py-1.5 !text-sm" onClick={onApplySkills}>
            Use these skills{plan.category ? ` and “${plan.category}”` : ""}
          </button>
        </div>
      )}
      {plan.roles.length > 1 && (
        <div className="mb-4">
          <p className="text-sm font-medium mb-1">
            {plan.teamRecommended ? "This project needs several specialists. Suggested team:" : "Possible team:"}
          </p>
          <ul className="text-sm space-y-1 mb-2">
            {plan.roles.map((r) => (
              <li key={r.title} dir="auto">
                <span className="font-medium">{r.title}</span> – {r.skills.join(", ")} · {r.budgetShare}% of the budget
                {r.budget ? ` (${formatDZD(r.budget)})` : ""}
              </li>
            ))}
          </ul>
          {plan.supervisorRecommended && <p className="text-sm text-gray-600 mb-2">A supervisor is recommended to coordinate this team.</p>}
          <button type="button" className="btn-outline !py-1.5 !text-sm" onClick={onApplyTeam}>
            Build this team
          </button>
        </div>
      )}
      {plan.risks?.length > 0 && (
        <div>
          <p className="text-sm font-medium mb-1">Watch out for</p>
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

const ProjectForm = () => {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const qc = useQueryClient();

  const existing = useQuery({
    queryKey: ["project", id],
    queryFn: () => newRequest.get(`/projects/single/${id}`).then((r) => r.data),
    enabled: editing,
  });

  const [f, setF] = useState({
    title: "",
    description: "",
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
    isTeam: false,
    roles: [emptyRole(), emptyRole()],
    supervisorEnabled: false,
    feePercent: 10,
  });
  const [files, setFiles] = useState([]);
  const [keep, setKeep] = useState(null);
  const [plan, setPlan] = useState(null);
  const [answers, setAnswers] = useState({});
  const [planning, setPlanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e?.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e }));

  useEffect(() => {
    const p = existing.data;
    if (!p) return;
    setF({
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
      isTeam: Boolean(p.isTeam),
      roles: p.roles?.length
        ? p.roles.map((r) => ({ key: r._id, _id: r._id, title: r.title, skills: (r.skills || []).join(", "), budget: r.budget, filled: Boolean(r.freelancerId) }))
        : [emptyRole(), emptyRole()],
      supervisorEnabled: Boolean(p.supervisor?.enabled),
      feePercent: p.supervisor?.feePercent || 10,
      supervisorHired: Boolean(p.supervisor?.userId),
    });
    setKeep((p.attachments || []).map((a) => a._id));
  }, [existing.data]);

  // A fixed price is the budget unless the client sets a different total
  const totalBudget = Number(f.budget) || (f.budgetType === "fixed" ? Number(f.fixedPrice) || 0 : 0);
  const fee = f.supervisorEnabled && totalBudget ? Math.round((totalBudget * Number(f.feePercent || 0)) / 100) : 0;
  const allocated = useMemo(() => (f.isTeam ? f.roles.reduce((s, r) => s + (Number(r.budget) || 0), 0) : 0), [f.isTeam, f.roles]);
  const overBudget = f.isTeam && totalBudget > 0 && allocated + fee > totalBudget;

  const askAi = async (withAnswers = false) => {
    if (f.title.trim().length < 3) return toast.info("Write a project title first.");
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
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setPlanning(false);
    }
  };
  const addAnswersToDescription = (questions) => {
    const lines = questions.map((q) => `${q.question}\n→ ${answers[q.id].trim()}`);
    setF((s) => ({ ...s, description: `${s.description.trim()}\n\n${lines.join("\n")}` }));
    toast.success("Added to the description");
  };
  const applyFacts = () => {
    const c = plan.constraints;
    setF((s) => ({
      ...s,
      ...(c.location && { location: c.location }),
      ...(c.budget && !totalBudget && (s.budgetType === "fixed" ? { fixedPrice: c.budget } : { budget: c.budget })),
    }));
    toast.success("Filled in");
  };
  const applySkills = () => {
    setF((s) => ({
      ...s,
      skills: [...new Set([...s.skills, ...plan.skills])].slice(0, 15),
      ...(plan.category && { category: plan.category, subCategory: plan.subCategory || CATEGORIES[plan.category][0] }),
      ...(LEVELS[plan.scopeLevel] && { scopeLevel: LEVELS[plan.scopeLevel] }),
    }));
    toast.success("Skills added");
  };
  const applyTeam = () => {
    const supervisor = plan.supervisorRecommended;
    const pct = supervisor ? Number(f.feePercent || 10) : 0;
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
    if (f.skills.length < 1) return toast.error("Add at least one skill so the right freelancers find your project.");
    if (f.budgetType === "fixed" && !(Number(f.fixedPrice) > 0)) return toast.error("Enter the fixed price.");
    if (f.budgetType === "hourly" && !(Number(f.hourlyRateFrom) > 0 && Number(f.hourlyRateTo) >= Number(f.hourlyRateFrom))) {
      return toast.error("Enter a valid hourly rate range.");
    }
    if ((f.isTeam || f.supervisorEnabled) && !totalBudget) return toast.error("Set a total budget to build a team or add a supervisor.");
    if (overBudget) return toast.error("The roles and the supervisor fee exceed your budget.");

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
          ? f.roles.map((r) => ({ ...(r._id && { _id: r._id }), title: r.title, skills: r.skills, budget: Number(r.budget) || 0 }))
          : []
      )
    );
    if (!f.supervisorHired) form.append("supervisor", JSON.stringify({ enabled: f.supervisorEnabled, feePercent: Number(f.feePercent) }));
    if (editing && keep) form.append("keepAttachments", JSON.stringify(keep));
    files.forEach((file) => form.append("files", file));

    setBusy(true);
    try {
      const { data } = editing ? await newRequest.put(`/projects/${id}`, form) : await newRequest.post("/projects", form);
      qc.invalidateQueries({ queryKey: ["project", data._id] });
      qc.invalidateQueries({ queryKey: ["my-projects"] });
      toast.success(editing ? "Project updated" : "Project posted! Matching freelancers have been notified.");
      navigate(`/manageprojects/${data._id}`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (editing && existing.isLoading) return <Spinner full />;
  if (editing && existing.error) return <ErrorState error={existing.error} onRetry={existing.refetch} />;

  return (
    <Container className="py-10 max-w-4xl">
      <BackLink to="/manageprojects">My projects</BackLink>
      <PageHeader
        title={editing ? "Edit project" : "Post a project"}
        subtitle="Describe what you need and set your budget. We present it to the freelancers who have the right skills."
      />
      <form onSubmit={submit}>
        <Card className="mb-6">
          <Field label="Project title">
            <input className="form-input" required minLength={5} maxLength={200} value={f.title} onChange={set("title")} placeholder="e.g. Online store for my tailoring shop" />
          </Field>
          <Field label="Description" hint="What should be delivered, by when, and what you will provide.">
            <textarea className="form-input min-h-[160px]" required minLength={30} value={f.description} onChange={set("description")} />
          </Field>
          <button type="button" className="btn-outline" onClick={() => askAi(false)} disabled={planning}>
            {planning && !plan ? "Analysing your project…" : "✨ Analyse my project"}
          </button>
          <p className="text-xs text-gray-500 mt-2">Write in English, French, Arabic or Darija. We suggest skills, a team and the questions freelancers will ask.</p>
        </Card>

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

        <Card className="mb-6">
          <div className="grid md:grid-cols-2 gap-x-4">
            <Field label="Category">
              <select
                className="form-input"
                value={f.category}
                onChange={(e) => setF((s) => ({ ...s, category: e.target.value, subCategory: CATEGORIES[e.target.value][0] }))}
              >
                {Object.keys(CATEGORIES).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Specialty">
              <select className="form-input" value={f.subCategory} onChange={set("subCategory")}>
                {(CATEGORIES[f.category] || []).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Skills needed">
            <SkillInput value={f.skills} onChange={set("skills")} />
          </Field>
          <div className="grid md:grid-cols-3 gap-x-4">
            <Field label="Duration">
              <select className="form-input" value={f.scopeDuration} onChange={set("scopeDuration")}>
                {DURATIONS.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </Field>
            <Field label="Experience level">
              <select className="form-input" value={f.scopeLevel} onChange={set("scopeLevel")}>
                {Object.values(LEVELS).map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </Field>
            <Field label="Location" hint="Freelancers nearby are favoured when matching.">
              <select className="form-input" value={f.location} onChange={set("location")}>
                <option value="">Anywhere (remote)</option>
                {WILAYAS.map((w) => (
                  <option key={w}>{w}</option>
                ))}
              </select>
            </Field>
          </div>
        </Card>

        <Card className="mb-6">
          <h2 className="text-lg font-semibold mb-4">Budget</h2>
          <div className="flex gap-3 mb-4">
            {[
              ["fixed", "Fixed price"],
              ["hourly", "Hourly rate"],
            ].map(([v, label]) => (
              <label key={v} className={`flex-1 border rounded-xl p-3 cursor-pointer ${f.budgetType === v ? "border-[#5BBB7B] bg-green-50" : ""}`}>
                <input type="radio" name="budgetType" className="mr-2 accent-[#5BBB7B]" checked={f.budgetType === v} onChange={() => setF((s) => ({ ...s, budgetType: v }))} />
                {label}
              </label>
            ))}
          </div>
          {f.budgetType === "fixed" ? (
            <Field label="Fixed price (DZD)">
              <input type="number" min="0" step="100" className="form-input" value={f.fixedPrice} onChange={set("fixedPrice")} />
            </Field>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <Field label="From (DZD / hour)">
                <input type="number" min="0" className="form-input" value={f.hourlyRateFrom} onChange={set("hourlyRateFrom")} />
              </Field>
              <Field label="To (DZD / hour)">
                <input type="number" min="0" className="form-input" value={f.hourlyRateTo} onChange={set("hourlyRateTo")} />
              </Field>
            </div>
          )}
          <Field
            label="Total budget (DZD)"
            hint={f.budgetType === "fixed" ? "Leave empty to use the fixed price. Hires can never exceed this amount." : "Hires can never exceed this amount. Required for teams and supervisors."}
          >
            <input type="number" min="0" step="100" className="form-input" value={f.budget} onChange={set("budget")} placeholder={f.budgetType === "fixed" && f.fixedPrice ? String(f.fixedPrice) : ""} />
          </Field>
        </Card>

        <Card className="mb-6">
          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" className="mt-1 accent-[#5BBB7B]" checked={f.isTeam} onChange={set("isTeam")} disabled={f.roles.some((r) => r.filled)} />
            <span>
              <span className="font-semibold block">Build a team of freelancers</span>
              <span className="text-sm text-gray-500">Split a large project into roles with their share of your budget. You hire one freelancer per role and the team works together in a group chat.</span>
            </span>
          </label>
          {f.isTeam && (
            <div className="mt-5 space-y-3">
              {f.roles.map((r, i) => (
                <div key={r.key} className="grid md:grid-cols-[1fr_1.3fr_150px_auto] gap-2 items-start border rounded-xl p-3">
                  <input className="form-input" placeholder={`Role ${i + 1}, e.g. Web developer`} value={r.title} disabled={r.filled} onChange={(e) => updateRole(r.key, "title", e.target.value)} required />
                  <input className="form-input" placeholder="Skills, comma separated" value={r.skills} disabled={r.filled} onChange={(e) => updateRole(r.key, "skills", e.target.value)} />
                  <input className="form-input" type="number" min="0" step="100" placeholder="Budget DZD" value={r.budget} disabled={r.filled} onChange={(e) => updateRole(r.key, "budget", e.target.value)} required />
                  {r.filled ? (
                    <span className="text-xs text-green-700 self-center px-2">Filled</span>
                  ) : (
                    <button type="button" className="text-gray-400 hover:text-red-500 self-center px-2 text-xl" aria-label="Remove role" disabled={f.roles.length <= 2} onClick={() => setF((s) => ({ ...s, roles: s.roles.filter((x) => x.key !== r.key) }))}>
                      ×
                    </button>
                  )}
                </div>
              ))}
              {f.roles.length < 12 && (
                <button type="button" className="text-sm text-[#1F4B3F] font-medium" onClick={() => setF((s) => ({ ...s, roles: [...s.roles, emptyRole()] }))}>
                  + Add a role
                </button>
              )}
            </div>
          )}

          <hr className="my-5" />
          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" className="mt-1 accent-[#5BBB7B]" checked={f.supervisorEnabled} onChange={set("supervisorEnabled")} disabled={f.supervisorHired} />
            <span>
              <span className="font-semibold block">Hire a supervisor (third party)</span>
              <span className="text-sm text-gray-500">An experienced professional reviews the proposals, recommends the best freelancers and coordinates the work for a percentage of your budget. You keep the final decision.</span>
            </span>
          </label>
          {f.supervisorEnabled && (
            <div className="mt-4 flex items-center gap-3">
              <input type="number" min="1" max="30" className="form-input !w-24" value={f.feePercent} disabled={f.supervisorHired} onChange={set("feePercent")} />
              <span className="text-sm text-gray-600">% of the budget{fee ? ` = ${formatDZD(fee)}` : ""}</span>
            </div>
          )}

          {(f.isTeam || f.supervisorEnabled) && totalBudget > 0 && (
            <div className="mt-5">
              <div className="flex justify-between text-sm mb-1">
                <span>
                  Planned: {formatDZD(allocated + fee)} of {formatDZD(totalBudget)}
                </span>
                <span className={overBudget ? "text-red-600 font-medium" : "text-gray-500"}>
                  {overBudget ? `Over budget by ${formatDZD(allocated + fee - totalBudget)}` : `${formatDZD(totalBudget - allocated - fee)} unallocated`}
                </span>
              </div>
              <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                <div className={`h-full ${overBudget ? "bg-red-500" : "bg-[#5BBB7B]"}`} style={{ width: `${Math.min(100, ((allocated + fee) / totalBudget) * 100)}%` }} />
              </div>
            </div>
          )}
        </Card>

        <Card className="mb-6">
          <Field label="Attachments (optional)" hint="Briefs, examples, plans… up to 10 files.">
            <input type="file" multiple onChange={(e) => setFiles([...e.target.files])} className="text-sm" />
          </Field>
          {editing && existing.data?.attachments?.length > 0 && (
            <ul className="text-sm space-y-1">
              {existing.data.attachments.map((a) => (
                <li key={a._id} className="flex items-center gap-2">
                  <input type="checkbox" className="accent-[#5BBB7B]" checked={keep?.includes(a._id)} onChange={(e) => setKeep((k) => (e.target.checked ? [...k, a._id] : k.filter((x) => x !== a._id)))} />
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
            Cancel
          </button>
          <button className="btn-primary" disabled={busy || overBudget}>
            {busy ? "Saving…" : editing ? "Save changes" : "Post project"}
          </button>
        </div>
      </form>
    </Container>
  );
};

export default ProjectForm;
