import { serviceArt } from "./serviceArt";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import "./directory.css";
import ReviewMark from "./ReviewMark";
import { avatar, formatDZD, userName } from "../../utils/format";
import { t } from "../../i18n";
import Distance from "../Distance.jsx";
import Place from "../Place.jsx";
import SaveButton from "../SaveButton.jsx";
import { CredentialBadge, ModeBadge } from "../ServiceBadges.jsx";

const GigCard = ({ gig, heading: Heading = "h3" }) => {
  const img = gig.serviceImages?.[gig.coverImage || 0] || gig.serviceImages?.[0] || "/scenes/deal.webp";
  const seller = gig.seller || gig.user;
  return (
    <article className="work-sample">
      <SaveButton kind="gigs" id={gig._id} name={gig.title} />
      <div className="sample-art aspect-[4/3]">
        <img loading="lazy" src={serviceArt(gig, img)} alt="" className="w-full h-full object-cover" />
      </div>
      <div className="sample-copy">
        <p className="sample-meta">
          {t(gig.subCategory || gig.category)}
          {gig.location && <> · <Place name={gig.location} /></>}
          {gig.distanceKm > 0 && <> · <Distance km={gig.distanceKm} /></>}
        </p>
        <Heading dir="auto" className="sample-title line-clamp-2"><Link to={`/service/${gig._id}`} className="card-link">{gig.title}</Link></Heading>
        <div className="mt-2 flex items-center gap-1 text-sm">
          <ReviewMark total={gig.totalStars} count={gig.starNumber} />
        </div>
        {(gig.serviceMode && gig.serviceMode !== "remote") || seller?.verifiedTrades?.includes(gig.subCategory) ? (
          <div className="mt-2 flex flex-wrap gap-1">
            {gig.serviceMode !== "remote" && <ModeBadge gig={gig} />}
            <CredentialBadge seller={seller} trade={gig.subCategory} />
          </div>
        ) : null}
        <div className="sample-end">
          {seller ? (
            <span className="flex items-center gap-2 text-sm text-[#222] min-w-0">
              <img src={avatar(seller)} alt="" className="w-7 h-7 rounded-full object-cover" />
              <bdi className="truncate">{userName(seller)}</bdi>
            </span>
          ) : (
            <span />
          )}
          <span className="sample-price">
            <span className="text-gray-500">{gig.priceOnQuote ? t("Visit from") : t("From")} </span>
            <b className="text-[#222]">{formatDZD(gig.startingPrice)}</b>
          </span>
        </div>
      </div>
    </article>
  );
};
GigCard.propTypes = { gig: PropTypes.object.isRequired, heading: PropTypes.string };
export default GigCard;
