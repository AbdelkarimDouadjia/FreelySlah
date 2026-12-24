import { useRef, useState } from "react";
import PropTypes from "prop-types";
import { t } from "../../i18n";
import "./forms.css";

/** Short labels (skills, search words). Enter or a comma adds one; suggestions add with a click. */
export default function TagInput({ id, value, onChange, max = 10, suggestions = [], placeholder, label }) {
  const [text, setText] = useState("");
  const input = useRef(null);
  const has = (list, x) => list.some((v) => v.toLowerCase() === x.toLowerCase());
  const add = (raw) => {
    const next = [...value];
    for (const x of raw.split(/[,،\n]/).map((s) => s.trim().slice(0, 40)).filter(Boolean)) {
      if (next.length < max && !has(next, x)) next.push(x);
    }
    onChange(next);
    setText("");
  };
  const typed = text.trim().toLowerCase();
  const left = suggestions.filter((s) => !has(value, s) && (!typed || s.toLowerCase().includes(typed) || t(s).toLowerCase().includes(typed))).slice(0, 8);
  return (
    <>
      {/* a click anywhere in the box goes to the input */}
      <div className="fx-tags" onClick={() => input.current?.focus()} role="presentation">
        {value.map((v) => (
          <span className="fx-tag" key={v}>
            <bdi>{t(v)}</bdi>
            <button type="button" aria-label={t("Remove {{name}}", { name: v })} onClick={() => onChange(value.filter((x) => x !== v))}>×</button>
          </span>
        ))}
        {value.length < max && (
          <input
            ref={input} id={id} aria-label={label} value={text} placeholder={value.length ? "" : placeholder} enterKeyHint="done" autoComplete="off"
            onChange={(e) => (/[,،]/.test(e.target.value) ? add(e.target.value) : setText(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (text.trim()) add(text);
              } else if (e.key === "Backspace" && !text && value.length) onChange(value.slice(0, -1));
            }}
            onBlur={() => text.trim() && add(text)}
          />
        )}
      </div>
      {left.length > 0 && value.length < max && (
        <div className="fx-suggest">
          {/* mousedown keeps the focus, so a half-typed word is not added by the blur above */}
          {left.map((s) => <button type="button" key={s} onMouseDown={(e) => e.preventDefault()} onClick={() => add(s)}>+ {t(s)}</button>)}
        </div>
      )}
    </>
  );
}
TagInput.propTypes = {
  id: PropTypes.string, value: PropTypes.arrayOf(PropTypes.string).isRequired, onChange: PropTypes.func.isRequired,
  max: PropTypes.number, suggestions: PropTypes.arrayOf(PropTypes.string), placeholder: PropTypes.string, label: PropTypes.string,
};
