// What clients see: everything on the public profile, edited on one page and saved together.
import { useContext, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { FiPlus, FiTrash2 } from "react-icons/fi";
import { AuthContext } from "../../../context/AuthContext";
import PhotoPicker from "../../../components/forms/PhotoPicker.jsx";
import TagInput from "../../../components/forms/TagInput.jsx";
import { CATEGORIES } from "../../../constants/catalog";
import newRequest, { getErrorMessage } from "../../../utils/newRequest";
import upload from "../../../utils/upload";
import useDraft from "../../../hooks/useDraft";
import DraftNotice from "../../../components/DraftNotice.jsx";
import { t, N_ } from "../../../i18n";

const HOURS = [N_("More than 30 hrs/week"), N_("Less than 30 hrs/week"), N_("As needed - open to offers"), N_("None")];
const LANGUAGES = [N_("Arabic"), N_("Tamazight"), N_("French"), N_("English"), N_("Spanish"), N_("German"), N_("Italian"), N_("Turkish"), N_("Chinese")];
const LEVELS = [N_("Beginner"), N_("Conversational"), N_("Fluent"), N_("Native or Bilingual")];
const SKILLS = Object.values(CATEGORIES).flat();
/** Suggestions from the fields the person already works in, or from every field. */
const related = (skills) => {
  const own = Object.values(CATEGORIES).filter((subs) => subs.some((s) => skills.includes(s))).flat();
  return own.length ? own : SKILLS;
};
const YEAR = new Date().getFullYear();
const str = (v) => (v === null || v === undefined ? "" : String(v));

const EMPTY = {
  userLanguages: { language: "", proficiency: "Fluent" },
  userEducation: { school: "", degree: "", fieldOfStudy: "", startYear: "", endYear: "", description: "" },
  workExperience: { title: "", company: "", startYear: "", endYear: "", description: "" },
  userProjects: { title: "", role: "", description: "", images: [], coverImage: "" },
};
// a row without its main field is not saved
const MAIN = { userLanguages: "language", userEducation: "school", workExperience: "title", userProjects: "title" };
const LISTS = Object.keys(EMPTY);

const fromUser = (u) => {
  const p = u.userProfile?.[0] || {};
  return {
    img: u.img && u.img !== "null" ? u.img : "",
    displayName: str(u.displayName),
    profileTitle: u.profileTitle || u.userOccupation || "",
    desc: str(u.desc),
    hourlyRateFrom: u.hourlyRateFrom ? String(u.hourlyRateFrom) : "",
    hourlyRateTo: u.hourlyRateTo ? String(u.hourlyRateTo) : "",
    availability: str(u.availability),
    storeName: str(u.userStore?.storeName),
    storeDesc: str(u.userStore?.storeDesc),
    skills: (p.userSkills || []).map((s) => s.skill).filter(Boolean),
    ...Object.fromEntries(LISTS.map((k) => [k, (p[k] || []).map((row) => ({ ...EMPTY[k], ...row }))])),
  };
};

const Section = ({ id, title, text, children }) => (
  <section className="st-card" aria-labelledby={id}>
    <div className="st-card-head">
      <div>
        <h3 id={id} className="st-card-title">{title}</h3>
        {text && <p>{text}</p>}
      </div>
    </div>
    {children}
  </section>
);
Section.propTypes = { id: PropTypes.string, title: PropTypes.node, text: PropTypes.node, children: PropTypes.node };

/** A list whose rows can be added, edited in place and removed. */
const Rows = ({ rows, onChange, empty, add, children }) => (
  <div className="fx-rows">
    {rows.map((row, i) => (
      <div className="fx-row" key={row._id || i}>
        {children(row, (patch) => onChange((all) => all.map((r, n) => (n === i ? { ...r, ...patch } : r))), i)}
        <div className="fx-row-foot">
          <button type="button" className="fx-mini is-quiet" onClick={() => onChange((all) => all.filter((_, n) => n !== i))}>
            <FiTrash2 aria-hidden="true" />{t("Remove")}
          </button>
        </div>
      </div>
    ))}
    <div>
      <button type="button" className="fx-mini" onClick={() => onChange((all) => [...all, { ...empty }])}><FiPlus aria-hidden="true" />{add}</button>
    </div>
  </div>
);
Rows.propTypes = { rows: PropTypes.array, onChange: PropTypes.func, empty: PropTypes.object, add: PropTypes.node, children: PropTypes.func };

const Text = ({ label, value, onChange, max = 100, ...rest }) => (
  <label className="st-field">{label}<input value={value || ""} maxLength={max} onChange={(e) => onChange(e.target.value)} {...rest} /></label>
);
Text.propTypes = { label: PropTypes.node, value: PropTypes.string, onChange: PropTypes.func, max: PropTypes.number };

const Area = ({ label, value, onChange, max = 600, ...rest }) => (
  <label className="st-field">{label}<textarea className="fx-area" value={value || ""} maxLength={max} onChange={(e) => onChange(e.target.value)} {...rest} /></label>
);
Area.propTypes = Text.propTypes;

const Pick = ({ label, value, onChange, options, none }) => (
  <label className="st-field">
    {label}
    <select value={value || ""} onChange={(e) => onChange(e.target.value)}>
      {none && <option value="">{none}</option>}
      {value && !options.includes(value) && <option value={value}>{t(value)}</option>}
      {options.map((o) => <option key={o} value={o}>{t(o)}</option>)}
    </select>
  </label>
);
Pick.propTypes = { label: PropTypes.node, value: PropTypes.string, onChange: PropTypes.func, options: PropTypes.array, none: PropTypes.node };

const Years = ({ row, change }) => (
  <>
    <Text label={t("From (year)")} type="number" min="1950" max={YEAR + 1} value={str(row.startYear)} onChange={(startYear) => change({ startYear })} />
    <Text label={t("To (year)")} type="number" min="1950" max={YEAR + 10} value={str(row.endYear)} onChange={(endYear) => change({ endYear })} placeholder={t("Leave empty if ongoing")} />
  </>
);
Years.propTypes = { row: PropTypes.object, change: PropTypes.func };

const EditProfile = () => {
  const { currentUser, updateUser } = useContext(AuthContext);
  const saved = useMemo(() => fromUser(currentUser), [currentUser]);
  const [f, setF, unsent] = useDraft("profile", saved, { saved: true });
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [busyRow, setBusyRow] = useState(-1);
  const seller = currentUser.isSeller;
  const changed = JSON.stringify(f) !== JSON.stringify(saved);
  const put = (k) => (v) => setF((p) => ({ ...p, [k]: typeof v === "function" ? v(p[k]) : v }));

  const submit = async (e) => {
    e.preventDefault();
    if (f.hourlyRateFrom && f.hourlyRateTo && Number(f.hourlyRateTo) < Number(f.hourlyRateFrom)) {
      toast.error(t("The highest rate must be above the lowest one."));
      return;
    }
    setSaving(true);
    const title = f.profileTitle.trim();
    const lists = Object.fromEntries(LISTS.map((k) => [k, f[k].filter((row) => str(row[MAIN[k]]).trim())]));
    const body = {
      img: f.img,
      displayName: f.displayName.trim(),
      profileTitle: title,
      userOccupation: title,
      desc: f.desc.trim(),
      userProfile: [{ ...(currentUser.userProfile?.[0] || {}), ...lists, userSkills: f.skills.map((skill) => ({ skill })) }],
    };
    if (seller) {
      Object.assign(body, { hourlyRateFrom: f.hourlyRateFrom, hourlyRateTo: f.hourlyRateTo, availability: f.availability });
      if (f.storeName.trim() || currentUser.userStore?.storeName) {
        body.userStore = { ...(currentUser.userStore || {}), storeName: f.storeName.trim(), storeDesc: f.storeDesc.trim() };
      }
    }
    try {
      const { data } = await newRequest.put(`/users/${currentUser._id}`, body);
      updateUser(data);
      unsent.savedAs(fromUser(data), f);
      toast.success(t("Your profile is saved."));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const addWorkPhoto = (i, change) => async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusyRow(i);
    try {
      const url = await upload(file, "portfolio");
      change({ coverImage: url, images: [url] });
    } catch (err) {
      toast.error(getErrorMessage(err, N_("The photo could not be uploaded. Please try again.")));
    }
    setBusyRow(-1);
  };

  return (
    <div data-testid="edit-profile">
      <h2 className="st-title">{t("My Profile")}</h2>
      <p className="st-lead">
        {t("This is what clients see before they contact you.")} <Link className="underline font-semibold" to={`/profile/${currentUser._id}`}>{t("See my public profile")}</Link>
      </p>
      <DraftNotice draft={unsent} />
      <form onSubmit={submit}>
        <Section id="ep-main" title={t("Introduction")}>
          <PhotoPicker user={currentUser} value={f.img} onChange={put("img")} onBusy={setPhotoBusy} />
          <div className="st-form my-4">
            <Text label={t("Job title")} value={f.profileTitle} onChange={put("profileTitle")} max={80} placeholder={t("e.g. Plumber, Web developer, Translator")} />
            <Text label={t("Name shown to others (optional)")} value={f.displayName} onChange={put("displayName")} max={60} placeholder={`${currentUser.fname} ${currentUser.lname}`} />
          </div>
          <Area label={t("About you")} value={f.desc} onChange={put("desc")} max={1500} placeholder={t("Your experience, how you work, and what clients can expect.")} />
          <p className="fx-count" dir="ltr">{f.desc.length} / 1500</p>
        </Section>

        {seller && (
          <Section id="ep-rate" title={t("Rate and time")} text={t("A guide for clients. Each service and proposal has its own price.")}>
            <div className="st-form">
              <Text label={t("Hourly rate from (DA)")} type="number" min="0" value={f.hourlyRateFrom} onChange={put("hourlyRateFrom")} />
              <Text label={t("Hourly rate to (DA)")} type="number" min="0" value={f.hourlyRateTo} onChange={put("hourlyRateTo")} />
              <Pick label={t("Availability")} value={f.availability} onChange={put("availability")} options={HOURS} none={t("Not specified")} />
            </div>
          </Section>
        )}

        {seller && (currentUser.freelancerType === "product" || currentUser.userStore?.storeName) && (
          <Section id="ep-shop" title={t("My shop")}>
            <div className="grid gap-4">
              <Text label={t("Shop name")} value={f.storeName} onChange={put("storeName")} max={80} />
              <Area label={t("About the shop")} value={f.storeDesc} onChange={put("storeDesc")} max={1000} />
            </div>
          </Section>
        )}

        <Section id="ep-skills" title={t("Skills")} text={t("Up to 15. We use them to suggest projects that fit you.")}>
          <TagInput id="ep-skill" label={t("Skills")} value={f.skills} onChange={put("skills")} max={15} suggestions={related(f.skills)} placeholder={t("e.g. React, Tiling, Sewing")} />
        </Section>

        <Section id="ep-work" title={t("Portfolio")} text={t("Show finished work. One good photo says more than a page of text.")}>
          <Rows rows={f.userProjects} onChange={put("userProjects")} empty={EMPTY.userProjects} add={t("Add a piece of work")}>
            {(row, change, i) => (
              <>
                {row.coverImage && <img src={row.coverImage} alt="" />}
                <label className="fx-mini">
                  {busyRow === i ? t("Uploading…") : row.coverImage ? t("Change photo") : t("Add a photo")}
                  <input type="file" accept="image/*" disabled={busyRow >= 0} onChange={addWorkPhoto(i, change)} />
                </label>
                <Text label={t("Title")} value={row.title} onChange={(title) => change({ title })} max={120} />
                <Area label={t("What you did")} value={row.description} onChange={(description) => change({ description })} />
              </>
            )}
          </Rows>
        </Section>

        <Section id="ep-xp" title={t("Work experience")}>
          <Rows rows={f.workExperience} onChange={put("workExperience")} empty={EMPTY.workExperience} add={t("Add a job")}>
            {(row, change) => (
              <>
                <div className="st-form">
                  <Text label={t("Job title")} value={row.title} onChange={(title) => change({ title })} />
                  <Text label={t("Company")} value={row.company} onChange={(company) => change({ company })} />
                  <Years row={row} change={change} />
                </div>
                <Area label={t("What you did")} value={row.description} onChange={(description) => change({ description })} />
              </>
            )}
          </Rows>
        </Section>

        <Section id="ep-edu" title={t("Education and training")}>
          <Rows rows={f.userEducation} onChange={put("userEducation")} empty={EMPTY.userEducation} add={t("Add a school or course")}>
            {(row, change) => (
              <div className="st-form">
                <Text label={t("School or centre")} value={row.school} onChange={(school) => change({ school })} max={120} />
                <Text label={t("Diploma or certificate")} value={row.degree} onChange={(degree) => change({ degree })} />
                <Text label={t("Subject")} value={row.fieldOfStudy} onChange={(fieldOfStudy) => change({ fieldOfStudy })} />
                <Years row={row} change={change} />
              </div>
            )}
          </Rows>
        </Section>

        <Section id="ep-lang" title={t("Languages")}>
          <Rows rows={f.userLanguages} onChange={put("userLanguages")} empty={EMPTY.userLanguages} add={t("Add a language")}>
            {(row, change) => (
              <div className="st-form">
                <Pick label={t("Language")} value={row.language} onChange={(language) => change({ language })} options={LANGUAGES} none={t("Choose…")} />
                <Pick label={t("Level")} value={row.proficiency} onChange={(proficiency) => change({ proficiency })} options={LEVELS} />
              </div>
            )}
          </Rows>
        </Section>

        {changed && (
          <div className="fx-savebar">
            <span>{t("You have unsaved changes")}</span>
            <button type="submit" disabled={saving || photoBusy || busyRow >= 0}>{saving ? t("Saving…") : t("Save profile")}</button>
          </div>
        )}
      </form>
    </div>
  );
};

export default EditProfile;
