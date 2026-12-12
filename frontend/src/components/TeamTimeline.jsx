import PropTypes from "prop-types";
import { formatDate } from "../utils/format";
import { t } from "../i18n";

export default function TeamTimeline({ option, roleTitle, roles = [] }) {
  const rows = option.picks.filter(p => p.startDate && p.finishDate && Date.parse(p.finishDate) >= Date.parse(p.startDate));
  if (!rows.length) return null;
  const start = Math.min(...rows.map(p => Date.parse(p.startDate)));
  const end = Math.max(...rows.map(p => Date.parse(p.finishDate)));
  const day = 86400000;
  const percent = ms => (100 * ms / (end - start + day)) + "%";
  const dependencies = new Map(roles.map(role => [
    role._id,
    (role.dependsOn || []).map(id => roles.find(r => r._id === id)?.title).filter(Boolean),
  ]));
  return (
    <figure className="team-time">
      <figcaption>{t("Proposed schedule")}</figcaption>
      {rows.map(p => (
        <div key={p.candidateId}>
          <div className="flex flex-wrap justify-between gap-1">
            <bdi>{roleTitle(p.roleId)}</bdi>
            <span>{formatDate(p.startDate)} – {formatDate(p.finishDate)}</span>
          </div>
          {dependencies.get(p.roleId)?.length > 0 && (
            <p className="text-sm">{t("Starts after:")} <bdi>{dependencies.get(p.roleId).join(" · ")}</bdi></p>
          )}
          <div aria-hidden="true" className="time-track">
            <div style={{ marginInlineStart: percent(Date.parse(p.startDate) - start), inlineSize: percent(Date.parse(p.finishDate) - Date.parse(p.startDate) + day) }} />
          </div>
        </div>
      ))}
    </figure>
  );
}
TeamTimeline.propTypes = { option: PropTypes.object.isRequired, roleTitle: PropTypes.func.isRequired, roles: PropTypes.array };
