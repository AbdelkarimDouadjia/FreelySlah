import { useQueries, keepPreviousData } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { FiHeart } from "react-icons/fi";
import GigCard from "../../components/cards/GigCard.jsx";
import ProductCard from "../../components/cards/ProductCard.jsx";
import TalentCard from "../../components/cards/TalentCard.jsx";
import { Container, EmptyState, ErrorState, PageHeader, Spinner, Tabs } from "../../components/ui";
import { useAuth } from "../../context/AuthContext.jsx";
import { useSaved } from "../../context/SavedContext.jsx";
import useList from "../../hooks/useList";
import useQueryParams from "../../hooks/useQueryParams";
import useRecent from "../../hooks/useRecent";
import newRequest from "../../utils/newRequest";
import { t, N_ } from "../../i18n";

const VIEWS = {
  gigs: { label: N_("Services"), url: "/gigs", browse: "/services", Card: (x) => <GigCard key={x._id} gig={x} heading="h2" />, grid: "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" },
  products: { label: N_("Products"), url: "/products", browse: "/findproduct", Card: (x) => <ProductCard key={x._id} product={x} heading="h2" />, grid: "grid-cols-2 md:grid-cols-3 xl:grid-cols-4" },
  users: { label: N_("Professionals"), url: "/users", browse: "/findtalent", Card: (x) => <TalentCard key={x._id} user={x} heading="h2" />, grid: "md:grid-cols-2" },
};

const BATCH = 100; // the most ids a listing answers at once
const inBatches = (ids) => Array.from({ length: Math.ceil(ids.length / BATCH) }, (_, i) => ids.slice(i * BATCH, (i + 1) * BATCH));

export default function Saved() {
  const { currentUser } = useAuth();
  const { saved, savedError, reloadSaved } = useSaved();
  const [q, setQ] = useQueryParams({ kind: "gigs" });
  const kind = VIEWS[q.kind] ? q.kind : "gigs";
  const view = VIEWS[kind];
  const ids = saved[kind];
  const lists = useQueries({
    queries: inBatches(ids).map((batch) => ({
      queryKey: ["saved", kind, batch],
      queryFn: async () => (await newRequest.get(view.url, { params: { ids: batch.join(","), limit: BATCH, ...(kind === "users" && { isSeller: "all" }) } })).data,
      placeholderData: keepPreviousData,
    })),
  });
  const failed = lists.filter((l) => l.isLoadingError);
  const recentGigs = useRecent("gigs");
  const recent = useList("recent-gigs", "/gigs", { ids: recentGigs.slice(0, 4).join(",") }, { enabled: recentGigs.length > 0 });
  const found = new Map(lists.flatMap((l) => l.data || []).map((x) => [x._id, x]));
  const items = ids.map((id) => found.get(id)).filter(Boolean).reverse(); // the last one saved comes first; gone at once when the heart is cleared
  return (
    <Container className="py-10">
      <PageHeader title={t("Saved")} subtitle={currentUser ? t("Services, products and professionals you kept for later.") : t("Kept in this browser. Sign in to find them on every device.")}
        actions={!currentUser && <Link to="/login?next=/saved" className="btn-outline">{t("Sign in")}</Link>} />
      <Tabs value={kind} onChange={(k) => setQ({ kind: k })} tabs={Object.entries(VIEWS).map(([value, v]) => ({ value, label: v.label, count: saved[value].length }))} />
      {savedError ? <ErrorState error={savedError} onRetry={reloadSaved} /> : ids.length === 0 ? (
        <EmptyState title={t("Nothing saved here yet")} text={<>{t("Use the heart on a card to keep it here.")} <FiHeart className="inline" aria-hidden="true" /></>}
          action={<Link to={view.browse} className="btn-primary">{t("Browse {{where}}", { where: t(view.label) })}</Link>} />
      ) : lists.some((l) => l.isLoading) ? <Spinner /> : failed.length ? <ErrorState error={failed[0].error} onRetry={() => failed.forEach((l) => l.refetch())} /> : (
        <>
          <div className={`grid catalogue-grid gap-6 ${view.grid}`}>{items.map(view.Card)}</div>
          {lists.every((l) => l.isSuccess && !l.isFetching) && items.length < ids.length && <p className="mt-6 text-sm text-gray-500">{t("{{count}} saved item is no longer available.", { count: ids.length - items.length })}</p>}
        </>
      )}
      {recent.items.length > 0 && (
        <section className="mt-16">
          <h2 className="text-2xl font-semibold mb-5">{t("Recently viewed")}</h2>
          <div className="grid catalogue-grid gap-6 sm:grid-cols-2 lg:grid-cols-4">{recent.items.map((g) => <GigCard key={g._id} gig={g} />)}</div>
        </section>
      )}
    </Container>
  );
}
