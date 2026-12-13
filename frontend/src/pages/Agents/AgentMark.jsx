import PropTypes from "prop-types";
import { FiFileText, FiCheckSquare, FiCpu } from "react-icons/fi";

export default function AgentMark({ code, large = false }) {
  const Icon = code === "brief-analyst" ? FiFileText : code === "delivery-checker" ? FiCheckSquare : FiCpu;
  return (
    <span className={`ag-mark ag-task ${large ? "is-xl" : "is-large"}`} aria-hidden="true">
      <Icon />
    </span>
  );
}
AgentMark.propTypes = { code: PropTypes.string.isRequired, large: PropTypes.bool };
