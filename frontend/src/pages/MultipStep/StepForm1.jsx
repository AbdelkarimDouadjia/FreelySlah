import React, { useState, useEffect, useContext } from "react";
import "./styles.module.css";
import AppContext from "./Context";
import FormOne1 from "./FormOne1";
import { Spinner } from "../../components/ui";
import FormThree3 from "./FormThree3.jsx";
import FormFinish4 from "./FormFinish4";
import MultiStep from "./MultiStep";
import FormFreelancer from "./FormFreelancer.jsx";
import { useNavigate } from "react-router-dom";
import FormFive5 from "./FormFive5.jsx";
import FormSix6 from "./FormSix6.jsx";
import { AuthContext } from "../../context/AuthContext.jsx";
import { homePath } from "../../utils/format";
import { Link } from "react-router-dom";
import { Wordmark } from "../../components/ui";
import { t } from "../../i18n";
import "../Auth/auth.css";
import "./MultiStep.css";

// The location step imports the global city dataset. Earlier steps don't need it.
const FormTwo2 = React.lazy(() => import("./FormTwo2"));

const StepForm1 = () => {
  const { currentUser } = useContext(AuthContext);
  const navigate = useNavigate();

  // Onboarding is done once: users with a completed profile go to their dashboard
  useEffect(() => {
    if (currentUser?.profileCompleted) navigate(homePath(currentUser), { replace: true });
  }, [currentUser, navigate]);

  const [step, setStep] = useState(0);
  const [username, setUserName] = useState(null);
  const [userDisplayName, setDisplayName] = useState(null);
  const [userDescription, setDescription] = useState(null);
  const [phone, setPhone] = useState(null);
  const [country, setCountry] = useState(null);
  const [city, setCity] = useState(null);
  const [state, setState] = useState(null);
  const [gender, setGender] = useState(null);
  const [occupation, setOccupation] = useState(null);
  const [userIdType, setIdType] = useState(null);
  const [userIdNumber, setIdNumber] = useState(null);
  const [userIssuedD, setIssuedD] = useState(null);
  const [userExpiredD, setExpiredD] = useState(null);
  const [img, setImg] = useState(null);
  const [userDOB, setDOB] = useState(null);
  const [isSeller, setIsSeller] = useState(null);
  const [freelancerType, setFreelancerType] = useState(null);
  const [userLanguages, setLanguages] = useState([]);
  const [userSkills, setSkills] = useState([]);
  const [userEducation, setEducation] = useState([]);
  const [workExperience, setWorkExperience] = useState([]);
  const [userStoreName, setStoreName] = useState(null);
  const [userStoreDescription, setStoreDescription] = useState(null);
  const [userStoreCategory, setStoreCategory] = useState(null);
  const [userStoreLocation, setStoreLocation] = useState(null);
  const [storeImg, setStoreImg] = useState(null);

  const userDetails = {
    currentPage: step,
    userName: username,
    userDisplayName: userDisplayName,
    userDescription: userDescription,
    userPhone: phone,
    userCountry: country,
    userGender: gender,
    userOccupation: occupation,
    userIdType: userIdType,
    userIdNumber: userIdNumber,
    userIssuedD: userIssuedD,
    userExpiredD: userExpiredD,
    userDOB: userDOB,
    userImg: img,
    isSeller: isSeller,
    freelancerType: freelancerType,
    userLanguages: userLanguages,
    userSkills: userSkills,
    userEducation: userEducation,
    workExperience: workExperience,
    city: city,
    state: state,
    userStoreName: userStoreName,
    userStoreDescription: userStoreDescription,
    userStoreCategory: userStoreCategory,
    userStoreLocation: userStoreLocation,
    storeImg: storeImg,

    setUserName,
    setDisplayName,
    setPhone,
    setStep,
    setCountry,
    setCity,
    setGender,
    setOccupation,
    setIdType,
    setIdNumber,
    setIssuedD,
    setExpiredD,
    setDescription,
    setImg,
    setDOB,
    setIsSeller,
    setFreelancerType,
    setLanguages,
    setSkills,
    setEducation,
    setWorkExperience,
    setState,
    setStoreName,
    setStoreDescription,
    setStoreCategory,
    setStoreLocation,
    setStoreImg,
  };

  return (
    <AppContext.Provider value={{ userDetails }}>
      <div className="onboard">
        <header className="onboard-bar">
          <Link to="/" className="studio-brand" aria-label={t("FreelySlah home")}><Wordmark animate /></Link>
          <div className="onboard-progress" role="progressbar" aria-label={t("Profile setup")} aria-valuemin={0} aria-valuemax={7} aria-valuenow={step}>
            <span>{t("Profile setup")} · {Math.round(((step + 1) / 8) * 100)}%</span>
            <div><i style={{ inlineSize: `${((step + 1) / 8) * 100}%` }} /></div>
          </div>
          <Link to={homePath(currentUser)} className="onboard-exit">{t("Finish later")}</Link>
        </header>
        <div className="onboard-main" key={step}>
        {step === 0 && <MultiStep />}
        {step === 1 && <FormFreelancer />}
        {step === 2 && <FormFive5 />}
        {step === 3 && <FormSix6 />}
        {step === 4 && <FormOne1 />}
        {step === 5 && (
          <React.Suspense fallback={<Spinner />}>
            <FormTwo2 />
          </React.Suspense>
        )}
        {step === 6 && <FormThree3 />}
        {step === 7 && <FormFinish4 />}
        </div>
      </div>
    </AppContext.Provider>
  );
};

export default StepForm1;
