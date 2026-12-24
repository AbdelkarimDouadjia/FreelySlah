import useSiteInfo from "../hooks/useSiteInfo";
import { t } from "../i18n";

/** Says plainly what kind of site this is, so nobody takes sample profiles for real people. */
export default function VersionNote() {
  const { demo } = useSiteInfo();
  return demo ? t("Demo version: sample profiles and listings, simulated payments.") : t("Payments run in test mode in this version.");
}
