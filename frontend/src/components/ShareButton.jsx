import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { FiCheck, FiLink, FiShare2 } from "react-icons/fi";
import { FaFacebookF, FaWhatsapp } from "react-icons/fa";
import { toast } from "react-toastify";
import { t } from "../i18n";
import "./share.css";

/** Shares the current page: the phone's own share sheet, or WhatsApp, Facebook and copy on a computer. */
const ShareButton = ({ title, className = "" }) => {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const box = useRef(null);
  const url = `${window.location.origin}${window.location.pathname}`;

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (e.type === "keydown" ? e.key === "Escape" : !box.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const start = async () => {
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title, url });
      } catch {
        /* closed without sharing */
      }
      return;
    }
    setOpen((o) => !o);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t("The link could not be copied. Copy it from the address bar."));
    }
  };

  return (
    <span className={`share ${className}`} ref={box}>
      <button type="button" className="share-btn" onClick={start} aria-expanded={open}>
        <FiShare2 aria-hidden="true" />{t("Share (button)")}
      </button>
      {open && (
        <span className="share-menu">
          <a href={`https://wa.me/?text=${encodeURIComponent(`${title}\n${url}`)}`} target="_blank" rel="noopener noreferrer"><FaWhatsapp aria-hidden="true" />{t("WhatsApp")}</a>
          <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer"><FaFacebookF aria-hidden="true" />{t("Facebook")}</a>
          <button type="button" onClick={copy}>{copied ? <FiCheck aria-hidden="true" /> : <FiLink aria-hidden="true" />}{copied ? t("Link copied") : t("Copy the link")}</button>
        </span>
      )}
    </span>
  );
};
ShareButton.propTypes = { title: PropTypes.string.isRequired, className: PropTypes.string };

export default ShareButton;
