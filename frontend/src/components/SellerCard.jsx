import { useContext } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { Card, Stars } from "./ui";
import { AuthContext } from "../context/AuthContext.jsx";
import { avatar, formatDate, rating, userName } from "../utils/format";

const SellerCard = ({ seller, title = "About the seller" }) => {
  const { currentUser } = useContext(AuthContext);
  if (!seller) return null;
  const me = currentUser?._id === seller._id;
  return (
    <Card>
      <p className="text-sm text-gray-500 mb-3">{title}</p>
      <Link to={`/profile/${seller._id}`} className="flex items-center gap-3">
        <div className="relative">
          <img src={avatar(seller)} alt="" className="w-14 h-14 rounded-full object-cover" />
          {seller.isOnline && <span className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-green-500 border-2 border-white rounded-full" />}
        </div>
        <div className="min-w-0">
          <p className="font-semibold truncate">{userName(seller)}</p>
          <p className="text-sm text-gray-500 truncate">{seller.profileTitle || seller.userOccupation || "Seller"}</p>
          <Stars value={rating(seller.ratingSum, seller.ratingCount)} count={seller.ratingCount || 0} />
        </div>
      </Link>
      <dl className="grid grid-cols-2 gap-2 text-sm mt-4">
        <dt className="text-gray-500">From</dt>
        <dd className="text-right">{[seller.city, seller.country].filter(Boolean).join(", ") || "—"}</dd>
        {seller.createdAt && (
          <>
            <dt className="text-gray-500">Member since</dt>
            <dd className="text-right">{formatDate(seller.createdAt, { year: "numeric", month: "short" })}</dd>
          </>
        )}
      </dl>
      {!me && (
        <Link to={currentUser ? `/message?to=${seller._id}` : "/login"} className="btn-outline w-full mt-4">
          Contact me
        </Link>
      )}
    </Card>
  );
};
SellerCard.propTypes = { seller: PropTypes.object, title: PropTypes.string };
export default SellerCard;
