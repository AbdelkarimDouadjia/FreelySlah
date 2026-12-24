import PropTypes from "prop-types";
import { FiRotateCcw } from "react-icons/fi";
import { t } from "../i18n";

/** Says that unsent text was brought back, and lets the person drop it. */
const DraftNotice = ({ draft }) =>
  draft.kept ? (
    <div className="draft-notice" role="status" data-testid="draft-notice">
      <p>
        <b>{t("We kept what you were writing.")}</b> {draft.files > 0 && t("Please choose your files again.")}
      </p>
      <button type="button" onClick={draft.undo}>
        <FiRotateCcw aria-hidden="true" />
        {draft.editing ? t("Back to the saved version") : t("Start over")}
      </button>
    </div>
  ) : null;
DraftNotice.propTypes = { draft: PropTypes.object };

export default DraftNotice;
