import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { Stars } from "../ui";
import { avatar, formatDZD, rating, userName } from "../../utils/format";
import { t } from "../../i18n";
import Distance from "../Distance.jsx";

const TalentCard = ({ user }) => {
  const skills = (user.userProfile?.[0]?.userSkills || []).map((s) => s.skill).filter(Boolean);
  return (
    <Link
      to={`/profile/${user._id}`}
      className="block bg-white border border-[#E9E9E9] rounded-xl p-5 text-center hover:shadow-lg transition-shadow"
    >
      <div className="relative w-20 h-20 mx-auto">
        <img loading="lazy" src={avatar(user)} alt="" className="w-20 h-20 rounded-full object-cover" />
        {user.isOnline && <span className="absolute bottom-1 end-1 w-3.5 h-3.5 bg-green-500 border-2 border-white rounded-full" />}
      </div>
      <h3 className="font-semibold text-[#222] mt-3 truncate">{userName(user)}</h3>
      <p className="text-sm text-gray-500 truncate">{user.profileTitle || user.userOccupation || user.freelancerType || t("Freelancer")}</p>
      <div className="mt-2">
        {user.ratingCount ? <Stars value={rating(user.ratingSum, user.ratingCount)} count={user.ratingCount} /> : <span className="text-sm text-gray-500">{t("No reviews yet")}</span>}
      </div>
      {skills.length > 0 && (
        <div className="flex flex-wrap justify-center gap-1.5 mt-3">
          {skills.slice(0, 3).map((s) => (
            <span key={s} className="text-xs bg-[#F1F2F4] px-2.5 py-1 rounded-full">
              {s}
            </span>
          ))}
        </div>
      )}
      <div className="flex justify-between text-sm text-gray-500 border-t border-[#E9E9E9] mt-4 pt-3">
        <span className="truncate">{[user.city, user.country].filter(Boolean).join(", ") || t("Algeria")}</span>
        {user.distanceKm > 0 && <Distance km={user.distanceKm} />}
        {user.hourlyRateFrom ? <b className="text-[#222]">{formatDZD(user.hourlyRateFrom)}{t("/hr")}</b> : null}
      </div>
    </Link>
  );
};
TalentCard.propTypes = { user: PropTypes.object.isRequired };
export default TalentCard;
