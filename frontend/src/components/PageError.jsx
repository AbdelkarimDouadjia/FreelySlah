import { useContext } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { AuthContext } from "../context/AuthContext.jsx";
import { getErrorMessage } from "../utils/newRequest";
import { homePath } from "../utils/format";
import { t } from "../i18n";
import { Container } from "./ui";

// The address is right but there is nothing (or nothing for this person) behind it: trying again won't help
const NOTHING_HERE = [400, 403, 404, 410];

/** A whole page that couldn't be shown: says why, and where to go from here. */
const PageError = ({ error, onRetry }) => {
  const { currentUser } = useContext(AuthContext);
  const gone = typeof error === "string" || NOTHING_HERE.includes(error?.response?.status);
  return (
    <Container className="py-16 md:py-24 text-center">
      <h1 className="text-2xl md:text-3xl font-semibold">{gone ? t("This page isn't available") : t("Something went wrong")}</h1>
      <p role="alert" className="text-gray-600 mt-3 max-w-xl mx-auto">{typeof error === "string" ? error : getErrorMessage(error)}</p>
      <div className="flex flex-wrap justify-center gap-3 mt-8">
        {!gone && <button type="button" className="btn-primary" onClick={() => (onRetry ? onRetry() : window.location.reload())}>{t("Try again")}</button>}
        <Link to={homePath(currentUser)} className={gone ? "btn-primary" : "btn-outline"}>{t("Back to home")}</Link>
        {gone && <Link to="/services" className="btn-outline">{t("Browse all categories")}</Link>}
      </div>
    </Container>
  );
};
PageError.propTypes = { error: PropTypes.any, onRetry: PropTypes.func };

export default PageError;
