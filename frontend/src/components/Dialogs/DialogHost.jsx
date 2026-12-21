// Draws the dialogs requested through askConfirm / askText / notice, one at a time, as a native
// modal <dialog> (focus trap, Escape and the top layer come from the browser).
import { useEffect, useId, useRef, useState } from "react";
import { FiAlertTriangle, FiCheckCircle, FiEdit3, FiInfo } from "react-icons/fi";
import { t } from "../../i18n";
import { settle, subscribe } from "./dialogs";
import "./dialogs.css";

const ICONS = { confirm: FiCheckCircle, danger: FiAlertTriangle, prompt: FiEdit3, notice: FiInfo };

export default function DialogHost() {
  const [current, setCurrent] = useState(null);
  const [value, setValue] = useState("");
  const [closing, setClosing] = useState(false);
  const ref = useRef(null);
  const input = useRef(null);
  const primary = useRef(null);
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => subscribe((d) => {
    setCurrent(d);
    setClosing(false);
    setValue(d?.defaultValue ?? "");
  }), []);

  useEffect(() => {
    const node = ref.current;
    if (!current || !node) return;
    if (!node.open) node.showModal();
    requestAnimationFrame(() => (current.kind === "prompt" ? input.current?.select() : primary.current?.focus()));
  }, [current]);

  if (!current) return null;

  const { kind, message, danger } = current;
  const tone = kind === "confirm" && danger ? "danger" : kind;
  const Icon = ICONS[tone];
  const title = current.title || (kind === "prompt" ? t("Add a note") : kind === "notice" ? t("Heads up") : danger ? t("Are you sure?") : t("Please confirm"));
  const blocked = kind === "prompt" && current.required && !value.trim();

  const finish = (result) => {
    if (closing) return;
    setClosing(true);
    const id = current.id;
    // let the exit animation play, then hand the answer back
    setTimeout(() => {
      ref.current?.close();
      settle(id, result);
    }, 160);
  };
  const cancel = () => finish(kind === "prompt" ? null : kind === "confirm" ? false : undefined);
  const accept = () => {
    if (blocked) return;
    finish(kind === "prompt" ? value : kind === "confirm" ? true : undefined);
  };

  return (
    <dialog ref={ref} className={`fs-dialog is-${tone} ${closing ? "is-closing" : ""}`} aria-labelledby={titleId} aria-describedby={bodyId}
      onCancel={(e) => { e.preventDefault(); cancel(); }}
      onClick={(e) => { if (e.target === ref.current) cancel(); }}>
      <form className="fs-dialog-card" method="dialog" onSubmit={(e) => { e.preventDefault(); accept(); }}>
        <span className="fs-dialog-icon" aria-hidden="true"><Icon /></span>
        <h2 id={titleId}>{title}</h2>
        <p id={bodyId}>{message}</p>
        {kind === "prompt" && (
          <textarea ref={input} value={value} rows={3} maxLength={1000} placeholder={current.placeholder || t("Write here…")}
            aria-labelledby={bodyId} onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); accept(); } }} />
        )}
        <div className="fs-dialog-actions">
          {kind !== "notice" && (
            <button type="button" className="fs-dialog-btn is-ghost" onClick={cancel}>{current.cancelLabel || t("Cancel")}</button>
          )}
          <button ref={primary} type="submit" className={`fs-dialog-btn ${tone === "danger" ? "is-danger" : ""}`} disabled={blocked}>
            {current.confirmLabel || (kind === "notice" ? t("OK") : kind === "prompt" ? t("Continue") : danger ? t("Yes, continue") : t("Confirm"))}
          </button>
        </div>
      </form>
    </dialog>
  );
}
