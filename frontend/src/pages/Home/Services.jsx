import { Link } from "react-router-dom";
import { t } from "../../i18n";

const Services = () => {
  return (
    <div className="py-24 max-w-screen-2xl container mx-auto xl:px-24 bg-gradient-to-r from-[#FAFAFA] to-[#FCFCFC]">
      {/* Services section */}
      <div className="flex flex-col md:flex-row-reverse justify-between items-center gap-2 text-black">
        <div className="md:w-1/2 px-4 space-y-7">
          <h2 className="text-4xl md:text-5xl font-bold leading-snug md:leading-snug">
            {t("Discover Our")} <span className="text-[#0E9F6E]">{t("Services")}</span>{t("..Find Your Work Place.")}
          </h2>
          <p className="text-xl text-[#4A4A4A]">
            {t("Here You Can Find Any Job You Want..")}
          </p>
          <Link to="/findservice" className="inline-block bg-[#0E9F6E] text-white text-lg px-8 py-1 rounded-full">
            {t("Explore Now!")}
          </Link>
        </div>
        <div className="md:w-1/2">
          <img
            src="/images/sevice.jpg"
            alt={t("Service Presentation")}
            className="max-w-[520px]"
          />
        </div>
      </div>
    </div>
  );
};

export default Services;
