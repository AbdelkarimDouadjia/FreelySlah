import PropTypes from "prop-types";
import { Link, useNavigate } from "react-router-dom";
import { BsCartPlus } from "react-icons/bs";
import "./directory.css";
import ReviewMark from "./ReviewMark";
import { FiSliders } from "react-icons/fi";
import { formatDZD } from "../../utils/format";
import { useCart } from "../../context/CartContext.jsx";
import { t } from "../../i18n";
import Distance from "../Distance.jsx";

const ProductCard = ({ product, showCart = true }) => {
  const { addToCart } = useCart();
  const navigate = useNavigate();
  return (
    <div className="work-sample product-sample">
      <Link to={`/product/${product._id}`} className="aspect-square sample-art relative">
        <img loading="lazy"
          src={product.images?.[0] || "/static/images/shop/1.png"}
          alt={product.title}
          className="w-full h-full object-cover"
        />
        {product.stock < 1 && (
          <span className="absolute top-3 start-3 bg-black/70 text-white text-xs px-2 py-1 rounded">{t("Out of stock")}</span>
        )}
      </Link>
      <div className="sample-copy">
        <p className="sample-meta">
          {t(product.category)}
          {product.location && <> · 📍 {t(product.location)}</>}
          {product.distanceKm > 0 && (
            <>
              {" "}
              · <Distance km={product.distanceKm} />
            </>
          )}
        </p>
        <Link dir="auto" to={`/product/${product._id}`} className="sample-title line-clamp-2">
          {product.title}
        </Link>
        <div className="mt-1">
          <ReviewMark total={product.totalStars} count={product.starNumber} />
        </div>
        <div className="sample-end">
          <b className="text-[#222]">{formatDZD(product.price)}</b>
          {showCart && (
            <button
              type="button"
              disabled={product.stock < 1}
              // a product with variants is chosen on its page
              onClick={() => (product.variants?.length ? navigate(`/product/${product._id}`) : addToCart(product))}
              className="sample-add"
              title={product.variants?.length ? t("Choose a variant") : t("Add to cart")}
            >
              {product.variants?.length ? <FiSliders /> : <BsCartPlus />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
ProductCard.propTypes = { product: PropTypes.object.isRequired, showCart: PropTypes.bool };
export default ProductCard;
