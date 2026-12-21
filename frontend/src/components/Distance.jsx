import PropTypes from "prop-types";
import i18n, { t } from "../i18n";

/** "≈ 38 km" badge for results searched by distance (between wilaya capitals). */
const Distance = ({ km }) => {
  if (km === undefined || km === null) return null;
  return (
    <span className="text-xs text-gray-500" data-testid="distance" title={t("Distances are measured between wilaya capitals, as the crow flies.")}>
      {km === 0 ? t("same wilaya") : t("≈ {{km}} km", { km: new Intl.NumberFormat(i18n.language).format(km) })}
    </span>
  );
};
Distance.propTypes = { km: PropTypes.number };
export default Distance;
