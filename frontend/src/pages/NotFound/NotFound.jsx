import { useContext } from "react";
import { Link } from "react-router-dom";
import { AuthContext } from "../../context/AuthContext.jsx";
import { Container } from "../../components/ui";
import { homePath } from "../../utils/format";
import { t } from "../../i18n";

const NotFound = () => {
  const { currentUser } = useContext(AuthContext);
  return (
    <Container className="py-24 text-center">
      <p className="text-7xl font-bold text-[#5BBB7B]">404</p>
      <h1 className="text-2xl font-semibold mt-4">{t("Page not found")}</h1>
      <p className="text-gray-500 mt-2">{t("The page you are looking for doesn't exist or was moved.")}</p>
      <Link to={homePath(currentUser)} className="btn-primary mt-8">
        {t("Back to home")}
      </Link>
    </Container>
  );
};

export default NotFound;
