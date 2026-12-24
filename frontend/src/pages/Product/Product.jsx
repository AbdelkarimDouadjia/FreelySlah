import "../../components/cards/commerce.css";
import ReportButton from "../../components/ReportButton.jsx";
import ShareButton from "../../components/ShareButton.jsx";
import { useContext, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FiTruck, FiMapPin, FiPackage } from "react-icons/fi";
import BuyBar from "../../components/BuyBar.jsx";
import SaveButton from "../../components/SaveButton.jsx";
import { useRemember } from "../../hooks/useRecent";
import Gallery from "../../components/Gallery.jsx";
import RichText from "../../components/RichText.jsx";
import SellerCard from "../../components/SellerCard.jsx";
import ReviewsList from "../../components/ReviewsList.jsx";
import ProductCard from "../../components/cards/ProductCard.jsx";
import { Card, Container, Spinner, Stars } from "../../components/ui";
import { AuthContext } from "../../context/AuthContext.jsx";
import { useCart } from "../../context/CartContext.jsx";
import useList from "../../hooks/useList";
import newRequest from "../../utils/newRequest";
import { formatDZD, rating } from "../../utils/format";
import { t } from "../../i18n";
import PageError from "../../components/PageError.jsx";

const CONDITION = { new: "New", used: "Used", handmade: "Handmade" };

const Product = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { currentUser } = useContext(AuthContext);
  const { addToCart } = useCart();
  const [qty, setQty] = useState(1);
  const [variantId, setVariantId] = useState("");
  const { data: p, isLoading, error, refetch } = useQuery({
    queryKey: ["product", id],
    queryFn: async () => (await newRequest.get(`/products/single/${id}`)).data,
  });
  useRemember("products", p?._id);
  const more = useList("products", "/products", { userId: p?.userId, exclude: id, limit: 4 }, { enabled: !!p });

  if (isLoading) return <Spinner full />;
  if (error) return <PageError error={error} onRetry={refetch} />;

  const seller = p.seller || p.user;
  const isOwner = currentUser?._id === p.userId;
  // A product with variants is bought as one of them, with its own stock and price
  const hasVariants = p.variants?.length > 0;
  const variant = hasVariants ? p.variants.find((v) => v._id === variantId) || null : null;
  const stock = variant ? variant.stock : p.stock;
  const price = variant?.price ?? p.price;
  const outOfStock = stock < 1;
  const mustChoose = hasVariants && !variant;

  return (
    <Container className="shop-detail py-8">
      <nav className="crumbs" aria-label={t("You are here")}>
        <Link to="/findproduct">{t("Shop")}</Link>
        <Link to={`/findproduct?category=${encodeURIComponent(p.category)}`}>{t(p.category)}</Link>
      </nav>
      <div className="detail-layout">
        <div className="detail-lead">
          <Gallery key={id} images={p.images} alt={p.title} />
        </div>
        <div className="detail-story space-y-8">
          <section>
            <h2 className="text-xl font-semibold mb-3">{t("Description")}</h2>
            <RichText html={p.description} className="text-[#444] leading-relaxed" />
          </section>
          <ReviewsList itemId={p._id} />
        </div>
        <aside className="detail-order space-y-6">
          <Card>
            <h1 dir="auto" className="text-2xl font-semibold">{p.title}</h1>
            {p.starNumber > 0 && <div className="mt-2"><Stars value={rating(p.totalStars, p.starNumber)} count={p.starNumber} /></div>}
            <p aria-live="polite" className="text-3xl font-bold mt-4">{formatDZD(price)}</p>
            <ul className="text-sm text-gray-600 space-y-2 mt-4">
              <li className="flex items-center gap-2"><FiPackage /> {t(CONDITION[p.condition] || p.condition)} · {outOfStock ? t("Out of stock") : `${stock} ${t("in stock")}`}</li>
              <li className="flex items-center gap-2"><FiTruck /> {t("Ships in {{count}} day", { count: p.deliveryDays })} · {p.shippingFee ? formatDZD(p.shippingFee) : t("Free shipping")}</li>
              {p.location && <li className="flex items-center gap-2"><FiMapPin /> {t(p.location)}</li>}
            </ul>
            {isOwner ? (
              <Link to={`/updateproduct/${p._id}`} className="btn-outline w-full mt-5">{t("Edit my product")}</Link>
            ) : (
              <>
                {hasVariants && (
                  <label className="block mt-5 text-sm">
                    <span className="font-medium">{t("Variant")}</span>
                    <select
                      className="form-input mt-1"
                      aria-label={t("Variant")} value={variantId}
                      onChange={(e) => {
                        setVariantId(e.target.value);
                        setQty(1);
                      }}
                    >
                      <option value="">{t("Choose…")}</option>
                      {p.variants.map((v) => (
                        <option key={v._id} value={v._id} disabled={v.stock < 1}>
                          {v.label}
                          {v.price != null && v.price !== p.price ? ` – ${formatDZD(v.price)}` : ""}
                          {v.stock < 1 ? ` (${t("Out of stock")})` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="flex flex-wrap items-center gap-3 mt-5">
                  <div className="flex items-center border rounded-lg">
                    <button className="px-3 py-2" aria-label={`− ${t("Less")}`} disabled={qty <= 1 || mustChoose} onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
                    <span className="px-2">{qty}</span>
                    <button className="px-3 py-2" aria-label={`+ ${t("More")}`} disabled={qty >= stock || mustChoose} onClick={() => setQty(Math.min(stock || 1, qty + 1))}>+</button>
                  </div>
                  <button className="btn-outline flex-1" disabled={outOfStock || mustChoose} onClick={() => addToCart(p, qty, variant)}>
                    {t("Add to cart")}
                  </button>
                </div>
                <button
                  className="btn-primary w-full mt-3"
                  disabled={outOfStock || mustChoose}
                  onClick={() => {
                    addToCart(p, qty, variant);
                    navigate("/shopcart");
                  }}
                >
                  {t("Buy now")}
                </button>
              </>
            )}
          </Card>
          <div className="flex flex-wrap items-center gap-x-5">
            <SaveButton kind="products" id={p._id} name={p.title} label />
            <ShareButton title={p.title} />
            <ReportButton targetType="product" targetId={id} ownerId={p.userId} />
          </div>
          <SellerCard seller={seller} />
          <Link to={`/store/${p.userId}`} className="block text-center text-sm text-fs-brand underline">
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
      {!isOwner && (
        <BuyBar price={formatDZD(price * qty)} note={outOfStock ? t("Out of stock") : p.shippingFee ? t("+ {{price}} delivery", { price: formatDZD(p.shippingFee) }) : t("Free shipping")}>
          <button type="button" className="btn-primary" disabled={outOfStock} onClick={() => {
            if (mustChoose) return document.querySelector(".detail-order select")?.focus();
            addToCart(p, qty, variant);
            return navigate("/shopcart");
          }}>{mustChoose ? t("Choose a variant") : t("Buy now")}</button>
        </BuyBar>
      )}
    </Container>
  );
};

export default Product;
