import PropTypes from "prop-types";
import { FiMapPin } from "react-icons/fi";
import { t } from "../i18n";

/** A wilaya with its pin, on cards. */
export default function Place({ name }) {
  return <span className="place" data-testid="place"><FiMapPin aria-hidden="true" />{t(name)}</span>;
}
Place.propTypes = { name: PropTypes.string.isRequired };
