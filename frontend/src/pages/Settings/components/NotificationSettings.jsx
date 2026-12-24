// Settings → Notifications: which news also comes by email when the reader is away from the site.
import { useContext } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { FiBriefcase, FiMessageCircle, FiPackage, FiShield } from "react-icons/fi";
import { AuthContext } from "../../../context/AuthContext.jsx";
import useSiteInfo from "../../../hooks/useSiteInfo";
import newRequest, { getErrorMessage } from "../../../utils/newRequest";
import { ErrorState, Spinner } from "../../../components/ui";
import { ResendButton } from "./PasswordSecurity.jsx";
import { t, N_ } from "../../../i18n";

const GROUPS = [
  { id: "orders", label: N_("Orders and payments"), text: N_("New orders, deliveries, refunds and withdrawals"), icon: FiPackage },
  { id: "projects", label: N_("Projects and proposals"), text: N_("Proposals, invitations, tasks and contract changes"), icon: FiBriefcase },
  { id: "messages", label: N_("Messages and reviews"), text: N_("When someone writes to you or reviews your work"), icon: FiMessageCircle },
  { id: "account", label: N_("Account and support"), text: N_("Document checks, reports and disputes"), icon: FiShield },
];
const KEY = ["mail-prefs"];

const NotificationSettings = () => {
  const { currentUser } = useContext(AuthContext);
  const { emailEnabled } = useSiteInfo();
  const qc = useQueryClient();
  const prefs = useQuery({ queryKey: KEY, queryFn: async () => (await newRequest.get("/notifications/mail-prefs")).data });
  const save = useMutation({
    mutationFn: async (change) => (await newRequest.put("/notifications/mail-prefs", change)).data,
    // the switch moves at once, and goes back if the server says no
    onMutate: async (change) => {
      await qc.cancelQueries({ queryKey: KEY });
      const before = qc.getQueryData(KEY);
      qc.setQueryData(KEY, { ...before, ...change });
      return { before };
    },
    onError: (err, _change, ctx) => {
      qc.setQueryData(KEY, ctx.before);
      toast.error(getErrorMessage(err));
    },
  });

  return (
    <div>
      <h2 className="st-title">{t("Notifications")}</h2>
      <p className="st-lead">{t("Everything shows on the site, under the bell. Choose what we should also email you when you are away.")}</p>

      {emailEnabled === false ? (
        <p className="st-note" role="status">{t("This site can't send emails at the moment. Your choices are kept for when it can.")}</p>
      ) : emailEnabled && currentUser?.emailVerified === false && (
        <div className="st-note" role="status">
          <span>{t("Confirm your email address to receive these emails.")}</span> <ResendButton />
        </div>
      )}

      <section className="st-card" aria-labelledby="st-mail">
        <div className="st-card-head">
          <div>
            <h3 id="st-mail" className="st-card-title">{t("By email")}</h3>
            <p>{t("At most one email an hour, with everything new in it.")}</p>
          </div>
        </div>
        {prefs.isLoading ? <Spinner /> : prefs.isError ? <ErrorState error={prefs.error} onRetry={prefs.refetch} /> : (
          <ul className="st-switches">
            {GROUPS.map(({ id, label, text, icon: Icon }) => (
              <li key={id}>
                <label>
                  <span className="st-link-icon"><Icon aria-hidden="true" /></span>
                  <span className="st-switch-text"><b id={`mail-${id}`}>{t(label)}</b><small id={`mail-${id}-text`}>{t(text)}</small></span>
                  <input
                    type="checkbox" role="switch" name={id} aria-labelledby={`mail-${id}`} aria-describedby={`mail-${id}-text`}
                    checked={prefs.data[id]} onChange={(e) => save.mutate({ [id]: e.target.checked })}
                  />
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-sm text-gray-600 mt-4">{t("Password resets and security messages are always sent.")}</p>
    </div>
  );
};

export default NotificationSettings;
