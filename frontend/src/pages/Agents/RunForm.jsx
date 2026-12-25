// Prepares a run: the person types, pastes or picks a file (read here, in the browser), or lets the
// agent read one of their projects. What they were filling in is kept until it is sent.
import PropTypes from "prop-types";
import { useContext, useId, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { FiUpload } from "react-icons/fi";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { AuthContext } from "../../context/AuthContext";
import DraftNotice from "../../components/DraftNotice";
import useDraft from "../../hooks/useDraft";
import useList from "../../hooks/useList";
import { formatCount } from "../../utils/format";
import { FILE_TYPES, readFileText } from "../../utils/readFile";
import { N_, t } from "../../i18n";

const UNREADABLE = N_("This file can't be opened. Save it again, or paste its text.");

const LongField = ({ input, value, onChange }) => {
  const id = useId();
  const [from, setFrom] = useState(null); // the file the text came from
  const [reading, setReading] = useState(false);
  const over = value.length > input.max;

  const read = async (file) => {
    if (!file) return;
    setReading(true);
    try {
      const { text, sheets, sheet } = await readFileText(file);
      onChange(text);
      setFrom({ name: file.name, note: sheets > 1 ? t("This workbook has {{count}} sheets. Only the first one was read: {{sheet}}.", { count: sheets, sheet }) : "" });
    } catch (err) {
      toast.error(t(err.shown ? err.message : UNREADABLE));
    } finally {
      setReading(false);
    }
  };
  const drop = input.accept
    ? {
        onDragOver: (e) => e.preventDefault(),
        // without this the browser would leave the page to show the file
        onDrop: (e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          read(e.dataTransfer.files[0]);
        },
      }
    : {};

  return (
    <div className="ag-field" {...drop}>
      <label htmlFor={id}>{t(input.label)}{!input.required && <small> · {t("optional")}</small>}</label>
      {input.accept && (
        <label className="ag-file">
          <input type="file" className="sr-only" accept={FILE_TYPES[input.accept]} disabled={reading} onChange={(e) => { read(e.target.files[0]); e.target.value = ""; }} />
          <FiUpload aria-hidden="true" /> {reading ? t("Reading the file…") : t("Choose a file")}
        </label>
      )}
      <textarea id={id} rows={input.accept ? 8 : 6} required={input.required} value={value} aria-describedby={`${id}-note`} aria-invalid={over || undefined} onChange={(e) => onChange(e.target.value)} />
      <small id={`${id}-note`} role="status">
        {over
          ? t("Too long: {{count}} characters, and the limit is {{max}}. Shorten it to continue.", { count: formatCount(value.length), max: formatCount(input.max) })
          : from && value
            ? <>{t("Read on your device from {{name}}. Check it below, and remove what the agent does not need.", { name: from.name })} {from.note}</>
            : null}
      </small>
    </div>
  );
};
LongField.propTypes = { input: PropTypes.object.isRequired, value: PropTypes.string.isRequired, onChange: PropTypes.func.isRequired };

export default function RunForm({ agent, forRole = null }) {
  const { currentUser } = useContext(AuthContext);
  const navigate = useNavigate();
  const { state } = useLocation(); // { input, from }: carried over from another run
  const projects = useList("my-projects", "/projects", { userId: currentUser._id, limit: 100 });
  const [values, setValues, unsent] = useDraft(`agent:${agent.code}:${state?.from || forRole?.roleId || "new"}`, () => state?.input || {});
  const [projectId, setProjectId] = useState("");
  const [busy, setBusy] = useState(false);
  // one key per prepared form: a double click or a retried request can't create two runs
  const idempotencyKey = useMemo(() => `${agent.code}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`, [agent.code]);
  const set = (name) => (v) => setValues((all) => ({ ...all, [name]: v }));
  const fromProject = agent.acceptsProject && projectId;
  const tooLong = !fromProject && agent.inputs.some((i) => i.type === "longtext" && String(values[i.name] ?? "").length > i.max);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const input = fromProject ? {} : Object.fromEntries(Object.entries(values).filter(([, v]) => String(v).trim() !== ""));
      const r = await newRequest.post(`/agents/${agent.code}/runs`, { input, idempotencyKey,
        ...(projectId && { projectId }),
        ...(forRole && { forRole: { projectId: forRole.projectId, roleId: forRole.roleId } }),
      });
      unsent.sent();
      navigate(`/agents/runs/${r.data._id}`);
    } catch (err) {
      toast.error(getErrorMessage(err));
      setBusy(false);
    }
  };

  if (forRole?.done) {
    return (
      <div className="ag-form">
        <h2>{t("This role is done")}</h2>
        <p>{t("You accepted a result for “{{role}}”. To work on it again, give the role back to people from your project.", { role: forRole.role })}</p>
        <Link className="btn-ink" to={forRole.runId ? `/agents/runs/${forRole.runId}` : `/manageprojects/${forRole.projectId}`}>{forRole.runId ? t("See the result") : t("Open the project")}</Link>
      </div>
    );
  }
  return (
    <form className="ag-form" onSubmit={submit}>
      <h2>{t("Prepare a run")}</h2>
      {forRole && (
        <p className="ag-role" data-testid="run-for-role">
          {t("For the role “{{role}}” in “{{project}}”. When you accept the result, the role is done and your team can read it.", { role: forRole.role, project: forRole.project })}
        </p>
      )}
      <DraftNotice draft={unsent} />
      {agent.acceptsProject && (projects.items || []).length > 0 && (
        <label className="ag-field">
          <span>{t("Read one of your projects")}</span>
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">{t("No, I'll add the text myself")}</option>
            {projects.items.map((p) => <option key={p._id} value={p._id}>{p.title}</option>)}
          </select>
        </label>
      )}
      {!fromProject &&
        agent.inputs.map((i) =>
          i.type === "longtext" ? (
            <LongField key={i.name} input={i} value={String(values[i.name] ?? "")} onChange={set(i.name)} />
          ) : (
            <label className="ag-field" key={i.name}>
              <span>{t(i.label)}{!i.required && <small> · {t("optional")}</small>}</span>
              <input type={i.type === "number" ? "number" : "text"} min={i.type === "number" ? 1 : undefined} maxLength={i.max} required={i.required} value={values[i.name] ?? ""} onChange={(e) => set(i.name)(e.target.value)} />
            </label>
          )
        )}
      <button className="btn-ink" disabled={busy || tooLong}>{busy ? t("Preparing…") : t("Prepare the run")}</button>
      <p className="ag-fine">{t("Nothing runs yet. You will see what the agent reads and approve it first.")}</p>
    </form>
  );
}
RunForm.propTypes = { agent: PropTypes.object.isRequired, forRole: PropTypes.object };
