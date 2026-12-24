import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ready } from "./i18n";
import "./index.css";
import "./market.css";
import "./studio.css";
import "./global.css";
import "./showcase.css";
import { Wordmark } from "./components/ui";
import LanguageSwitcher from "./components/LanguageSwitcher";
import Home from "./pages/Home/Home";
import Footer from "./components/section/Footer.jsx";
import { MOTION_OK } from "./motion";

// This entry deliberately has no API, auth providers, checkout, or demo accounts.
function Preview() {
  const { t, i18n } = useTranslation();
  React.useEffect(() => {
    if (!window.location.hash) return;
    const target = document.getElementById(window.location.hash.slice(1));
    if (target) target.scrollIntoView({behavior: matchMedia(MOTION_OK).matches ? "smooth" : "instant"});
  }, [i18n.language]);
  return (
    <BrowserRouter>
      <a className="skip" href="#content">{t("Skip to content")}</a>
      <header className="preview-nav">
        <a className="studio-brand" href="#content"><Wordmark /></a>
        <nav aria-label={t("Menu")}>
          <a href="#film">{t("Brand film")}</a>
          <a href="#ways">{t("People and agents")}</a>
          <a href="#how">{t("How it works")}</a>
        </nav>
        <LanguageSwitcher />
        <a className="btn-ink" href="#studio">{t("Try the studio")}</a>
      </header>
      <main id="content" tabIndex={-1}><Home key={i18n.language} showcase /></main>
      <Footer showcase />
    </BrowserRouter>
  );
}

ready.then(() => ReactDOM.createRoot(document.getElementById("root")).render(<Preview />));
