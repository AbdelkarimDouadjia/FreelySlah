import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import Banner from "../../components/Banner/Banner";
import Categories from "./Categories";
import Testimonials from "./Testimonials";
import Services from "./Services";
import GigCard from "../../components/cards/GigCard.jsx";
import ProductCard from "../../components/cards/ProductCard.jsx";
import { Container } from "../../components/ui";
import useList from "../../hooks/useList";
import newRequest from "../../utils/newRequest";
import { t } from "../../i18n";

const Stats = () => {
  const { data } = useQuery({ queryKey: ["public-stats"], queryFn: async () => (await newRequest.get("/meta/stats")).data });
  if (!data) return null;
  const items = [
    [t("Freelancers & sellers"), data.freelancers],
    [t("Services"), data.gigs],
    [t("Products"), data.products],
    [t("Open projects"), data.projects],
  ];
  return (
    <Container className="py-12">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {items.map(([label, value]) => (
          <div key={label} className="bg-white border border-[#E9E9E9] rounded-2xl p-6 text-center">
            <p className="text-3xl font-bold text-[#0E9F6E]">{value}</p>
            <p className="text-sm text-gray-500 mt-1">{t(label)}</p>
          </div>
        ))}
      </div>
    </Container>
  );
};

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
  <div className="bg-[#FCFCFC]">
    <Banner />
    <Categories />
    <Stats />
    <PopularServices />
    <Services />
    <LatestProducts />
    <Testimonials />
  </div>
);

export default Home;
