import { Link } from "react-router-dom";
import { t } from "../../i18n";
import { Container } from "../../components/ui";

export default function Services() {
  return (
    <Container>
      <section className="local-finder">
        <img loading="lazy" src="/images/sevice.jpg" alt="" />
        <div>
          <h2>{t("Find a local professional")}</h2>
          <p>{t("Compare services, prices and travel areas before booking.")}</p>
          <Link className="btn-primary" to="/findservice?mode=onsite">{t("Browse services")}</Link>
        </div>
      </section>
    </Container>
  );
}
