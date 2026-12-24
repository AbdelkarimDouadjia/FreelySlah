import { useState } from "react";
import PropTypes from "prop-types";
import { toast } from "react-toastify";
import { FiCamera } from "react-icons/fi";
import upload from "../../utils/upload";
import { getErrorMessage } from "../../utils/newRequest";
import { avatar } from "../../utils/format";
import { t, N_ } from "../../i18n";
import "./forms.css";

/** Profile photo: shows the initials until a picture is chosen, uploads it at once.
 *  onBusy tells the form to hold its save button until the upload is done. */
export default function PhotoPicker({ user, value, onChange, onBusy }) {
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error(t("Choose an image file."));
      return;
    }
    setBusy(true);
    onBusy?.(true);
    try {
      onChange(await upload(file, "avatars"));
    } catch (err) {
      toast.error(getErrorMessage(err, N_("The photo could not be uploaded. Please try again.")));
    }
    setBusy(false);
    onBusy?.(false);
  };
  return (
    <div className="fx-photo">
      <span className={`fx-photo-frame ${busy ? "is-busy" : ""}`}>
        <img src={avatar({ ...user, img: value })} alt="" />
        {busy && <span className="fs-spin" aria-hidden="true" />}
      </span>
      <div>
        <b>{t("Your photo")}</b>
        <small>{t("Optional. A clear photo of your face helps people trust you.")}</small>
        <div className="fx-photo-actions">
          <label className="fx-mini">
            <FiCamera aria-hidden="true" />
            {busy ? t("Uploading…") : value ? t("Change photo") : t("Add a photo")}
            <input type="file" accept="image/*" onChange={pick} disabled={busy} />
          </label>
          {value && <button type="button" className="fx-mini is-quiet" onClick={() => onChange("")}>{t("Remove")}</button>}
        </div>
      </div>
    </div>
  );
}
PhotoPicker.propTypes = { user: PropTypes.object, value: PropTypes.string, onChange: PropTypes.func.isRequired, onBusy: PropTypes.func };
