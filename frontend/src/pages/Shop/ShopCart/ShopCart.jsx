import "../../../components/cards/commerce.css";
import { useContext } from "react";
import { Link, useNavigate } from "react-router-dom";
import { RiDeleteBinLine } from "react-icons/ri";
import { useCart } from "../../../context/CartContext.jsx";
import { AuthContext } from "../../../context/AuthContext.jsx";
import { Card, Container, EmptyState, PageHeader } from "../../../components/ui";
import { formatDZD } from "../../../utils/format";
import { t } from "../../../i18n";

const ShopCart = () => {
  const cart = useCart();
  const { currentUser } = useContext(AuthContext);
  const navigate = useNavigate();

  const checkout = () => navigate(currentUser ? "/shopcheckout" : "/login?next=/shopcheckout");

  return (
    <Container className="shop-bag py-10">
      <PageHeader title={t("Shopping cart")} subtitle={t("{{count}} item", { count: cart.count })} />
      {cart.items.length === 0 ? (
        <EmptyState
          title={t("Your cart is empty")}
          text={t("Browse the shop and add products you like.")}
          action={
            <Link to="/findproduct" className="btn-primary">
              {t("Go shopping")}
            </Link>
          }
        />
      ) : (
        <div className="grid lg:grid-cols-3 gap-8">
          <div className="bag-items lg:col-span-2 space-y-3">
            {cart.items.map((i) => (
              <div key={i.key} className="cart-line flex items-center gap-4 bg-white border border-[#E9E9E9] rounded-xl p-4">
                <img src={i.image || "/static/images/shop/1.png"} alt="" className="w-20 h-20 rounded-lg object-cover" />
                <div className="flex-1 min-w-0">
                  <Link to={`/product/${i.productId}`} className="font-medium hover:text-[#5BBB7B] line-clamp-2">
                    {i.title}
                  </Link>
                  {i.variantLabel && <p className="text-sm text-gray-600">{i.variantLabel}</p>}
                  <p className="text-sm text-gray-500 mt-1">{formatDZD(i.price)} × {i.qty}</p>
                </div>
                <div className="flex items-center border rounded-lg">
                  <button className="px-3 py-1" disabled={i.qty <= 1} onClick={() => cart.updateQty(i.key, i.qty - 1)} aria-label={t("Less")}>
                    −
                  </button>
                  <span className="px-2 min-w-[2ch] text-center">{i.qty}</span>
                  <button className="px-3 py-1" disabled={i.qty >= (i.stock ?? 99)} onClick={() => cart.updateQty(i.key, i.qty + 1)} aria-label={t("More")}>
                    +
                  </button>
                </div>
                <p className="sm:w-28 text-end font-semibold">{formatDZD(i.price * i.qty)}</p>
                <button onClick={() => cart.removeFromCart(i.key)} className="text-gray-400 hover:text-red-500 text-xl" aria-label={t("Remove")}>
                  <RiDeleteBinLine />
                </button>
              </div>
            ))}
            <button onClick={cart.clearCart} className="text-sm text-gray-500 hover:text-red-500">
              {t("Empty cart")}
            </button>
          </div>
          <aside>
            <Card>
              <h2 className="font-semibold mb-4">{t("Summary")}</h2>
              <dl aria-live="polite" className="text-sm space-y-2">
                <div className="flex justify-between"><dt className="text-gray-500">{t("Subtotal")}</dt><dd>{formatDZD(cart.subtotal)}</dd></div>
                <div className="flex justify-between"><dt className="text-gray-500">{t("Shipping")}</dt><dd>{cart.shipping ? formatDZD(cart.shipping) : t("Free")}</dd></div>
                <div className="flex justify-between text-base font-semibold border-t pt-3"><dt>{t("Total")}</dt><dd>{formatDZD(cart.total)}</dd></div>
              </dl>
              <button className="btn-primary w-full mt-5" onClick={checkout}>
                {t("Proceed to checkout")}
              </button>
              <Link to="/findproduct" className="block text-center text-sm text-gray-500 mt-3 hover:text-[#5BBB7B]">
                {t("Continue shopping")}
              </Link>
            </Card>
          </aside>
        </div>
      )}
    </Container>
  );
};

export default ShopCart;
