// Milestone contracts for a project: progress, funding, changes, cancellation and ending.
// Submitting, accepting, asking for changes and disputing a funded milestone happen on
// the milestone's order page (/orders/:id), which already handles escrow.
import { useState } from "react";
import PropTypes from "prop-types";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import PaymentMethods, { goToPayment } from "./PaymentMethods.jsx";
import { Card, ErrorState, Modal, StatusBadge } from "./ui";
import newRequest, { getErrorMessage } from "../utils/newRequest";
import { formatDate, formatDZD, userName } from "../utils/format";
import { t, N_ } from "../i18n";
import { askText } from "./Dialogs/dialogs";

export const MILESTONE_STATE = {
  draft: { label: N_("Not funded"), color: "bg-gray-100 text-gray-700" },
  awaiting_funding: { label: N_("Awaiting payment"), color: "bg-yellow-100 text-yellow-800" },
  in_progress: { label: N_("Funded · in progress"), color: "bg-blue-100 text-blue-800" },
  changes_requested: { label: N_("Changes requested"), color: "bg-orange-100 text-orange-800" },
  submitted: { label: N_("Submitted for review"), color: "bg-purple-100 text-purple-800" },
  disputed: { label: N_("Disputed"), color: "bg-red-100 text-red-700" },
  released: { label: N_("Accepted · paid"), color: "bg-green-100 text-green-800" },
  refund_pending: { label: N_("Refund pending"), color: "bg-yellow-100 text-yellow-800" },
  refunded: { label: N_("Refunded"), color: "bg-gray-100 text-gray-700" },
  cancelled: { label: N_("Cancelled"), color: "bg-gray-100 text-gray-500" },
};

const CONTRACT_STATE = {
  pending: { label: N_("Waiting for the first payment"), color: "bg-yellow-100 text-yellow-800" },
  active: { label: N_("Active"), color: "bg-blue-100 text-blue-800" },
  completed: { label: N_("Completed"), color: "bg-green-100 text-green-800" },
  ended: { label: N_("Ended"), color: "bg-gray-100 text-gray-700" },
  cancelled: { label: N_("Cancelled"), color: "bg-gray-100 text-gray-500" },
};

/** Editable list of milestones, used when hiring and when proposing additions. */
export const MilestoneEditor = ({ value, onChange, total }) => {
  const set = (i, k, v) => onChange(value.map((m, j) => (j === i ? { ...m, [k]: v } : m)));
  const sum = value.reduce((s, m) => s + (Number(m.amount) || 0), 0);
  return (
    <div className="space-y-2">
      {value.map((m, i) => (
        <div key={i} className="grid grid-cols-12 gap-2 items-center">
          <input
            className="input col-span-5"
            placeholder={t("Title of milestone {{n}}", { n: i + 1 })}
            value={m.title}
            onChange={(e) => set(i, "title", e.target.value)}
            data-testid="milestone-title"
          />
          <input
            className="input col-span-3"
            type="number"
            min="100"
            placeholder={t("DZD")}
            value={m.amount}
            onChange={(e) => set(i, "amount", e.target.value)}
            data-testid="milestone-amount"
          />
          <input className="input col-span-3" type="date" value={m.dueDate || ""} onChange={(e) => set(i, "dueDate", e.target.value)} />
          <button
            type="button"
            className="col-span-1 text-gray-400 hover:text-red-600"
            onClick={() => onChange(value.filter((_, j) => j !== i))}
            disabled={value.length === 1}
            aria-label={t("Remove milestone")}
          >
            ✕
          </button>
        </div>
      ))}
      <div className="flex justify-between items-center text-sm">
        <button type="button" className="text-fs-brand underline" onClick={() => onChange([...value, { title: "", amount: "", dueDate: "" }])}>
          {t("+ Add milestone")}
        </button>
        {total != null && (
          <span className={sum === total ? "text-green-700" : "text-red-600"}>
            {formatDZD(sum)} {t("of")} {formatDZD(total)}
          </span>
        )}
      </div>
    </div>
  );
};
MilestoneEditor.propTypes = { value: PropTypes.array.isRequired, onChange: PropTypes.func.isRequired, total: PropTypes.number };

export const cleanPlan = (plan) =>
  plan.map((m) => ({ title: m.title.trim(), amount: Number(m.amount), ...(m.dueDate ? { dueDate: m.dueDate } : {}) }));

const ChangeForm = ({ contract, onDone }) => {
  const drafts = contract.milestones.filter((m) => m.state === "draft");
  const [add, setAdd] = useState([]);
  const [cancel, setCancel] = useState([]);
  const [amounts, setAmounts] = useState({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const edit = Object.entries(amounts)
    .filter(([id, v]) => v !== "" && Number(v) !== drafts.find((m) => m._id === id)?.amount)
    .map(([milestoneId, v]) => ({ milestoneId, amount: Number(v) }));
  const after =
    contract.milestones.filter((m) => m.state !== "cancelled" && !cancel.includes(m._id)).reduce((s, m) => s + (Number(amounts[m._id]) || m.amount), 0) +
    add.reduce((s, m) => s + (Number(m.amount) || 0), 0);
  const submit = async () => {
    setBusy(true);
    try {
      await newRequest.post(`/contracts/${contract._id}/amendments`, { note, add: cleanPlan(add), cancel, edit });
      toast.success(t("Change sent. The other party has to accept it."));
      onDone();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      {drafts.length > 0 && (
        <div>
          <p className="text-sm font-medium mb-2">{t("Unfunded milestones")}</p>
          {drafts.map((m) => (
            <div key={m._id} className="flex items-center gap-2 mb-2 text-sm">
              <span dir="auto" className="flex-1">{m.title}</span>
              <input
                className="input !w-32"
                type="number"
                defaultValue={m.amount}
                disabled={cancel.includes(m._id)}
                onChange={(e) => setAmounts({ ...amounts, [m._id]: e.target.value })}
              />
              <label className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={cancel.includes(m._id)}
                  onChange={(e) => setCancel(e.target.checked ? [...cancel, m._id] : cancel.filter((x) => x !== m._id))}
                />
                {t("Cancel")}
              </label>
            </div>
          ))}
        </div>
      )}
      <div>
        <p className="text-sm font-medium mb-2">{t("New milestones")}</p>
        {add.length ? (
          <MilestoneEditor value={add} onChange={setAdd} />
        ) : (
          <button type="button" className="text-sm text-fs-brand underline" onClick={() => setAdd([{ title: "", amount: "", dueDate: "" }])}>
            {t("+ Add a milestone")}
          </button>
        )}
      </div>
      <textarea className="input" rows={2} placeholder={t("Why this change?")} value={note} onChange={(e) => setNote(e.target.value)} />
      <p className="text-sm">
        {t("Contract total:")} {formatDZD(contract.amount)} → <b>{formatDZD(after)}</b>
      </p>
      <button className="btn-primary w-full" disabled={busy || (!add.length && !cancel.length && !edit.length)} onClick={submit}>
        {t("Propose this change")}
      </button>
    </div>
  );
};
ChangeForm.propTypes = { contract: PropTypes.object.isRequired, onDone: PropTypes.func.isRequired };

const ContractCard = ({ contract, refresh }) => {
  const navigate = useNavigate();
  const [funding, setFunding] = useState(null);
  const [provider, setProvider] = useState("");
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const role = contract.myRole;
  const live = contract.status === "active";
  const a = contract.openAmendment;

  const act = async (fn, ok) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.success(t(ok));
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const fund = async () => {
    setBusy(true);
    try {
      const res = await newRequest.post(`/contracts/${contract._id}/milestones/${funding._id}/fund`, { provider });
      goToPayment(res.data.redirectUrl, navigate);
    } catch (err) {
      toast.error(getErrorMessage(err));
      setBusy(false);
    }
  };
  const decide = async (decision) => {
    const reason = decision === "reject" ? await askText(t("Why do you decline this change? (optional)"), "", { title: t("Decline the change") }) : "";
    if (reason === null) return;
    act(() => newRequest.post(`/contracts/${contract._id}/amendments/${a._id}/${decision}`, { reason }), decision === "accept" ? N_("Change accepted") : decision === "reject" ? N_("Change declined") : N_("Change withdrawn"));
  };
  const cancelMilestone = async (m) => {
    const reason = await askText(
      role === "freelancer"
        ? t("Cancel “{{title}}” and refund {{amount}} to the client? Add a reason (optional).", { title: m.title, amount: formatDZD(m.amount) })
        : t("Ask the freelancer to cancel “{{title}}” and refund you? Add a reason (optional).", { title: m.title }),
      "",
      { title: t("Cancel a milestone") }
    );
    if (reason === null) return;
    act(() => newRequest.post(`/contracts/${contract._id}/milestones/${m._id}/cancel`, { reason }), role === "freelancer" ? N_("Milestone cancelled and refunded") : N_("Request sent"));
  };
  const end = async () => {
    const reason = await askText(t("End this contract? Paid milestones stay paid; unfunded ones are cancelled and the seat opens again. Reason:"), "", { title: t("End the contract") });
    if (reason === null) return;
    act(() => newRequest.post(`/contracts/${contract._id}/end`, { reason }), N_("Contract ended"));
  };
  const pct = contract.amount ? Math.round((contract.totals.released / contract.amount) * 100) : 0;

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 dir="auto" className="font-semibold">{contract.title}</h3>
          <p className="text-sm text-gray-500">
            {role === "freelancer" ? t("Your contract") : t("With {{name}}", { name: userName(contract.freelancer) })} · {formatDZD(contract.amount)} {t("in")} {contract.milestones.filter((m) => m.state !== "cancelled").length} {t("milestones")}
          </p>
        </div>
        <StatusBadge status={contract.status} map={CONTRACT_STATE} />
      </div>

      <div>
        <div className="h-2 rounded-full bg-gray-100 overflow-hidden flex">
          <div className="bg-fs-ink" style={{ width: `${pct}%` }} />
          <div className="bg-fs-brand/60" style={{ width: `${contract.amount ? (contract.totals.inEscrow / contract.amount) * 100 : 0}%` }} />
        </div>
        <p className="text-xs text-gray-500 mt-1">
          {t("Paid out")} {formatDZD(contract.totals.released)} {t("· In escrow")} {formatDZD(contract.totals.inEscrow)} {t("· Not funded")} {formatDZD(contract.totals.unfunded + contract.totals.awaitingFunding)}
          {contract.totals.refunded > 0 && ` · ${t("Refunded {{amount}}", { amount: formatDZD(contract.totals.refunded) })}`}
        </p>
      </div>

      {a && (
        <div className="rounded-lg bg-yellow-50 border border-yellow-200 p-3 text-sm" data-testid="amendment">
          <p className="font-medium">
            {t("Proposed change")}{a.note ? `: ${a.note}` : ""} ({formatDZD(a.amountBefore)} → {formatDZD(a.amountAfter)})
          </p>
          <ul className="list-disc ms-5 mt-1 text-gray-700">
            {a.add.map((m, i) => <li key={`a${i}`}>{t("Add “{{title}}” – {{amount}}", { title: m.title, amount: formatDZD(m.amount) })}</li>)}
            {a.edit.map((e) => <li key={`e${e.milestoneId}`}>{e.amount
              ? t("Change “{{title}}” to {{amount}}", { title: contract.milestones.find((m) => m._id === e.milestoneId)?.title, amount: formatDZD(e.amount) })
              : t("Change “{{title}}”", { title: contract.milestones.find((m) => m._id === e.milestoneId)?.title })}</li>)}
            {a.cancel.map((id) => <li key={`c${id}`}>{t("Cancel “{{title}}”", { title: contract.milestones.find((m) => m._id === id)?.title })}</li>)}
          </ul>
          <div className="flex gap-2 mt-2">
            {a.proposedBy === (role === "client" ? contract.clientId : contract.freelancerId) ? (
              <button className="btn-outline !py-1" disabled={busy} onClick={() => decide("withdraw")}>{t("Withdraw")}</button>
            ) : ["client", "freelancer"].includes(role) ? (
              <>
                <button className="btn-primary !py-1" disabled={busy} onClick={() => decide("accept")}>{t("Accept change")}</button>
                <button className="btn-outline !py-1" disabled={busy} onClick={() => decide("reject")}>{t("Decline")}</button>
              </>
            ) : (
              <span className="text-gray-500">{t("Waiting for an answer.")}</span>
            )}
          </div>
        </div>
      )}

      <ol className="space-y-2">
        {contract.milestones.map((m, i) => (
          <li key={m._id} className={`border rounded-lg p-3 ${m.state === "cancelled" ? "opacity-60" : ""}`} data-testid="milestone">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-medium">
                  {i + 1}. {m.title} <span className="text-gray-500 font-normal">· {formatDZD(m.amount)}</span>
                </p>
                <p className="text-xs text-gray-500">
                  {m.deliverable && <>{t("Deliverable:")} <bdi>{m.deliverable}</bdi> · </>}
                  {m.dueDate ? t("Due {{date}}", { date: formatDate(m.dueDate) }) : t("No due date")}
                  {m.overdue && <span className="text-red-600"> {t("· overdue")}</span>}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={m.state} map={MILESTONE_STATE} />
                {role === "client" && live && m.state === "draft" && (
                  <button className="btn-primary !py-1" onClick={() => setFunding(m)} data-testid="fund-milestone">
                    {t("Fund")}
                  </button>
                )}
                {m.order && ["in_progress", "changes_requested", "submitted", "disputed", "released"].includes(m.state) && ["client", "freelancer", "admin"].includes(role) && (
                  <Link to={`/orders/${m.order._id}`} className="btn-outline !py-1">
                    {role === "client" && m.state === "submitted" ? t("Review work") : role === "freelancer" && ["in_progress", "changes_requested"].includes(m.state) ? t("Submit work") : t("Open")}
                  </Link>
                )}
                {["client", "freelancer"].includes(role) && m.state === "in_progress" && !(role === "client" && m.cancelRequest?.at && !m.cancelRequest.declinedAt) && (
                  <button className="text-xs text-gray-500 underline" onClick={() => cancelMilestone(m)}>
                    {role === "freelancer" ? t("Cancel & refund") : t("Ask to cancel")}
                  </button>
                )}
              </div>
            </div>
            {m.cancelRequest?.at && !m.cancelRequest.declinedAt && m.state === "in_progress" && (
              <div className="mt-2 text-sm bg-orange-50 rounded p-2">
                {t("The client asked to cancel this milestone")}{m.cancelRequest.reason ? `: “${m.cancelRequest.reason}”` : "."}
                {role === "freelancer" && (
                  <span className="ms-2 inline-flex gap-2">
                    <button className="btn-primary !py-0.5" disabled={busy} onClick={() => act(() => newRequest.post(`/contracts/${contract._id}/milestones/${m._id}/cancel-answer`, { accept: true }), N_("Milestone refunded"))}>
                      {t("Accept & refund")}
                    </button>
                    <button className="btn-outline !py-0.5" disabled={busy} onClick={() => act(() => newRequest.post(`/contracts/${contract._id}/milestones/${m._id}/cancel-answer`, { accept: false }), N_("Declined"))}>
                      {t("Decline")}
                    </button>
                  </span>
                )}
              </div>
            )}
            {m.cancelRequest?.declinedAt && m.state === "in_progress" && role === "client" && (
              <p className="mt-2 text-xs text-gray-600">{t("The freelancer declined to cancel. If you can't agree, open a dispute from the milestone page.")}</p>
            )}
          </li>
        ))}
      </ol>

      {live && ["client", "freelancer"].includes(role) && (
        <div className="flex flex-wrap gap-2 border-t pt-3">
          {!a && (
            <button className="btn-outline !py-1.5" onClick={() => setChanging(true)} data-testid="propose-change">
              {t("Propose a change")}
            </button>
          )}
          <button className="btn-outline !py-1.5 !text-red-600" disabled={busy} onClick={end}>
            {t("End contract")}
          </button>
        </div>
      )}
      {contract.status === "ended" && contract.closeReason && <p className="text-xs text-gray-500">{t("Ended:")} {contract.closeReason}</p>}

      <Modal open={!!funding} onClose={() => setFunding(null)} title={t("Fund “{{title}}”", { title: funding?.title })}>
        <p className="text-sm text-gray-600 mb-4">
          {t("You pay")} <b>{formatDZD(funding?.amount)}</b> {t("now. It stays in escrow until you accept this milestone.")}
        </p>
        <PaymentMethods kind="services" value={provider} onChange={setProvider} />
        <button className="btn-primary w-full mt-5" disabled={busy || !provider} onClick={fund}>
          {busy ? t("Redirecting…") : t("Pay {{amount}}", { amount: formatDZD(funding?.amount) })}
        </button>
      </Modal>
      <Modal open={changing} onClose={() => setChanging(false)} title={t("Propose a change")} width="max-w-2xl">
        <ChangeForm
          contract={contract}
          onDone={() => {
            setChanging(false);
            refresh();
          }}
        />
      </Modal>
    </Card>
  );
};
ContractCard.propTypes = { contract: PropTypes.object.isRequired, refresh: PropTypes.func.isRequired };

/** All milestone contracts on a project that the current user can see. Renders nothing if none. */
const Contracts = ({ projectId, title = "Milestone contracts" }) => {
  const qc = useQueryClient();
  const { data, isLoadingError, error, refetch } = useQuery({
    queryKey: ["contracts", projectId],
    queryFn: async () => (await newRequest.get("/contracts", { params: { projectId } })).data,
    refetchOnMount: "always", // milestone states change on the order pages
  });
  const list = (data || []).filter((c) => c.status !== "cancelled");
  // money may be waiting there: only someone it isn't for sees nothing
  if (isLoadingError && ![401, 403, 404].includes(error?.response?.status)) return <ErrorState error={error} onRetry={refetch} />;
  if (!list.length) return null;
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["contracts", projectId] });
    qc.invalidateQueries({ queryKey: ["project", projectId] });
  };
  return (
    <section className="space-y-4" id="contracts">
      <h2 className="text-lg font-semibold">{t(title)}</h2>
      {list.map((c) => (
        <div key={c._id} data-testid="contract">
          <ContractCard contract={c} refresh={refresh} />
        </div>
      ))}
    </section>
  );
};
Contracts.propTypes = { projectId: PropTypes.string.isRequired, title: PropTypes.string };

export default Contracts;
