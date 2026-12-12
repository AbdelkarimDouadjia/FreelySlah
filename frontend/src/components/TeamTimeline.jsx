import PropTypes from "prop-types";
import { formatDate } from "../utils/format";
import { t } from "../i18n";

export default function TeamTimeline({ option, roleTitle }) {
  const rows = option.picks.filter(p => p.startDate && p.finishDate && Date.parse(p.finishDate) >= Date.parse(p.startDate));
  if (!rows.length) return null;
  const start = Math.min(...rows.map(p => Date.parse(p.startDate)));
  const end = Math.max(...rows.map(p => Date.parse(p.finishDate)));
  const day = 86400000;
  const percent = ms => (100 * ms / (end - start + day)) + "%";
  return (
    <figure className="team-time">
      <figcaption>{t("Proposed schedule")}</figcaption>
      {rows.map(p => (
        <div key={p.candidateId}>
          <div className="flex flex-wrap justify-between gap-1">
            <bdi>{roleTitle(p.roleId)}</bdi>
            <span>{formatDate(p.startDate)} – {formatDate(p.finishDate)}</span>
          </div>
          <div aria-hidden="true" className="time-track">
            <div style={{ marginInlineStart: percent(Date.parse(p.startDate) - start), inlineSize: percent(Date.parse(p.finishDate) - Date.parse(p.startDate) + day) }} />
          </div>
        </div>
      ))}
    </figure>
  );
}
TeamTimeline.propTypes = { option: PropTypes.object.isRequired, roleTitle: PropTypes.func.isRequired };
