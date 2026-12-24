import { Link } from "react-router-dom";
import { EmptyState, ErrorState, Pagination, Spinner } from "../../components/ui";
import useList from "../../hooks/useList";
import useQueryParams from "../../hooks/useQueryParams";
import { formatDate } from "../../utils/format";
import { t } from "../../i18n";
import "../Company/company.css";

const strip = (html = "") => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
// Posts without a picture get one of the newsroom stills, always the same one for a given post
const STILLS = ["team", "handshake", "crew", "parcel", "architect", "sanding"];
const still = (id = "") => `/scenes/${STILLS[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % STILLS.length]}.webp`;

const News = () => {
  const [q, setQ] = useQueryParams();
  const page = Number(q.page) || 1;
  const list = useList("news", "/news", { page, limit: 12 });
  return (
    <div className="co">
      <section className="co-hero co-wrap">
        <span className="co-eyebrow">{t("Newsroom")}</span>
        <h1>{t("News &")} <span className="hl">{t("announcements")}</span></h1>
        <p className="co-lede">{t("Platform updates from the FreelySlah team.")}</p>
      </section>
      <section className="co-wrap" style={{ paddingBlockEnd: "clamp(4rem,8vw,6rem)" }}>
        {list.isLoading ? (
          <Spinner />
        ) : list.isError ? (
          <ErrorState error={list.error} />
        ) : list.items.length === 0 ? (
          <EmptyState title={t("No news yet")} />
        ) : (
          <div className="nw-grid">
            {list.items.map((n, i) => (
              <Link key={n._id} to={`/news/${n._id}`} className={`nw-card ${i === 0 && page === 1 ? "is-lead" : ""}`}>
                <div className="pic"><img src={n.image || still(n._id)} alt="" loading={i ? "lazy" : "eager"} /></div>
                <div className="body">
                  <time dateTime={n.createdAt}>{formatDate(n.createdAt)}</time>
                  <h2 dir="auto">{n.title}</h2>
                  <p>{strip(n.content)}</p>
                </div>
              </Link>
            ))}
          </div>
        )}
        <Pagination page={page} pages={list.pages} onChange={(p) => setQ({ page: String(p) }, { resetPage: false })} />
      </section>
    </div>
  );
};

export default News;
