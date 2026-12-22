// Name, phone and address. One form, saved together; empty fields stay empty (never "N/A").
import { useContext, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { Country } from "country-state-city";
import PhoneInput from "react-phone-input-2";
import "react-phone-input-2/lib/style.css";
import { AuthContext } from "../../../context/AuthContext";
import { WILAYAS } from "../../../constants/catalog";
import newRequest, { getErrorMessage } from "../../../utils/newRequest";
import { t } from "../../../i18n";

const KEYS = ["fname", "lname", "phone", "country", "state", "city", "address", "zipCode"];
// older profiles saved the text "N/A" for a missing value
const clean = (v) => (!v || v === "N/A" ? "" : String(v));

const ContactInfo = () => {
  const { currentUser, updateUser } = useContext(AuthContext);
  const saved = useMemo(
    () => Object.fromEntries(KEYS.map((k) => [k, clean(currentUser[k]) || (k === "country" ? "Algeria" : "")])),
    [currentUser]
  );
  const [form, setForm] = useState(saved);
  const [saving, setSaving] = useState(false);
  const countries = useMemo(() => Country.getAllCountries(), []);
  const algeria = form.country === "Algeria";
  const changed = KEYS.some((k) => form[k] !== saved[k]);
  const set = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));
  const field = (k, label, rest) => (
    <label className="st-field">{label}<input value={form[k]} onChange={set(k)} maxLength={80} {...rest} /></label>
  );

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await newRequest.put(`/users/${currentUser._id}`, form);
      updateUser(data);
      toast.success(t("Saved."));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div data-testid="contact-info">
      <h2 className="st-title">{t("Contact Info")}</h2>
      <p className="st-lead">{t("Your name and wilaya are public. Your email, phone and street address are not shown on your profile.")}</p>
      <form onSubmit={submit}>
        <section className="st-card" aria-labelledby="ci-name">
          <div className="st-card-head"><h3 id="ci-name" className="st-card-title">{t("Name and email")}</h3></div>
          <div className="st-form">
            {field("fname", t("First name"), { required: true, maxLength: 60, autoComplete: "given-name" })}
            {field("lname", t("Last name"), { required: true, maxLength: 60, autoComplete: "family-name" })}
          </div>
          <p className="mt-4 text-sm">
            {t("Email:")} <b><bdi>{currentUser.email}</bdi></b>{" · "}
            <Link className="underline font-semibold" to="/settings/password-security">{t("Change")}</Link>
          </p>
        </section>

        <section className="st-card" aria-labelledby="ci-where">
          <div className="st-card-head">
            <div>
              <h3 id="ci-where" className="st-card-title">{t("Phone and address")}</h3>
              <p>{t("So you don't have to type them again when you order.")}</p>
            </div>
          </div>
          <div className="st-form">
            <div className="st-field">
              <label htmlFor="ci-phone">{t("Phone")}</label>
              <div dir="ltr">
                <PhoneInput country="dz" value={form.phone} onChange={(phone) => setForm((p) => ({ ...p, phone }))} inputProps={{ id: "ci-phone", autoComplete: "tel" }} inputStyle={{ inlineSize: "100%", blockSize: 44 }} />
              </div>
            </div>
            <label className="st-field">
              {t("Country")}
              <select value={form.country} onChange={(e) => setForm((p) => ({ ...p, country: e.target.value, state: "" }))} autoComplete="country-name">
                {countries.map((c) => <option key={c.isoCode} value={c.name}>{c.name}</option>)}
              </select>
            </label>
            {algeria ? (
              <label className="st-field">
                {t("Wilaya")}
                <select value={form.state} onChange={set("state")}>
                  <option value="">{t("Choose…")}</option>
                  {form.state && !WILAYAS.includes(form.state) && <option value={form.state}>{form.state}</option>}
                  {WILAYAS.map((w) => <option key={w} value={w}>{t(w)}</option>)}
                </select>
              </label>
            ) : field("state", t("State or region"), { autoComplete: "address-level1" })}
            {field("city", t("City / commune"), { autoComplete: "address-level2" })}
            {field("address", t("Street address"), { maxLength: 200, autoComplete: "street-address" })}
            {field("zipCode", t("Postal code"), { maxLength: 12, autoComplete: "postal-code" })}
          </div>
        </section>

        <div className="st-actions">
          <button className="st-btn is-ink" type="submit" disabled={!changed || saving}>{saving ? t("Saving…") : t("Save changes")}</button>
          {changed && <button className="st-btn" type="button" onClick={() => setForm(saved)}>{t("Undo changes")}</button>}
        </div>
      </form>
      <p className="mt-8 text-sm text-gray-600">
        {t("Leaving FreelySlah?")} <Link className="underline font-semibold" to="/settings/password-security">{t("Download your data or delete your account")}</Link>
      </p>
    </div>
  );
};

export default ContactInfo;
