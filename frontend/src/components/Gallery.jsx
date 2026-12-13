import { t } from "../i18n";
import { useState } from "react";
import PropTypes from "prop-types";

const Gallery = ({ images, alt = "" }) => {
  const [i, setI] = useState(0);
  const list = images?.length ? images : ["/static/images/listings/g-1.jpg"];
  return (
    <div>
      <div className="aspect-[16/10] bg-gray-100 rounded-2xl overflow-hidden">
        <img src={list[i] || list[0]} alt={alt} className="w-full h-full object-cover" />
      </div>
      {list.length > 1 && (
        <div className="flex gap-2 mt-3 overflow-x-auto">
          {list.map((src, idx) => (
            <button
              type="button"
              aria-label={t("Photo {{number}}", { number: idx + 1 })}
              aria-pressed={idx === i}
              key={src + idx}
              onClick={() => setI(idx)}
              className={`w-20 h-14 shrink-0 rounded-lg overflow-hidden border-2 ${idx === i ? "border-[#1f3fd1]" : "border-transparent"}`}
            >
              <img src={src} alt="" className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
Gallery.propTypes = { images: PropTypes.array, alt: PropTypes.string };
export default Gallery;
