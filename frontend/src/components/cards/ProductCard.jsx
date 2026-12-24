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
import Place from "../Place.jsx";
import SaveButton from "../SaveButton.jsx";

const ProductCard = ({ product, showCart = true, heading: Heading = "h3" }) => {
  const { addToCart } = useCart();
  const navigate = useNavigate();
  return (
    <article className="work-sample product-sample">
      <SaveButton kind="products" id={product._id} name={product.title} />
      <div className="aspect-square sample-art relative">
        <img loading="lazy"
          src={product.images?.[0] || "/scenes/parcel.webp"}
          alt=""
          className="w-full h-full object-cover"
        />
        {product.stock < 1 && (
          <span className="absolute top-3 start-3 bg-black/70 text-white text-xs px-2 py-1 rounded">{t("Out of stock")}</span>
        )}
      </div>
      <div className="sample-copy">
        <p className="sample-meta">
          {t(product.category)}
          {product.location && <> · <Place name={product.location} /></>}
          {product.distanceKm > 0 && (
            <>
              {" "}
              · <Distance km={product.distanceKm} />
            </>
          )}
        </p>
        <Heading dir="auto" className="sample-title line-clamp-2"><Link to={`/product/${product._id}`} className="card-link">{product.title}</Link></Heading>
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
              aria-label={`${product.variants?.length ? t("Choose a variant") : t("Add to cart")}: ${product.title}`}
            >
              {product.variants?.length ? <FiSliders /> : <BsCartPlus />}
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
ProductCard.propTypes = { product: PropTypes.object.isRequired, showCart: PropTypes.bool, heading: PropTypes.string };
export default ProductCard;
