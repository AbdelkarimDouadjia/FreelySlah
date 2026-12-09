import { useState } from "react";
import PropTypes from "prop-types";
import { Modal } from "./ui";
import QuoteForm from "./QuoteForm.jsx";
import { t } from "../i18n";

/** In a conversation, a seller sends a priced offer for one of their services to the other person. */
export default function CustomOfferButton({ to }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="text-sm text-[#5BBB7B] hover:underline" onClick={() => setOpen(true)} data-testid="custom-offer">
        {t("Send a custom offer")}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={t("Custom offer")}>
        <p className="text-sm text-gray-600">{t("The client can accept and pay it, or make a counter-offer. They find it under Appointments, Quotes and offers.")}</p>
        <QuoteForm offerTo={to} onCancel={() => setOpen(false)} onDone={() => setOpen(false)} />
      </Modal>
    </>
  );
}

CustomOfferButton.propTypes = { to: PropTypes.string.isRequired };
