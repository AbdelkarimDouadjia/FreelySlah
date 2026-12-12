import { Link } from "react-router-dom";
import { t } from "../../i18n";
const categoryItems = [
  {
    id: 1,
    title: "Business",
    image: "/images/home/category/business.png",
  },
  {
    id: 2,
    title: "Graphics & Design",
    image: "/images/home/category/graphicdesign.png",
  },
  {
    id: 3,
    title: "Lifestyle",
    image: "/images/home/category/lifestyle.png",
  },
  {
    id: 4,
    title: "Programming & Tech",
    image: "/images/home/category/programming.png",
  },
  {
    id: 5, // Corrected ID for uniqueness
    title: "Music & Audio",
    image: "/images/home/category/voice.png",
  },
  {
    id: 6, // Corrected ID for uniqueness
    title: "Writing & Translation",
    image: "/images/home/category/writing.png",
  },
];
const Categories = () => (
  <section className="specialties">
    <h2>{t("Popular Categories")}</h2>
    <div>
      {categoryItems.map(item => (
        <Link key={item.id} to={`/findservice?category=${encodeURIComponent(item.title)}`}>
          <img src={item.image} alt="" width="42" height="42" />
          {t(item.title)}
        </Link>
      ))}
    </div>
  </section>
);
export default Categories;
