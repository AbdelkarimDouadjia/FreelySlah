// Publish or edit a service (/createservice, /updateservice/:id) on one page: only the title,
// category, description, one price and one photo are required. The rest is optional.
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { FiPlus, FiTrash2 } from "react-icons/fi";
import { BackLink, Spinner } from "../../components/ui";
import ServiceWhere, { defaultWhere } from "../../components/ServiceWhere.jsx";
import TagInput from "../../components/forms/TagInput.jsx";
import useSiteInfo from "../../hooks/useSiteInfo";
import { CATEGORIES } from "../../constants/catalog";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { FORM_QUERY } from "../../utils/formQuery";
import { plainText } from "../../utils/plainText";
import { uploadMany } from "../../utils/upload";
import { formatDZD } from "../../utils/format";
import { t, N_ } from "../../i18n";
import PageError from "../../components/PageError.jsx";
import useDraft from "../../hooks/useDraft";
import DraftNotice from "../../components/DraftNotice.jsx";
import "../../components/forms/forms.css";

const NAMES = [N_("Basic"), N_("Standard"), N_("Premium")];
const tier = (i) => ({ title: NAMES[i], description: "", price: "", deliveryDays: 3, revisions: 1 });
const EMPTY = {
  title: "", category: "", subCategory: "", serviceSearchTags: [], serviceDescription: "",
  pricingTiers: [tier(0)], serviceImages: [], coverImage: 0, serviceRequirement: [], maxProjects: 3,
  where: defaultWhere(""),
};
const MAX_PHOTOS = 6;
const isVideo = (url) => /\.(mp4|webm|mov)(\?|$)/i.test(url);

const fromGig = (g) => ({
  ...EMPTY,
  ...Object.fromEntries(Object.keys(EMPTY).filter((k) => k !== "where" && g[k] !== undefined && g[k] !== null).map((k) => [k, g[k]])),
  serviceDescription: plainText(g.serviceDescription || ""),
  pricingTiers: (g.pricingTiers || []).map((x, i) => ({ ...tier(i), ...x })),
  where: { serviceMode: g.serviceMode || "remote", serviceRadiusKm: g.serviceRadiusKm ?? 50, priceOnQuote: !!g.priceOnQuote },
});

const ServiceForm = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { feePercent } = useSiteInfo();
  const { state } = useLocation(); // category and speciality, when arriving from the welcome steps
  const [f, setF, unsent] = useDraft(`service:${id || "new"}`, () => {
    const category = CATEGORIES[state?.category] ? state.category : "";
    const subCategory = category && CATEGORIES[category].includes(state.subCategory) ? state.subCategory : "";
    return { ...EMPTY, category, subCategory, where: defaultWhere(category) };
  }, { loading: Boolean(id) });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const existing = useQuery({
    queryKey: ["gig-edit", id],
    queryFn: async () => (await newRequest.get(`/gigs/single/${id}`)).data,
    enabled: !!id,
    ...FORM_QUERY,
  });
  useEffect(() => {
    if (existing.data) unsent.load(fromGig(existing.data));
  }, [existing.data]); // eslint-disable-line react-hooks/exhaustive-deps -- once per answer

  if (id && existing.isLoading) return <Spinner full />;
  if (existing.error) return <PageError error={existing.error} />;

  const put = (patch) => setF((p) => ({ ...p, ...patch }));
  const input = (k) => (e) => put({ [k]: e.target.value });
  const setTier = (i, k) => (e) => put({ pricingTiers: f.pricingTiers.map((x, n) => (n === i ? { ...x, [k]: e.target.value } : x)) });
  const setQuestion = (i, patch) => put({ serviceRequirement: f.serviceRequirement.map((x, n) => (n === i ? { ...x, ...patch } : x)) });

  const addPhotos = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    if (f.serviceImages.length + files.length > MAX_PHOTOS) {
      setPhotoError(t("You can add up to {{n}} photos.", { n: MAX_PHOTOS }));
      return;
    }
    setPhotoError("");
    setUploading(true);
    try {
      const up = await uploadMany(files, "gigs");
      setF((p) => ({ ...p, serviceImages: [...p.serviceImages, ...up.map((x) => x.url)] }));
    } catch (err) {
      setPhotoError(getErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };
  const removePhoto = (i) =>
    put({
      serviceImages: f.serviceImages.filter((_, n) => n !== i),
      coverImage: i === f.coverImage ? 0 : i < f.coverImage ? f.coverImage - 1 : f.coverImage,
    });

  const submit = async (e) => {
    e.preventDefault();
    if (!f.serviceImages.length) {
      setPhotoError(t("Add at least one photo of your work."));
      document.getElementById("sf-photos")?.scrollIntoView({ block: "center" });
      return;
    }
    setSaving(true);
    const { where, ...rest } = f;
    const body = {
      ...rest,
      ...where,
      title: f.title.trim(),
      serviceDescription: f.serviceDescription.trim(),
      maxProjects: Number(f.maxProjects) || 1,
      pricingTiers: f.pricingTiers.map((x) => ({ ...x, price: Number(x.price), deliveryDays: Number(x.deliveryDays), revisions: Number(x.revisions) || 0 })),
      serviceRequirement: f.serviceRequirement.filter((q) => q.text?.trim()),
    };
    try {
      const { data } = id ? await newRequest.put(`/gigs/${id}`, body) : await newRequest.post("/gigs", body);
      unsent.sent();
      qc.invalidateQueries({ queryKey: ["gigs"] });
      qc.invalidateQueries({ queryKey: ["gig", data._id] });
      toast.success(id ? t("Your changes are live.") : t("Your service is live."));
      navigate(`/service/${data._id}`);
    } catch (err) {
      toast.error(getErrorMessage(err));
      setSaving(false);
    }
  };

  const subs = CATEGORIES[f.category] || [];
  return (
    <div className="sf">
      <BackLink to="/manageservices">{t("My services")}</BackLink>
      <h1>{id ? t("Edit your service") : t("Publish a service")}</h1>
      <p className="sf-lead">{t("One page, about three minutes. You can edit or pause it whenever you like.")}</p>
      <DraftNotice draft={unsent} />
      <form onSubmit={submit}>
        <section className="sf-card">
          <h2>{t("What you offer")}</h2>
          <p>{t("Start with “I will…” and say exactly what the client gets.")}</p>
          <label className="st-field">
            {t("Title")}
            <input value={f.title} onChange={input("title")} required minLength={10} maxLength={100} placeholder={t("I will design a logo for your shop")} />
          </label>
          <div className="st-form">
            <label className="st-field">
              {t("Category")}
              <select value={f.category} required onChange={(e) => put({ category: e.target.value, subCategory: "", ...(!id && { where: { ...f.where, serviceMode: defaultWhere(e.target.value).serviceMode } }) })}>
                <option value="">{t("Choose…")}</option>
                {Object.keys(CATEGORIES).map((c) => <option key={c} value={c}>{t(c)}</option>)}
              </select>
            </label>
            <label className="st-field">
              {t("Speciality")}
              <select value={f.subCategory} required disabled={!subs.length} onChange={input("subCategory")}>
                <option value="">{t("Choose…")}</option>
                {f.subCategory && !subs.includes(f.subCategory) && <option value={f.subCategory}>{t(f.subCategory)}</option>}
                {subs.map((c) => <option key={c} value={c}>{t(c)}</option>)}
              </select>
            </label>
          </div>
          <label className="st-field">
            {t("Description")}
            <textarea className="fx-area" value={f.serviceDescription} onChange={input("serviceDescription")} required minLength={30} maxLength={5000} placeholder={t("What is included, how you work, and what you need from the client.")} />
          </label>
          <div className="st-field">
            <label htmlFor="sf-tags">{t("Search words (optional)")}</label>
            <TagInput id="sf-tags" value={f.serviceSearchTags} onChange={(serviceSearchTags) => put({ serviceSearchTags })} max={8} placeholder={t("e.g. logo, bakery, packaging")} />
          </div>
        </section>

        <section className="sf-card">
          <ServiceWhere value={f.where} onChange={(where) => put({ where })} category={f.category} subCategory={f.subCategory} />
        </section>

        <section className="sf-card">
          <h2>{t("Price")}</h2>
          <p>{t("One price is enough. Add packages if you offer more than one level.")}</p>
          <div className="sf-tiers">
            {f.pricingTiers.map((x, i) => {
              const price = Number(x.price);
              return (
                <div className="sf-tier" key={i}>
                  <div className="sf-tier-head">
                    <b>{f.pricingTiers.length > 1 ? t("Package {{n}}", { n: i + 1 }) : t("Your price")}</b>
                    {f.pricingTiers.length > 1 && (
                      <button type="button" className="fx-mini is-quiet" aria-label={t("Remove package {{n}}", { n: i + 1 })} onClick={() => put({ pricingTiers: f.pricingTiers.filter((_, n) => n !== i) })}>
                        <FiTrash2 aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  {f.pricingTiers.length > 1 && <label className="st-field">{t("Name")}<input value={x.title || ""} required maxLength={60} onChange={setTier(i, "title")} /></label>}
                  <label className="st-field">{t("Price (DA)")}<input type="number" min="100" step="1" inputMode="numeric" required value={x.price ?? ""} onChange={setTier(i, "price")} /></label>
                  <p className="sf-net">{price >= 100 && feePercent !== undefined ? t("You receive {{amount}} after the {{fee}}% fee", { amount: formatDZD(Math.round(price * (1 - feePercent / 100))), fee: feePercent }) : ""}</p>
                  <label className="st-field">{t("Delivered in (days)")}<input type="number" min="1" max="365" required value={x.deliveryDays ?? ""} onChange={setTier(i, "deliveryDays")} /></label>
                  <label className="st-field">{t("Changes included")}<input type="number" min="0" max="50" value={x.revisions ?? 0} onChange={setTier(i, "revisions")} /></label>
                  <label className="st-field">{t("What is included")}<textarea className="fx-area" value={x.description || ""} maxLength={400} onChange={setTier(i, "description")} /></label>
                </div>
              );
            })}
          </div>
          {f.pricingTiers.length < 3 && (
            <button type="button" className="fx-mini" onClick={() => put({ pricingTiers: [...f.pricingTiers, tier(f.pricingTiers.length)] })}>
              <FiPlus aria-hidden="true" />{t("Add a package")}
            </button>
          )}
        </section>

        <section className="sf-card" id="sf-photos">
          <h2>{t("Photos")}</h2>
          <p>{t("Use real photos of your own work. The cover is shown in search.")}</p>
          <div className="sf-photos">
            {f.serviceImages.map((src, i) => (
              <div key={src} className={`sf-photo ${i === f.coverImage ? "is-cover" : ""}`}>
                {isVideo(src) ? <video src={src} muted /> : <img src={src} alt={t("Photo {{n}}", { n: i + 1 })} />}
                <div>
                  {i === f.coverImage ? <span>{t("Cover")}</span> : <button type="button" onClick={() => put({ coverImage: i })}>{t("Use as cover")}</button>}
                  <button type="button" aria-label={t("Remove photo {{n}}", { n: i + 1 })} onClick={() => removePhoto(i)}>×</button>
                </div>
              </div>
            ))}
            {f.serviceImages.length < MAX_PHOTOS && (
              <label className="sf-add">
                {uploading ? t("Uploading…") : t("+ Add photos")}
                <input type="file" accept="image/*" multiple disabled={uploading} onChange={addPhotos} />
              </label>
            )}
          </div>
          {photoError && <p className="sf-error" role="alert">{photoError}</p>}
        </section>

        <section className="sf-card">
          <h2>{t("Questions for the client (optional)")}</h2>
          <p>{t("Asked when they order, so you can start without a long exchange of messages.")}</p>
          <div className="fx-rows">
            {f.serviceRequirement.map((q, i) => (
              <div className="fx-row" key={q._id || i}>
                <label className="st-field">{t("Question {{n}}", { n: i + 1 })}<input value={q.text || ""} maxLength={300} onChange={(e) => setQuestion(i, { text: e.target.value })} placeholder={t("e.g. What is the name of your shop?")} /></label>
                {q.choices?.length > 0 && <p className="fx-count">{t("Choices:")} {q.choices.join(", ")}</p>}
                <div className="flex items-center justify-between gap-3 text-sm">
                  <label className="flex items-center gap-2"><input type="checkbox" checked={!!q.mandatory} onChange={(e) => setQuestion(i, { mandatory: e.target.checked })} />{t("An answer is required")}</label>
                  <button type="button" className="fx-mini is-quiet" onClick={() => put({ serviceRequirement: f.serviceRequirement.filter((_, n) => n !== i) })}><FiTrash2 aria-hidden="true" />{t("Remove")}</button>
                </div>
              </div>
            ))}
            {f.serviceRequirement.length < 6 && (
              <div>
                <button type="button" className="fx-mini" onClick={() => put({ serviceRequirement: [...f.serviceRequirement, { text: "", typeR: "Free Text", mandatory: false, choices: [] }] })}>
                  <FiPlus aria-hidden="true" />{t("Add a question")}
                </button>
              </div>
            )}
          </div>
          <div className="st-form">
            <label className="st-field">
              {t("Orders you can handle at the same time")}
              <input type="number" min="1" max="50" required value={f.maxProjects} onChange={input("maxProjects")} />
            </label>
          </div>
        </section>

        <p className="sf-note">
          {t("By publishing, you confirm the work and photos are yours and you accept the")} <Link to="/terms" target="_blank">{t("Terms of use")}</Link>. {t("Your service is visible to everyone.")}
        </p>
        <div className="sf-actions">
          <button type="button" className="btn-outline" onClick={() => navigate("/manageservices")}>{t("Cancel")}</button>
          <button type="submit" className="btn-primary" disabled={saving || uploading}>{saving ? t("Saving…") : id ? t("Save changes") : t("Publish my service")}</button>
        </div>
      </form>
    </div>
  );
};

export default ServiceForm;
