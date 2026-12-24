import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { FiChevronRight } from "react-icons/fi";
import { StatusBadge } from "./ui";
import { avatar, formatDate, formatDZD, userName } from "../utils/format";
import { t, N_ } from "../i18n";
import "./orderRow.css";

export const ORDER_TYPES = { gig: N_("Service"), project: N_("Project"), product: N_("Product") };
const TRACK = [N_("Paid"), N_("In progress"), N_("Delivered"), N_("Completed")];
const STEP = { pending_payment: 0, active: 1, delivered: 2, completed: 4 };

/** One line in an orders list, with where the order stands. */
const OrderRow = ({ order, viewerId }) => {
  const isSeller = order.sellerId === viewerId;
  const other = isSeller ? order.buyer : order.seller;
  const step = STEP[order.status];
  return (
    <Link to={`/orders/${order._id}`} className={`or-row is-${order.status}`}>
      <img loading="lazy" src={order.img || "/scenes/deal.webp"} alt="" className="or-img" />
      <div className="or-main">
        <p dir="auto" className="or-title">{order.title}</p>
        <p className="or-meta">
          <span className="or-type">{t(ORDER_TYPES[order.type] || order.type)}</span>
          <span>#{order.invoiceNumber || order._id.slice(-8)}</span>
          <span>{formatDate(order.createdAt)}</span>
        </p>
        {other && (
          <p className="or-who">
            <img src={avatar(other)} alt="" />
            {isSeller ? t("Buyer") : t("Seller")}: <b><bdi>{userName(other)}</bdi></b>
          </p>
        )}
      </div>
      {step !== undefined && (
        <ol className="or-track" aria-label={t("Progress")}>
          {TRACK.map((label, i) => (
            <li key={label} className={i < step ? "done" : i === step ? "now" : ""} title={t(label)}>
              <span className="sr-only">{t(label)}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="or-end">
        <p className="or-price">{formatDZD(isSeller ? order.sellerEarning : order.price)}</p>
        <StatusBadge status={order.status} />
      </div>
      <FiChevronRight className="or-go" aria-hidden="true" />
    </Link>
  );
};
OrderRow.propTypes = { order: PropTypes.object.isRequired, viewerId: PropTypes.string };
export default OrderRow;
