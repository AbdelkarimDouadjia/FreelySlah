import { useId, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
  FiArrowRight, FiCheck, FiCheckCircle, FiDollarSign, FiGlobe, FiLayers, FiMapPin,
  FiMessageCircle, FiShield, FiStar, FiUser, FiUsers,
} from "react-icons/fi";
import { Modal } from "../../components/ui";
import { useAuth } from "../../context/AuthContext.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { formatDZD, jobTitle } from "../../utils/format";
import { t, N_ } from "../../i18n";
import { gsap, useGSAP, MOTION_OK } from "../../motion";
import "../Company/company.css";
import "./becomeSeller.css";

// Used until /meta/stats answers; the server's PLATFORM_FEE_PERCENT and MIN_WITHDRAWAL win.
const DEFAULT_FEE = 10;
const DEFAULT_MIN_WITHDRAWAL = 1000;

const PATHS = [
  {
    type: "service",
    img: "/scenes/seller-editor.webp",
    title: N_("Online services"),
    text: N_("Design, code, writing, translation, tutoring. Work from anywhere and deliver through FreelySlah."),
    tags: [N_("Fixed-price packages"), N_("Revisions"), N_("Files delivered in the order")],
    cta: N_("Sell services"),
  },
  {
    type: "service",
    img: "/scenes/seller-gardener.webp",
    title: N_("Visits and local trades"),
    text: N_("Plumbing, electrical work, gardening, cleaning, moving. Clients nearby book a time and you go to them."),
    tags: [N_("Booking calendar"), N_("How far you travel"), N_("Search by wilaya")],
    cta: N_("Offer visits"),
  },
  {
    type: "product",
    img: "/scenes/seller-clothes.webp",
    title: N_("A products shop"),
    text: N_("Handmade, new or used. Open your own store and sell across Algeria, with cash on delivery if you like."),
    tags: [N_("Your own store page"), N_("Cash on delivery"), N_("Order tracking")],
    cta: N_("Open a shop"),
  },
];

const STEPS = [
  { icon: <FiUser />, title: N_("Set up your profile"), text: N_("Add a photo, your skills, your city and the languages you speak. Verifying your ID adds a badge to your profile.") },
  { icon: <FiLayers />, title: N_("Publish a listing"), text: N_("Describe what you offer, set your packages with prices and delivery times, and add photos of your work.") },
  { icon: <FiMessageCircle />, title: N_("Talk and deliver"), text: N_("Clients message you, order and pay before you start. Deliver files or visit them, all tracked in the order.") },
  { icon: <FiDollarSign />, title: N_("Get paid"), text: N_("When the client accepts the work, the money moves to your wallet. Withdraw it to CCP, BaridiMob or a bank account.") },
];

const PERKS = [
  { icon: <FiMapPin />, title: N_("Clients near you"), text: N_("Search by wilaya and distance brings local clients straight to your listings.") },
  { icon: <FiGlobe />, title: N_("Speak their language"), text: N_("FreelySlah works in Arabic, French and English, on phone and computer.") },
  { icon: <FiStar />, title: N_("Reviews you earned"), text: N_("Only clients who paid for an order can review it, so your rating means something.") },
  { icon: <FiShield />, title: N_("Fair when things go wrong"), text: N_("If an order goes badly, an admin reads the order and the messages before deciding.") },
  { icon: <FiUsers />, title: N_("Join bigger projects"), text: N_("Clients planning larger projects can invite you into a team with other freelancers and AI agents.") },
];

function Calculator({ fee, minWithdrawal }) {
  const id = useId();
  const [price, setPrice] = useState(6500);
  const [orders, setOrders] = useState(8);
  const gross = price * orders;
  const cut = Math.round((gross * fee) / 100);
  const keep = gross - cut;

  return (
    <div className="bs-calc" data-reveal>
      <div className="bs-calc-copy">
        <span className="co-eyebrow">{t("Earnings")}</span>
        <h2 id={`${id}-h`}>{t("What could you earn?")}</h2>
        <p>{t("Move the sliders. The fee is only taken from orders that are paid and accepted, never from your listings.")}</p>
        <label className="bs-range" htmlFor={`${id}-price`}>
          <span>{t("Price per order")}<b>{formatDZD(price)}</b></span>
          <input id={`${id}-price`} type="range" min="1000" max="50000" step="500" value={price}
            onChange={(e) => setPrice(Number(e.target.value))} style={{ "--v": (price - 1000) / 49000 }} />
        </label>
        <label className="bs-range" htmlFor={`${id}-orders`}>
          <span>{t("Orders per month")}<b>{orders}</b></span>
          <input id={`${id}-orders`} type="range" min="1" max="40" step="1" value={orders}
            onChange={(e) => setOrders(Number(e.target.value))} style={{ "--v": (orders - 1) / 39 }} />
        </label>
      </div>
      <div className="bs-calc-result" aria-live="polite" aria-labelledby={`${id}-h`}>
        <small>{t("You keep each month")}</small>
        <output key={keep} className="bs-keep">{formatDZD(keep)}</output>
        <dl>
          <div><dt>{t("Clients pay")}</dt><dd>{formatDZD(gross)}</dd></div>
          <div><dt>{t("FreelySlah fee ({{fee}}%)", { fee })}</dt><dd>− {formatDZD(cut)}</dd></div>
          <div className="is-total"><dt>{t("Your earnings")}</dt><dd>{formatDZD(keep)}</dd></div>
        </dl>
        <p>{t("Withdraw from your wallet once you have {{amount}}.", { amount: formatDZD(minWithdrawal) })}</p>
      </div>
    </div>
  );
}
Calculator.propTypes = { fee: PropTypes.number.isRequired, minWithdrawal: PropTypes.number.isRequired };

const BecomeSeller = () => {
  const navigate = useNavigate();
  const scope = useRef(null);
  const { currentUser, updateUser } = useAuth();
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);

  const stats = useQuery({ queryKey: ["public-stats"], queryFn: async () => (await newRequest.get("/meta/stats")).data });
  const sellers = useQuery({
    queryKey: ["become-seller-faces"],
    queryFn: async () => (await newRequest.get("/users", { params: { sort: "rating", limit: 10 } })).data,
  });
  const fee = stats.data?.feePercent ?? DEFAULT_FEE;
  const minWithdrawal = stats.data?.minWithdrawal ?? DEFAULT_MIN_WITHDRAWAL;
  const faces = useMemo(() => {
    const list = Array.isArray(sellers.data) ? sellers.data : [];
    return list.filter((u) => u.img && u.isSeller).slice(0, 10);
  }, [sellers.data]);

  const sample = 6500;
  const sampleKeep = sample - Math.round((sample * fee) / 100);

  const become = async (freelancerType) => {
    if (!currentUser) return navigate("/signup?as=work");
    if (currentUser.isSeller) return navigate("/homefreelancer");
    setBusy(true);
    try {
      const res = await newRequest.put("/users/me/mode", { isSeller: true, freelancerType });
      updateUser(res.data);
      toast.success(t("You are now a seller! Let's create your first listing."));
      navigate(freelancerType === "product" ? "/createproduct" : "/createservice");
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const start = () => {
    if (!currentUser) return navigate("/signup?as=work");
    if (currentUser.isSeller) return navigate("/homefreelancer");
    if (currentUser.freelancerType) return become(currentUser.freelancerType);
    return setChoosing(true);
  };

  const startLabel = !currentUser ? t("Create a free account") : currentUser.isSeller ? t("Go to my seller desk") : t("Start selling");

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        gsap.from(".bs-shot", { clipPath: "inset(100% 0 0 0)", duration: 1, ease: "expo.out", stagger: 0.1, clearProps: "clipPath" });
        gsap.from(".bs-chip", { y: 24, opacity: 0, scale: 0.92, duration: 0.7, ease: "back.out(1.6)", stagger: 0.12, delay: 0.45, clearProps: "transform,opacity" });
        gsap.from(".bs-path", { y: 70, opacity: 0, duration: 1.1, ease: "expo.out", stagger: 0.12, clearProps: "transform,opacity", scrollTrigger: { trigger: ".bs-paths", start: "top 85%", once: true } });
        gsap.from(".bs-step", { y: 40, opacity: 0, duration: 0.9, ease: "expo.out", stagger: 0.1, clearProps: "transform,opacity", scrollTrigger: { trigger: ".bs-steps", start: "top 85%", once: true } });
        gsap.fromTo(".bs-steps", { "--p": 0 }, { "--p": 1, ease: "none", scrollTrigger: { trigger: ".bs-steps", start: "top 80%", end: "bottom 55%", scrub: true } });
        gsap.from(".bs-perk, .bs-photo", { y: 50, opacity: 0, duration: 1, ease: "expo.out", stagger: 0.08, clearProps: "transform,opacity", scrollTrigger: { trigger: ".bs-bento", start: "top 85%", once: true } });
        gsap.from("[data-reveal]", { y: 40, opacity: 0, duration: 1, ease: "expo.out", clearProps: "transform,opacity", scrollTrigger: { trigger: ".bs-calc", start: "top 88%", once: true } });
      });
      return () => mm.revert();
    },
    { scope }
  );

  return (
    <div className="co bs" ref={scope}>
      <section className="co-hero co-wrap bs-hero">
        <div className="bs-copy">
          <span className="co-eyebrow">{t("Sell on FreelySlah")}</span>
          <h1>{t("Your skills,")} <span className="hl">{t("your business.")}</span></h1>
          <p className="co-lede">{t("Offer services online, visit clients in your wilaya or open a shop. Clients pay before you start, and you are paid when the work is accepted.")}</p>
          <div className="co-hero-actions">
            <button type="button" className="co-btn" onClick={start} disabled={busy}>{startLabel}<FiArrowRight aria-hidden="true" /></button>
            <a href="#bs-how" className="co-btn is-light">{t("How it works")}</a>
          </div>
          <ul className="bs-facts">
            <li><FiCheck aria-hidden="true" />{t("Free to join")}</li>
            <li><FiCheck aria-hidden="true" />{t("No monthly plan")}</li>
            <li><FiCheck aria-hidden="true" />{t("{{fee}}% only when you are paid", { fee })}</li>
          </ul>
        </div>

        <div className="bs-stage" aria-hidden="true">
          <figure className="bs-shot is-a"><img src="/scenes/seller-laptop.webp" alt="" width="1280" height="720" /><figcaption>{t("Online")}</figcaption></figure>
          <figure className="bs-shot is-b"><img src="/scenes/seller-cleaning.webp" alt="" width="1280" height="720" /><figcaption>{t("Local visits")}</figcaption></figure>
          <figure className="bs-shot is-c"><img src="/scenes/seller-potter.webp" alt="" width="1280" height="720" /><figcaption>{t("Shop")}</figcaption></figure>
          <div className="bs-chip is-order">
            <span className="ping" />
            <span><b>{t("New order")}</b><small>{t("Logo design")} · {formatDZD(sample)}</small></span>
          </div>
          <div className="bs-chip is-paid">
            <FiCheckCircle />
            <span><b>{t("Payment released")}</b><small>+ {formatDZD(sampleKeep)}</small></span>
          </div>
          <div className="bs-chip is-star">
            <span className="stars">★★★★★</span>
            <small>{t("“Careful work, delivered early.”")}</small>
          </div>
        </div>
      </section>

      {faces.length > 0 && (
        <section className="bs-faces co-wrap" aria-label={t("Sellers already on FreelySlah")}>
          <p>{t("Already selling on FreelySlah")}{stats.data?.freelancers ? ` · ${stats.data.freelancers}` : ""}</p>
          <ul>
            {faces.map((u) => (
              <li key={u._id}>
                <Link to={`/profile/${u._id}`} title={u.displayName || u.username}>
                  <img src={u.img} alt="" width="48" height="48" loading="lazy" />
                  <span><b><bdi>{u.displayName || u.username}</bdi></b><small><bdi>{jobTitle(u)}</bdi></small></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="co-section co-wrap" aria-labelledby="bs-paths">
        <div className="co-section-head">
          <h2 id="bs-paths">{t("Three ways to earn")}</h2>
          <p>{t("Pick the one that fits you. Each comes with the tools it needs, from delivery files to a booking calendar.")}</p>
        </div>
        <div className="bs-paths">
          {PATHS.map((p, i) => (
            <article key={p.title} className="bs-path">
              <div className="pic"><img src={p.img} alt="" width="1280" height="720" loading="lazy" /><span className="num">0{i + 1}</span></div>
              <div className="body">
                <h3>{t(p.title)}</h3>
                <p>{t(p.text)}</p>
                <ul>{p.tags.map((tag) => <li key={tag}>{t(tag)}</li>)}</ul>
                <button type="button" onClick={() => become(p.type)} disabled={busy}>
                  {t(p.cta)}<FiArrowRight aria-hidden="true" />
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="co-wrap" aria-label={t("Earnings calculator")}>
        <Calculator fee={fee} minWithdrawal={minWithdrawal} />
      </section>

      <section className="co-section co-wrap" id="bs-how" aria-labelledby="bs-how-h">
        <div className="co-section-head">
          <h2 id="bs-how-h">{t("From sign-up to first payment")}</h2>
          <p>{t("Four steps, and FreelySlah keeps the order, the messages and the money in one place.")}</p>
        </div>
        <ol className="bs-steps">
          {STEPS.map((s, i) => (
            <li key={s.title} className="bs-step">
              <span className="ico" aria-hidden="true">{s.icon}</span>
              <small>{t("Step {{n}}", { n: i + 1 })}</small>
              <h3>{t(s.title)}</h3>
              <p>{t(s.text)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="co-wrap" aria-labelledby="bs-why">
        <div className="co-section-head">
          <h2 id="bs-why">{t("Built for people who sell")}</h2>
          <p>{t("The parts that usually go wrong between strangers are handled for you.")}</p>
        </div>
        <div className="bs-bento">
          <figure className="bs-photo is-money">
            <img src="/scenes/seller-payment.webp" alt="" width="1280" height="720" loading="lazy" />
            <figcaption>
              <h3>{t("Paid upfront, held safely")}</h3>
              <p>{t("Clients pay before you start. The money waits on FreelySlah and is released to you when the work is accepted.")}</p>
            </figcaption>
          </figure>
          {PERKS.map((p) => (
            <article key={p.title} className="bs-perk">
              <span className="ico" aria-hidden="true">{p.icon}</span>
              <h3>{t(p.title)}</h3>
              <p>{t(p.text)}</p>
            </article>
          ))}
          <figure className="bs-photo is-ship">
            <img src="/scenes/seller-doorstep.webp" alt="" width="1280" height="720" loading="lazy" />
            <figcaption>
              <h3>{t("Ship or hand it over")}</h3>
              <p>{t("Products can be delivered with online payment or cash on delivery.")}</p>
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="co-section co-wrap bs-faq-wrap" aria-labelledby="bs-faq">
        <div className="co-section-head">
          <h2 id="bs-faq">{t("Questions sellers ask")}</h2>
          <p>{t("Anything else is in the")} <Link to="/help" className="bs-link">{t("help centre")}</Link>.</p>
        </div>
        <div className="hp-faq">
          <details>
            <summary>{t("Does it cost anything to join?")}<i aria-hidden="true" /></summary>
            <div className="ans">{t("No. Creating an account and publishing listings is free. FreelySlah keeps {{fee}}% of each paid order.", { fee })}</div>
          </details>
          <details>
            <summary>{t("When do I get my money?")}<i aria-hidden="true" /></summary>
            <div className="ans">{t("When the client accepts the work, the price minus the fee moves to your wallet. You can request a withdrawal to CCP, BaridiMob or a bank once you have {{amount}}.", { amount: formatDZD(minWithdrawal) })}</div>
          </details>
          <details>
            <summary>{t("Do I have to verify my identity?")}<i aria-hidden="true" /></summary>
            <div className="ans">{t("It is optional, but recommended: after a review, verified sellers show a badge on their profile, which clients look for.")}</div>
          </details>
          <details>
            <summary>{t("Can I accept cash?")}<i aria-hidden="true" /></summary>
            <div className="ans">{t("Yes, for products: buyers can choose cash on delivery. The fee for cash orders is taken from your wallet balance afterwards.")}</div>
          </details>
        </div>
      </section>

      <section className="co-cta" aria-labelledby="bs-cta">
        <div>
          <h2 id="bs-cta">{t("Ready to open for business?")}</h2>
          <p>{t("It takes a few minutes to publish your first listing. You can edit it any time.")}</p>
        </div>
        <button type="button" className="co-btn" onClick={start} disabled={busy}>{startLabel}<FiArrowRight aria-hidden="true" /></button>
      </section>

      <Modal open={choosing} onClose={() => setChoosing(false)} title={t("What will you sell?")}>
        <div className="bs-choose">
          <button type="button" onClick={() => become("service")} disabled={busy}>
            <img src="/scenes/seller-laptop.webp" alt="" width="1280" height="720" />
            <span><b>{t("Services")}</b><small>{t("Online work or visits at the client's place.")}</small></span>
          </button>
          <button type="button" onClick={() => become("product")} disabled={busy}>
            <img src="/scenes/seller-potter.webp" alt="" width="1280" height="720" />
            <span><b>{t("Products")}</b><small>{t("Open a store and sell handmade, new or used products.")}</small></span>
          </button>
        </div>
      </Modal>
    </div>
  );
};

export default BecomeSeller;
