import { useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { AuthContext } from "../../../context/AuthContext";
import useSiteInfo from "../../../hooks/useSiteInfo";
import newRequest, { getErrorMessage } from "../../../utils/newRequest";
import { Card, Field, Modal } from "../../../components/ui";
import { t } from "../../../i18n";
import { serverText } from "../../../i18n/serverText";
import { askConfirm } from "../../../components/Dialogs/dialogs";

const MIN = 10;

/** Password, email address, two-factor authentication and sessions. */
const PasswordSecurity = () => {
  const { emailEnabled } = useSiteInfo();
  const { currentUser, refreshUser, updateUser } = useContext(AuthContext);
  const navigate = useNavigate();
  const [modal, setModal] = useState("");
  const close = () => setModal("");

  const logoutAll = async () => {
    if (!(await askConfirm(t("Log out of FreelySlah on every device, including this one?"), { confirmLabel: t("Log out everywhere") }))) return;
    try {
      await newRequest.post("/auth/logout-all");
      updateUser(null);
      toast.success(t("You were logged out everywhere."));
      navigate("/login", { replace: true });
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const downloadData = async () => {
    try {
      const { data } = await newRequest.get("/users/me/export");
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `freelyslah-data-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <div className="p-6 space-y-6">
      <h2 className="text-3xl tracking-tighter font-medium">{t("Password & security")}</h2>

      <Card>
        <div className="flex flex-wrap justify-between items-start gap-4 [&>:first-child]:flex-[1_1_13rem] [&>:first-child]:min-w-0">
          <div>
            <h3 className="text-lg font-semibold mb-1">{t("Email address")}</h3>
            <p className="text-gray-700">{currentUser.email}</p>
            <p className={`text-sm mt-1 ${currentUser.emailVerified ? "text-green-700" : "text-amber-700"}`}>
              {currentUser.emailVerified ? t("✓ Verified") : t("Not verified yet")}
            </p>
            {currentUser.pendingEmail && (
              <p className="text-sm text-gray-500 mt-1">
                {t("Waiting for confirmation:")} <strong>{currentUser.pendingEmail}</strong>
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2 items-end">
            {emailEnabled && (!currentUser.emailVerified || currentUser.pendingEmail) && <ResendButton />}
            {emailEnabled && (
              <button className="btn-outline" onClick={() => setModal("email")}>
                {t("Change email")}
              </button>
            )}
          </div>
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap justify-between items-start gap-4 [&>:first-child]:flex-[1_1_13rem] [&>:first-child]:min-w-0">
          <div>
            <h3 className="text-lg font-semibold mb-1">{t("Password")}</h3>
            <p className="text-sm text-gray-600">
              {currentUser.hasPassword === false
                ? t("You sign in with Google. Set a password to be able to sign in with your email too.")
                : t("Use at least 10 characters. A short phrase is easier to remember and harder to guess than a complex word.")}
            </p>
          </div>
          <button className="btn-outline" onClick={() => setModal("password")}>
            {currentUser.hasPassword === false ? t("Set password") : t("Change")}
          </button>
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap justify-between items-start gap-4 [&>:first-child]:flex-[1_1_13rem] [&>:first-child]:min-w-0">
          <div>
            <h3 className="text-lg font-semibold mb-1">{t("Two-factor authentication")}</h3>
            <p className="text-sm text-gray-600">
              {currentUser.mfa?.enabled
                ? t("On. You enter a code from your authenticator app when you log in.")
                : t("Protect your account with a code from an authenticator app (Google Authenticator, Aegis, 1Password…).")}
              {currentUser.role === "admin" && t(" Required for the admin panel.")}
            </p>
          </div>
          {currentUser.mfa?.enabled ? (
            <button className="btn-outline" onClick={() => setModal("mfa-off")}>
              {t("Turn off")}
            </button>
          ) : (
            <button className="btn-primary" onClick={() => setModal("mfa-on")}>
              {t("Set up")}
            </button>
          )}
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap justify-between items-start gap-4 [&>:first-child]:flex-[1_1_13rem] [&>:first-child]:min-w-0">
          <div>
            <h3 className="text-lg font-semibold mb-1">{t("Sessions")}</h3>
            <p className="text-sm text-gray-600">
              {t("Changing your password logs you out on other devices. You can also end every session now.")}
            </p>
          </div>
          <button className="btn-outline" onClick={logoutAll}>
            {t("Log out everywhere")}
          </button>
        </div>
      </Card>

      <Card>
        <h3 className="text-lg font-semibold mb-1">{t("Your data")}</h3>
        <p className="text-sm text-gray-600 mb-4">
          {t("Download a copy of everything FreelySlah holds about you, or delete your account. Deleting removes your name, contact details, profile and listings. Orders and payment records are kept without your personal details, because the law requires them for accounting.")}
        </p>
        <div className="flex flex-wrap gap-3">
          <button className="btn-outline" onClick={downloadData}>
            {t("Download my data")}
          </button>
          {currentUser.role !== "admin" && (
            <button className="text-red-600 hover:underline text-sm" onClick={() => setModal("delete")}>
              {t("Delete my account")}
            </button>
          )}
        </div>
      </Card>

      <Modal open={modal === "delete"} onClose={close} title={t("Delete your account")}>
        {modal === "delete" && <DeleteAccount hasPassword={currentUser.hasPassword !== false} onDeleted={() => { updateUser(null); navigate("/", { replace: true }); }} />}
      </Modal>
      <Modal open={modal === "password"} onClose={close} title={t("Change password")}>
        <PasswordForm hasPassword={currentUser.hasPassword !== false} onDone={async () => { await refreshUser(); close(); }} />
      </Modal>
      <Modal open={modal === "email"} onClose={close} title={t("Change email address")}>
        <EmailForm onDone={async () => { await refreshUser(); close(); }} />
      </Modal>
      <Modal open={modal === "mfa-on"} onClose={close} title={t("Set up two-factor authentication")}>
        {modal === "mfa-on" && <MfaSetup onDone={async () => { await refreshUser(); }} onClose={close} />}
      </Modal>
      <Modal open={modal === "mfa-off"} onClose={close} title={t("Turn off two-factor authentication")}>
        <MfaDisable onDone={async () => { await refreshUser(); close(); }} />
      </Modal>
    </div>
  );
};

const DeleteAccount = ({ hasPassword, onDeleted }) => {
  const [blockers, setBlockers] = useState(null);
  const [secret, setSecret] = useState("");
  useEffect(() => {
    newRequest
      .get("/users/me/deletion-check")
      .then(({ data }) => setBlockers(data.blockers))
      .catch(() => setBlockers([]));
  }, []);
  const submit = async (e) => {
    e.preventDefault();
    if (!(await askConfirm(t("This can't be undone. Delete your account?"), { danger: true, confirmLabel: t("Delete my account") }))) return;
    try {
      const { data } = await newRequest.delete("/users/me", { data: hasPassword ? { password: secret } : { confirm: secret } });
      toast.success(serverText(data.message));
      onDeleted();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };
  if (blockers === null) return <p className="text-sm text-gray-500">{t("Checking your account…")}</p>;
  if (blockers.length) {
    return (
      <div>
        <p className="text-sm text-gray-700 mb-2">{t("Your account can't be deleted yet:")}</p>
        <ul className="list-disc ps-5 text-sm text-amber-800 space-y-1">
          {blockers.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <form onSubmit={submit}>
      <p className="text-sm text-gray-600 mb-4">
        {t("Your profile, services, products and open projects disappear and you are logged out everywhere. You can sign up again later with the same email address.")}
      </p>
      <Field label={hasPassword ? t("Your password") : t("Type DELETE to confirm")}>
        <input type={hasPassword ? "password" : "text"} className="form-input" value={secret} onChange={(e) => setSecret(e.target.value)} />
      </Field>
      <button className="w-full rounded-md py-2 bg-red-600 text-white font-semibold">{t("Delete my account")}</button>
    </form>
  );
};

export const ResendButton = () => {
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const { data } = await newRequest.post("/auth/resend-verification");
      toast.success(serverText(data.message));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <button className="text-sm text-fs-brand hover:underline disabled:opacity-50" onClick={send} disabled={busy}>
      {t("Resend the link")}
    </button>
  );
};

const PasswordForm = ({ hasPassword, onDone }) => {
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (form.newPassword.length < MIN) return toast.error(t("The new password must be at least {{n}} characters.", { n: MIN }));
    if (form.newPassword !== form.confirm) return toast.error(t("The two new passwords don't match."));
    try {
      const { data } = await newRequest.put("/auth/change-password", form);
      toast.success(serverText(data.message));
      await onDone();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
    return undefined;
  };
  return (
    <form onSubmit={submit}>
      {hasPassword && (
        <Field label={t("Current password")}>
          <input type="password" className="form-input" autoComplete="current-password" value={form.currentPassword} onChange={set("currentPassword")} />
        </Field>
      )}
      <Field label={t("New password")} hint={t("At least {{min}} characters. Common passwords and your name are refused.", { min: MIN })}>
        <input type="password" className="form-input" autoComplete="new-password" value={form.newPassword} onChange={set("newPassword")} />
      </Field>
      <Field label={t("Confirm new password")}>
        <input type="password" className="form-input" autoComplete="new-password" value={form.confirm} onChange={set("confirm")} />
      </Field>
      <button className="btn-primary w-full">{t("Save password")}</button>
    </form>
  );
};

const EmailForm = ({ onDone }) => {
  const [newEmail, setNewEmail] = useState("");
  const [password, setPassword] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    try {
      const { data } = await newRequest.post("/auth/change-email", { newEmail, password });
      toast.success(serverText(data.message));
      await onDone();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };
  return (
    <form onSubmit={submit}>
      <p className="text-sm text-gray-600 mb-4">
        {t("We send a confirmation link to the new address. Your email changes only when you open it, and your current address is told about the request.")}
      </p>
      <Field label={t("New email address")}>
        <input type="email" className="form-input" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
      </Field>
      <Field label={t("Your password")}>
        <input type="password" className="form-input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <button className="btn-primary w-full">{t("Send confirmation link")}</button>
    </form>
  );
};

const MfaSetup = ({ onDone, onClose }) => {
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState(null);
  const [qr, setQr] = useState("");
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState(null);

  useEffect(() => {
    if (!setup) return;
    import("qrcode").then((QR) => QR.toDataURL(setup.otpauthUrl, { margin: 1, width: 200 }).then(setQr)).catch(() => setQr(""));
  }, [setup]);

  const start = async (e) => {
    e.preventDefault();
    try {
      const { data } = await newRequest.post("/auth/mfa/setup", { password });
      setSetup(data);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };
  const confirm = async (e) => {
    e.preventDefault();
    try {
      const { data } = await newRequest.post("/auth/mfa/enable", { code });
      setRecovery(data.recoveryCodes);
      await onDone();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  if (recovery) {
    return (
      <div>
        <p className="text-green-700 font-medium mb-2">{t("Two-factor authentication is on.")}</p>
        <p className="text-sm text-gray-600 mb-3">
          {t("Save these recovery codes somewhere safe. Each one works once if you lose your phone. They won't be shown again.")}
        </p>
        <pre className="bg-gray-50 border rounded-lg p-3 grid grid-cols-2 gap-1 text-sm font-mono" data-testid="recovery-codes">
          {recovery.join("\n")}
        </pre>
        <button className="btn-primary w-full mt-4" onClick={onClose}>
          {t("I saved them")}
        </button>
      </div>
    );
  }
  if (!setup) {
    return (
      <form onSubmit={start}>
        <Field label={t("Confirm your password")}>
          <input type="password" className="form-input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <button className="btn-primary w-full">{t("Continue")}</button>
      </form>
    );
  }
  return (
    <form onSubmit={confirm}>
      <p className="text-sm text-gray-600 mb-3">{t("Scan this code with your authenticator app, or type the key by hand.")}</p>
      {qr && <img src={qr} alt={t("QR code for your authenticator app")} className="mx-auto mb-3" width={200} height={200} />}
      <p className="text-xs text-gray-500 text-center break-all mb-4">
        {t("Key:")} <span className="font-mono" data-testid="mfa-secret">{setup.secret}</span>
      </p>
      <Field label={t("6-digit code from the app")}>
        <input className="form-input tracking-widest" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
      </Field>
      <button className="btn-primary w-full">{t("Turn on")}</button>
    </form>
  );
};

const MfaDisable = ({ onDone }) => {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    try {
      const { data } = await newRequest.post("/auth/mfa/disable", { password, code });
      toast.success(serverText(data.message));
      await onDone();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };
  return (
    <form onSubmit={submit}>
      <Field label={t("Your password")}>
        <input type="password" className="form-input" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Field label={t("Code from your app (or a recovery code)")}>
        <input className="form-input" value={code} onChange={(e) => setCode(e.target.value)} />
      </Field>
      <button className="btn-primary w-full">{t("Turn off")}</button>
    </form>
  );
};

export default PasswordSecurity;
