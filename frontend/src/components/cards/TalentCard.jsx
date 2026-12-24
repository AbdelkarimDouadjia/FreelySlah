import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import "./directory.css";
import ReviewMark from "./ReviewMark";
import { avatar, formatDZD, userName } from "../../utils/format";
import { t } from "../../i18n";
import Distance from "../Distance.jsx";
import SaveButton from "../SaveButton.jsx";

const TalentCard = ({ user, heading: Heading = "h3" }) => {
  const skills = (user.userProfile?.[0]?.userSkills || []).map((s) => s.skill).filter(Boolean);
  return (
    <article className="talent-entry">
      <SaveButton kind="users" id={user._id} name={userName(user)} />
      <div className="talent-identity">
        <div className="relative shrink-0">
          <img loading="lazy" src={avatar(user)} alt="" className="talent-picture" />
          {user.isOnline && <span className="talent-online"><span className="sr-only">{t("Online")}</span></span>}
        </div>
        <div className="min-w-0">
          <Heading dir="auto" className="sample-title"><Link to={`/profile/${user._id}`} className="card-link">{userName(user)}</Link></Heading>
          <p className="text-sm text-gray-500">{user.profileTitle || user.userOccupation || user.freelancerType || t("Freelancer")}</p>
          <ReviewMark total={user.ratingSum} count={user.ratingCount} />
        </div>
      </div>
      {skills.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-3">
          {skills.slice(0, 3).map((s) => (
            <span key={s} className="catalogue-skill">
              {s}
            </span>
          ))}
        </div>
      )}
      <div className="sample-end text-sm text-gray-500">
        <span className="truncate">{[user.city, user.country].filter(Boolean).map(name => t(name)).join(", ")}</span>
        {user.distanceKm > 0 && <Distance km={user.distanceKm} />}
        {user.hourlyRateFrom ? <b className="text-[#222]">{formatDZD(user.hourlyRateFrom)}{t("/hr")}</b> : null}
      </div>
    </article>
  );
};
TalentCard.propTypes = { user: PropTypes.object.isRequired, heading: PropTypes.string };
export default TalentCard;
