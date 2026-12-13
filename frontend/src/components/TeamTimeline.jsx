import PropTypes from "prop-types";
import { formatDate } from "../utils/format";
import { t } from "../i18n";

export default function TeamTimeline({ option, roleTitle, roles = [], range }) {
  const rows = option.picks.filter(p => p.startDate && p.finishDate && Date.parse(p.finishDate) >= Date.parse(p.startDate));
  if (!rows.length) return null;
  const unknown = option.picks.filter(p => !rows.includes(p));
  const start = range?.[0] ?? Math.min(...rows.map(p => Date.parse(p.startDate)));
  const end = range?.[1] ?? Math.max(...rows.map(p => Date.parse(p.finishDate)));
  const day = 86400000;
  const percent = ms => (100 * ms / (end - start + day)) + "%";
  const dependencies = new Map(roles.map(role => [
    role._id,
    (role.dependsOn || []).map(id => roles.find(r => r._id === id)?.title).filter(Boolean),
  ]));
  return (
    <figure className="team-time">
      <figcaption>
        <span>{t("Proposed schedule")}</span>
        <span>{formatDate(start)} – {formatDate(end)}</span>
      </figcaption>
      {rows.map(p => (
        <div key={p.candidateId} className={option.critical?.includes(p.roleId) ? "critical-role" : undefined}>
          <div className="flex flex-wrap justify-between gap-1">
            <strong><bdi>{roleTitle(p.roleId)}</bdi>{option.critical?.includes(p.roleId) && rows.length > 1 && <small> · {t("on the critical path")}</small>}</strong>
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
      {!!unknown.length && <p>{t("Awaiting dates")} · <bdi>{unknown.map(p => roleTitle(p.roleId)).join(" · ")}</bdi></p>}
    </figure>
  );
}
TeamTimeline.propTypes = { option: PropTypes.object.isRequired, roleTitle: PropTypes.func.isRequired, roles: PropTypes.array, range: PropTypes.arrayOf(PropTypes.number) };
