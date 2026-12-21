import { useState } from "react";
import PropTypes from "prop-types";
import { toast } from "react-toastify";
import newRequest, { getErrorMessage } from "../utils/newRequest";
import { formatDate } from "../utils/format";
import { t, N_ } from "../i18n";

const DAY = 86400000;
const CHANGES = {
  later_start: N_("starts later than offered"),
  earlier_start: N_("starts earlier than offered"),
  longer: N_("takes more days"),
  shorter: N_("takes fewer days"),
  fewer_hours: N_("fewer hours a week"),
  other_hours: N_("different hours a week"),
  dates_set: N_("dates set by the team plan"),
};
const STATUS = {
  proposed: N_("Waiting for the freelancer's agreement"),
  agreed: N_("Agreed"),
  declined: N_("Declined by the freelancer"),
};

/**
 * The schedule the client chose for a proposal in team options. The hire reserves exactly these
 * dates and hours; when they differ from the offer, the freelancer agrees or declines here.
 */
export default function ScheduleAgreement({ proposal, canAnswer = false, onAnswered }) {
  const [busy, setBusy] = useState(false);
  const s = proposal.schedule;
  if (!s || !s.start || !s.end || !STATUS[s.status]) return null;
  const answer = async (accept) => {
    setBusy(true);
    try {
      await newRequest.post(`/proposals/${proposal._id}/schedule`, { rev: s.rev, accept });
      toast.success(accept ? t("You agreed to the schedule.") : t("You declined the schedule."));
      onAnswered?.();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const lastDay = new Date(new Date(s.end).getTime() - DAY);
  return (
    <div className="text-sm bg-blue-50 rounded-lg px-3 py-2 mt-3" data-testid="schedule-agreement">
      <p className="font-medium">
        {s.weeklyHours
          ? t("Schedule chosen by the client: {{from}} – {{to}}, {{hours}} h a week", { from: formatDate(s.start), to: formatDate(lastDay), hours: s.weeklyHours })
          : t("Schedule chosen by the client: {{from}} – {{to}}", { from: formatDate(s.start), to: formatDate(lastDay) })}
      </p>
      <p className="text-gray-600">
        {t(STATUS[s.status])}
        {s.changes?.length > 0 && ` · ${s.changes.map((c) => t(CHANGES[c] || c)).join(", ")}`}
      </p>
      {canAnswer && s.status === "proposed" && proposal.status === "pending" && (
        <div className="flex gap-2 mt-2">
          <button className="btn-primary !py-1.5" disabled={busy} onClick={() => answer(true)}>
            {t("Agree to this schedule")}
          </button>
          <button className="btn-outline !py-1.5" disabled={busy} onClick={() => answer(false)}>
            {t("Decline")}
          </button>
        </div>
      )}
    </div>
  );
}

ScheduleAgreement.propTypes = {
  proposal: PropTypes.object.isRequired,
  canAnswer: PropTypes.bool,
  onAnswered: PropTypes.func,
};
