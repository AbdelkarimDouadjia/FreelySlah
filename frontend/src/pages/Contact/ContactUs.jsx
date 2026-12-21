import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { FiArrowRight, FiBookOpen, FiMessageCircle, FiPackage } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { userName } from "../../utils/format";
import { t, N_ } from "../../i18n";
import "../Company/company.css";
import "../Auth/auth.css";

const SUBJECTS = [N_("An order"), N_("A payment"), N_("My account"), N_("Selling on FreelySlah"), N_("Partnership"), N_("Something else")];

const ContactUs = () => {
  const { currentUser } = useAuth();
  const [form, setForm] = useState({
    name: currentUser ? userName(currentUser) : "",
    email: currentUser?.email || "",
    subject: "",
    message: "",
  });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await newRequest.post("/contact", form);
      setSent(true);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="co">
      <section className="co-hero co-wrap ct-grid">
        <div>
          <span className="co-eyebrow">{t("Contact and help")}</span>
          <h1>{t("Let's")} <span className="hl">{t("talk.")}</span></h1>
          <p className="co-lede">{t("A question about an order, a payment or your account? Send us a message and our team will answer by email, usually within one business day.")}</p>
          <div className="ct-ways">
            <button type="button" className="ct-way" onClick={() => window.dispatchEvent(new CustomEvent("fs-assistant", { detail: "" }))}>
              <span className="ico" aria-hidden="true"><FiMessageCircle /></span>
              <span><b>{t("Ask the assistant")}</b><span>{t("Instant answers, any time")}</span></span>
              <FiArrowRight aria-hidden="true" />
            </button>
            <Link to="/help" className="ct-way">
              <span className="ico" aria-hidden="true"><FiBookOpen /></span>
              <span><b>{t("Help centre")}</b><span>{t("Guides and frequent questions")}</span></span>
              <FiArrowRight aria-hidden="true" />
            </Link>
            <Link to="/orders" className="ct-way">
              <span className="ico" aria-hidden="true"><FiPackage /></span>
              <span><b>{t("A problem with an order?")}</b><span>{t("Open it to request a revision or a dispute")}</span></span>
              <FiArrowRight aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="ct-form">
          {sent ? (
            <div className="ct-sent" role="status">
              <svg className="ct-check" viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="42" /><path d="M26 43 l11 11 l21 -23" /></svg>
              <h2>{t("Message sent")}</h2>
              <p className="co-lede">{t("Thank you! We will reply to")} <b>{form.email}</b>.</p>
              <button type="button" className="co-btn is-light" onClick={() => { setSent(false); setForm({ ...form, subject: "", message: "" }); }}>{t("Send another message")}</button>
            </div>
          ) : (
            <form onSubmit={submit}>
              <div>
                <p className="auth-label" style={{ fontSize: 13.5, fontWeight: 650, marginBlockEnd: ".55rem" }}>{t("What is it about?")}</p>
                <div className="ct-topics">
                  {SUBJECTS.map((s) => (
                    <button key={s} type="button" aria-pressed={form.subject === t(s)} onClick={() => setForm({ ...form, subject: t(s) })}>{t(s)}</button>
                  ))}
                </div>
              </div>
              <div className="ct-row">
                <div className="ct-field">
                  <input id="ct-name" required minLength={2} value={form.name} onChange={set("name")} placeholder=" " autoComplete="name" />
                  <label htmlFor="ct-name">{t("Full name")}</label>
                </div>
                <div className="ct-field">
                  <input id="ct-email" type="email" required value={form.email} onChange={set("email")} placeholder=" " autoComplete="email" />
                  <label htmlFor="ct-email">{t("Email")}</label>
                </div>
              </div>
              <div className="ct-field">
                <input id="ct-subject" value={form.subject} onChange={set("subject")} placeholder=" " />
                <label htmlFor="ct-subject">{t("Subject")}</label>
              </div>
              <div className="ct-field">
                <textarea id="ct-message" required minLength={10} value={form.message} onChange={set("message")} placeholder=" " />
                <label htmlFor="ct-message">{t("Message")}</label>
                <p className="hint">{t("At least 10 characters. Include your order number if it is about an order.")}</p>
              </div>
              <button className="auth-submit" disabled={busy}>
                {busy ? <><span className="fs-spin" aria-hidden="true" />{t("Sending…")}</> : <>{t("Send message")}<FiArrowRight aria-hidden="true" /></>}
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
};

export default ContactUs;
