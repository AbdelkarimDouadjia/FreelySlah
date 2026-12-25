import { FiCompass, FiUsers } from "react-icons/fi";
import "./directory.css";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { budgetLabel, formatDZD, timeAgo, userName } from "../../utils/format";
import { roleOpen } from "../../utils/roles";
import { t } from "../../i18n";
import { useServerText } from "../../i18n/serverText";

const ProjectCard = ({ project, actions }) => {
  const say = useServerText();
  return (
  <article className="project-entry">
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-xs text-gray-500">
          {t("Posted")} {timeAgo(project.createdAt)}
          {project.client && <> {t("· by")} <bdi>{userName(project.client)}</bdi></>}
          {project.location && <> · {t(project.location)}</>}
        </p>
        <Link to={`/project/${project._id}`} dir="auto" className="block sample-title mt-1">
          {project.title}
        </Link>
      </div>
      {actions}
    </div>
    {(project.isTeam || project.supervisor?.enabled || project.match) && (
      <div className="flex flex-wrap gap-2 mt-2">
        {project.isTeam && (
          <span className="text-xs bg-blue-50 text-blue-800 px-2.5 py-1 rounded-full">
            <FiUsers aria-hidden="true" className="inline me-1" />{t("Team ·")} {project.roles?.filter(roleOpen).length} {t("of")} {project.roles?.length} {t("roles open")}
          </span>
        )}
        {project.supervisor?.enabled && !project.supervisor.userId && (
          <span className="text-xs bg-amber-50 text-amber-800 px-2.5 py-1 rounded-full"><FiCompass aria-hidden="true" className="inline me-1" />{t("Supervisor wanted ·")} {project.supervisor.feePercent}%</span>
        )}
        {project.match?.reasons?.length > 0 && (
          <span className="text-xs bg-green-50 text-green-800 px-2.5 py-1 rounded-full">✓ {project.match.reasons.slice(0, 2).map(say).join(" · ")}</span>
        )}
      </div>
    )}
    <p className="text-sm text-gray-500 mt-2">
      {project.isTeam && project.budget ? (
        <>
          {t("Team budget:")} <b className="text-[#222]">{formatDZD(project.budget)}</b>
        </>
      ) : (
        <>
          <span>{project.budgetType === "fixed" ? t("Fixed price") : project.budgetType === "hourly" ? t("Hourly") : project.budgetType}</span>: <b className="text-[#222]">{budgetLabel(project)}</b>
        </>
      )}
      {project.scopeLevel && <> · {t(project.scopeLevel)}</>}
      {project.scopeDuration && <> · {t(project.scopeDuration)}</>}
    </p>
    <p dir="auto" className="text-sm text-[#444] mt-3 line-clamp-3 whitespace-pre-line">{project.description}</p>
    {project.skills?.length > 0 && (
      <div className="flex flex-wrap gap-2 mt-3">
        {[...new Set([...project.skills, ...(project.roles || []).flatMap((r) => r.skills || [])])].slice(0, 8).map((s) => (
          <span key={s} className="catalogue-skill">
            {s}
          </span>
        ))}
      </div>
    )}
    <p className="text-xs text-gray-500 mt-3">
      {t(project.category)} {t("· Proposals:")} {project.proposalsCount || 0}
    </p>
  </article>
  );
};
ProjectCard.propTypes = { project: PropTypes.object.isRequired, actions: PropTypes.node };
export default ProjectCard;
