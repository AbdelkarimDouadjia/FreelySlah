import PropTypes from "prop-types";
import { FiCheck } from "react-icons/fi";
import { t, N_ } from "../../i18n";

// What the visitor came to do. Chosen at sign-up and remembered for the first onboarding step.
export const ROLES = [
  { value: "hire", img: "/scenes/deal.webp", title: N_("I want to hire"), text: N_("Post a project, build a team of people and AI agents, buy services and products.") },
  { value: "work", img: "/scenes/tailor.webp", title: N_("I want to work"), text: N_("Offer your skills, publish services, send proposals and get paid per milestone.") },
];
const KEY = "fs-signup-intent";

export const savedIntent = () => {
  try {
    const v = sessionStorage.getItem(KEY);
    return ROLES.some((r) => r.value === v) ? v : null;
  } catch {
    return null;
  }
};
export const saveIntent = (v) => {
  try {
    sessionStorage.setItem(KEY, v);
  } catch {
    /* private mode */
  }
};

export default function RoleCards({ value, onChange, label }) {
  const move = (e, index) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const next = ROLES[(index + 1) % ROLES.length];
    onChange(next.value);
    e.currentTarget.parentElement.querySelector(`[data-role=${next.value}]`)?.focus();
  };
  return (
    <div className="auth-roles" role="radiogroup" aria-label={label}>
      {ROLES.map((r, i) => (
        <button
          key={r.value} type="button" role="radio" data-role={r.value}
          aria-checked={value === r.value} tabIndex={value ? (value === r.value ? 0 : -1) : i === 0 ? 0 : -1}
          className="auth-role" onClick={() => onChange(r.value)} onKeyDown={(e) => move(e, i)}
        >
          <img src={r.img} alt="" width="1280" height="720" loading="eager" />
          <span className="tick" aria-hidden="true"><FiCheck /></span>
          <b>{t(r.title)}</b>
          <span>{t(r.text)}</span>
        </button>
      ))}
    </div>
  );
}
RoleCards.propTypes = { value: PropTypes.string, onChange: PropTypes.func, label: PropTypes.string };
