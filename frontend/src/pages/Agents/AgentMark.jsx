import PropTypes from "prop-types";
import { FiBarChart2, FiBookOpen, FiCheckSquare, FiCpu, FiFileText } from "react-icons/fi";

const ICON = { "brief-analyst": FiFileText, "delivery-checker": FiCheckSquare, "data-analyst": FiBarChart2, "document-reader": FiBookOpen };

export default function AgentMark({ code, large = false }) {
  const Icon = ICON[code] || FiCpu;
  return (
    <span className={`ag-mark ag-task ${large ? "is-xl" : "is-large"}`} aria-hidden="true">
      <Icon />
    </span>
  );
}
AgentMark.propTypes = { code: PropTypes.string.isRequired, large: PropTypes.bool };
