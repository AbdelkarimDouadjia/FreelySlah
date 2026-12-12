import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { StatusBadge } from "./ui";
import { avatar, formatDate, formatDZD, userName } from "../utils/format";
import { t } from "../i18n";

/** One line in an orders list. `role` is the viewer's role in the order. */
const OrderRow = ({ order, viewerId }) => {
  const isSeller = order.sellerId === viewerId;
  const other = isSeller ? order.buyer : order.seller;
  return (
    <Link
      to={`/orders/${order._id}`}
      className="flex flex-wrap md:flex-nowrap items-center gap-4 bg-white border border-[#E9E9E9] rounded-xl p-4 hover:shadow-md transition-shadow"
    >
      <img loading="lazy"
        src={order.img || "/static/images/listings/g-1.jpg"}
        alt=""
        className="w-16 h-16 rounded-lg object-cover bg-gray-100 shrink-0"
      />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-[#222] truncate">{order.title}</p>
        <p className="text-xs text-gray-500 mt-1">
          #{order.invoiceNumber || order._id.slice(-8)} · {formatDate(order.createdAt)} · <span className="capitalize">{order.type}</span>
        </p>
        {other && (
          <p className="text-xs text-gray-500 mt-1 flex items-center gap-1.5">
            <img src={avatar(other)} alt="" className="w-4 h-4 rounded-full" />
            {isSeller ? t("Buyer") : t("Seller")}: {userName(other)}
          </p>
        )}
      </div>
      <div className="text-end shrink-0">
        <p className="font-semibold text-[#222]">{formatDZD(isSeller ? order.sellerEarning : order.price)}</p>
        <div className="mt-1">
          <StatusBadge status={order.status} />
        </div>
      </div>
    </Link>
  );
};
OrderRow.propTypes = { order: PropTypes.object.isRequired, viewerId: PropTypes.string };
export default OrderRow;
