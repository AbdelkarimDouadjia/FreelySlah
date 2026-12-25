import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { t, N_ } from "../../i18n";
import { formatDate } from "../../utils/format";
import "./company.css";

const UPDATED = "2026-12-24";

const DOCS = {
  terms: {
    eyebrow: N_("Terms of use"),
    title: N_("The rules of working together"),
    lede: N_("Plain-language terms for clients, freelancers, shops and supervisors on FreelySlah."),
    summary: [
      N_("You keep ownership of what you create until it is paid for and delivered."),
      N_("Payments are held by the platform and released when the client accepts the work."),
      N_("AI agents are labelled as agents; a person always reviews and accepts their work."),
      N_("In this version payments run in test mode: no real money moves."),
    ],
    sections: [
      { id: "accounts", title: N_("Your account"), body: [N_("You need to be at least 18 years old, give accurate information and keep your password private. One person or business per account. You are responsible for what happens under your account."), N_("Ordering, posting projects and sending proposals need a verified email address.")] },
      { id: "using", title: N_("Using FreelySlah"), body: [N_("Clients describe projects, order services and buy products. Freelancers, shops and supervisors offer their work. FreelySlah connects them, proposes teams and provides the workspace, messages and payments, but is not a party to the contract between client and seller."), N_("Don't use the platform to deal outside it after meeting here, to post illegal, misleading or stolen content, or to harass anyone.")] },
      { id: "agents", title: N_("AI agents"), body: [N_("Agents perform well-defined tasks and show what they can and cannot do and their price. Their output can contain mistakes: the client, or a supervisor they choose, reviews and accepts it like any other delivery.")] },
      { id: "payments", title: N_("Orders and payments"), body: [N_("When you order, the payment is held by the platform. It is released to the seller when you accept the delivery or milestone."), N_("In this version payments run in test mode. Live payments will only be switched on after the necessary legal and banking approvals.")] },
      { id: "disputes", title: N_("Revisions, refunds and disputes"), body: [N_("Ask for a revision from the order page first. If you can't agree, either side can open a dispute; the payment stays held while the team reviews the messages and files on the order, then decides on a release, a partial refund or a full refund.")] },
      { id: "content", title: N_("Content and ownership"), body: [N_("Sellers keep the rights to their work until the order is paid and delivered; the client then receives the rights described in the listing or offer. You allow FreelySlah to display what you publish (profiles, listings, reviews) in order to run the service.")] },
      { id: "ending", title: N_("Suspension and closing an account"), body: [N_("We may suspend accounts that break these terms, after a warning where possible. You can close your account at any time from the contact page; open orders must be completed or refunded first.")] },
      { id: "changes", title: N_("Changes and contact"), body: [N_("We'll announce important changes on the News page before they apply. Questions about these terms: use the contact page.")] },
    ],
  },
  privacy: {
    eyebrow: N_("Privacy policy"),
    title: N_("Your data, in plain words"),
    lede: N_("What we collect, why, who sees it, and how to have it corrected or deleted."),
    summary: [
      N_("We collect what's needed to run your account, your orders and your projects."),
      N_("We don't sell your data and we don't show third-party ads."),
      N_("One cookie keeps you signed in; there are no advertising trackers."),
      N_("You can ask for a copy, a correction or the deletion of your data."),
    ],
    sections: [
      { id: "collect", title: N_("What we collect"), body: [N_("Account details (name, email, country, password stored as a hash), your profile and listings, projects, messages, files you upload, orders, reviews and payment records. For local services, the approximate location you choose to share."), N_("When a page breaks, we record the error, the page and the type of browser, without your name or your account.")] },
      { id: "why", title: N_("Why we use it"), body: [N_("To run your account, match projects with people and agents, process orders and payments, send the emails you need (verification, receipts, password resets), prevent fraud and abuse, and improve the service with aggregate statistics.")] },
      { id: "assistant", title: N_("The assistant and AI features"), body: [N_("When you use the assistant, your questions, the page you are on, your interface language and whether you are buying or selling are sent to an AI provider to write the answer. It does not receive your email, orders, messages or payment details. Don't type personal or payment information into it."), N_("The lists shown under an answer, such as services or what waits on you, come from our own server. They are not sent to that provider."), N_("Project analysis sends the brief you write to an AI provider when one is configured, otherwise it runs on built-in rules.")] },
      { id: "share", title: N_("Who sees it"), body: [N_("The people you work with see your public profile and what you send them. Payment providers receive what they need to process a payment. Hosting, email and AI providers process data on our behalf. We share data with authorities only when the law requires it.")] },
      { id: "cookies", title: N_("Cookies"), body: [N_("We use one essential cookie to keep you signed in, and your browser stores your language, region and cart, and what you haven't sent yet until you close the tab or sign out. There are no advertising or cross-site tracking cookies.")] },
      { id: "keep", title: N_("How long we keep it"), body: [N_("While your account is open, then only what the law requires us to keep (for example payment records). Deleted messages and files are removed from backups on their normal rotation."), N_("What you give to an AI agent and what it returns are kept for 180 days, or until you delete the run. Closing your account deletes them at once.")] },
      { id: "rights", title: N_("Your rights"), body: [N_("You can access, correct, export or delete your data, and object to some uses. Most details can be changed in Settings; for anything else, write to us from the contact page and we'll answer within 30 days.")] },
      { id: "security", title: N_("Security"), body: [N_("Passwords are hashed, connections are encrypted, uploads are checked, and administrators use two-step sign-in. No system is perfect: if a breach affects you, we'll tell you without undue delay.")] },
    ],
  },
};

export default function Legal({ doc }) {
  const d = DOCS[doc];
  const [active, setActive] = useState(d.sections[0].id);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(e.target.id)),
      { rootMargin: "-30% 0px -60% 0px" }
    );
    d.sections.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, [d]);

  return (
    <div className="co">
      <span className="lg-progress" aria-hidden="true" />
      <section className="co-hero co-wrap">
        <span className="co-eyebrow">{t(d.eyebrow)}</span>
        <h1 style={{ maxInlineSize: "18ch" }}>{t(d.title)}</h1>
        <p className="co-lede">{t(d.lede)}</p>
        <div className="lg-meta">
          <span>{t("Last updated")}: <time dateTime={UPDATED}>{formatDate(UPDATED)}</time></span>
          <span>{doc === "terms" ? <Link to="/privacy">{t("Read the privacy policy")}</Link> : <Link to="/terms">{t("Read the terms of use")}</Link>}</span>
        </div>
      </section>
      <div className="co-wrap lg-layout">
        <nav className="lg-toc" aria-label={t("On this page")}>
          <p>{t("On this page")}</p>
          {d.sections.map((s) => (
            <a key={s.id} href={`#${s.id}`} aria-current={active === s.id}>{t(s.title)}</a>
          ))}
        </nav>
        <article className="lg-doc">
          <div className="lg-summary">
            <b>{t("The short version")}</b>
            <ul>{d.summary.map((s) => <li key={s}>{t(s)}</li>)}</ul>
          </div>
          {d.sections.map((s) => (
            <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`}>
              <h2 id={`${s.id}-h`}>{t(s.title)}</h2>
              {s.body.map((p) => <p key={p}>{t(p)}</p>)}
            </section>
          ))}
          <section>
            <p>{t("Questions?")} <Link to="/contactus">{t("Contact the FreelySlah team")}</Link> · <Link to="/help">{t("Visit the help centre")}</Link></p>
          </section>
        </article>
      </div>
    </div>
  );
}
Legal.propTypes = { doc: PropTypes.oneOf(["terms", "privacy"]).isRequired };
