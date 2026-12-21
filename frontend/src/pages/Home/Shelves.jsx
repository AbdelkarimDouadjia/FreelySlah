// Shelves of real listings (services, products), used by the signed-in dashboards.
import PropTypes from "prop-types";
import { useRef } from "react";
import { Link } from "react-router-dom";
import { FiArrowUpRight } from "react-icons/fi";
import GigCard from "../../components/cards/GigCard.jsx";
import ProductCard from "../../components/cards/ProductCard.jsx";
import { Container } from "../../components/ui";
import useList from "../../hooks/useList";
import { useReveal } from "../../motion";
import { t, N_ } from "../../i18n";

const SectionHead = ({ title, to }) => (
  <div className="home-head" data-reveal>
    <h2>{title}</h2>
    <Link to={to}>{t("Browse all")} <FiArrowUpRight aria-hidden="true" /></Link>
  </div>
);
SectionHead.propTypes = { title: PropTypes.string.isRequired, to: PropTypes.string.isRequired };

const Shelf = ({ title, to, items, render, className }) => {
  const scope = useRef(null);
  useReveal(scope, [items.length]);
  if (!items.length) return null;
  return (
    <Container className="home-shelf">
      <div ref={scope}>
        <SectionHead title={title} to={to} />
        <div className={className}>
          {items.map((x) => <div key={x._id} data-reveal>{render(x)}</div>)}
        </div>
      </div>
    </Container>
  );
};
Shelf.propTypes = { title: PropTypes.string, to: PropTypes.string, items: PropTypes.array, render: PropTypes.func, className: PropTypes.string };

export const PopularServices = ({ title = N_("Popular services") }) => {
  const list = useList("gigs", "/gigs", { sort: "sales", limit: 8 });
  return <Shelf title={t(title)} to="/findservice" items={list.items} className="grid gap-x-5 gap-y-8 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4" render={(g) => <GigCard gig={g} />} />;
};
PopularServices.propTypes = { title: PropTypes.string };

export const LatestProducts = () => {
  const list = useList("products", "/products", { sort: "newest", limit: 8 });
  return <Shelf title={t("Fresh in the shop")} to="/findproduct" items={list.items} className="grid gap-x-5 gap-y-8 grid-cols-2 lg:grid-cols-4" render={(p) => <ProductCard product={p} />} />;
};
