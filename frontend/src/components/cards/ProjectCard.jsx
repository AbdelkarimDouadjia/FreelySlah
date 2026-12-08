import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { budgetLabel, formatDZD, timeAgo, userName } from "../../utils/format";
import { t } from "../../i18n";

const ProjectCard = ({ project, actions }) => (
  <div className="bg-white border border-[#E9E9E9] rounded-xl p-5 hover:shadow-md transition-shadow">
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-xs text-gray-500">
          {t("Posted")} {timeAgo(project.createdAt)}
          {project.client && <> {t("· by")} {userName(project.client)}</>}
          {project.location && <> · {project.location}</>}
        </p>
        <Link to={`/project/${project._id}`} className="block text-lg font-medium text-[#222] hover:text-[#5BBB7B] mt-1">
          {project.title}
        </Link>
      </div>
      {actions}
    </div>
    {(project.isTeam || project.supervisor?.enabled || project.match) && (
      <div className="flex flex-wrap gap-2 mt-2">
        {project.isTeam && (
          <span className="text-xs bg-blue-50 text-blue-800 px-2.5 py-1 rounded-full">
            {t("👥 Team ·")} {project.roles?.filter((r) => !r.freelancerId).length} {t("of")} {project.roles?.length} {t("roles open")}
          </span>
        )}
        {project.supervisor?.enabled && !project.supervisor.userId && (
          <span className="text-xs bg-amber-50 text-amber-800 px-2.5 py-1 rounded-full">{t("🧭 Supervisor wanted ·")} {project.supervisor.feePercent}%</span>
        )}
        {project.match?.reasons?.length > 0 && (
          <span className="text-xs bg-green-50 text-green-800 px-2.5 py-1 rounded-full">✓ {project.match.reasons.slice(0, 2).join(" · ")}</span>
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
          <span className="capitalize">{project.budgetType}</span>: <b className="text-[#222]">{budgetLabel(project)}</b>
        </>
      )}
      {project.scopeLevel && <> · {project.scopeLevel}</>}
      {project.scopeDuration && <> · {project.scopeDuration}</>}
    </p>
    <p className="text-sm text-[#444] mt-3 line-clamp-3 whitespace-pre-line">{project.description}</p>
    {project.skills?.length > 0 && (
      <div className="flex flex-wrap gap-2 mt-3">
        {[...new Set([...project.skills, ...(project.roles || []).flatMap((r) => r.skills || [])])].slice(0, 8).map((s) => (
          <span key={s} className="text-xs bg-[#F1F2F4] text-[#222] px-3 py-1 rounded-full">
            {s}
          </span>
        ))}
      </div>
    )}
    <p className="text-xs text-gray-500 mt-3">
      {project.category} {t("· Proposals:")} {project.proposalsCount || 0}
    </p>
  </div>
);
ProjectCard.propTypes = { project: PropTypes.object.isRequired, actions: PropTypes.node };
export default ProjectCard;
