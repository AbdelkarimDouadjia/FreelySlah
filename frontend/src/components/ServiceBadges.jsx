import { FiCheckCircle, FiHome, FiMonitor } from "react-icons/fi";
import PropTypes from "prop-types";
import { CREDENTIAL_ADVISED } from "../constants/catalog";
import { t } from "../i18n";

/** "Online" / "Comes to you · up to 60 km" / "Workshop or at your place". */
export const ModeBadge = ({ gig }) => {
  const mode = gig.serviceMode || "remote";
  if (mode === "remote") return <span className="text-xs text-gray-500"><FiMonitor aria-hidden="true" className="inline me-1" />{t("Online")}</span>;
  const r = gig.serviceRadiusKm ?? 50;
  const reach = r === 0 ? t("in {{wilaya}}", { wilaya: t(gig.location || "") }) : t("up to {{km}} km", { km: r });
  return (
    <span className="text-xs text-fs-ink bg-green-50 rounded-full px-2 py-0.5" data-testid="mode-badge">
      <FiHome aria-hidden="true" className="inline me-1" />{mode === "onsite" ? t("Comes to you") : t("Workshop or at your place")} · {reach}
    </span>
  );
};
ModeBadge.propTypes = { gig: PropTypes.object.isRequired };

/** Shown when an admin verified a credential covering this trade. */
export const CredentialBadge = ({ seller, trade }) => {
  if (!trade || !seller?.verifiedTrades?.includes(trade)) return null;
  return (
    <span className="text-xs text-[#0E6F4E] bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5" data-testid="credential-badge" title={t("A FreelySlah admin checked a licence or certificate for this trade.")}>
      <FiCheckCircle aria-hidden="true" className="inline me-1" />{t("Verified credential")}
    </span>
  );
};
CredentialBadge.propTypes = { seller: PropTypes.object, trade: PropTypes.string };

/** On the service page: where the work happens, quote pricing, and advice for safety-critical trades. */
export const LocalServiceInfo = ({ gig, seller }) => {
  const onsite = gig.serviceMode && gig.serviceMode !== "remote";
  const advised = CREDENTIAL_ADVISED.includes(gig.subCategory);
  const verified = seller?.verifiedTrades?.includes(gig.subCategory);
  if (!onsite && !gig.priceOnQuote && !advised) return null;
  return (
    <div className="rounded-xl border border-[#E9E9E9] p-4 space-y-2 text-sm" data-testid="local-info">
      <div className="flex flex-wrap gap-2 items-center">
        <ModeBadge gig={gig} />
        <CredentialBadge seller={seller} trade={gig.subCategory} />
      </div>
      {onsite && (
        <p className="text-gray-600">
          {gig.serviceRadiusKm === 0
            ? t("Works in {{wilaya}} only.", { wilaya: t(gig.location || "") })
            : t("Based in {{wilaya}}, travels up to {{km}} km (between wilaya capitals).", { wilaya: t(gig.location || ""), km: gig.serviceRadiusKm ?? 50 })}
        </p>
      )}
      {gig.priceOnQuote && (
        <p className="text-gray-600">{t("The first package is a visit and estimate. The price of the work is agreed after the visit; pay it through FreelySlah so it stays protected.")}</p>
      )}
      {advised && !verified && (
        <p className="text-amber-800 bg-amber-50 rounded-lg p-2">
          {t("For {{trade}} work, ask to see the professional's licence or certificate before work starts. This professional has no verified credential yet.", { trade: t(gig.subCategory) })}
        </p>
      )}
    </div>
  );
};
LocalServiceInfo.propTypes = { gig: PropTypes.object.isRequired, seller: PropTypes.object };
