import React, { useState, useContext, useEffect } from "react";
import ReactQuill from "react-quill-new";
import { toast } from "react-toastify";
import ServiceContext from "../ServiceContext";
import { t } from "../../../i18n";

const DescriptionFAQ = () => {
  useEffect(() => {
    import("react-quill-new/dist/quill.snow.css");
  }, []);

  const myContext = useContext(ServiceContext);
  const updateContext = myContext.serviceDetails;

  const [description, setDescription] = useState("");

  // Load initial value from context
  useEffect(() => {
    if (updateContext.serviceDescription) {
      setDescription(updateContext.serviceDescription);
    }
  }, [updateContext.serviceDescription]);

  const next = () => {
    if (description.length < 10) {
      toast.error(t("Please enter a valid description (at least 10 characters)"));
    } else {
      updateContext.setServiceDescription(description); // Save description to context
      updateContext.setStep(updateContext.currentPage + 1);
    }
  };

  return (
    <div>
      <h2 className="text-5xl font-medium mb-7">{t("Service description")}</h2>
      <div className="mb-6 pb-5">
        <label
          htmlFor="description"
          className="block mb-2 text-lg text-[#3e3e3e]"
        >
          {t("Briefly Describe Your Service")}
        </label>
        <ReactQuill
          value={description}
          onChange={(e) => {
            setDescription(e);
            updateContext.setServiceDescription(e);
          }}
          className="h-48 mb-4 block"
          placeholder={t("Describe your service in detail...")}
        />
      </div>
      <div className="w-full flex flex-wrap justify-between mt-11">
        <button
          className="px-4 py-2 me-2 text-fs-brand border border-fs-brand rounded-3xl"
          type="button"
          onClick={() => updateContext.setStep(updateContext.currentPage - 1)}
        >
          {t("Previous")}
        </button>
        <button
          className="px-5 py-2 !bg-fs-brand text-white rounded-3xl hover:bg-fs-brand-deep"
          type="button"
          onClick={next}
        >
          {updateContext.currentPage < 6 ? t("Next") : t("Submit")}
        </button>
      </div>

    </div>
  );
};

export default DescriptionFAQ;
