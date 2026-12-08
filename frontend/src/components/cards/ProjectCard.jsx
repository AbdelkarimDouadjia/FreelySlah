import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { budgetLabel, timeAgo, userName } from "../../utils/format";

const ProjectCard = ({ project, actions }) => (
  <div className="bg-white border border-[#E9E9E9] rounded-xl p-5 hover:shadow-md transition-shadow">
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-xs text-gray-500">
          Posted {timeAgo(project.createdAt)}
          {project.client && <> · by {userName(project.client)}</>}
          {project.location && <> · {project.location}</>}
        </p>
        <Link to={`/project/${project._id}`} className="block text-lg font-medium text-[#222] hover:text-[#5BBB7B] mt-1">
          {project.title}
        </Link>
      </div>
      {actions}
    </div>
    <p className="text-sm text-gray-500 mt-2">
      <span className="capitalize">{project.budgetType}</span>: <b className="text-[#222]">{budgetLabel(project)}</b>
      {project.scopeLevel && <> · {project.scopeLevel}</>}
      {project.scopeDuration && <> · {project.scopeDuration}</>}
    </p>
    <p className="text-sm text-[#444] mt-3 line-clamp-3 whitespace-pre-line">{project.description}</p>
    {project.skills?.length > 0 && (
      <div className="flex flex-wrap gap-2 mt-3">
        {project.skills.slice(0, 8).map((s) => (
          <span key={s} className="text-xs bg-[#F1F2F4] text-[#222] px-3 py-1 rounded-full">
            {s}
          </span>
        ))}
      </div>
    )}
    <p className="text-xs text-gray-500 mt-3">
      {project.category} · Proposals: {project.proposalsCount || 0}
    </p>
  </div>
);
ProjectCard.propTypes = { project: PropTypes.object.isRequired, actions: PropTypes.node };
export default ProjectCard;
