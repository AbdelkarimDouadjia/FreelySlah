// First minute after sign-up. It asks only for what makes the site useful straight away: what you
// do, where you are, and (if you like) a face. Everything can be skipped and changed in Settings.
// No username, birth date or ID number: identity checks live in Settings, for sellers who want them.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { FiArrowLeft, FiArrowRight, FiCompass, FiFileText, FiPackage, FiSearch, FiShoppingBag, FiTool } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext.jsx";
import AuthLayout, { AuthField } from "../Auth/AuthLayout.jsx";
import RoleCards, { savedIntent, saveIntent } from "../Auth/RoleCards.jsx";
import PhotoPicker from "../../components/forms/PhotoPicker.jsx";
import TagInput from "../../components/forms/TagInput.jsx";
import { CATEGORIES, PRODUCT_CATEGORIES, WILAYAS } from "../../constants/catalog";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { homePath } from "../../utils/format";
import { t, N_ } from "../../i18n";

const FIRST_STEPS = [
  { value: "/createproject", icon: FiFileText, title: N_("Post a project"), text: N_("Describe it and receive proposals") },
  { value: "/findservice", icon: FiSearch, title: N_("Hire someone for a service"), text: N_("Compare prices and reviews") },
  { value: "/findproduct", icon: FiShoppingBag, title: N_("Buy a product"), text: N_("From independent shops") },
  { value: "/homeclient", icon: FiCompass, title: N_("Just look around"), text: N_("Start from your dashboard") },
];
const KINDS = [
  { value: "service", icon: FiTool, title: N_("Services"), text: N_("My skills or my trade") },
  { value: "product", icon: FiPackage, title: N_("Products"), text: N_("Things I make or sell") },
];

const Welcome = () => {
  const { currentUser, updateUser } = useAuth();
  const navigate = useNavigate();
  const [intent, setIntent] = useState(savedIntent);
  const [step, setStep] = useState(() => (savedIntent() ? 1 : 0));
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const [f, setF] = useState(() => ({
    kind: currentUser.freelancerType || "service",
    title: currentUser.profileTitle || currentUser.userOccupation || "",
    category: "",
    skills: [],
    shop: currentUser.userStore?.storeName || "",
    shopCategory: "",
    img: currentUser.img || "",
    place: currentUser.state || currentUser.city || "",
    desc: currentUser.desc || "",
    goal: "/createproject",
  }));
  const algeria = !currentUser.country || currentUser.country === "Algeria";
  const work = intent === "work";
  const last = work ? 2 : 1;

  // Already set up: nothing to ask. Checked once, on arrival; save() navigates by itself.
  useEffect(() => {
    if (currentUser.profileCompleted) navigate(homePath(currentUser), { replace: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k, v) => {
    setF((p) => ({ ...p, [k]: v }));
    setErrors((p) => ({ ...p, [k]: undefined }));
  };
  const input = (k) => (e) => set(k, e.target.value);
  const choose = (v) => {
    setIntent(v);
    saveIntent(v);
  };

  const save = async (to, skipped = false) => {
    setSaving(true);
    const body = { isSeller: work };
    if (work) body.freelancerType = f.kind;
    if (!skipped) {
      if (f.img) body.img = f.img;
      if (f.place) Object.assign(body, { state: f.place, city: f.place });
      if (work) {
        const title = f.kind === "product" ? N_("Shop owner") : f.title.trim();
        Object.assign(body, { profileTitle: title, userOccupation: title });
        if (f.desc.trim()) body.desc = f.desc.trim();
        if (f.kind === "product") body.userStore = { ...(currentUser.userStore || {}), storeName: f.shop.trim(), storeCat: f.shopCategory, storeLocation: f.place };
        else if (f.skills.length) body.userProfile = [{ ...(currentUser.userProfile?.[0] || {}), userSkills: f.skills.map((skill) => ({ skill })) }];
      }
    }
    try {
      const { data } = await newRequest.post("/stepper/welcome", body);
      updateUser(data);
      toast.success(t("You're all set, {{name}}.", { name: data.fname }));
      // the first service starts from the field and speciality just given
      const start = to === "/createservice" && f.category ? { category: f.category, subCategory: f.skills.find((s) => CATEGORIES[f.category].includes(s)) || "" } : undefined;
      navigate(to || homePath(data), { replace: true, state: start });
    } catch (err) {
      toast.error(getErrorMessage(err));
      setSaving(false);
    }
  };

  const nextFromOffer = (e) => {
    e.preventDefault();
    const x = {};
    if (f.kind === "service" && f.title.trim().length < 3) x.title = t("Tell clients what you do, for example “Plumber”.");
    if (f.kind === "product" && f.shop.trim().length < 2) x.shop = t("Give your shop a name.");
    setErrors(x);
    const bad = Object.keys(x)[0];
    if (bad) document.getElementById(bad)?.focus();
    else setStep(2);
  };

  const place = (
    <AuthField id="place" label={algeria ? t("Your wilaya") : t("Your city")} hint={t("So people near you can find each other. Your address stays private.")}>
      {algeria ? (
        <select id="place" value={f.place} onChange={input("place")}>
          <option value="">{t("Choose…")}</option>
          {WILAYAS.map((w) => <option key={w} value={w}>{t(w)}</option>)}
        </select>
      ) : (
        <input id="place" value={f.place} onChange={input("place")} maxLength={80} autoComplete="address-level2" />
      )}
    </AuthField>
  );
  const skip = (
    <p className="auth-note">
      <button type="button" className="auth-skip" disabled={saving} onClick={() => save(null, true)}>{t("Skip for now")}</button>
    </p>
  );
  const cards = (name, list) => list.map(({ value, icon: Icon, title, text }) => (
    <label className="fx-choice" key={value}>
      <input type="radio" name={name} value={value} checked={f[name] === value} onChange={input(name)} />
      <Icon aria-hidden="true" />
      <span><b>{t(title)}</b><small>{t(text)}</small></span>
    </label>
  ));

  return (
    <AuthLayout headline={work ? t("Your skills.") : t("Big ideas.")} accent={work ? t("The right clients.") : t("Right people.")}>
      <div className="auth-steps" role="img" aria-label={t("Step {{n}} of {{total}}", { n: step + 1, total: last + 1 })}>
        {Array.from({ length: last + 1 }, (_, i) => <i key={i} className={i <= step ? "is-done" : ""} />)}
      </div>

      {step === 0 && (
        <>
          <h1>{t("Welcome, {{name}}.", { name: currentUser.fname })}</h1>
          <p className="auth-lede">{t("What brings you here? You can do both later.")}</p>
          <RoleCards value={intent} onChange={choose} label={t("What brings you here?")} />
          <button type="button" className="auth-submit" disabled={!intent} onClick={() => setStep(1)}>
            {t("Continue")}<FiArrowRight aria-hidden="true" />
          </button>
        </>
      )}

      {step === 1 && !work && (
        <>
          <h1>{t("Welcome, {{name}}.", { name: currentUser.fname })}</h1>
          <p className="auth-lede">{t("Your account is ready. Where would you like to start?")}</p>
          <form onSubmit={(e) => { e.preventDefault(); save(f.goal); }}>
            <fieldset className="fx-choices">
              <legend className="sr-only">{t("Where would you like to start?")}</legend>
              {cards("goal", FIRST_STEPS)}
            </fieldset>
            {place}
            <button type="submit" className="auth-submit" disabled={saving}>{saving ? t("Saving…") : t("Let's go")}<FiArrowRight aria-hidden="true" /></button>
          </form>
          {skip}
        </>
      )}

      {step === 1 && work && (
        <>
          <h1>{t("What do you offer?")}</h1>
          <p className="auth-lede">{t("Clients search by these words. You can change them any time.")}</p>
          <form onSubmit={nextFromOffer} noValidate>
            <fieldset className="fx-choices is-two">
              <legend className="sr-only">{t("What do you offer?")}</legend>
              {cards("kind", KINDS)}
            </fieldset>
            {f.kind === "service" ? (
              <>
                <AuthField id="title" label={t("Your job title")} error={errors.title}>
                  <input id="title" value={f.title} onChange={input("title")} maxLength={80} placeholder={t("e.g. Plumber, Web developer, Translator")} aria-invalid={!!errors.title} autoComplete="organization-title" />
                </AuthField>
                <AuthField id="category" label={t("Your field")}>
                  <select id="category" value={f.category} onChange={input("category")}>
                    <option value="">{t("Choose…")}</option>
                    {Object.keys(CATEGORIES).map((c) => <option key={c} value={c}>{t(c)}</option>)}
                  </select>
                </AuthField>
                <AuthField id="skills" label={t("Your skills")} hint={t("Up to 10. Press Enter after each one.")}>
                  <TagInput id="skills" value={f.skills} onChange={(v) => set("skills", v)} suggestions={CATEGORIES[f.category] || []} placeholder={t("e.g. React, Tiling, Sewing")} />
                </AuthField>
              </>
            ) : (
              <>
                <AuthField id="shop" label={t("Shop name")} error={errors.shop}>
                  <input id="shop" value={f.shop} onChange={input("shop")} maxLength={80} aria-invalid={!!errors.shop} autoComplete="organization" />
                </AuthField>
                <AuthField id="shopCategory" label={t("What you mostly sell")}>
                  <select id="shopCategory" value={f.shopCategory} onChange={input("shopCategory")}>
                    <option value="">{t("Choose…")}</option>
                    {PRODUCT_CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}
                  </select>
                </AuthField>
              </>
            )}
            <button type="submit" className="auth-submit">{t("Continue")}<FiArrowRight aria-hidden="true" /></button>
          </form>
          {skip}
        </>
      )}

      {step === 2 && (
        <>
          <button type="button" className="auth-back" disabled={photoBusy} onClick={() => setStep(1)}><FiArrowLeft aria-hidden="true" />{t("Back")}</button>
          <h1>{t("Introduce yourself.")}</h1>
          <p className="auth-lede">{t("This is what clients see next to your name.")}</p>
          <form onSubmit={(e) => { e.preventDefault(); save(f.kind === "product" ? "/createproduct" : "/createservice"); }}>
            <PhotoPicker user={currentUser} value={f.img} onChange={(v) => set("img", v)} onBusy={setPhotoBusy} />
            {place}
            <AuthField id="desc" label={t("About you (optional)")}>
              <textarea id="desc" className="fx-area" value={f.desc} onChange={input("desc")} maxLength={1500} placeholder={t("Your experience, how you work, and what clients can expect.")} />
            </AuthField>
            <button type="submit" className="auth-submit" disabled={saving || photoBusy}>
              {saving ? t("Saving…") : f.kind === "product" ? t("Finish and add my first product") : t("Finish and publish my first service")}<FiArrowRight aria-hidden="true" />
            </button>
            <button type="button" className="auth-skip" disabled={saving || photoBusy} onClick={() => save("/homefreelancer")}>{t("Finish and go to my dashboard")}</button>
          </form>
        </>
      )}
    </AuthLayout>
  );
};

export default Welcome;
