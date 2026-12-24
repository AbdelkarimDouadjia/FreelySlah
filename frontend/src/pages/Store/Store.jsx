import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import ProductCard from "../../components/cards/ProductCard.jsx";
import SellerCard from "../../components/SellerCard.jsx";
import ReviewsList from "../../components/ReviewsList.jsx";
import { Container, EmptyState, Spinner } from "../../components/ui";
import newRequest from "../../utils/newRequest";
import { avatar, userName } from "../../utils/format";
import { t } from "../../i18n";
import PageError from "../../components/PageError.jsx";

const Store = () => {
  const { userId } = useParams();
  const { data, isLoading, error } = useQuery({
    queryKey: ["store", userId],
    queryFn: async () => (await newRequest.get(`/products/store/${userId}`)).data,
  });
  if (isLoading) return <Spinner full />;
  if (error) return <PageError error={error} />;

  const { owner, products, stats } = data;
  const store = owner?.userStore || {};
  return (
    <>
      <div className="bg-fs-ink text-white">
        <Container className="py-12 flex flex-wrap items-center gap-6">
          <img src={store.storeImg || avatar(owner)} alt="" className="w-24 h-24 rounded-2xl object-cover bg-white" />
          <div>
            <h1 className="text-3xl font-semibold">{store.storeName || t("{{name}}'s store", { name: userName(owner) })}</h1>
            <p className="text-white/80 mt-1">
              {[store.storeCat, store.storeLocation].filter(Boolean).map((x) => t(x)).join(" · ")}
            </p>
            {stats && (
              <p className="text-sm text-white/70 mt-2">
                {[t("{{count}} product", { count: products.length }), stats.sales > 0 && t("{{count}} sale", { count: stats.sales }), stats.reviews > 0 && t("{{count}} review", { count: stats.reviews })].filter(Boolean).join(" · ")}
              </p>
            )}
          </div>
        </Container>
      </div>
      <Container className="py-10 grid lg:grid-cols-4 gap-8">
        <aside className="space-y-6">
          {store.storeDesc && <p className="text-sm text-gray-600 whitespace-pre-line">{store.storeDesc}</p>}
          <SellerCard seller={owner} title={t("Store owner")} />
        </aside>
        <section className="lg:col-span-3">
          {products.length === 0 ? (
            <EmptyState title={t("No products yet")} text={t("This store has not published products yet.")} />
          ) : (
            <div className="grid gap-5 grid-cols-2 lg:grid-cols-3">
              {products.map((p) => (
                <ProductCard key={p._id} product={p} heading="h2" />
              ))}
            </div>
          )}
          <div className="mt-12">
            <ReviewsList sellerId={userId} title={t("Seller reviews")} />
          </div>
        </section>
      </Container>
    </>
  );
};

export default Store;
