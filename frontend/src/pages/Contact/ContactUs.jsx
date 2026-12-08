import { useState } from "react";
import { toast } from "react-toastify";
import { Card, Container, Field } from "../../components/ui";
import { useAuth } from "../../context/AuthContext.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { userName } from "../../utils/format";
import { t } from "../../i18n";

const ContactUs = () => {
  const { currentUser } = useAuth();
  const [form, setForm] = useState({
    name: currentUser ? userName(currentUser) : "",
    email: currentUser?.email || "",
    subject: "",
    message: "",
  });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await newRequest.post("/contact", form);
      setSent(true);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Container className="py-16">
      <div className="grid lg:grid-cols-2 gap-10 items-start">
        <div>
          <h1 className="text-4xl md:text-5xl font-bold text-[#222] leading-tight">{t("Get in touch")}</h1>
          <p className="text-gray-600 mt-4 text-lg">
            {t("A question about an order, a payment or your account? Send us a message and our team will answer by email, usually within one business day.")}
          </p>
          <img src="/images/contact.png" alt="" className="max-w-[320px] mt-8 hidden md:block" />
        </div>
        <Card className="!p-8">
          {sent ? (
            <div className="text-center py-10">
              <p className="text-5xl">✉️</p>
              <h2 className="text-2xl font-semibold mt-4">{t("Message sent")}</h2>
              <p className="text-gray-500 mt-2">{t("Thank you! We will reply to")} {form.email}.</p>
            </div>
          ) : (
            <form onSubmit={submit}>
              <div className="grid sm:grid-cols-2 gap-x-4">
                <Field label={t("Full name")}>
                  <input className="form-input" required minLength={2} value={form.name} onChange={set("name")} />
                </Field>
                <Field label={t("Email")}>
                  <input className="form-input" type="email" required value={form.email} onChange={set("email")} />
                </Field>
              </div>
              <Field label={t("Subject")}>
                <input className="form-input" value={form.subject} onChange={set("subject")} />
              </Field>
              <Field label={t("Message")} hint={t("At least 10 characters. Include your order number if it is about an order.")}>
                <textarea className="form-input min-h-[160px]" required minLength={10} value={form.message} onChange={set("message")} />
              </Field>
              <button className="btn-primary w-full" disabled={busy}>
                {busy ? t("Sending…") : t("Send message")}
              </button>
            </form>
          )}
        </Card>
      </div>
    </Container>
  );
};

export default ContactUs;
