import PropTypes from "prop-types";
import { Link, useNavigate } from "react-router-dom";
import { BsCartPlus } from "react-icons/bs";
import { Stars } from "../ui";
import { formatDZD, rating } from "../../utils/format";
import { useCart } from "../../context/CartContext.jsx";
import { t } from "../../i18n";
import Distance from "../Distance.jsx";

const ProductCard = ({ product, showCart = true }) => {
  const { addToCart } = useCart();
  const navigate = useNavigate();
  return (
    <div className="group bg-white border border-[#E9E9E9] rounded-xl overflow-hidden hover:shadow-lg transition-shadow flex flex-col">
      <Link to={`/product/${product._id}`} className="aspect-square overflow-hidden bg-gray-100 relative">
        <img loading="lazy"
          src={product.images?.[0] || "/static/images/shop/1.png"}
          alt={product.title}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
        />
        {product.stock < 1 && (
          <span className="absolute top-3 start-3 bg-black/70 text-white text-xs px-2 py-1 rounded">{t("Out of stock")}</span>
        )}
      </Link>
      <div className="p-4 flex flex-col flex-1">
        <p className="text-xs text-gray-500 truncate">
          {t(product.category)}
          {product.location && <> · 📍 {t(product.location)}</>}
          {product.distanceKm > 0 && (
            <>
              {" "}
              · <Distance km={product.distanceKm} />
            </>
          )}
        </p>
        <Link dir="auto" to={`/product/${product._id}`} className="text-[15px] font-medium text-[#222] line-clamp-2 hover:text-[#5BBB7B]">
          {product.title}
        </Link>
        <div className="mt-1">
          <Stars value={rating(product.totalStars, product.starNumber)} count={product.starNumber || 0} />
        </div>
        <div className="mt-auto pt-3 flex flex-wrap gap-2 items-center justify-between">
          <b className="text-[#222]">{formatDZD(product.price)}</b>
          {showCart && (
            <button
              type="button"
              disabled={product.stock < 1}
              // a product with variants is chosen on its page
              onClick={() => (product.variants?.length ? navigate(`/product/${product._id}`) : addToCart(product))}
              className="p-2 rounded-full border border-[#E9E9E9] hover:bg-[#5BBB7B] hover:text-white disabled:opacity-40"
              title={t("Add to cart")}
            >
              <BsCartPlus />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
ProductCard.propTypes = { product: PropTypes.object.isRequired, showCart: PropTypes.bool };
export default ProductCard;
