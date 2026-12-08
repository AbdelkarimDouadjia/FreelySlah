import { createContext, useContext, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { toast } from "react-toastify";
import { t } from "../i18n";

export const CartContext = createContext(null);

const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem("cart"));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

export const CartProvider = ({ children }) => {
  const [items, setState] = useState(read);
  const latest = useRef(items);
  // Save synchronously with every change (not in an effect), so a reload or a full-page
  // navigation right after "Add to cart" can't lose the item.
  const setItems = (update) => {
    const next = typeof update === "function" ? update(latest.current) : update;
    latest.current = next;
    localStorage.setItem("cart", JSON.stringify(next));
    setState(next);
  };

  const addToCart = (product, qty = 1) => {
    if (!product?._id) return;
    if (product.stock !== undefined && product.stock < 1) {
      toast.error(t("This product is out of stock."));
      return;
    }
    setItems((prev) => {
      const found = prev.find((i) => i.productId === product._id);
      const max = product.stock ?? 99;
      if (found) {
        return prev.map((i) => (i.productId === product._id ? { ...i, qty: Math.min(max, i.qty + qty) } : i));
      }
      return [
        ...prev,
        {
          productId: product._id,
          title: product.title,
          price: product.price,
          image: product.images?.[0],
          stock: product.stock,
          sellerId: product.userId,
          shippingFee: product.shippingFee || 0,
          qty: Math.min(max, qty),
        },
      ];
    });
    toast.success(t("Added to cart"), { autoClose: 1500 });
  };

  const updateQty = (productId, qty) =>
    setItems((prev) =>
      prev.map((i) => (i.productId === productId ? { ...i, qty: Math.max(1, Math.min(i.stock ?? 99, qty)) } : i))
    );

  const removeFromCart = (productId) => setItems((prev) => prev.filter((i) => i.productId !== productId));
  const clearCart = () => setItems([]);

  const totals = useMemo(() => {
    const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
    // one shipping fee per seller (the highest of their items), as computed by the API
    const bySeller = new Map();
    items.forEach((i) => bySeller.set(i.sellerId, Math.max(bySeller.get(i.sellerId) || 0, i.shippingFee || 0)));
    const shipping = [...bySeller.values()].reduce((s, v) => s + v, 0);
    return { subtotal, shipping, total: subtotal + shipping, count: items.reduce((s, i) => s + i.qty, 0) };
  }, [items]);

  return (
    <CartContext.Provider value={{ items, addToCart, updateQty, removeFromCart, clearCart, ...totals }}>
      {children}
    </CartContext.Provider>
  );
};

CartProvider.propTypes = { children: PropTypes.node };

export const useCart = () => useContext(CartContext);
