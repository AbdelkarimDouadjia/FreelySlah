import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { CREDENTIAL_ADVISED, ON_SITE_CATEGORIES } from "../constants/catalog";
import { t, N_ } from "../i18n";

export const defaultWhere = (category) => ({
  serviceMode: ON_SITE_CATEGORIES.includes(category) ? "onsite" : "remote",
  serviceRadiusKm: 50,
  priceOnQuote: false,
});

const MODES = [
  { value: "remote", label: N_("Online"), hint: N_("Delivered over the internet, anywhere in Algeria.") },
  { value: "onsite", label: N_("At the client's place"), hint: N_("You travel to the client (plumbing, wiring, moving…).") },
  { value: "both", label: N_("Both"), hint: N_("At your workshop or at the client's place (tailoring, repairs…).") },
];
const RADII = [0, 20, 50, 100, 200, 500];

/** Where the work happens, how far the professional travels, and whether the price is a visit fee. */
const ServiceWhere = ({ value, onChange, category, subCategory }) => {
  const set = (patch) => onChange({ ...value, ...patch });
  const travels = value.serviceMode !== "remote";
  return (
    <fieldset className="mb-8" data-testid="service-where">
      <legend className="block font-medium mb-2 text-[22px]">{t("Where the work happens")}</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {MODES.map((m) => (
          <label
            key={m.value}
            className={`border rounded-lg p-3 cursor-pointer text-sm ${value.serviceMode === m.value ? "border-[#0E9F6E] bg-green-50" : ""}`}
          >
            <input type="radio" name="serviceMode" className="me-2" value={m.value} checked={value.serviceMode === m.value} onChange={() => set({ serviceMode: m.value })} />
            <b>{t(m.label)}</b>
            <span className="block text-gray-500 mt-1">{t(m.hint)}</span>
          </label>
        ))}
      </div>
      {travels && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="block font-medium mb-1">{t("How far you travel")}</span>
            <select
              className="form-input"
              data-testid="service-radius"
              value={value.serviceRadiusKm}
              onChange={(e) => set({ serviceRadiusKm: Number(e.target.value) })}
            >
              {RADII.map((r) => (
                <option key={r} value={r}>
                  {r === 0 ? t("My wilaya only") : t("Up to {{km}} km", { km: r })}
                </option>
              ))}
            </select>
            <span className="block text-xs text-gray-500 mt-1">{t("Measured from the capital of your profile's wilaya.")}</span>
          </label>
          <label className="text-sm flex items-start gap-2 mt-6">
            <input type="checkbox" checked={!!value.priceOnQuote} onChange={(e) => set({ priceOnQuote: e.target.checked })} />
            <span>
              {t("My first package is a visit and estimate; the final price is agreed after seeing the job.")}
            </span>
          </label>
        </div>
      )}
      {CREDENTIAL_ADVISED.includes(subCategory) && (
        <p className="mt-4 text-sm bg-amber-50 border border-amber-200 rounded-lg p-3">
          {t("Clients often ask for a licence or certificate for {{trade}} work.", { trade: t(subCategory) })}{" "}
          <Link to="/settings/credentials" className="underline text-[#0E9F6E]">
            {t("Add yours to get a verified badge.")}
          </Link>
        </p>
      )}
      {category && !ON_SITE_CATEGORIES.includes(category) && value.serviceMode !== "remote" && (
        <p className="mt-2 text-xs text-gray-500">{t("Tip: on-site services appear when clients search for professionals who come to their wilaya.")}</p>
      )}
    </fieldset>
  );
};
ServiceWhere.propTypes = {
  value: PropTypes.shape({ serviceMode: PropTypes.string, serviceRadiusKm: PropTypes.number, priceOnQuote: PropTypes.bool }).isRequired,
  onChange: PropTypes.func.isRequired,
  category: PropTypes.string,
  subCategory: PropTypes.string,
};
export default ServiceWhere;
