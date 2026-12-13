import { Link } from "react-router-dom";
import { FiArrowUpRight, FiCode, FiPenTool, FiMusic, FiBriefcase, FiFeather, FiSun } from "react-icons/fi";
import { t, N_ } from "../../i18n";
const items = [
  [N_("Graphics & Design"), FiPenTool, "#f7bba3"],
  [N_("Programming & Tech"), FiCode, "#b7dcd1"],
  [N_("Writing & Translation"), FiFeather, "#f4d67e"],
  [N_("Music & Audio"), FiMusic, "#d4ccfa"],
  [N_("Business"), FiBriefcase, "#f9c5d2"],
  [N_("Lifestyle"), FiSun, "#cce2a4"],
];
export default function Categories() {
  return <section className="trade-index">
    <div><h2>{t("Popular Categories")}</h2><Link to="/findservice">{t("Browse services")} <FiArrowUpRight/></Link></div>
    <nav aria-label={t("Popular Categories")}>{items.map(([name, Icon, color])=>
      <Link key={name} to={`/findservice?category=${encodeURIComponent(name)}`} style={{"--swatch":color}}>
        <Icon aria-hidden="true"/>{t(name)}
      </Link>)}</nav>
  </section>;
}
