import { Link } from "react-router-dom";

import Banner from "../../components/Banner/Banner";
import Categories from "./Categories";
import Services from "./Services";
import GigCard from "../../components/cards/GigCard.jsx";
import ProductCard from "../../components/cards/ProductCard.jsx";
import { Container } from "../../components/ui";
import useList from "../../hooks/useList";

import { t } from "../../i18n";

export const PopularServices = ({ title = t("Popular services") }) => {
  const list = useList("gigs", "/gigs", { sort: "sales", limit: 8 });
  if (!list.items.length) return null;
  return (
    <Container className="py-12">
      <div className="flex items-end justify-between mb-6">
        <h2 className="text-3xl font-bold text-black">{t(title)}</h2>
        <Link to="/findservice" className="text-[#0E9F6E] font-medium">
          {t("See all →")}
        </Link>
      </div>
      <div className="grid gap-5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        {list.items.map((g) => (
          <GigCard key={g._id} gig={g} />
        ))}
      </div>
    </Container>
  );
};
PopularServices.propTypes = {};

export const LatestProducts = () => {
  const list = useList("products", "/products", { sort: "newest", limit: 8 });
  if (!list.items.length) return null;
  return (
    <Container className="py-12">
      <div className="flex items-end justify-between mb-6">
        <h2 className="text-3xl font-bold text-black">{t("Fresh in the shop")}</h2>
        <Link to="/findproduct" className="text-[#0E9F6E] font-medium">
          {t("See all →")}
        </Link>
      </div>
      <div className="grid gap-5 grid-cols-2 lg:grid-cols-4">
        {list.items.map((p) => (
          <ProductCard key={p._id} product={p} />
        ))}
      </div>
    </Container>
  );
};

const Home = () => (
  <div className="market-home">
    <Banner />
    <Categories />
    <PopularServices />
    <section className="project-story">
      <div><h2>{t("One brief. A whole team.")}</h2><Link to="/createproject">{t("Post a project")} ↗</Link></div>
      <ol>
        <li>{t("Describe the result you want, your budget and your deadline.")}</li>
        <li>{t("Review suggested skills and compare teams by price and schedule.")}</li>
        <li>{t("Choose who to hire, review deliveries and approve payments yourself.")}</li>
      </ol>
    </section>
    <Services />
    <LatestProducts />
    <Link className="studio-closing" to="/become-seller">{t("Bring your skills to FreelySlah")} ↗</Link>

  </div>
);

export default Home;
