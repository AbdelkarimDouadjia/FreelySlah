// Shared frame for sign-in, sign-up and account recovery: the form on paper, and a living
// panel beside it, where an example team (a neighbourhood bakery opening) assembles card by card
// while the scene behind each role slowly crossfades in.
import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { FiPause, FiPlay } from "react-icons/fi";
import { Wordmark } from "../../components/ui";
import LanguageSwitcher from "../../components/LanguageSwitcher.jsx";
import { t, N_ } from "../../i18n";
import { MOTION_OK } from "../../motion";
import "./auth.css";

// card = the role's portrait, scene = the wide picture behind it while the card is active
const SCENES = [
  { card: "/scenes/architect.webp", scene: "/scenes/blueprint.webp", role: N_("Interior architect"), note: N_("Draws the shop floor"), kind: "person" },
  { card: "/scenes/carpenter.webp", scene: "/scenes/woodwork.webp", role: N_("Carpenter"), note: N_("Builds the counter"), kind: "person" },
  { card: "/scenes/typing.webp", scene: "/scenes/review.webp", role: N_("Planning agent"), note: N_("Checks the brief, drafts the schedule"), kind: "agent" },
  { card: "/scenes/baker.webp", scene: "/scenes/barista.webp", role: N_("Baker"), note: N_("Bakes the first loaf"), kind: "person" },
];

const CATEGORIES = [N_("Branding"), N_("Photography"), N_("Web development"), N_("Tailoring"), N_("Translation"), N_("Video"), N_("Plumbing"), N_("Data"), N_("Marketing"), N_("Interior design")];

function Stage({ headline, accent }) {
  const [motion] = useState(() => typeof window !== "undefined" && window.matchMedia(MOTION_OK).matches);
  const [playing, setPlaying] = useState(motion);
  const [scene, setScene] = useState(0);

  useEffect(() => {
    if (!playing) return undefined;
    const id = setInterval(() => setScene((s) => (s + 1) % SCENES.length), 4200);
    return () => clearInterval(id);
  }, [playing]);

  return (
    <aside className={`auth-stage ${playing ? "" : "is-paused"}`} aria-label={t("FreelySlah in pictures")}>
      <div className="auth-slides" aria-hidden="true">
        {SCENES.map((s, i) => (
          <img key={s.scene} src={s.scene} alt="" width="1280" height="720" className={i === scene ? "is-on" : ""}
            loading={i === 0 ? "eager" : "lazy"} />
        ))}
      </div>
      <div className="auth-veil" aria-hidden="true" />
      <div className="auth-stage-top">
        <span className="auth-live"><i aria-hidden="true" />{t("People and AI agents, one team")}</span>
        {motion && (
          <button type="button" className="auth-pause" onClick={() => setPlaying((p) => !p)} aria-pressed={!playing}
            aria-label={playing ? t("Pause the slideshow") : t("Play the slideshow")}>
            {playing ? <FiPause aria-hidden="true" /> : <FiPlay aria-hidden="true" />}
          </button>
        )}
      </div>

      <div className="auth-stage-copy">
        <p className="auth-headline">
          {headline}
          <br />
          <span className="hl">{accent}</span>
        </p>
        <div className="auth-team" aria-hidden="true">
          {SCENES.map((s, i) => (
            <figure key={s.role} className={`auth-member ${i === scene ? "is-on" : ""} ${i < scene ? "is-in" : ""} is-${s.kind}`} style={{ "--i": i }}>
              <img src={s.card} alt="" width="1280" height="720" loading="lazy" />
              <figcaption>
                <b>{t(s.role)}</b>
                <span>{t(s.note)}</span>
              </figcaption>
            </figure>
          ))}
        </div>
        <p className="auth-caption">{t("Example project: opening a neighbourhood bakery, from the first plan to the first loaf.")}</p>
      </div>

      <div className="auth-marquee" aria-hidden="true">
        <div>
          {[...CATEGORIES, ...CATEGORIES].map((c, i) => <span key={i}>{t(c)}</span>)}
        </div>
      </div>
    </aside>
  );
}
Stage.propTypes = { headline: PropTypes.node, accent: PropTypes.node };

export default function AuthLayout({ children, aside, switchText, switchLink, switchLabel, switchState, headline, accent }) {
  return (
    <main className="auth" id="content">
      <section className="auth-side">
        <header className="auth-top">
          <Link to="/" className="studio-brand" aria-label={t("freely Slah home")}>
            <Wordmark animate />
          </Link>
          {switchLink && (
            <p className="auth-switch">
              <span>{switchText}</span> <Link to={switchLink} state={switchState}>{switchLabel}</Link>
            </p>
          )}
        </header>
        <div className="auth-body">
          <div className="auth-card">{children}</div>
        </div>
        <footer className="auth-foot">
          <nav aria-label={t("Help and policies")}>
            <Link to="/help">{t("Help")}</Link>
            <Link to="/terms">{t("Terms")}</Link>
            <Link to="/privacy">{t("Privacy")}</Link>
          </nav>
          <LanguageSwitcher />
        </footer>
      </section>
      {aside || <Stage headline={headline || t("Big ideas.")} accent={accent || t("Right people.")} />}
    </main>
  );
}
AuthLayout.propTypes = {
  children: PropTypes.node,
  aside: PropTypes.node,
  switchText: PropTypes.node,
  switchLink: PropTypes.string,
  switchLabel: PropTypes.node,
  switchState: PropTypes.object,
  headline: PropTypes.node,
  accent: PropTypes.node,
};

/** An input with its label, hint and error, the way every auth form shows them. */
export function AuthField({ id, label, hint, error, aside, children }) {
  return (
    <div className={`auth-field ${error ? "has-error" : ""}`}>
      <div className="auth-label">
        <label htmlFor={id}>{label}</label>
        {aside}
      </div>
      {children}
      {error ? <p className="auth-error" id={`${id}-error`} role="alert">{error}</p> : hint ? <p className="auth-hint" id={`${id}-hint`}>{hint}</p> : null}
    </div>
  );
}
AuthField.propTypes = { id: PropTypes.string, label: PropTypes.node, hint: PropTypes.node, error: PropTypes.node, aside: PropTypes.node, children: PropTypes.node };

/** Password input with a show/hide button and a Caps Lock warning. */
export function PasswordInput({ id, value, onChange, autoComplete = "current-password", describedBy, ...rest }) {
  const [shown, setShown] = useState(false);
  const [caps, setCaps] = useState(false);
  const onKey = (e) => setCaps(e.getModifierState?.("CapsLock") || false);
  return (
    <>
      <div className="auth-input has-action">
        <input
          id={id} name={id} type={shown ? "text" : "password"} value={value} onChange={onChange}
          autoComplete={autoComplete} onKeyUp={onKey} onKeyDown={onKey} aria-describedby={describedBy} {...rest}
        />
        <button type="button" onClick={() => setShown((s) => !s)} aria-pressed={shown} aria-label={shown ? t("Hide password") : t("Show password")}>
          {shown ? t("Hide") : t("Show")}
        </button>
      </div>
      {caps && <p className="auth-caps" role="status">{t("Caps Lock is on")}</p>}
    </>
  );
}
PasswordInput.propTypes = { id: PropTypes.string, value: PropTypes.string, onChange: PropTypes.func, autoComplete: PropTypes.string, describedBy: PropTypes.string };

export const googleEnabled = Boolean(import.meta.env.VITE_FIREBASE_API_KEY && import.meta.env.VITE_FIREBASE_PROJECT_ID);

export function GoogleButton({ onClick, children }) {
  if (!googleEnabled) return null;
  return (
    <>
      <button type="button" className="auth-google" onClick={onClick}>
        <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
          <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
        </svg>
        {children}
      </button>
      <div className="auth-or"><span>{t("or with your email")}</span></div>
    </>
  );
}
GoogleButton.propTypes = { onClick: PropTypes.func, children: PropTypes.node };
