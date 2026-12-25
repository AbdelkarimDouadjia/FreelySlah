// What the site itself puts under an answer: real listings, a project draft, the AI agent for the
// task, or what waits on the person. The server works them out (api/services/assistantCards.js), not
// the AI model. A card only shows and opens: ordering, publishing and running stay on their pages.
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FiArrowUpRight } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext.jsx";
import { t } from "../../i18n";
import { avatar, formatDZD } from "../../utils/format";
import { WAITING, waitingWords } from "../../utils/waiting";
import Distance from "../Distance.jsx";
import Place from "../Place.jsx";
import ReviewMark from "../cards/ReviewMark.jsx";

const Go = ({ to, state, children, main }) => (
  <Link className={"fs-card-go" + (main ? " is-main" : "")} to={to} state={state} data-assistant-link>{children}<FiArrowUpRight aria-hidden="true" /></Link>
);
Go.propTypes = { to: PropTypes.string.isRequired, state: PropTypes.object, children: PropTypes.node, main: PropTypes.bool };

const Services = ({ card }) => {
  const trade = t(card.trade.subCategory);
  const place = card.wilaya && { trade, wilaya: t(card.wilaya) };
  const need = place ? t("{{trade}} in {{wilaya}}", place) : trade;
  // The closest listing may be far away: the title says "in" only when there is one there
  const title = place && card.items[0]?.distanceKm > 0 ? t("{{trade}}: the closest to {{wilaya}}", place) : need;
  return (
    <>
      <h3>{title}</h3>
      {card.prices && <p>{t("Published prices: {{low}} to {{high}}, typically {{median}}.", { low: formatDZD(card.prices.low), high: formatDZD(card.prices.high), median: formatDZD(card.prices.median) })}</p>}
      {card.items.length > 0 && (
        <ul className="fs-card-list">
          {card.items.map((g) => (
            <li key={g._id}>
              <img src={avatar(g.seller)} alt="" loading="lazy" />
              <div>
                <Link dir="auto" to={`/service/${g._id}`} data-assistant-link>{g.title}</Link>
                <p>
                  {g.seller && <bdi>{g.seller.fname}</bdi>}
                  {g.location && <Place name={g.location} />}
                  {g.distanceKm > 0 && <Distance km={g.distanceKm} />}
                  {g.reviews > 0 && <ReviewMark total={g.rating * g.reviews} count={g.reviews} />}
                </p>
              </div>
              {g.price > 0 && <span className="fs-card-price"><small>{g.onQuote ? t("Visit from") : t("From")}</small><b>{formatDZD(g.price)}</b></span>}
            </li>
          ))}
        </ul>
      )}
      {!card.total && <p>{t("Nobody offers this here yet.")}</p>}
      <div className="fs-card-end">
        {card.total > card.items.length && <Go to={card.to} main>{t("See all {{count}} services", { count: card.total })}</Go>}
        <Go to="/createproject" state={{ studioIdea: need }} main={!card.total}>{t("Post what you need")}</Go>
      </div>
    </>
  );
};
Services.propTypes = { card: PropTypes.object.isRequired };

const Draft = ({ card }) => {
  const facts = [
    [t("Category"), [card.category, card.subCategory].filter(Boolean).map((x) => t(x)).join(" · ")],
    [t("Roles"), card.roles.join(t(", "))],
    [t("Budget"), card.budget ? formatDZD(card.budget) : ""],
    [t("Deadline"), card.deadline],
    [t("Wilaya"), card.wilaya ? t(card.wilaya) : ""],
  ].filter(([, value]) => value);
  return (
    <>
      <h3>{t("Your project, as a draft")}</h3>
      <dl>{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd dir="auto">{value}</dd></div>)}</dl>
      <p>{t("Nothing is published until you check it and publish it yourself.")}</p>
      <div className="fs-card-end"><Go to="/createproject" state={{ studioIdea: card.text }} main>{t("Open the draft")}</Go></div>
    </>
  );
};
Draft.propTypes = { card: PropTypes.object.isRequired };

const Agent = ({ card }) => (
  <>
    <p className="fs-card-tag">{t("AI agent")}</p>
    <h3>{t(card.name)}</h3>
    <p>{t(card.summary)}</p>
    <div className="fs-card-end"><Go to={`/agents/${card.code}`} main>{t("Prepare a run")}</Go></div>
  </>
);
Agent.propTypes = { card: PropTypes.object.isRequired };

/** The list as it is now, read with the person's own session: nothing of it is kept with the chat. */
const Waiting = () => {
  const { currentUser } = useAuth();
  const waiting = useQuery({ ...WAITING, enabled: Boolean(currentUser) });
  if (!currentUser) return <p>{t("Sign in to see what waits on you.")}</p>;
  const items = waitingWords(waiting.data);
  return (
    <>
      <h3>{t("Waiting on you")}</h3>
      {waiting.isLoading ? <p>{t("Loading…")}</p> : waiting.isError && !waiting.data ? <p>{t("Your list could not be loaded. Try again in a moment.")}</p> : items.length ? (
        <ul className="fs-card-tasks">
          {items.map((x) => (
            <li key={x.key} className={x.tone ? "is-" + x.tone : undefined}>
              <span>{x.text}</span>
              <Link to={x.to} data-assistant-link>{x.action}</Link>
            </li>
          ))}
        </ul>
      ) : <p>{t("Nothing waits on you right now.")}</p>}
      <div className="fs-card-end">
        <Go to="/orders">{t("My orders")}</Go>
        <Go to="/manageprojects">{t("My projects")}</Go>
      </div>
    </>
  );
};

const KINDS = { services: Services, project: Draft, agent: Agent, waiting: Waiting };

export default function Cards({ cards }) {
  return cards.map((card, i) => {
    const Kind = KINDS[card.kind];
    return Kind ? <section key={i} className={"fs-card is-" + card.kind} data-card={card.kind}><Kind card={card} /></section> : null;
  });
}
Cards.propTypes = { cards: PropTypes.array.isRequired };
