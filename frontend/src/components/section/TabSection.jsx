import { Link, useSearchParams } from "react-router-dom";
import { CATEGORIES } from "../../constants/catalog";
import { t } from "../../i18n";

/** Category strip linking to the services marketplace. */
const TabSection = () => {
  const [params] = useSearchParams();
  const current = params.get("category") || "";
  const items = ["", ...Object.keys(CATEGORIES)];
  return (
    <section className="border-b border-gray-300 bg-white py-2 text-sm w-full">
      <div className="w-full px-3 mx-auto min-[1400px]:max-w-[1320px] overflow-x-auto">
        <ul className="flex gap-6 whitespace-nowrap">
          {items.map((item) => (
            <li key={item || "all"}>
              <Link
                to={item ? `/findservice?category=${encodeURIComponent(item)}` : "/findservice"}
                className={`block leading-10 text-[#222] border-b-2 ${
                  current === item ? "border-black" : "border-transparent hover:border-gray-400"
                }`}
              >
                {item ? t(item) : t("All categories")}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};

export default TabSection;
