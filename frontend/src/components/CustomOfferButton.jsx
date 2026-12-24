import { useState } from "react";
import PropTypes from "prop-types";
import { FiFilePlus } from "react-icons/fi";
import { Modal } from "./ui";
import QuoteForm from "./QuoteForm.jsx";
import { t } from "../i18n";

/** In a conversation, a seller sends a priced offer for one of their services to the other person. */
export default function CustomOfferButton({ to }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="ms-offer" onClick={() => setOpen(true)} data-testid="custom-offer" aria-label={t("Send a custom offer")} title={t("Send a custom offer")}>
        <FiFilePlus aria-hidden="true" /><span>{t("Send a custom offer")}</span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={t("Custom offer")}>
        <p className="text-sm text-gray-600">{t("The client can accept and pay it, or make a counter-offer. They find it under Appointments, Quotes and offers.")}</p>
        <QuoteForm offerTo={to} onCancel={() => setOpen(false)} onDone={() => setOpen(false)} />
      </Modal>
    </>
  );
}

CustomOfferButton.propTypes = { to: PropTypes.string.isRequired };
