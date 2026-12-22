// The short list that turns a new seller into one who can be hired and paid. It replaces the long
// forms people used to meet at sign-up, and disappears once everything is done.
import PropTypes from "prop-types";
import { useContext } from "react";
import { Link } from "react-router-dom";
import { FiCheckCircle, FiCircle, FiArrowRight } from "react-icons/fi";
import { AuthContext } from "../context/AuthContext";
import useList from "../hooks/useList";
import { t } from "../i18n";
import "./forms/forms.css";

export default function GettingStarted({ sales = 0 }) {
  const { currentUser: u } = useContext(AuthContext);
  const gigs = useList("gigs", "/gigs", { userId: u._id, limit: 1 });
  const products = useList("products", "/products", { userId: u._id, limit: 1 });
  if (gigs.isLoading || products.isLoading || gigs.error || products.error) return null;
  const shop = u.freelancerType === "product";
  const steps = [
    { done: !!(u.profileTitle || u.userOccupation) && !!u.desc, to: "/settings/profile", title: t("Describe what you do"), text: t("A job title and a few lines about you") },
    { done: !!u.img && u.img !== "null", to: "/settings/profile", title: t("Add your photo"), text: t("So clients know who they will work with") },
    shop
      ? { done: products.items.length > 0, to: "/createproduct", title: t("Add your first product"), text: t("Photos, price and stock") }
      : { done: gigs.items.length > 0 || products.items.length > 0, to: "/createservice", title: t("Publish your first service"), text: t("So clients can find and order it") },
    { done: !!u.payoutMethod?.accountNumber, to: "/settings/get-paid", title: t("Say where to send your money"), text: t("CCP, BaridiMob or bank account") },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  return (
    <section className="gs" aria-labelledby="gs-title" data-testid="getting-started">
      <div className="gs-head">
        <h2 id="gs-title">{sales ? t("Finish setting up") : t("Get ready for your first order")}</h2>
        <span>{t("{{done}} of {{total}} done", { done, total: steps.length })}</span>
      </div>
      <div className="gs-bar" aria-hidden="true"><i style={{ inlineSize: `${(done / steps.length) * 100}%` }} /></div>
      <ul>
        {steps.map((s) => (
          <li key={s.title}>
            {s.done ? (
              <span className="is-done"><FiCheckCircle aria-label={t("Done")} /><b>{s.title}</b></span>
            ) : (
              <Link to={s.to}><FiCircle aria-hidden="true" /><span><b>{s.title}</b><small>{s.text}</small></span><FiArrowRight aria-hidden="true" /></Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
GettingStarted.propTypes = { sales: PropTypes.number };
