import { useEffect, useId, useState } from "react";

/** Arrow keys, Enter and Escape for an input with a suggestion list. Spread `inputProps` on the input. */
export default function useCombobox({ items, open, onPick, onClose }) {
  const id = useId();
  const [active, setActive] = useState(-1);
  useEffect(() => setActive(-1), [items]);
  const shown = open && items.length > 0;
  return {
    id, active, setActive, shown,
    inputProps: {
      role: "combobox", autoComplete: "off", "aria-autocomplete": "list", "aria-expanded": shown,
      "aria-controls": shown ? id : undefined, "aria-activedescendant": shown && active >= 0 ? `${id}-${active}` : undefined,
      onKeyDown: (e) => {
        if (!shown) return;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          // -1 is the input itself, between the last row and the first
          setActive((a) => (e.key === "ArrowDown" ? (a + 1 >= items.length ? -1 : a + 1) : a < 0 ? items.length - 1 : a - 1));
        } else if (e.key === "Enter" && active >= 0) {
          e.preventDefault();
          onPick(items[active]);
        } else if (e.key === "Escape" && onClose) {
          e.preventDefault();
          onClose();
        }
      },
    },
  };
}
