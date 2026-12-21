import React, { useState, useEffect, useContext } from "react";
import { MdOutlineEdit } from "react-icons/md";
import { toast } from "react-toastify";
import { State, Country } from "country-state-city";
import PhoneInput from "react-phone-input-2";
import "react-phone-input-2/lib/style.css";
import { AuthContext } from "../../../context/AuthContext";
import newRequest, { getErrorMessage } from "../../../utils/newRequest";
import { useNavigate } from "react-router-dom";
import { t } from "../../../i18n";
import { askConfirm } from "../../../components/Dialogs/dialogs";

const ContactInfo = () => {
  const { currentUser, updateUser } = useContext(AuthContext);

  const navigate = useNavigate();

  const [isAccountEditing, setIsEditingAccount] = useState(false);
  const [isLocationEditing, setIsEditingLocation] = useState(false);
  const [isPersonalEditing, setIsEditingPersonal] = useState(false); // Added state for Personal Details editing

  const [country, setCountry] = useState("");
  const [state, setState] = useState("");
  const [city, setCity] = useState("");
  const [zipCode, setZipCode] = useState("");
  const [address, setAddress] = useState("");
  const [statesData, setStatesData] = useState([]);
  const [countriesData, setCountriesData] = useState([]);

  // Function to get the country ISO code from the country name
  const getCountryIsoCode = (countryName) => {
    const countries = Country.getAllCountries();
    const country = countries.find(
      (c) => c.name.toLowerCase() === countryName.toLowerCase()
    );
    return country ? country.isoCode : "N/A";
  };

  // Function to get the state ISO code from the state name and country ISO code
  const getStateIsoCode = (stateName, countryIsoCode) => {
    const states = State.getAllStates();
    const state = states.find(
      (s) =>
        s.name.toLowerCase() === stateName.toLowerCase() &&
        s.countryCode === countryIsoCode
    );
    return state ? state.isoCode : "N/A";
  };

  // Temporary state for editing
  const [tempCountry, setTempCountry] = useState(
    getCountryIsoCode(currentUser.country)
  );

  const [tempState, setTempState] = useState("");
  const [tempCity, setTempCity] = useState("");
  const [tempZipCode, setTempZipCode] = useState("");
  const [tempAddress, setTempAddress] = useState("");
  const [tempPhone, setTempPhone] = useState(currentUser.phone);

  useEffect(() => {
    setCountriesData(Country.getAllCountries());
  }, []);

  useEffect(() => {
    if (tempCountry) {
      setStatesData(State.getStatesOfCountry(tempCountry));
    } else {
      setStatesData([]);
      setState("");
    }
  }, [tempCountry]);

  const handleEditLocationClick = () => {
    setTempCountry(getCountryIsoCode(currentUser.country) || country);
    setTempState(
      getStateIsoCode(
        currentUser.state,
        getCountryIsoCode(currentUser.country)
      ) || state
    );
    setTempCity(currentUser.city || city);
    setIsEditingLocation(true);
  };

  const handleCancelLocationClick = () => {
    setIsEditingLocation(false);
  };

  
  // Function to get the country name from the ISO code
  const getCountryName = (isoCode) => {
    const country = Country.getCountryByCode(isoCode);
    return country ? country.name : "N/A";
  };

  // Function to get the state name from the state code and country ISO code
  const getStateName = (stateCode, countryIsoCode) => {
    const state = State.getStateByCodeAndCountry(stateCode, countryIsoCode);
    return state ? state.name : "N/A";
  };


  const handleUpdateLocationClick = async (e) => {
    e.preventDefault();
    setCountry(tempCountry);
    setState(tempState);
    setCity(tempCity);
    setZipCode(tempZipCode);
    setAddress(tempAddress);

    try {
      const res = await newRequest.put(`/users/${currentUser._id}`, {
        country: getCountryName(tempCountry),
        state: getStateName(tempState, tempCountry),
        city: tempCity,
        zipCode: tempZipCode,
        address: tempAddress,
        phone: tempPhone,
      });
      updateUser(res.data);
      setIsEditingLocation(false);
      navigate("/settings/contact-info");
      toast.success(t("Location Info updated successfully"));
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };


  
  const handleEditAccountClick = () => {
    setIsEditingAccount(true);
  };

  const handleCancelAccountClick = () => {
    setIsEditingAccount(false);
  };
  /*const handleUpdateAccountClick = () => {
    setDisplayName(tempDisplayName); // Update display name
    setIsEditingAccount(false);
  };*/

  const handleEditPersonalClick = () => {
    setIsEditingPersonal(true);
  };

  const handleCancelPersonalClick = () => {
    setIsEditingPersonal(false);
  };
  /*
  const handleUpdatePersonalClick = () => {
    setDateOfBirth(tempDateOfBirth);
    setGender(tempGender);
    setOccupation(tempOccupation);
    setIsEditingPersonal(false);
  };
  */

  const handleAccountSubmit = async (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    const { displayName, fname, lname } = Object.fromEntries(formData);
    try {
      const res = await newRequest.put(`/users/${currentUser._id}`, {
        displayName,
        fname,
        lname,
      });
      updateUser(res.data);
      setIsEditingAccount(false);
      navigate("/settings/contact-info");
      toast.success(t("Information updated successfully!"));
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const handlePersonalSubmit = async (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    const { dob, gender, userOccupation } = Object.fromEntries(formData);
    try {
      const res = await newRequest.put(`/users/${currentUser._id}`, {
        dob,
        userOccupation,
        gender,
      });
      updateUser(res.data);
      setIsEditingPersonal(false);
      navigate("/settings/contact-info");
      toast.success(t("Information updated successfully!"));
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const handleDeleteAccount = async () => {
    const isConfirmed = await askConfirm(t("Are you sure you want to delete your account?"), { danger: true, confirmLabel: t("Delete my account") });
    if (!isConfirmed) {
      return;
    }

    try {
      await newRequest.delete(`/users/${currentUser._id}`);
      updateUser(null);
      navigate("/login");
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <div className="p-4">
      <h2 className="text-3xl tracking-tighter font-medium mb-4">
        {t("Contact Info")}
      </h2>

      {/* Account Edit */}
      <div className="bg-white shadow-sm border border-[#D9D9D9] rounded-2xl p-7 mb-7">
        <div className="full flex justify-between items-center mb-4">
          <h2 className="text-2xl font-medium tracking-tighter">{t("Account")}</h2>
          <div className="flex items-center">
            {!isAccountEditing && (
              <button
                className="text-[#209211] flex items-center justify-center border rounded-[50%] border-[#E6E6E6] text-lg p-[5px] hover:bg-[#F9F9F9] me-2"
                onClick={handleEditAccountClick}
              >
                <MdOutlineEdit />
              </button>
            )}
          </div>
        </div>

        {isAccountEditing ? (
          <form onSubmit={handleAccountSubmit} className="bg-white">
            <div className="mb-4">
              <label
                className="block text-gray-700 text-sm font-bold mb-2"
                htmlFor="display-name"
              >
                {t("Display Name")}
              </label>
              <input
                className="w-full border p-2 rounded-lg py-2 px-3 focus-within:border-[#3e3e3e5f] focus-within:outline-none hover:border-[#3e3e3e5f] focus:border-[#3e3e3e5f]"
                id="display-name"
                type="text"
                name="displayName"
                defaultValue={currentUser.displayName}
              />
            </div>
            <div className="mb-4">
              <label
                className="block text-gray-700 text-sm font-bold mb-2"
                htmlFor="first-name"
              >
                {t("First name")}
              </label>
              <input
                className="w-full border p-2 rounded-lg py-2 px-3 focus-within:border-[#3e3e3e5f] focus-within:outline-none hover:border-[#3e3e3e5f] focus:border-[#3e3e3e5f]"
                id="first-name"
                type="text"
                name="fname"
                defaultValue={currentUser.fname}
              />
            </div>
            <div className="mb-4">
              <label
                className="block text-gray-700 text-sm font-bold mb-2"
                htmlFor="last-name"
              >
                {t("Last name")}
              </label>
              <input
                className="w-full border p-2 rounded-lg py-2 px-3 focus-within:border-[#3e3e3e5f] focus-within:outline-none hover:border-[#3e3e3e5f] focus:border-[#3e3e3e5f]"
                id="last-name"
                name="lname"
                type="text"
                defaultValue={currentUser.lname}
              />
            </div>
            <div className="mb-4">
              <label
                className="block text-gray-700 text-sm font-bold mb-2"
                htmlFor="email"
              >
                {t("Email")}
              </label>
              <input
                className="w-full border p-2 rounded-lg py-2 px-3 focus-within:border-[#3e3e3e5f] focus-within:outline-none hover:border-[#3e3e3e5f] focus:border-[#3e3e3e5f]"
                id="email"
                type="email"
                name="email"
                defaultValue={currentUser.email}
                readOnly
                title={t("Contact support to change the email of your account")}
              />
            </div>
            <div className="flex items-center mt-7">
              <button
                className="px-5 py-2 !bg-fs-brand text-white rounded-3xl hover:bg-fs-brand-deep me-5"
                type="submit"
              >
                {t("Update")}
              </button>
              <button
                className="text-fs-brand font-medium hover:underline"
                type="button"
                onClick={handleCancelAccountClick}
              >
                {t("Cancel")}
              </button>
            </div>
          </form>
        ) : (
          <div>
            <div className="flex items-center mb-5">
              <p className="text-lg font-medium text-gray-800 me-7">{t("User ID:")}</p>
              <p className="text-lg font-medium text-gray-800">
                {currentUser.username}
              </p>
            </div>
            <div className="flex items-center mb-5">
              <p className="text-lg font-medium text-gray-800 me-7">
                {t("Display Name:")}
              </p>
              <p className="text-lg font-medium text-gray-800">
                {currentUser.displayName}
              </p>
            </div>
            <div className="flex items-center mb-5">
              <p className="text-lg font-medium text-gray-800 me-7">{t("Name:")}</p>
              <p className="text-lg font-medium text-gray-800">
                {currentUser.fname} {currentUser.lname}
              </p>
            </div>
            <div className="flex items-center mb-5">
              <p className="text-lg font-medium text-gray-800 me-7">{t("Email:")}</p>
              <p className="text-lg font-medium text-gray-800">
                {currentUser.email}
              </p>
            </div>
            <button
              className="text-red-700 font-medium text-lg tracking-tighter"
              onClick={handleDeleteAccount}
            >
              {t("Close my account")}
            </button>
          </div>
        )}
      </div>

      {/* Personal Details Edit */}
      <div className="bg-white shadow-sm border border-[#D9D9D9] rounded-2xl p-7 mb-7">
        <div className="full flex justify-between items-center mb-4">
          <h2 className="text-2xl font-medium tracking-tighter">
            {t("Personal Details")}
          </h2>
          <div className="flex items-center">
            {!isPersonalEditing && (
              <button
                className="text-[#209211] flex items-center justify-center border rounded-[50%] border-[#E6E6E6] text-lg p-[5px] hover:bg-[#F9F9F9] me-2"
                onClick={handleEditPersonalClick}
              >
                <MdOutlineEdit />
              </button>
            )}
          </div>
        </div>

        {isPersonalEditing ? (
          <form onSubmit={handlePersonalSubmit} className="bg-white">
            <div className="mb-4">
              <label
                className="block text-gray-700 text-sm font-bold mb-2"
                htmlFor="date-of-birth"
              >
                {t("Date of Birth")}
              </label>
              <input
                className="w-full border p-2 rounded-lg py-2 px-3 focus-within:border-[#3e3e3e5f] focus-within:outline-none hover:border-[#3e3e3e5f] focus:border-[#3e3e3e5f]"
                id="date-of-birth"
                type="date"
                name="dob"
                defaultValue={currentUser.dob}
              />
            </div>
            <div className="mb-4">
              <label
                className="block text-gray-700 text-sm font-bold mb-2"
                htmlFor="gender"
              >
                {t("Gender")}
              </label>
              <select
                className="w-full border p-2 rounded-lg py-2 px-3 focus-within:border-[#3e3e3e5f] focus-within:outline-none hover:border-[#3e3e3e5f] focus:border-[#3e3e3e5f]"
                id="gender"
                defaultValue={currentUser.gender}
                name="gender"
              >
                <option value="">{t("Select a gender")}</option>
                <option value="Male">{t("Male")}</option>
                <option value="Female">{t("Female")}</option>
              </select>
            </div>
            <div className="mb-4">
              <label
                className="block text-gray-700 text-sm font-bold mb-2"
                htmlFor="occupation"
              >
                {t("Occupation")}
              </label>
              <input
                className="w-full border p-2 rounded-lg py-2 px-3 focus-within:border-[#3e3e3e5f] focus-within:outline-none hover:border-[#3e3e3e5f] focus:border-[#3e3e3e5f]"
                id="occupation"
                type="text"
                name="userOccupation"
                defaultValue={currentUser.userOccupation}
              />
            </div>
            <div className="flex items-center mt-7">
              <button
                className="px-5 py-2 !bg-fs-brand text-white rounded-3xl hover:bg-fs-brand-deep me-5"
                type="submit"
              >
                {t("Update")}
              </button>
              <button
                className="text-fs-brand font-medium hover:underline"
                type="button"
                onClick={handleCancelPersonalClick}
              >
                {t("Cancel")}
              </button>
            </div>
          </form>
        ) : (
          <div>
            <div className="flex items-center mb-5">
              <p className="text-lg font-medium text-gray-800 me-7">
                {t("Date of Birth:")}
              </p>
              <p className="text-lg font-medium text-gray-800">
                {currentUser.dob}
              </p>
            </div>
            <div className="flex items-center mb-5">
              <p className="text-lg font-medium text-gray-800 me-7">{t("Gender:")}</p>
              <p className="text-lg font-medium text-gray-800">
                {currentUser.gender}
              </p>
            </div>
            <div className="flex items-center mb-5">
              <p className="text-lg font-medium text-gray-800 me-7">
                {t("Occupation:")}
              </p>
              <p className="text-lg font-medium text-gray-800">
                {currentUser.userOccupation}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Location Edit */}
      <form
          onSubmit={handleUpdateLocationClick} className="bg-white shadow-sm border border-[#D9D9D9] rounded-2xl p-7 mb-7">
        <div
          className="full flex justify-between items-center mb-4"
        >
          <h2 className="text-2xl font-medium tracking-tighter">{t("Location")}</h2>
          <div className="flex items-center">
            {!isLocationEditing && (
              <button
                className="text-[#209211] flex items-center justify-center border rounded-[50%] border-[#E6E6E6] text-lg p-[5px] hover:bg-[#F9F9F9] me-2"
                onClick={handleEditLocationClick}
              >
                <MdOutlineEdit />
              </button>
            )}
          </div>
        </div>

        {isLocationEditing ? (
          <div className="bg-white">
            <div className="mb-4">
              <label
                className="block text-gray-700 text-sm font-bold mb-2"
                htmlFor="time-zone"
              >
                {t("Time Zone")}
              </label>
              <input
                className="w-full border p-2 rounded-lg py-2 px-3 focus-within:border-[#3e3e3e5f] focus-within:outline-none hover:border-[#3e3e3e5f] focus:border-[#3e3e3e5f]"
                id="time-zone"
                type="text"
                value="UTC+01:00 Algeria"
              />
            </div>
            <div className="mb-4">
              <label
                className="block text-gray-700 text-sm font-bold mb-2"
                htmlFor="address"
              >
                {t("Address")}
              </label>
              <input
                className="w-full border p-2 rounded-lg py-2 px-3 focus-within:border-[#3e3e3e5f] focus-within:outline-none hover:border-[#3e3e3e5f] focus:border-[#3e3e3e5f]"
                id="address"
                type="text"
                value={tempAddress}
                onChange={(e) => setTempAddress(e.target.value)}
              />
            </div>
            <div className="mb-4">
              <label
                className="block text-gray-700 text-sm font-bold mb-2"
                htmlFor="country"
              >
                {t("Country")}
              </label>
              <select
                className="w-full border p-2 rounded-lg py-2 px-3 focus-within:border-[#3e3e3e5f] focus-within:outline-none hover:border-[#3e3e3e5f] focus:border-[#3e3e3e5f]"
                id="country"
                value={tempCountry}
                onChange={(e) => setTempCountry(e.target.value)}
                defaultValue={getCountryIsoCode(currentUser.country)}
              >
                <option value="">{t("Select Country")}</option>
                {countriesData.map((country) => (
                  <option key={country.isoCode} value={country.isoCode}>
                    {country.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="mb-4">
              <label
                className="block text-gray-700 text-sm font-bold mb-2"
                htmlFor="state"
              >
                {t("State")}
              </label>
              <select
                className="w-full border p-2 rounded-lg py-2 px-3 focus-within:border-[#3e3e3e5f] focus-within:outline-none hover:border-[#3e3e3e5f] focus:border-[#3e3e3e5f]"
                id="state"
                value={tempState}
                onChange={(e) => setTempState(e.target.value)}
                disabled={!tempCountry}
              >
                <option value="">{t("Select State")}</option>
                {statesData.map((state) => (
                  <option key={state.isoCode} value={state.isoCode}>
                    {state.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="mb-4">
              <label
                className="block text-gray-700 text-sm font-bold mb-2"
                htmlFor="city"
              >
                {t("City")}
              </label>
              <input
                className="w-full border p-2 rounded-lg"
                id="city"
                value={tempCity}
                onChange={(e) => setTempCity(e.target.value)}
                placeholder={t("City / commune")}
              />
            </div>
            <div className="mb-4">
              <label
                className="block text-gray-700 text-sm font-bold mb-2"
                htmlFor="zip-code"
              >
                {t("Zip Code")}
              </label>
              <input
                className="w-full border p-2 rounded-lg py-2 px-3 focus-within:border-[#3e3e3e5f] focus-within:outline-none hover:border-[#3e3e3e5f] focus:border-[#3e3e3e5f]"
                id="zip-code"
                type="text"
                value={tempZipCode}
                onChange={(e) => setTempZipCode(e.target.value)}
              />
            </div>
            <div className="mb-4">
              <label
                className="block text-gray-700 text-sm font-bold mb-2"
                htmlFor="phone"
              >
                {t("Phone")}
              </label>
              <PhoneInput
                country={"dz"}
                value={tempPhone}
                onChange={(phone) => setTempPhone(phone)}
                inputProps={{
                  name: "phone",
                  required: true,
                  autoFocus: false,
                }}
                containerClass="w-full"
                inputClass="!w-full !border p-2 !rounded-lg py-2 px-3 focus-within:border-[#3e3e3e5f] focus-within:!outline-none hover:!border-[#3e3e3e5f] focus:border-[#3e3e3e5f]"
              />
            </div>
            <div className="flex items-center mt-7">
              <button
                className="px-5 py-2 !bg-fs-brand text-white rounded-3xl hover:bg-fs-brand-deep me-5"
                type="submit"
              >
                {t("Update")}
              </button>
              <button
                className="text-fs-brand font-medium hover:underline"
                type="button"
                onClick={handleCancelLocationClick}
              >
                {t("Cancel")}
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex items-center mb-5">
              <p className="text-lg font-medium text-gray-800 me-7">
                {t("Time Zone:")}
              </p>
              <p className="text-lg font-medium text-gray-800">
                {t("UTC+01:00 Algeria")}
              </p>
            </div>
            <div className="flex items-center mb-5">
              <p className="text-lg font-medium text-gray-800 me-7">{t("Address:")}</p>
              <p className="text-lg font-medium text-gray-800">
                {address || "N/A"}
              </p>
            </div>
            <div className="flex items-center mb-5">
              <p className="text-lg font-medium text-gray-800 me-7">{t("Country:")}</p>
              <p className="text-lg font-medium text-gray-800">
                {currentUser.country || "N/A"}
              </p>
            </div>
            <div className="flex items-center mb-5">
              <p className="text-lg font-medium text-gray-800 me-7">{t("State:")}</p>
              <p className="text-lg font-medium text-gray-800">
                {currentUser.state || "N/A"}
              </p>
            </div>
            <div className="flex items-center mb-5">
              <p className="text-lg font-medium text-gray-800 me-7">{t("City:")}</p>
              <p className="text-lg font-medium text-gray-800">
                {currentUser.city || "N/A"}
              </p>
            </div>
            <div className="flex items-center mb-5">
              <p className="text-lg font-medium text-gray-800 me-7">
                {t("Zip Code:")}
              </p>
              <p className="text-lg font-medium text-gray-800">
                {zipCode || "N/A"}
              </p>
            </div>
            <div className="flex items-center mb-5">
              <p className="text-lg font-medium text-gray-800 me-7">{t("Phone:")}</p>
              <p className="text-lg font-medium text-gray-800">
                +{currentUser.phone || "N/A"}
              </p>
            </div>
          </div>
        )}
      </form>
    </div>
  );
};

export default ContactInfo;
