import React, { useState, useContext, useEffect } from "react";
import { toast } from "react-toastify";
import ServiceContext from "../ServiceContext";
import styles from "../CreateService.module.css";
import newRequest, { getErrorMessage } from "../../../utils/newRequest";
import { useNavigate } from "react-router-dom";
import { t } from "../../../i18n";
import ServiceWhere, { defaultWhere } from "../../../components/ServiceWhere.jsx";

const Publish = () => {
  const myContext = useContext(ServiceContext);
  const updateContext = myContext.serviceDetails;
  const navigate = useNavigate();

  const [maxProjects, setMaxProjects] = useState(
    updateContext.maxProjects || ""
  );
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [where, setWhere] = useState(() => updateContext.serviceWhere || defaultWhere(updateContext.serviceCategory));
  useEffect(() => {
    if (updateContext.serviceWhere) setWhere(updateContext.serviceWhere);
  }, [updateContext.serviceWhere]);

  useEffect(() => {
    if (updateContext.maxProjects) {
      setMaxProjects(updateContext.maxProjects);
    }
  }, [updateContext.maxProjects]);

  const finish = async () => {
    if (!maxProjects) {
      toast.error(
        t("Please specify the maximum number of simultaneous projects.")
      );
    } else if (!termsAccepted) {
      toast.error(t("Please accept the Terms of Service."));
    } else if (!privacyAccepted) {
      toast.error(t("Please accept the Privacy Notice."));
    } else {
      updateContext.setMaxProjects(maxProjects);
      try {
        await newRequest.put(`/gigs/${updateContext.gigId}`, {
          title: updateContext.serviceTitle,
          category: updateContext.serviceCategory,
          subCategory: updateContext.serviceSubCategory,
          serviceSearchTags: updateContext.serviceSearchTags,
          coverImage: updateContext.coverImage,
          serviceDescription: updateContext.serviceDescription,
          maxProjects: Number(maxProjects),
          pricingTiers: updateContext.pricingTiers,
          serviceRequirement: updateContext.serviceRequirements, // Send the whole requirements array
          serviceImages: updateContext.serviceImages,
          ...where,
        });
        toast.success(t("Service updated successfully"));
        setTimeout(() => {
          navigate("/manageservices");
        }, 2000);
      } catch (err) {
        toast.error(getErrorMessage(err));
      }
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        finish();
      }}
    >
      <h2 className="text-5xl font-medium mb-11">{t("Finalize")}</h2>

      <ServiceWhere value={where} onChange={setWhere} category={updateContext.serviceCategory} subCategory={updateContext.serviceSubCategory} />

      <div className="mb-4">
        <label
          className="block font-medium mb-2 text-[22px]"
          htmlFor="maxProjects"
        >
          {t("Maximum number of simultaneous projects")}
        </label>
        <p className="text-sm mb-4 text-[#181818]">
          {t("How many projects can you handle at one time and still deliver great results?")}
        </p>
        <input
          id="maxProjects"
          type="text"
          value={maxProjects}
          onChange={(e) => {
            setMaxProjects(e.target.value);
            updateContext.setMaxProjects(e.target.value);
          }}
          className="border rounded-lg py-2 px-3 w-[90px] focus-within:border-[#3e3e3e5f] focus-within:outline-none hover:border-[#3e3e3e5f] focus:border-[#3e3e3e5f]"
        />
      </div>

      <div className="mb-6">
        <h3 className="block font-medium mb-2 text-[22px]">{t("Copyright Notice")}</h3>
        <p className="text-sm text-[#181818]">
          {t("By submitting your project, you declare that you either own or have rights to the material posted and that posting these materials does not infringe on any third party's rights. You also acknowledge that you understand your project will be reviewed and evaluated by FreelySlah to ensure it meets FreelySlah’s requirements.")}
        </p>
      </div>

      <div className="mb-6">
        <h3 className="block font-medium mb-2 text-[22px]">{t("Terms of Service")}</h3>
        <div className={styles.checkboxContainer}>
          <input
            type="checkbox"
            id="terms"
            checked={termsAccepted}
            onChange={(e) => setTermsAccepted(e.target.checked)}
            className="me-2"
          />
          <label htmlFor="terms" className="text-sm text-[#181818]">
            {t("I understand and agree to the")}{" "}
            <a
              href="/legal"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#0E9F6E] underline"
            >
              {t("FreelySlah Terms of Service")}
            </a>
            {t(", including the")}{" "}
            <a
              href="/legal#user-agreement"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#0E9F6E] underline"
            >
              {t("User Agreement")}
            </a>{" "}
            {t("and")}{" "}
            <a
              href="/legal#privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#0E9F6E] underline"
            >
              {t("Privacy Policy")}
            </a>
            .
          </label>
        </div>
      </div>

      <div className="mb-6">
        <h3 className="block font-medium mb-2 text-[22px]">{t("Privacy Notice")}</h3>
        <div className={styles.checkboxContainer}>
          <input
            type="checkbox"
            id="privacy"
            checked={privacyAccepted}
            onChange={(e) => setPrivacyAccepted(e.target.checked)}
            className="me-2 w-[15%]"
          />
          <label htmlFor="privacy" className="text-xs text-[#181818] w-[100%]">
            {t("By submitting this project and activating it, I understand that it will appear in FreelySlah search results visible to the general public and will show up in search engine results, even if my profile visibility is set to Private or FreelySlah Users Only.")}
          </label>
        </div>
      </div>

      <div className="w-full flex flex-wrap justify-between mt-11">
        <button
          className="px-4 py-2 me-2 text-[#0E9F6E] border border-[#0E9F6E] rounded-3xl"
          type="button"
          onClick={() => updateContext.setStep(updateContext.currentPage - 1)}
        >
          {t("Previous")}
        </button>
        <button
          className="px-5 py-2 !bg-[#0E9F6E] text-white rounded-3xl hover:bg-[#046c4e]"
          type="button"
          onClick={finish}
        >
          {updateContext.currentPage < 6 ? t("Next") : t("Submit")}
        </button>
      </div>
    </form>
  );
};

export default Publish;
