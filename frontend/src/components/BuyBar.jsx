import { useEffect, useState } from "react";
import PropTypes from "prop-types";

/** On phones the price and the main action stay in reach at the bottom, except while the page's own button is in view. */
export default function BuyBar({ price, note, children }) {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const button = document.querySelector(".detail-order .btn-primary");
    if (!button) return;
    const watch = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { rootMargin: "0px 0px -80px" });
    watch.observe(button);
    return () => watch.disconnect();
  }, []);
  return (
    <div className="buy-bar" data-testid="buy-bar" hidden={inView}>
      <p><small>{note}</small><b>{price}</b></p>
      {children}
    </div>
  );
}
BuyBar.propTypes = { price: PropTypes.node.isRequired, note: PropTypes.node, children: PropTypes.node.isRequired };
