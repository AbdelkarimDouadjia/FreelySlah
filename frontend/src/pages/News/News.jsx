import { Link } from "react-router-dom";
import { Container, EmptyState, ErrorState, PageHeader, Pagination, Spinner } from "../../components/ui";
import useList from "../../hooks/useList";
import useQueryParams from "../../hooks/useQueryParams";
import { formatDate } from "../../utils/format";
import { t } from "../../i18n";

const strip = (html = "") => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

const News = () => {
  const [q, setQ] = useQueryParams();
  const page = Number(q.page) || 1;
  const list = useList("news", "/news", { page, limit: 12 });
  return (
    <Container className="py-10">
      <PageHeader title={t("News & announcements")} subtitle={t("Platform updates from the FreelySlah team.")} />
      {list.isLoading ? (
        <Spinner />
      ) : list.isError ? (
        <ErrorState error={list.error} />
      ) : list.items.length === 0 ? (
        <EmptyState title={t("No news yet")} />
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {list.items.map((n) => (
            <Link key={n._id} to={`/news/${n._id}`} className="bg-white border border-[#E9E9E9] rounded-2xl overflow-hidden hover:shadow-lg transition-shadow">
              {n.image && <img src={n.image} alt="" className="w-full aspect-[16/9] object-cover" />}
              <div className="p-5">
                <p className="text-xs text-gray-500">{formatDate(n.createdAt)}</p>
                <h2 className="font-semibold text-lg mt-1">{n.title}</h2>
                <p className="text-sm text-gray-600 mt-2 line-clamp-3">{strip(n.content)}</p>
              </div>
            </Link>
          ))}
        </div>
      )}
      <Pagination page={page} pages={list.pages} onChange={(p) => setQ({ page: String(p) }, { resetPage: false })} />
    </Container>
  );
};

export default News;
