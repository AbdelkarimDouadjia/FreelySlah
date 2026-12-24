import { useState } from "react";
import PropTypes from "prop-types";
import { FaStar } from "react-icons/fa";
import { toast } from "react-toastify";
import newRequest, { getErrorMessage } from "../utils/newRequest";
import useDraft from "../hooks/useDraft";
import DraftNotice from "./DraftNotice.jsx";
import { t } from "../i18n";

const ReviewForm = ({ itemId, itemType = "gig", onDone }) => {
  const [hover, setHover] = useState(0);
  const [{ star, desc }, setF, unsent] = useDraft(`review:${itemType}:${itemId}`, { star: 5, desc: "" });
  const setStar = (n) => setF((f) => ({ ...f, star: n }));
  const setDesc = (v) => setF((f) => ({ ...f, desc: v }));
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await newRequest.post("/reviews", { gigId: itemId, itemType, star, desc });
      toast.success(t("Thanks for your review!"));
      unsent.sent();
      setDesc("");
      onDone?.();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <DraftNotice draft={unsent} />
      <div className="flex gap-1 text-2xl mb-3" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            type="button"
            key={n}
            onMouseEnter={() => setHover(n)}
            onClick={() => setStar(n)}
            className={(hover || star) >= n ? "text-[#E1C03F]" : "text-gray-300"}
            aria-label={t("{{count}} star", { count: n })}
          >
            <FaStar />
          </button>
        ))}
      </div>
      <textarea
        className="form-input min-h-[100px]"
        placeholder={t("Share your experience with this seller…")}
        value={desc}
        onChange={(e) => setDesc(e.target.value)}
        required
        minLength={3}
      />
      <button className="btn-primary mt-3" disabled={saving}>
        {saving ? t("Sending…") : t("Publish review")}
      </button>
    </form>
  );
};
ReviewForm.propTypes = { itemId: PropTypes.string.isRequired, itemType: PropTypes.string, onDone: PropTypes.func };
export default ReviewForm;
