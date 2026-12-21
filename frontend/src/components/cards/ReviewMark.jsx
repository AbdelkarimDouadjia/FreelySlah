import PropTypes from "prop-types";
import { FaStar } from "react-icons/fa";
import { t, langInfo } from "../../i18n";
import { rating } from "../../utils/format";

export default function ReviewMark({ total, count }) {
  if (!count) return <span className="review-mark empty">{t("No reviews yet")}</span>;
  const number = new Intl.NumberFormat(langInfo().intl, { maximumFractionDigits: 1 });
  return (
    <span className="review-mark">
      <FaStar aria-hidden="true" />
      <span className="sr-only">{t("Rating")}</span>
      <bdi>{number.format(rating(total, count))}</bdi>
      <span>({number.format(count)})</span>
    </span>
  );
}

ReviewMark.propTypes = { total: PropTypes.number, count: PropTypes.number };
