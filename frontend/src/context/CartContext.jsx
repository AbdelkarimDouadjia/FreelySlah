import { createContext, useContext, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { toast } from "react-toastify";
import { t } from "../i18n";

export const CartContext = createContext(null);

// One cart line per product and variant
export const lineKey = (productId, variantId) => (variantId ? `${productId}:${variantId}` : productId);

const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem("cart"));
    return Array.isArray(v) ? v.map((i) => ({ ...i, key: i.key || lineKey(i.productId, i.variantId) })) : [];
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
    try {
      localStorage.setItem("cart", JSON.stringify(next));
    } catch { /* storage is full or blocked: the cart lasts as long as the tab */ }
    setState(next);
  };

  /** Add a product; a product with variants needs the chosen `variant` (its own price and stock). */
  const addToCart = (product, qty = 1, variant = null) => {
    if (!product?._id) return;
    if (product.variants?.length && !variant) {
      toast.error(t("Choose a variant first."));
      return;
    }
    const stock = variant ? variant.stock : product.stock;
    if (stock !== undefined && stock < 1) {
      toast.error(t("This product is out of stock."));
      return;
    }
    const key = lineKey(product._id, variant?._id);
    setItems((prev) => {
      const found = prev.find((i) => i.key === key);
      const max = stock ?? 99;
      if (found) {
        return prev.map((i) => (i.key === key ? { ...i, qty: Math.min(max, i.qty + qty) } : i));
      }
      return [
        ...prev,
        {
          key,
          productId: product._id,
          variantId: variant?._id || null,
          variantLabel: variant?.label || "",
          title: product.title,
          price: variant?.price ?? product.price,
          image: product.images?.[0],
          stock,
          sellerId: product.userId,
          shippingFee: product.shippingFee || 0,
          qty: Math.min(max, qty),
        },
      ];
    });
    toast.success(t("Added to cart"), { autoClose: 1500 });
  };

  const updateQty = (key, qty) =>
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, qty: Math.max(1, Math.min(i.stock ?? 99, qty)) } : i)));

  const removeFromCart = (key) => setItems((prev) => prev.filter((i) => i.key !== key));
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
