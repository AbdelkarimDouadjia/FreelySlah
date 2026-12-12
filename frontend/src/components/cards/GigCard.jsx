import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { Stars } from "../ui";
import { avatar, formatDZD, rating, userName } from "../../utils/format";
import { t } from "../../i18n";
import Distance from "../Distance.jsx";
import { CredentialBadge, ModeBadge } from "../ServiceBadges.jsx";

const GigCard = ({ gig }) => {
  const img = gig.serviceImages?.[gig.coverImage || 0] || gig.serviceImages?.[0] || "/static/images/listings/g-1.jpg";
  const seller = gig.seller || gig.user;
  return (
    <Link
      to={`/service/${gig._id}`}
      className="group block bg-white border border-[#E9E9E9] rounded-xl overflow-hidden hover:shadow-lg transition-shadow"
    >
      <div className="aspect-[4/3] overflow-hidden bg-gray-100">
        <img loading="lazy" src={img} alt={gig.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
      </div>
      <div className="p-4">
        <p className="text-xs text-gray-500 mb-1 truncate">
          {t(gig.subCategory || gig.category)}
          {gig.location && <> · 📍 {t(gig.location)}</>}
          {gig.distanceKm > 0 && <> · <Distance km={gig.distanceKm} /></>}
        </p>
        <h3 dir="auto" className="text-[15px] font-medium text-[#222] line-clamp-2 min-h-[44px] group-hover:text-[#5BBB7B]">{gig.title}</h3>
        <div className="mt-2 flex items-center gap-1 text-sm">
          <Stars value={rating(gig.totalStars, gig.starNumber)} count={gig.starNumber || 0} />
        </div>
        {(gig.serviceMode && gig.serviceMode !== "remote") || seller?.verifiedTrades?.includes(gig.subCategory) ? (
          <div className="mt-2 flex flex-wrap gap-1">
            {gig.serviceMode !== "remote" && <ModeBadge gig={gig} />}
            <CredentialBadge seller={seller} trade={gig.subCategory} />
          </div>
        ) : null}
        <div className="flex items-center justify-between border-t border-[#E9E9E9] mt-3 pt-3">
          {seller ? (
            <span className="flex items-center gap-2 text-sm text-[#222] min-w-0">
              <img src={avatar(seller)} alt="" className="w-7 h-7 rounded-full object-cover" />
              <span className="truncate">{userName(seller)}</span>
            </span>
          ) : (
            <span />
          )}
          <span className="text-sm whitespace-nowrap">
            <span className="text-gray-500">{gig.priceOnQuote ? t("Visit from") : t("From")} </span>
            <b className="text-[#222]">{formatDZD(gig.startingPrice)}</b>
          </span>
        </div>
      </div>
    </Link>
  );
};
GigCard.propTypes = { gig: PropTypes.object.isRequired };
export default GigCard;
