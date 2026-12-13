import React, { useContext, useState, useEffect } from "react";
import { useAuth } from "../../context/AuthContext.jsx";
import AppContext from "./Context";
import "./styles.module.css";
import Country from "country-state-city/lib/country";
import State from "country-state-city/lib/state";
import cityNames from "virtual:city-names";
import { toast } from "react-toastify";
import PhoneInput from "react-phone-input-2";
import "react-phone-input-2/lib/style.css";
import { t } from "../../i18n";

const FormTwo2 = () => {
  const myContext = useContext(AppContext);
  const updateContext = myContext.userDetails;
  const userInfo = useAuth().currentUser;
  const country = userInfo?.country?.trim().toLowerCase();
  const userCountry = Country.getAllCountries().find(
    c => c.isoCode.toLowerCase() === country || c.name.toLowerCase() === country
  )?.isoCode;
  const statesData = State.getStatesOfCountry(userCountry);
  const state = statesData.find(s => s.name === updateContext.state || s.isoCode === updateContext.state)?.isoCode;
  const [regions, setRegions] = useState(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const citiesData = regions?.[state] ?? [];

  useEffect(() => {
    let active = true;
    setFailed(false);
    setRegions(null);
    const load = cityNames[userCountry];
    if (load) load().then(
      module => { if (active) setRegions(module.default); },
      () => { if (active) setFailed(true); }
    );
    else setRegions({});
    return () => { active = false; };
  }, [userCountry, retry]);

  const next = () => {
    if (!updateContext.userDOB) {
      toast.error(t("Please enter your Date of Birth"));
    } else if (
      !updateContext.userPhone ||
      updateContext.userPhone.length < 10
    ) {
      toast.error(t("Please enter your phone number correctly"));
    } else if (!citiesData.includes(updateContext.city)) {
      toast.error(t("Please enter your City"));
    } else if (!state) {
      toast.error(t("Please enter your State"));
      // add the state name rather than the state isoCode
    } else if (!updateContext.userGender) {
      toast.error(t("Please enter your gender"));
    } else if (!updateContext.userOccupation) {
      toast.error(t("Please enter your Occupation"));
    } else {
      updateContext.setState(State.getStateByCodeAndCountry(state, userCountry).name);
      updateContext.setStep(updateContext.currentPage + 1);
    }
  };

  return (
    <>
      <div className="scroll flex flex-col items-center justify-center gap-3 bg-[#F9F9F9] min-h-[84vh]">
        <div className="px-4 md-b:max-w-[700px] text-center">
          <h2 className="text-lg md-b:text-xl font-bold !text-[#333]">
            {t("Personal Details Requested: Tell Us About Yourself")}
          </h2>
          <h4 className="text-xs text-[#00000099]">
            {t("You can always change them later.")}
          </h4>
          <form className="form flex flex-col items-center w-full gap-5 mt-5 max-w-[450px] mx-auto">
            <div className="flex justify-between flex-wrap w-full text-start">
              {/* Date of Birth */}
              <div className="w-[44%] mx-auto mt-1 leading-normal">
                <label
                  className="mb-2 text-xs font-medium text-gray-900 dark:text-[#333]"
                  htmlFor="dob"
                >
                  {t("Date of Birth")}
                </label>
                <input
                  className="block p-4 w-full input focus:outline-none focus:border-fs-brand focus-within:outline-none focus-within:border-fs-brand placeholder:text-sm placeholder:text-[#BEB5C3]"
                  type="date"
                  name="dob"
                  id="dob"
                  placeholder={t("Date of Birth")}
                  required
                  onChange={(e) => updateContext.setDOB(e.target.value)}
                />
              </div>
              <div className="w-[44%] mx-auto mt-1 leading-normal">
                <label
                  className="mb-2 text-xs font-medium text-gray-900 dark:text-[#333]"
                  htmlFor="phone"
                >
                  {t("Mobile Number")}
                </label>
                <PhoneInput
                  country={userCountry?.toLowerCase()}
                  value={updateContext.userPhone}
                  onChange={(phone) => updateContext.setPhone(phone)}
                  inputClass="!block !w-full !input focus:!outline-none focus:!border-fs-brand focus-within:!outline-none focus-within:!border-fs-brand placeholder:!text-sm placeholder:!text-[#BEB5C3]"
                  maxLength="13"
                />
              </div>
            </div>
            <div className="flex justify-between flex-wrap w-full text-start">
              {/* State Input */}
              <div className="w-[44%] mx-auto mt-1 leading-normal">
                <label
                  htmlFor="state"
                  className="text-[#344054] text-xs font-normal mb-1 inline-block"
                >
                  {t("State")}
                </label>
                <select
                  id="state"
                  value={state || ""}
                  name="state"
                  onChange={(e) => {
                    updateContext.setCity("");
                    updateContext.setState(e.target.value);
                  }}
                  className="block w-full input focus:outline-none focus:border-fs-brand focus-within:outline-none focus-within:border-fs-brand placeholder:text-sm placeholder:text-[#BEB5C3]"
                  disabled={!userCountry}
                >
                  <option value="">{t("Select State")}</option>
                  {statesData.map((state) => (
                    <option key={state.isoCode} value={state.isoCode}>
                      {state.name}
                    </option>
                  ))}
                </select>
              </div>
              {/* City Input */}
              <div className="w-[44%] mx-auto mt-1 leading-normal">
                <label
                  htmlFor="city"
                  className="text-[#344054] text-xs font-normal mb-1 inline-block"
                >
                  {t("City")}
                </label>
                <select
                  id="city"
                  value={updateContext.city || ""}
                  aria-busy={!regions && !failed}
                  name="city"
                  onChange={(e) => updateContext.setCity(e.target.value)}
                  className="block w-full input focus:outline-none focus:border-fs-brand focus-within:outline-none focus-within:border-fs-brand placeholder:text-sm placeholder:text-[#BEB5C3]"
                  disabled={!state || !regions}
                >
                  <option value="">{!regions && !failed ? t("Loading…") : t("Select City")}</option>
                  {citiesData.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
                {failed && <button type="button" className="underline" onClick={() => setRetry(n => n + 1)}>{t("Try again")}</button>}
              </div>
            </div>
            <div className="flex justify-between flex-wrap w-full text-start">
              {/* Gender */}
              <div className="w-[44%] mx-auto mt-1 leading-normal">
                <label
                  className="mb-2 text-xs font-medium text-gray-900 dark:text-[#333]"
                  htmlFor="gender"
                >
                  {t("Gender")}
                </label>
                <select
                  className="block w-full input focus:outline-none focus:border-fs-brand focus-within:outline-none focus-within:border-fs-brand placeholder:text-sm placeholder:text-[#BEB5C3]"
                  name="gender"
                  id="gender"
                  onChange={(e) => updateContext.setGender(e.target.value)}
                >
                  <option selected>{t("Select")}</option>
                  <option value="Male">{t("Male")}</option>
                  <option value="Female">{t("Female")}</option>
                </select>
              </div>
              {/* Occupation */}
              <div className="w-[44%] mx-auto mt-1 leading-normal">
                <label
                  className="mb-2 text-xs font-medium text-gray-900 dark:text-[#333]"
                  htmlFor="occupation"
                >
                  {t("Occupation")}
                </label>
                <input
                  className="block p-4 w-full input focus:outline-none focus:border-fs-brand focus-within:outline-none focus-within:border-fs-brand placeholder:text-sm placeholder:text-[#BEB5C3]"
                  type="text"
                  name="occupation"
                  id="occupation"
                  placeholder={t("e.g. Software Developer")}
                  required
                  onChange={(e) => updateContext.setOccupation(e.target.value)}
                />
              </div>
            </div>
            <div className="w-full flex flex-wrap justify-between">
              <button
                className="border mt-3 w-fit font-semibold px-5 py-[5px] text-lg border-fs-brand !bg-white ud-btn btn-thm btn-white hover:!bg-fs-brand-deep text-fs-brand hover:text-white rounded-md"
                type="button"
                onClick={() =>
                  updateContext.setStep(updateContext.currentPage - 1)
                }
              >
                {t("Previous")}
              </button>
              <button
                className="border ud-btn btn-thm btn-white mt-3 w-fit font-semibold px-5 py-[5px] text-lg border-fs-brand !bg-fs-brand hover:!bg-fs-brand-deep text-white rounded-md"
                type="button"
                onClick={next}
              >
                {t("Next")}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
};

export default FormTwo2;
