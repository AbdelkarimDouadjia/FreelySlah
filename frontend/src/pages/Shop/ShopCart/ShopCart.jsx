import { useContext } from "react";
import { Link, useNavigate } from "react-router-dom";
import { RiDeleteBinLine } from "react-icons/ri";
import { useCart } from "../../../context/CartContext.jsx";
import { AuthContext } from "../../../context/AuthContext.jsx";
import { Card, Container, EmptyState, PageHeader } from "../../../components/ui";
import { formatDZD } from "../../../utils/format";

const ShopCart = () => {
  const cart = useCart();
  const { currentUser } = useContext(AuthContext);
  const navigate = useNavigate();

  const checkout = () => navigate(currentUser ? "/shopcheckout" : "/login?next=/shopcheckout");

  return (
    <Container className="py-10">
      <PageHeader title="Shopping cart" subtitle={`${cart.count} item${cart.count === 1 ? "" : "s"}`} />
      {cart.items.length === 0 ? (
        <EmptyState
          title="Your cart is empty"
          text="Browse the shop and add products you like."
          action={
            <Link to="/findproduct" className="btn-primary">
              Go shopping
            </Link>
          }
        />
      ) : (
        <div className="grid lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-3">
            {cart.items.map((i) => (
              <div key={i.productId} className="flex items-center gap-4 bg-white border border-[#E9E9E9] rounded-xl p-4">
                <img src={i.image || "/static/images/shop/1.png"} alt="" className="w-20 h-20 rounded-lg object-cover" />
                <div className="flex-1 min-w-0">
                  <Link to={`/product/${i.productId}`} className="font-medium hover:text-[#5BBB7B] line-clamp-2">
                    {i.title}
                  </Link>
                  <p className="text-sm text-gray-500 mt-1">{formatDZD(i.price)}</p>
                </div>
                <div className="flex items-center border rounded-lg">
                  <button className="px-3 py-1" onClick={() => cart.updateQty(i.productId, i.qty - 1)} aria-label="Less">
                    −
                  </button>
                  <span className="px-2 min-w-[2ch] text-center">{i.qty}</span>
                  <button className="px-3 py-1" onClick={() => cart.updateQty(i.productId, i.qty + 1)} aria-label="More">
                    +
                  </button>
                </div>
                <p className="w-28 text-right font-medium hidden sm:block">{formatDZD(i.price * i.qty)}</p>
                <button onClick={() => cart.removeFromCart(i.productId)} className="text-gray-400 hover:text-red-500 text-xl" aria-label="Remove">
                  <RiDeleteBinLine />
                </button>
              </div>
            ))}
            <button onClick={cart.clearCart} className="text-sm text-gray-500 hover:text-red-500">
              Empty cart
            </button>
          </div>
          <aside>
            <Card>
              <h2 className="font-semibold mb-4">Summary</h2>
              <dl className="text-sm space-y-2">
                <div className="flex justify-between"><dt className="text-gray-500">Subtotal</dt><dd>{formatDZD(cart.subtotal)}</dd></div>
                <div className="flex justify-between"><dt className="text-gray-500">Shipping</dt><dd>{cart.shipping ? formatDZD(cart.shipping) : "Free"}</dd></div>
                <div className="flex justify-between text-base font-semibold border-t pt-3"><dt>Total</dt><dd>{formatDZD(cart.total)}</dd></div>
              </dl>
              <button className="btn-primary w-full mt-5" onClick={checkout}>
                Proceed to checkout
              </button>
              <Link to="/findproduct" className="block text-center text-sm text-gray-500 mt-3 hover:text-[#5BBB7B]">
                Continue shopping
              </Link>
            </Card>
          </aside>
        </div>
      )}
    </Container>
  );
};

export default ShopCart;
