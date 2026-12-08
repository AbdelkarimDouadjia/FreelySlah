import { useContext } from "react";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../../context/AuthContext.jsx";
import { homePath } from "../../utils/format";
import { t } from "../../i18n";

const Banner = () => {
  const navigate = useNavigate();
  const { currentUser } = useContext(AuthContext);

  return (
    <div className="max-w-screen-2xl container mx-auto xl:px-24 bg-gradient-to-r from-0% from-[#FAFAFA] to-[#FCFCFC] to-100%">
      <div className="py-24 flex flex-col md:flex-row-reverse justify-between items-center gap-1 text-black">
        <div className="md:w-1/2">
          <img src="/images/banner.png" alt={t("FreelySlah")} />
        </div>
        <div className="md:w-1/2 px-4 space-y-7">
          <h2 className="md:text-5xl text-4xl font-bold md:leading-snug leading-snug">
            <span className="text-[#0E9F6E]">{t("FreelySlah")}</span>
            {t("..Elevating Success through Hard Work and Innovation.")}
          </h2>
          <p className="text-[#4A4A4A] text-xl">
            {t("Hire Algerian freelancers, sell your services and products, and get paid safely in DZD.")}
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              className="bg-[#0E9F6E] text-white text-lg px-8 py-1 rounded-full"
              onClick={() => navigate(currentUser ? homePath(currentUser) : "/signup")}
            >
              {currentUser ? t("Go to dashboard") : t("Get Started")}
            </button>
            <button
              className="border border-[#0E9F6E] text-[#0E9F6E] text-lg px-8 py-1 rounded-full"
              onClick={() => navigate("/findservice")}
            >
              {t("Browse services")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Banner;
