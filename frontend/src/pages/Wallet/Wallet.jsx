import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { Card, Container, EmptyState, PageHeader, Spinner, StatusBadge, Tabs } from "../../components/ui";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { codeLabel, formatDateTime, formatDZD, payoutLabel } from "../../utils/format";
import { t as tr, N_ } from "../../i18n";
import { useServerText } from "../../i18n/serverText";
import PageError from "../../components/PageError.jsx";

const W_STATUS = {
  pending: { label: N_("Pending"), color: "bg-yellow-100 text-yellow-800" },
  paid: { label: N_("Paid"), color: "bg-green-100 text-green-800" },
  rejected: { label: N_("Rejected"), color: "bg-red-100 text-red-800" },
};

const Wallet = () => {
  const say = useServerText();
  const qc = useQueryClient();
  const [tab, setTab] = useState("transactions");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ["wallet"], queryFn: async () => (await newRequest.get("/wallet")).data });

  if (isLoading) return <Spinner full />;
  if (error) return <PageError error={error} />;

  const hasPayout = !!data.payoutMethod?.method;
  const withdraw = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await newRequest.post("/wallet/withdrawals", { amount: Number(amount) });
      toast.success(tr("Withdrawal requested. It will be processed within 3 business days."));
      setAmount("");
      qc.invalidateQueries({ queryKey: ["wallet"] });
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Container className="py-10">
      <PageHeader title={tr("Earnings")} subtitle={tr("Money is added to your balance when the buyer accepts your delivery.")} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {[
          [N_("Available balance"), data.balance, data.balance < 0 ? "text-red-600" : "text-fs-brand"],
          [N_("In escrow"), data.inEscrow, "", tr("{{count}} active order(s)", { count: data.inEscrowCount })],
          [N_("Pending withdrawals"), data.pendingWithdrawals],
          [N_("Total earned"), data.totalEarned],
        ].map(([label, v, cls, sub]) => (
          <Card key={label} className="!p-5">
            <p className="text-sm text-gray-500">{tr(label)}</p>
            <p className={`text-2xl font-semibold mt-1 ${cls || ""}`}>{formatDZD(v)}</p>
            {sub && <p className="text-xs text-gray-400 mt-1">{sub}</p>}
          </Card>
        ))}
      </div>
      {data.balance < 0 && (
        <p className="mb-6 text-sm bg-orange-50 border border-orange-200 rounded-lg p-4" data-testid="fees-owed">
          {tr("You owe {{amount}} in platform fees on cash-on-delivery orders (you collected those payments yourself). It is taken from your next earnings; withdrawals open again once your balance is positive.", { amount: formatDZD(-data.balance) })}
        </p>
      )}
      <div className="grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "transactions", label: tr("Transactions") },
              { value: "withdrawals", label: tr("Withdrawals") },
            ]}
          />
          {tab === "transactions" ? (
            data.transactions.length === 0 ? (
              <EmptyState title={tr("No transactions yet")} text={tr("Completed orders will appear here.")} />
            ) : (
              <ul className="bg-white border border-[#E9E9E9] rounded-2xl divide-y">
                {data.transactions.map((t) => (
                  <li key={t._id} className="flex items-center justify-between gap-4 p-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{t.description ? say(t.description) : codeLabel(t.type)}</p>
                      <p className="text-xs text-gray-500">{formatDateTime(t.createdAt)}</p>
                    </div>
                    <span className={`font-semibold whitespace-nowrap ${t.amount >= 0 ? "text-fs-brand" : "text-red-600"}`}>
                      {t.amount >= 0 ? "+" : "−"} {formatDZD(Math.abs(t.amount))}
                    </span>
                  </li>
                ))}
              </ul>
            )
          ) : data.withdrawals.length === 0 ? (
            <EmptyState title={tr("No withdrawals yet")} />
          ) : (
            <ul className="bg-white border border-[#E9E9E9] rounded-2xl divide-y">
              {data.withdrawals.map((w) => (
                <li key={w._id} className="flex items-center justify-between gap-4 p-4">
                  <div>
                    <p className="text-sm font-medium">{formatDZD(w.amount)} → {payoutLabel(w.method)}</p>
                    <p className="text-xs text-gray-500">{formatDateTime(w.createdAt)}{w.adminNote && ` · ${w.adminNote}`}</p>
                  </div>
                  <StatusBadge status={w.status} map={W_STATUS} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <aside className="space-y-6">
          <Card>
            <h2 className="font-semibold mb-1">{tr("Withdraw")}</h2>
            <p className="text-xs text-gray-500 mb-4">{tr("Minimum")} {formatDZD(data.minWithdrawal)}.</p>
            {hasPayout ? (
              <form onSubmit={withdraw}>
                <input
                  className="form-input"
                  type="number"
                  min={data.minWithdrawal}
                  max={data.balance}
                  required
                  placeholder={tr("Amount (DA)")}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
                <button className="btn-primary w-full mt-3" disabled={busy || data.balance < data.minWithdrawal}>
                  {tr("Request withdrawal")}
                </button>
                <p className="text-xs text-gray-500 mt-3">
                  {tr("To:")} {payoutLabel(data.payoutMethod.method)} · {data.payoutMethod.accountName} · ****
                  {String(data.payoutMethod.accountNumber || "").slice(-4)}
                </p>
              </form>
            ) : (
              <p className="text-sm">{tr("Add a payout method first.")}</p>
            )}
            <Link to="/settings/get-paid" className="text-sm text-fs-brand underline mt-3 inline-block">
              {hasPayout ? tr("Change payout method") : tr("Add payout method")}
            </Link>
          </Card>
        </aside>
      </div>
    </Container>
  );
};

export default Wallet;
