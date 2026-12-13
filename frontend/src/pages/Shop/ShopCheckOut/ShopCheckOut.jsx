import "../../../components/cards/commerce.css";
import { useContext, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { useCart } from "../../../context/CartContext.jsx";
import { AuthContext } from "../../../context/AuthContext.jsx";
import PaymentMethods, { goToPayment } from "../../../components/PaymentMethods.jsx";
import { Card, Container, Field, PageHeader } from "../../../components/ui";
import newRequest, { getErrorMessage } from "../../../utils/newRequest";
import { formatDZD, userName } from "../../../utils/format";
import { WILAYAS } from "../../../constants/catalog";
import { t } from "../../../i18n";

const ShopCheckOut = () => {
  const cart = useCart();
  const { currentUser } = useContext(AuthContext);
  const navigate = useNavigate();
  const [provider, setProvider] = useState("");
  const [busy, setBusy] = useState(false);
  // Set once the order exists, so emptying the cart does not trigger the
  // empty-cart redirect while the router is still leaving this page.
  const placed = useRef(false);
  const [addr, setAddr] = useState({
    fullName: userName(currentUser),
    phone: currentUser?.phone || "",
    email: currentUser?.email || "",
    address: "",
    state: currentUser?.state || "",
    city: currentUser?.city || "",
    zipCode: "",
    notes: "",
  });

  if (!cart.items.length && !placed.current) return <Navigate to="/shopcart" replace />;

  const set = (k) => (e) => setAddr({ ...addr, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (!/^[0-9+ ]{9,15}$/.test(addr.phone.trim())) return toast.error(t("Please enter a valid phone number."));
    setBusy(true);
    try {
      const res = await newRequest.post("/orders/checkout", {
        type: "product",
        items: cart.items.map((i) => ({ productId: i.productId, variantId: i.variantId || null, qty: i.qty })),
        shippingAddress: { ...addr, country: "Algeria" },
        provider,
      });
      placed.current = true;
      if (provider === "cod") cart.clearCart();
      goToPayment(res.data.redirectUrl, navigate);
    } catch (err) {
      toast.error(getErrorMessage(err));
      setBusy(false);
    }
    return undefined;
  };

  return (
    <Container className="shop-bag py-10">
      <PageHeader title={t("Checkout")} subtitle={<Link to="/shopcart" className="hover:text-[#1f3fd1]">{t("← Back to cart")}</Link>} />
      <form onSubmit={submit} className="checkout-flow grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <h2 className="font-semibold mb-4">{t("Shipping address")}</h2>
            <div className="grid sm:grid-cols-2 gap-x-4">
              <Field label={t("Full name")}>
                <input className="form-input" required autoComplete="name" value={addr.fullName} onChange={set("fullName")} />
              </Field>
              <Field label={t("Phone")}>
                <input className="form-input" required autoComplete="tel" type="tel" dir="ltr" placeholder="0550 00 00 00" value={addr.phone} onChange={set("phone")} />
              </Field>
              <Field label={t("Email (optional)")}>
                <input className="form-input" type="email" autoComplete="email" dir="ltr" value={addr.email} onChange={set("email")} />
              </Field>
              <Field label={t("Wilaya")}>
                <select className="form-input" required value={addr.state} onChange={set("state")}>
                  <option value="">{t("Choose…")}</option>
                  {WILAYAS.map((w, i) => (
                    <option key={w} value={w}>
                      {String(i + 1).padStart(2, "0")} – {w}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("City / commune")}>
                <input className="form-input" required value={addr.city} onChange={set("city")} />
              </Field>
              <Field label={t("Postal code (optional)")}>
                <input className="form-input" value={addr.zipCode} onChange={set("zipCode")} />
              </Field>
            </div>
            <Field label={t("Street address")}>
              <input className="form-input" required value={addr.address} onChange={set("address")} />
            </Field>
            <Field label={t("Delivery notes (optional)")}>
              <textarea className="form-input" value={addr.notes} onChange={set("notes")} />
            </Field>
          </Card>
          <Card>
            <h2 className="font-semibold mb-4">{t("Payment method")}</h2>
            <PaymentMethods kind="products" value={provider} onChange={setProvider} />
          </Card>
        </div>
        <aside>
          <Card className="lg:sticky lg:top-24 !border-green-800">
            <h2 className="font-semibold mb-4">{t("Your order")}</h2>
            <ul className="space-y-3 text-sm">
              {cart.items.map((i) => (
                <li key={i.key} className="flex justify-between gap-3">
                  <span className="min-w-0 break-words">
                    {i.title}
                    {i.variantLabel && <span className="text-gray-500"> ({i.variantLabel})</span>} <span className="text-gray-500">× {i.qty}</span>
                  </span>
                  <span className="shrink-0">{formatDZD(i.price * i.qty)}</span>
                </li>
              ))}
            </ul>
            <dl className="text-sm space-y-2 border-t mt-4 pt-4">
              <div className="flex justify-between"><dt className="text-gray-500">{t("Subtotal")}</dt><dd>{formatDZD(cart.subtotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-gray-500">{t("Shipping")}</dt><dd>{cart.shipping ? formatDZD(cart.shipping) : t("Free")}</dd></div>
              <div className="flex justify-between text-base font-semibold border-t pt-3"><dt>{t("Total")}</dt><dd>{formatDZD(cart.total)}</dd></div>
            </dl>
            <button className="btn-primary w-full mt-5" disabled={busy || !provider}>
              {busy ? t("Placing order…") : provider === "cod" ? t("Place order") : t("Pay {{amount}}", { amount: formatDZD(cart.total) })}
            </button>
            <p className="text-xs text-gray-500 mt-3 text-center">{t("Items from different sellers become separate orders.")}</p>
          </Card>
        </aside>
      </form>
    </Container>
  );
};

export default ShopCheckOut;
