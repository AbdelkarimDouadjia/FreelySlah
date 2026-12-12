import { escapeHtml, sendMail } from "./mailer.js";

const messages = {
  en: {
    reset: "Reset your FreelySlah password",
    verify: "Verify your FreelySlah email address",
    change: "Confirm your new FreelySlah email address",
    changed: "Your FreelySlah email address was changed",
    requested: "Email change requested on FreelySlah",
    valid: "Use this link once within {{hours}} h. Ignore this email if you did not request it.",
    alert: "If you did not make this change, reset your password and contact support immediately.",
    pending: "Your login stays the same until the new address is confirmed. If this was not you, change your password now.",
  },
  fr: {
    reset: "Réinitialisez votre mot de passe FreelySlah",
    verify: "Vérifiez votre adresse e-mail FreelySlah",
    change: "Confirmez votre nouvelle adresse e-mail FreelySlah",
    changed: "Votre adresse e-mail FreelySlah a changé",
    requested: "Demande de changement d’adresse e-mail FreelySlah",
    valid: "Ce lien est valable une seule fois pendant {{hours}} h. Ignorez ce message si vous n’avez rien demandé.",
    alert: "Si vous n’êtes pas à l’origine du changement, réinitialisez votre mot de passe et contactez immédiatement l’assistance.",
    pending: "Votre identifiant reste le même jusqu’à la confirmation de cette adresse. Si vous n’avez rien demandé, changez votre mot de passe maintenant.",
  },
  ar: {
    reset: "إعادة تعيين كلمة مرور حسابك على FreelySlah",
    verify: "تأكيد بريدك الإلكتروني على FreelySlah",
    change: "تأكيد بريدك الإلكتروني الجديد على FreelySlah",
    changed: "تم تغيير بريدك الإلكتروني على FreelySlah",
    requested: "طلب تغيير بريدك الإلكتروني على FreelySlah",
    valid: "الرابط صالح لمرة واحدة. مدة الصلاحية بالساعات {{hours}}. تجاهل هذه الرسالة إذا لم تطلبها.",
    alert: "إذا لم تقم بهذا التغيير، فأعد تعيين كلمة المرور واتصل بالدعم فورًا.",
    pending: "يبقى بريد الدخول الحالي ساريًا إلى أن تؤكد العنوان الجديد. غيّر كلمة المرور فورًا إذا لم تطلب التغيير.",
  },
};

export function renderAccountMail(req, to, kind, value, hours) {
  const lang = req.acceptsLanguages("en", "fr", "ar") || "en";
  const copy = messages[lang];
  const subject = copy[kind];
  const body = hours ? copy.valid.replace("{{hours}}", hours) : copy[kind === "changed" ? "alert" : "pending"];
  const address = escapeHtml(value);
  const action = hours ? `<a href="${address}">${subject}</a>` : `<bdi dir="ltr">${address}</bdi>`;
  return {
    to, subject,
    text: `${subject}\n\n${value}\n\n${body}`,
    html: `<div lang="${lang}" dir="${lang === "ar" ? "rtl" : "ltr"}" style="font:16px/1.7 Arial,sans-serif;color:#14352c"><h2>${subject}</h2><p>${action}</p><p>${body}</p></div>`,
  };
}

export function accountMail(req, to, kind, value, hours) {
  return sendMail(renderAccountMail(req, to, kind, value, hours));
}
