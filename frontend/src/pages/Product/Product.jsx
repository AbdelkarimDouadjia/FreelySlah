import ReportButton from "../../components/ReportButton.jsx";
import { useContext, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FiTruck, FiMapPin, FiPackage } from "react-icons/fi";
import Gallery from "../../components/Gallery.jsx";
import RichText from "../../components/RichText.jsx";
import SellerCard from "../../components/SellerCard.jsx";
import ReviewsList from "../../components/ReviewsList.jsx";
import ProductCard from "../../components/cards/ProductCard.jsx";
import { Card, Container, ErrorState, Spinner, Stars } from "../../components/ui";
import { AuthContext } from "../../context/AuthContext.jsx";
import { useCart } from "../../context/CartContext.jsx";
import useList from "../../hooks/useList";
import newRequest from "../../utils/newRequest";
import { formatDZD, rating } from "../../utils/format";
import { t } from "../../i18n";

const CONDITION = { new: "New", used: "Used", handmade: "Handmade" };

const Product = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { currentUser } = useContext(AuthContext);
  const { addToCart } = useCart();
  const [qty, setQty] = useState(1);
  const { data: p, isLoading, error, refetch } = useQuery({
    queryKey: ["product", id],
    queryFn: async () => (await newRequest.get(`/products/single/${id}`)).data,
  });
  const more = useList("products", "/products", { userId: p?.userId, exclude: id, limit: 4 }, { enabled: !!p });

  if (isLoading) return <Spinner full />;
  if (error) return <Container className="py-10"><ErrorState error={error} onRetry={refetch} /></Container>;

  const seller = p.seller || p.user;
  const isOwner = currentUser?._id === p.userId;
  const outOfStock = p.stock < 1;

  return (
    <Container className="py-8">
      <nav className="text-sm text-gray-500 mb-4">
        <Link to="/findproduct" className="hover:text-[#5BBB7B]">{t("Shop")}</Link> /{" "}
        <Link to={`/findproduct?category=${encodeURIComponent(p.category)}`} className="hover:text-[#5BBB7B]">{p.category}</Link>
      </nav>
      <div className="grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-8">
          <Gallery images={p.images} alt={p.title} />
          <section>
            <h2 className="text-xl font-semibold mb-3">{t("Description")}</h2>
            <RichText html={p.description} className="text-[#444] leading-relaxed" />
          </section>
          <ReviewsList itemId={p._id} />
        </div>
        <aside className="space-y-6 lg:sticky lg:top-24 self-start">
          <Card>
            <h1 className="text-2xl font-semibold">{p.title}</h1>
<ReportButton targetType="product" targetId={id} ownerId={p.userId} />
            <div className="mt-2">
              <Stars value={rating(p.totalStars, p.starNumber)} count={p.starNumber || 0} />
            </div>
            <p className="text-3xl font-bold mt-4">{formatDZD(p.price)}</p>
            <ul className="text-sm text-gray-600 space-y-2 mt-4">
              <li className="flex items-center gap-2"><FiPackage /> {CONDITION[p.condition] || p.condition} · {outOfStock ? t("Out of stock") : `${p.stock} in stock`}</li>
              <li className="flex items-center gap-2"><FiTruck /> {t("Ships in")} {p.deliveryDays} {t("days ·")} {p.shippingFee ? formatDZD(p.shippingFee) : t("Free shipping")}</li>
              {p.location && <li className="flex items-center gap-2"><FiMapPin /> {p.location}</li>}
            </ul>
            {isOwner ? (
              <Link to={`/updateproduct/${p._id}`} className="btn-outline w-full mt-5">{t("Edit my product")}</Link>
            ) : (
              <>
                <div className="flex items-center gap-3 mt-5">
                  <div className="flex items-center border rounded-lg">
                    <button className="px-3 py-2" onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
                    <span className="px-2">{qty}</span>
                    <button className="px-3 py-2" onClick={() => setQty(Math.min(p.stock || 1, qty + 1))}>+</button>
                  </div>
                  <button className="btn-outline flex-1" disabled={outOfStock} onClick={() => addToCart(p, qty)}>
                    {t("Add to cart")}
                  </button>
                </div>
                <button
                  className="btn-primary w-full mt-3"
                  disabled={outOfStock}
                  onClick={() => {
                    addToCart(p, qty);
                    navigate("/shopcart");
                  }}
                >
                  {t("Buy now")}
                </button>
              </>
            )}
          </Card>
          <SellerCard seller={seller} />
          <Link to={`/store/${p.userId}`} className="block text-center text-sm text-[#0E9F6E] underline">
            {t("Visit the store")}
          </Link>
        </aside>
      </div>
      {more.items.length > 0 && (
        <section className="mt-14">
          <h2 className="text-2xl font-semibold mb-5">{t("More from this seller")}</h2>
          <div className="grid gap-5 grid-cols-2 lg:grid-cols-4">
            {more.items.map((x) => (
              <ProductCard key={x._id} product={x} />
            ))}
          </div>
        </section>
      )}
    </Container>
  );
};

export default Product;
