import { FiThumbsUp } from "react-icons/fi";
import PropTypes from "prop-types";
import { useQuery } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { ErrorState, Stars } from "./ui";
import newRequest, { getErrorMessage } from "../utils/newRequest";
import { avatar, formatDate, userName } from "../utils/format";
import { countryLabel } from "../constants/countries";
import { t } from "../i18n";

/** Reviews for a gig/product (`itemId`) or for a seller (`sellerId`). */
const ReviewsList = ({ itemId, sellerId, title }) => {
  const url = sellerId ? `/reviews/seller/${sellerId}` : `/reviews/${itemId}`;
  const { data = [], isLoading, isLoadingError, error, refetch } = useQuery({
    queryKey: ["reviews", itemId || sellerId],
    queryFn: async () => (await newRequest.get(url)).data,
  });
  const list = Array.isArray(data) ? data : data.items || [];
  const avg = list.length ? list.reduce((s, r) => s + r.star, 0) / list.length : 0;

  const helpful = async (id) => {
    try {
      await newRequest.post(`/reviews/${id}/helpful`);
      refetch();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <section>
      <div className="flex items-center gap-3 mb-4">
        <h2 className="text-xl font-semibold">{title || t("Reviews")}</h2>
        {list.length > 0 && (
          <span className="flex items-center gap-2 text-sm text-gray-500">
            <Stars value={avg} /> {avg.toFixed(1)} · {list.length} {t("review")}{list.length > 1 ? "s" : ""}
          </span>
        )}
      </div>
      {isLoading ? (
        <p className="text-sm text-gray-500">{t("Loading reviews…")}</p>
      ) : isLoadingError ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : list.length === 0 ? (
        <p className="text-sm text-gray-500">{t("No reviews yet.")}</p>
      ) : (
        <ul className="space-y-5">
          {list.map((r) => (
            <li key={r._id} className="border-b border-[#E9E9E9] pb-5">
              <div className="flex items-center gap-3">
                <img src={avatar(r.user)} alt="" className="w-10 h-10 rounded-full object-cover" />
                <div>
                  <p className="font-medium text-sm"><bdi>{userName(r.user)}</bdi></p>
                  <p className="text-xs text-gray-500">
                    {r.user?.countryCode || r.user?.country ? `${countryLabel(r.user.countryCode || r.user.country)} · ` : ""} {formatDate(r.createdAt)}
                  </p>
                </div>
              </div>
              <div className="mt-2">
                <Stars value={r.star} />
              </div>
              <p dir="auto" className="text-sm text-[#444] mt-2 whitespace-pre-line">{r.desc}</p>
              <button type="button" onClick={() => helpful(r._id)} className="text-xs text-gray-500 mt-2 hover:text-fs-brand">
                <FiThumbsUp aria-hidden="true" className="inline me-1" />{t("Helpful (")}{r.helpful?.length ?? r.helpfulCount ?? 0})
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
ReviewsList.propTypes = { itemId: PropTypes.string, sellerId: PropTypes.string, title: PropTypes.string };
export default ReviewsList;
