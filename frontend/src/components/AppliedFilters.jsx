import PropTypes from "prop-types";
import { FiX } from "react-icons/fi";
import { formatDZD } from "../utils/format";
import { countryLabel } from "../constants/countries";
import { t, N_ } from "../i18n";

// The address parameters that are filters. Anything else (search, page, sort, a "utm_source" or
// "fbclid" added by the site a link was shared on) gets no chip and does not count.
const FILTERS = ["category", "subCategory", "type", "freelancerType", "skill", "condition", "mode", "covers", "country", "location", "city", "near", "min", "max", "maxRate", "maxDays", "rated", "budgetType", "scopeLevel", "scopeDuration"];
export const appliedFilters = (params) => [...params.entries()].filter(([k, v]) => v && FILTERS.includes(k));

// Filters that only make sense with another one go away with it
const TOGETHER = { category: ["subCategory"], near: ["radius"], mode: ["covers"], covers: [] };
const WORDS = {
  remote: N_("Online"), onsite: N_("At my place (on site)"), new: N_("New"), used: N_("Used"), handmade: N_("Handmade"), service: N_("Freelancer (services)"), product: N_("Seller (products)"),
  team: N_("Team projects"), supervisor: N_("Supervisor wanted"), fixed: N_("Fixed price"), hourly: N_("Hourly"),
};

const describe = (key, value, params) => {
  if (key === "min") return t("From {{price}}", { price: formatDZD(value) });
  if (key === "max") return t("Up to {{price}}", { price: formatDZD(value) });
  if (key === "maxRate") return t("Up to {{price}} per hour", { price: formatDZD(value) });
  if (key === "maxDays") return t("Within {{count}} day", { count: Number(value) || 0 });
  if (key === "rated") return t("With reviews");
  if (key === "near") {
    const km = Number(params.get("radius"));
    return km ? t("{{wilaya}} and {{km}} km around", { wilaya: t(value), km }) : t("Nearest to {{wilaya}}", { wilaya: t(value) });
  }
  if (key === "covers") return t("Travels to {{wilaya}}", { wilaya: t(value) });
  if (key === "country") return countryLabel(value);
  return t(WORDS[value] || value);
};

/** The filters in force, each with its own way out. */
export default function AppliedFilters({ params, onChange }) {
  const list = appliedFilters(params);
  if (!list.length) return null;
  const without = (keys) => {
    const next = new URLSearchParams(params);
    keys.flatMap((k) => [k, ...(TOGETHER[k] || [])]).forEach((k) => next.delete(k));
    next.delete("page");
    if (next.get("sort") === "distance" && !next.get("near") && !next.get("covers")) next.delete("sort");
    onChange(next);
  };
  return (
    <div className="applied" role="group" aria-label={t("Applied filters")}>
      {list.map(([k, v]) => {
        const text = describe(k, v, params);
        return <button key={k} type="button" data-testid="applied" aria-label={t("Remove {{name}}", { name: text })} onClick={() => without([k])}>{text}<FiX aria-hidden="true" /></button>;
      })}
      {list.length > 1 && <button type="button" className="applied-clear" onClick={() => without(list.map(([k]) => k))}>{t("Clear all")}</button>}
    </div>
  );
}
AppliedFilters.propTypes = { params: PropTypes.instanceOf(URLSearchParams).isRequired, onChange: PropTypes.func.isRequired };
