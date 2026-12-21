import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FiSearch, FiCompass, FiUsers, FiBriefcase, FiCreditCard, FiLock, FiShield, FiMessageCircle, FiArrowRight } from "react-icons/fi";
import { t, N_ } from "../../i18n";
import "./company.css";

const TOPICS = [
  { id: "start", icon: <FiCompass />, title: N_("Getting started"), text: N_("Accounts, profiles and switching modes") },
  { id: "hire", icon: <FiUsers />, title: N_("Hiring and teams"), text: N_("Projects, proposals, people and AI agents") },
  { id: "sell", icon: <FiBriefcase />, title: N_("Selling"), text: N_("Services, products, proposals and earnings") },
  { id: "pay", icon: <FiCreditCard />, title: N_("Payments"), text: N_("Held payments, milestones, refunds") },
  { id: "account", icon: <FiLock />, title: N_("Account and security"), text: N_("Passwords, verification, two-step sign-in") },
  { id: "trust", icon: <FiShield />, title: N_("Trust and safety"), text: N_("Reviews, reports and disputes") },
];

// Answers may contain [label](/path) links to site pages.
const FAQ = [
  { topic: "start", q: N_("What is FreelySlah?"), a: N_("A marketplace where you can build a team of human freelancers and AI agents for a project, book local professionals, buy fixed-price services and shop from independent sellers. Payments are held and released only when you accept the work.") },
  { topic: "start", q: N_("Can I both hire and sell with one account?"), a: N_("Yes. Use “Switch to selling” or “Switch to buying” in your account menu. Your profile, messages and orders stay the same.") },
  { topic: "start", q: N_("Which languages are available?"), a: N_("English, French and Arabic (right to left). Change the language at the bottom of any page or in the region menu at the top.") },
  { topic: "hire", q: N_("How do I post a project?"), a: N_("Open [Post a project](/createproject) and describe what you need in your own words. FreelySlah proposes a team, a schedule and a budget split. Nothing is sent to anyone until you invite them.") },
  { topic: "hire", q: N_("Should I choose people, AI agents or both?"), a: N_("People bring judgement, taste and local presence; agents are fast on well-defined tasks such as checking a brief or preparing data. The [AI agents catalog](/agents) lists what each agent can and cannot do. Many projects work best as a hybrid team.") },
  { topic: "hire", q: N_("How do I find someone near me?"), a: N_("Browse [services near you](/findservice?mode=onsite) or filter [freelancers](/findtalent) by wilaya. Each listing shows how far the professional travels.") },
  { topic: "hire", q: N_("What does a supervisor do?"), a: N_("A [supervisor](/supervisors) is an experienced professional who reviews deliveries and milestones on your behalf, useful when you can't judge the work yourself.") },
  { topic: "sell", q: N_("How do I start selling?"), a: N_("Open [Become a seller](/become-seller), complete your profile, then [publish a service](/createservice) or add products. Freelancers can also send proposals to [open projects](/findjob).") },
  { topic: "sell", q: N_("When do I get paid?"), a: N_("When the client accepts a delivery or a milestone, the amount moves to your balance in [Earnings](/wallet), where you can request a withdrawal.") },
  { topic: "sell", q: N_("Can I send a custom offer?"), a: N_("Yes. In a conversation with a client, use “Custom offer” to propose a price, a delivery time and what's included.") },
  { topic: "pay", q: N_("How are payments protected?"), a: N_("The platform holds the payment when you order. The seller is paid only after you accept the delivery. If something goes wrong, open a dispute from the order page.") },
  { topic: "pay", q: N_("Are payments real in this version?"), a: N_("Not yet. Payments run in test mode: no real money moves until FreelySlah receives the approvals needed to handle client funds.") },
  { topic: "pay", q: N_("Which payment methods are supported?"), a: N_("EDAHABIA and CIB cards through Chargily, and cash on delivery for products. Manage them in [Payment methods](/settings/billing-payments).") },
  { topic: "account", q: N_("I forgot my password"), a: N_("Use [Reset password](/forgot-password). We'll email a link valid for one hour.") },
  { topic: "account", q: N_("Why do I need to verify my email?"), a: N_("Ordering, posting projects and sending proposals need a verified address, so the other side knows they can reach you. Resend the link from [Password and security](/settings/password-security).") },
  { topic: "account", q: N_("How do I turn on two-step sign-in?"), a: N_("In [Password and security](/settings/password-security), add an authenticator app. You'll then enter a 6-digit code when you sign in.") },
  { topic: "trust", q: N_("How do I report a listing or a user?"), a: N_("Use the “Report” button on the listing or profile. The team reviews every report.") },
  { topic: "trust", q: N_("What if I'm not happy with a delivery?"), a: N_("Request a revision from the order page first. If you can't agree, open a dispute: the payment stays held until it's resolved.") },
];

const linkify = (text) => {
  const out = [];
  const rx = /\[([^\]]+)\]\((\/[^)\s]*)\)/g;
  let last = 0;
  let m;
  while ((m = rx.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(<Link key={m.index} to={m[2]}>{m[1]}</Link>);
    last = rx.lastIndex;
  }
  out.push(text.slice(last));
  return out;
};

const askAssistant = (q) => window.dispatchEvent(new CustomEvent("fs-assistant", { detail: q }));

export default function Help() {
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState(null);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FAQ.map((f) => ({ ...f, qt: t(f.q), at: t(f.a) })).filter(
      (f) => (!topic || f.topic === topic) && (!q || f.qt.toLowerCase().includes(q) || f.at.toLowerCase().includes(q))
    );
  }, [query, topic]);

  return (
    <div className="co">
      <section className="co-hero co-wrap hp-hero">
        <span className="co-eyebrow">{t("Help centre")}</span>
        <h1>{t("How can we")} <span className="hl">{t("help?")}</span></h1>
        <p className="co-lede">{t("Answers about projects, selling, payments and your account. Can't find it? Ask the assistant or write to the team.")}</p>
        <div className="hp-search" role="search">
          <FiSearch aria-hidden="true" />
          <label htmlFor="hp-q" className="sr-only">{t("Search the help centre")}</label>
          <input id="hp-q" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Search: payments, password, team…")} />
        </div>
        <div className="hp-chips">
          {[N_("payment"), N_("password"), N_("team"), N_("withdrawal")].map((c) => (
            <button key={c} type="button" aria-pressed={query === t(c)} onClick={() => setQuery(query === t(c) ? "" : t(c))}>{t(c)}</button>
          ))}
        </div>
      </section>

      <section className="co-wrap" aria-label={t("Topics")}>
        <div className="hp-topics">
          {TOPICS.map((tp) => (
            <button key={tp.id} type="button" className="hp-topic" aria-pressed={topic === tp.id} onClick={() => setTopic(topic === tp.id ? null : tp.id)}>
              <span className="ico" aria-hidden="true">{tp.icon}</span>
              <b>{t(tp.title)}</b>
              <span>{t(tp.text)}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="co-section co-wrap hp-layout" aria-labelledby="hp-faq">
        <div>
          <h2 id="hp-faq" style={{ marginBlockEnd: "1.5rem" }}>
            {topic ? t(TOPICS.find((x) => x.id === topic).title) : t("Frequently asked questions")}
          </h2>
          <p className="sr-only" aria-live="polite">{t("{{count}} answers", { count: items.length })}</p>
          {items.length ? (
            <div className="hp-faq">
              {items.map((f, i) => (
                <details key={f.q} open={i === 0 && !!(query || topic)}>
                  <summary>
                    <span>
                      <span className="hp-tag">{t(TOPICS.find((x) => x.id === f.topic).title)}</span>
                      <br />
                      {f.qt}
                    </span>
                    <i aria-hidden="true" />
                  </summary>
                  <div className="ans">{linkify(f.at)}</div>
                </details>
              ))}
            </div>
          ) : (
            <div className="hp-empty">
              <p>{t("No answer matches “{{q}}” yet.", { q: query })}</p>
              <button type="button" className="co-btn" style={{ marginBlockStart: "1rem" }} onClick={() => askAssistant(query)}>{t("Ask the assistant")}</button>
            </div>
          )}
        </div>
        <aside className="hp-side">
          <div className="hp-card">
            <h3>{t("Ask the assistant")}</h3>
            <p>{t("Get an instant answer in your language, with links to the right page.")}</p>
            <button type="button" className="co-btn is-lime" onClick={() => askAssistant("")}><FiMessageCircle aria-hidden="true" />{t("Open the assistant")}</button>
          </div>
          <div className="hp-card is-light">
            <h3>{t("Talk to the team")}</h3>
            <p>{t("For an order, a payment or your account, write to us. We usually reply within one business day.")}</p>
            <Link to="/contactus" className="co-btn is-light">{t("Contact us")}<FiArrowRight aria-hidden="true" /></Link>
          </div>
        </aside>
      </section>
    </div>
  );
}
