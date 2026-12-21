import { useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FiArrowRight } from "react-icons/fi";
import { toast } from "react-toastify";
import { useAuth } from "../../context/AuthContext.jsx";
import AppContext from "./Context";
import RoleCards, { savedIntent, saveIntent } from "../Auth/RoleCards.jsx";
import { t } from "../../i18n";
import "./MultiStep.css";

// First onboarding step: hiring or working. Pre-selected from the choice made at sign-up.
const MultiStep = () => {
  const { userDetails } = useContext(AppContext);
  const userInfo = useAuth().currentUser;
  const navigate = useNavigate();
  const [intent, setIntent] = useState(() =>
    userDetails.isSeller === true ? "work" : userDetails.isSeller === false ? "hire" : savedIntent()
  );

  useEffect(() => {
    if (!userInfo) navigate("/login");
  }, [userInfo, navigate]);

  const { setIsSeller } = userDetails;
  useEffect(() => {
    if (intent) setIsSeller(intent === "work");
  }, [intent, setIsSeller]);

  const choose = (v) => {
    setIntent(v);
    saveIntent(v);
  };

  const next = () => {
    if (!intent) toast.error(t("Please select an option"));
    else userDetails.setStep(userDetails.currentPage + 1);
  };

  return (
    <section className="onboard-step">
      <span className="auth-eyebrow">{t("Welcome to FreelySlah")}</span>
      <h1>{userInfo?.fname ? t("Nice to meet you, {{name}}.", { name: userInfo.fname }) : t("Join as a client or freelancer")}</h1>
      <p className="onboard-lede">{t("Tell us how you'll use FreelySlah first. You can switch between hiring and selling at any time.")}</p>
      <RoleCards value={intent} onChange={choose} label={t("Join as a client or freelancer")} />
      <button type="button" className="auth-submit onboard-next" onClick={next} disabled={!intent}>
        {t("Continue")}<FiArrowRight aria-hidden="true" />
      </button>
    </section>
  );
};

export default MultiStep;
