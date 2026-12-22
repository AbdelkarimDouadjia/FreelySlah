// Identity, experience level and linked accounts: everything here is read from and saved to the account.
import { useContext, useState } from "react";
import { toast } from "react-toastify";
import { FiCheck, FiEdit2, FiShield } from "react-icons/fi";
import { FaGithub, FaStackOverflow, FaDribbble, FaXTwitter, FaLinkedin } from "react-icons/fa6";
import { AuthContext } from "../../../context/AuthContext";
import newRequest, { getErrorMessage } from "../../../utils/newRequest";
import { formatDate } from "../../../utils/format";
import { t, N_ } from "../../../i18n";

const ID_TYPES = [
  ["Passport", N_("Passport")],
  ["Driver License", N_("Driver's License")],
  ["National ID", N_("National ID")],
];
const LEVELS = [
  { id: "entry", label: N_("Entry level"), text: N_("I am relatively new to this field"), bars: 1 },
  { id: "intermediate", label: N_("Intermediate"), text: N_("I have substantial experience in this field"), bars: 2 },
  { id: "expert", label: N_("Expert"), text: N_("I have comprehensive and deep expertise in this field"), bars: 3 },
];
const NETWORKS = [
  { id: "github", label: "GitHub", icon: FaGithub, placeholder: "https://github.com/you" },
  { id: "linkedin", label: "LinkedIn", icon: FaLinkedin, placeholder: "https://www.linkedin.com/in/you" },
  { id: "dribbble", label: "Dribbble", icon: FaDribbble, placeholder: "https://dribbble.com/you" },
  { id: "stackoverflow", label: "Stack Overflow", icon: FaStackOverflow, placeholder: "https://stackoverflow.com/users/…" },
  { id: "twitter", label: "X (Twitter)", icon: FaXTwitter, placeholder: "https://x.com/you" },
];

const day = (v) => (v ? String(v).slice(0, 10) : "");

const ProfileSettings = () => {
  const { currentUser, updateUser } = useContext(AuthContext);
  const [editingId, setEditingId] = useState(false);
  const [saving, setSaving] = useState("");
  const [links, setLinks] = useState(() => ({ ...(currentUser.linkedAccounts || {}) }));
  const verified = !!currentUser.isIdVerified;

  const save = async (key, body, done) => {
    setSaving(key);
    try {
      const res = await newRequest.put(`/users/${currentUser._id}`, body);
      updateUser(res.data);
      done?.(res.data);
      toast.success(t("Saved."));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving("");
    }
  };

  const submitId = (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    save("id", body, () => setEditingId(false));
  };

  const savedLinks = currentUser.linkedAccounts || {};
  const linksChanged = NETWORKS.some((n) => (links[n.id] || "") !== (savedLinks[n.id] || ""));

  const facts = [
    [N_("ID Type"), currentUser.userIdType ? t(ID_TYPES.find(([v]) => v === currentUser.userIdType)?.[1] || currentUser.userIdType) : ""],
    [N_("ID Number"), currentUser.userIdNumber],
    [N_("Issued Date"), currentUser.userIssuedD ? formatDate(currentUser.userIssuedD) : ""],
    [N_("Expired Date"), currentUser.userExpiredD ? formatDate(currentUser.userExpiredD) : ""],
  ];

  return (
    <div>
      <h2 className="st-title">{t("Trust and links")}</h2>
      <p className="st-lead">{t("These details build trust with clients. Your ID number is only seen by our review team, never shown on your profile.")}</p>

      <section className="st-card" aria-labelledby="st-id">
        <div className="st-card-head">
          <div>
            <h3 id="st-id" className="st-card-title">{t("Identity Verification")}</h3>
            <p>{verified ? t("Checked by our team. Contact support if something changed.") : t("Optional. Add an official document and our team checks it; your profile then shows a verified badge.")}</p>
          </div>
          {verified ? (
            <span className="st-badge is-ok"><FiShield aria-hidden="true" />{t("Verified")}</span>
          ) : currentUser.userIdNumber ? (
            <span className="st-badge is-wait">{t("Waiting for review")}</span>
          ) : (
            <span className="st-badge is-off">{t("Not added")}</span>
          )}
        </div>

        {editingId && !verified ? (
          <form onSubmit={submitId}>
            <div className="st-form">
              <label className="st-field">
                {t("ID Type")}
                <select name="userIdType" defaultValue={currentUser.userIdType || ""} required>
                  <option value="">{t("Select ID Type")}</option>
                  {ID_TYPES.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}
                </select>
              </label>
              <label className="st-field">
                {t("ID Number")}
                <input name="userIdNumber" defaultValue={currentUser.userIdNumber || ""} required maxLength={40} autoComplete="off" />
              </label>
              <label className="st-field">
                {t("Issued Date")}
                <input type="date" name="userIssuedD" defaultValue={day(currentUser.userIssuedD)} />
              </label>
              <label className="st-field">
                {t("Expired Date")}
                <input type="date" name="userExpiredD" defaultValue={day(currentUser.userExpiredD)} />
              </label>
            </div>
            <div className="st-actions">
              <button className="st-btn is-ink" type="submit" disabled={saving === "id"}>{saving === "id" ? t("Saving…") : t("Save")}</button>
              <button className="st-btn" type="button" onClick={() => setEditingId(false)}>{t("Cancel")}</button>
            </div>
          </form>
        ) : (
          <>
            <dl className="st-facts">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt>{t(label)}</dt>
                  <dd className={value ? "" : "is-empty"}>{value || t("Not added")}</dd>
                </div>
              ))}
            </dl>
            {!verified && (
              <div className="st-actions">
                <button className="st-btn" type="button" onClick={() => setEditingId(true)}>
                  <FiEdit2 aria-hidden="true" />{currentUser.userIdNumber ? t("Edit") : t("Add a document")}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <section className="st-card" aria-labelledby="st-level">
        <div className="st-card-head">
          <div>
            <h3 id="st-level" className="st-card-title">{t("Experience Level")}</h3>
            <p>{t("Shown to clients next to your proposals.")}</p>
          </div>
        </div>
        <div className="st-levels" role="radiogroup" aria-labelledby="st-level">
          {LEVELS.map((l) => {
            const on = currentUser.experienceLevel === l.id;
            return (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={on}
                className="st-level"
                disabled={saving === "level"}
                onClick={() => !on && save("level", { experienceLevel: l.id })}
              >
                <span className="st-bars" aria-hidden="true">
                  {[1, 2, 3].map((b) => <i key={b} className={b <= l.bars ? "on" : ""} />)}
                </span>
                <b>{t(l.label)}</b>
                <span>{t(l.text)}</span>
                {on && <span className="st-tick" aria-hidden="true"><FiCheck /></span>}
              </button>
            );
          })}
        </div>
      </section>

      <section className="st-card" aria-labelledby="st-links">
        <div className="st-card-head">
          <div>
            <h3 id="st-links" className="st-card-title">{t("Linked Accounts")}</h3>
            <p>{t("Paste the full address of each profile you want to share. Leave a field empty to remove it.")}</p>
          </div>
        </div>
        <form
          className="st-links"
          onSubmit={(e) => {
            e.preventDefault();
            save("links", { linkedAccounts: links });
          }}
        >
          {NETWORKS.map(({ id, label, icon: Icon, placeholder }) => (
            <label key={id} className={`st-linkrow${links[id] ? " is-set" : ""}`}>
              <span className="st-net" aria-hidden="true"><Icon /></span>
              <span className="st-field">
                {label}
                <input
                  type="url"
                  inputMode="url"
                  pattern="https://.*"
                  maxLength={200}
                  placeholder={placeholder}
                  value={links[id] || ""}
                  onChange={(e) => setLinks((p) => ({ ...p, [id]: e.target.value }))}
                />
              </span>
            </label>
          ))}
          <div className="st-actions">
            <button className="st-btn is-ink" type="submit" disabled={!linksChanged || saving === "links"}>
              {saving === "links" ? t("Saving…") : t("Save links")}
            </button>
            {linksChanged && (
              <button className="st-btn" type="button" onClick={() => setLinks({ ...savedLinks })}>{t("Undo changes")}</button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
};

export default ProfileSettings;
