// Clarification questions and risk notes, in the client's language. Each question has a stable id,
// so an answer removes it on the next analysis and the AI provider can reuse the same topics.
//
// Locales: en, fr, ar (Modern Standard Arabic), darija (Algerian Darija, Arabic script) and
// darija_latn (Darija in Latin "arabizi"). The Darija wording is the developer's and should be
// reviewed by native speakers.

export const localeOf = ({ language, script }) => (language === "darija" ? (script === "latn" ? "darija_latn" : "darija") : language);
/** Locale for explanations: Darija readers get Arabic (Arabic script) or French (Latin script). */
const proseLocale = (locale) => ({ darija: "ar", darija_latn: "fr" })[locale] || locale;

const Q = {
  need: {
    en: "What kind of professional do you need (for example a web developer, a designer, a plumber)?",
    fr: "De quel type de professionnel avez-vous besoin (par exemple développeur web, designer, plombier) ?",
    ar: "ما نوع المختص الذي تحتاجه (مثلاً مطور مواقع، مصمم، سبّاك)؟",
    darija: "واش من خدام راك تحوس عليه؟ (مثلا مطور مواقع، مصمم، بلومبي)",
    darija_latn: "Wach men khaddam rak t7awes 3lih? (site web, design, plombier...)",
    why: { en: "We could not tell which skills the project needs.", fr: "Nous n'avons pas pu identifier les compétences nécessaires.", ar: "لم نتمكن من تحديد المهارات المطلوبة." },
  },
  budget_unit: {
    en: "You wrote “{raw}”. Do you mean {a} or {b}?",
    fr: "Vous avez écrit « {raw} ». Voulez-vous dire {a} ou {b} ?",
    ar: "كتبت «{raw}». هل تقصد {a} أم {b}؟",
    darija: "كتبت «{raw}». تقصد {a} ولا {b}؟",
    darija_latn: "Ktebt « {raw} ». T9sed {a} wela {b}?",
    why: {
      en: "In everyday speech a “million” is often a million centimes (10,000 DZD); freelancers need the exact amount.",
      fr: "À l'oral, un « million » veut souvent dire un million de centimes (10 000 DA) ; les freelances ont besoin du montant exact.",
      ar: "في الكلام اليومي «المليون» غالباً مليون سنتيم (10,000 دج)، والمستقلون يحتاجون المبلغ بالضبط.",
    },
  },
  deliverables: {
    en: "What exactly should be delivered at the end (pages, files, number of items, a working app…)?",
    fr: "Que doit-on vous livrer exactement à la fin (pages, fichiers, nombre d'éléments, application fonctionnelle…) ?",
    ar: "ما الذي يجب تسليمه بالضبط في النهاية (صفحات، ملفات، عدد العناصر، تطبيق يعمل…)؟",
    darija: "واش بالضبط حاب تستلم في اللخر؟ (صفحات، فيشيات، شحال من حاجة، تطبيق يخدم…)",
    darija_latn: "Wach bedabt t7eb testalem f lekher? (pages, fichiers, ch7al men 7aja, application tekhdem...)",
    why: { en: "The description is short; clear deliverables get better proposals and avoid disputes.", fr: "La description est courte ; des livrables clairs donnent de meilleures offres et évitent les litiges.", ar: "الوصف قصير؛ تحديد المخرجات يجلب عروضاً أفضل ويجنّب النزاعات." },
  },
  budget: {
    en: "What is your budget for this project, in DZD?",
    fr: "Quel est votre budget pour ce projet, en DA ?",
    ar: "ما هي ميزانيتك لهذا المشروع بالدينار؟",
    darija: "شحال الميزانية تاعك لهاد المشروع؟ (بالدينار)",
    darija_latn: "Ch7al el mizania ta3ek l had le projet? (b dinar)",
    why: { en: "Freelancers size their offer to the budget, and teams are split from it.", fr: "Les freelances adaptent leur offre au budget, et l'équipe est répartie à partir de lui.", ar: "المستقلون يحددون عروضهم حسب الميزانية، ويُقسَّم الفريق منها." },
  },
  deadline: {
    en: "When do you need it finished?",
    fr: "Pour quand en avez-vous besoin ?",
    ar: "متى تحتاج إلى إنهاء العمل؟",
    darija: "وقتاش لازم تكمل الخدمة؟",
    darija_latn: "Wa9tach lazem tkamel el khedma?",
    why: { en: "The deadline changes the price and who is available.", fr: "Le délai change le prix et les personnes disponibles.", ar: "الموعد النهائي يغيّر السعر ومن هو متاح." },
  },
  location: {
    en: "In which wilaya (and town) will the work take place?",
    fr: "Dans quelle wilaya (et quelle commune) le travail aura-t-il lieu ?",
    ar: "في أي ولاية (وأي بلدية) سيتم العمل؟",
    darija: "في أنهي ولاية (وأنهي بلدية) تتدار الخدمة؟",
    darija_latn: "F ina wilaya (w ina baladiya) tetdar el khedma?",
    why: { en: "This work is done on site, so we look for professionals near you.", fr: "Ce travail se fait sur place : nous cherchons des professionnels près de chez vous.", ar: "هذا العمل يتم في عين المكان، لذلك نبحث عن مختصين قريبين منك." },
  },
  platform: {
    en: "Should it be a website, a phone app (Android, iPhone), or both?",
    fr: "Faut-il un site web, une application mobile (Android, iPhone), ou les deux ?",
    ar: "هل تريد موقع ويب، أم تطبيق هاتف (أندرويد، آيفون)، أم الاثنين؟",
    darija: "حاب سيت ويب، ولا تطبيق للتيليفون (أندرويد، آيفون)، ولا الزوج؟",
    darija_latn: "T7eb site web, wela application l telephone (Android, iPhone), wela zouj?",
    options: { en: ["Website", "Android", "iPhone", "Android and iPhone", "Website and app"], fr: ["Site web", "Android", "iPhone", "Android et iPhone", "Site et application"], ar: ["موقع ويب", "أندرويد", "آيفون", "أندرويد وآيفون", "موقع وتطبيق"] },
    why: { en: "Each platform is separate work and changes the cost.", fr: "Chaque plateforme est un travail à part et change le coût.", ar: "كل منصة عمل منفصل ويغيّر التكلفة." },
  },
  payments: {
    en: "How will your customers pay?",
    fr: "Comment vos clients vont-ils payer ?",
    ar: "كيف سيدفع زبائنك؟",
    darija: "كيفاش يخلصو الزبائن تاعك؟",
    darija_latn: "Kifach ykhalsou les clients ta3ek?",
    options: { en: ["Cash on delivery", "CIB / Edahabia card", "BaridiMob", "Several of these"], fr: ["Paiement à la livraison", "Carte CIB / Edahabia", "BaridiMob", "Plusieurs"], ar: ["الدفع عند الاستلام", "بطاقة CIB / الذهبية", "بريدي موب", "عدة طرق"] },
    why: { en: "Online card payment needs an agreement with a payment provider; cash on delivery does not.", fr: "Le paiement par carte demande un contrat avec un prestataire ; pas le paiement à la livraison.", ar: "الدفع بالبطاقة يتطلب اتفاقاً مع مزود دفع، أما الدفع عند الاستلام فلا." },
  },
  size: {
    en: "What is the size of the job (surface in m², number of rooms)?",
    fr: "Quelle est la taille du chantier (surface en m², nombre de pièces) ?",
    ar: "ما حجم العمل (المساحة بالمتر المربع، عدد الغرف)؟",
    darija: "شحال المساحة تقريبا (بالمتر) ولا شحال من بيت؟",
    darija_latn: "Ch7al el mesa7a ta9riban (b metro) wela ch7al men bit?",
    why: { en: "Tradespeople price by surface and quantity.", fr: "Les artisans chiffrent à la surface et à la quantité.", ar: "الحرفيون يسعّرون حسب المساحة والكمية." },
  },
  content: {
    en: "Do you already have the texts, photos and logo, or should the freelancer create them?",
    fr: "Avez-vous déjà les textes, photos et logo, ou le freelance doit-il les créer ?",
    ar: "هل لديك النصوص والصور والشعار، أم يجب أن ينشئها المستقل؟",
    darija: "عندك النصوص والتصاور واللوغو، ولا الفريلانسر هو لي يوجدهم؟",
    darija_latn: "3andek les textes w tsawer w logo, wela freelancer houwa li ywajedhom?",
    options: { en: ["I have them", "The freelancer creates them", "Some of them"], fr: ["Je les ai", "Le freelance les crée", "Une partie"], ar: ["عندي", "المستقل ينشئها", "جزء منها"] },
    why: { en: "Creating content is extra work that changes the price.", fr: "Créer le contenu est un travail en plus qui change le prix.", ar: "إنشاء المحتوى عمل إضافي يغيّر السعر." },
  },
  languages: {
    en: "In which languages should it be?",
    fr: "En quelles langues doit-il être ?",
    ar: "بأي لغات يجب أن يكون؟",
    darija: "بأنهي لغات لازم يكون؟",
    darija_latn: "B ina lughat lazem ykoun?",
    options: { en: ["Arabic", "French", "English", "Tamazight"], fr: ["Arabe", "Français", "Anglais", "Tamazight"], ar: ["العربية", "الفرنسية", "الإنجليزية", "الأمازيغية"] },
    why: { en: "Each language adds translation and right-to-left layout work for Arabic.", fr: "Chaque langue ajoute de la traduction, et l'arabe une mise en page de droite à gauche.", ar: "كل لغة تضيف عمل ترجمة، والعربية تتطلب تنسيقاً من اليمين إلى اليسار." },
  },
  maintenance: {
    en: "Do you need hosting and maintenance after delivery?",
    fr: "Avez-vous besoin d'hébergement et de maintenance après la livraison ?",
    ar: "هل تحتاج إلى استضافة وصيانة بعد التسليم؟",
    darija: "تحتاج استضافة وصيانة من بعد ما يسلمك؟",
    darija_latn: "T7taj hébergement w maintenance men ba3d ma ysalmek?",
    options: { en: ["Yes", "No", "Not sure"], fr: ["Oui", "Non", "Je ne sais pas"], ar: ["نعم", "لا", "لست متأكداً"] },
    why: { en: "Hosting and updates are a recurring cost to plan for.", fr: "L'hébergement et les mises à jour sont un coût récurrent à prévoir.", ar: "الاستضافة والتحديثات تكلفة متكررة يجب التخطيط لها." },
  },
};

/** Priority order: the first five that apply are asked. */
export const QUESTION_IDS = ["need", "budget_unit", "deliverables", "budget", "deadline", "location", "platform", "payments", "size", "content", "languages", "maintenance"];

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");

export const question = (id, locale, vars = {}) => {
  const q = Q[id];
  const prose = proseLocale(locale);
  const opts = q.options?.[prose] || q.options?.en;
  return {
    id,
    question: fill(q[locale] || q.en, vars),
    why: q.why[prose] || q.why.en,
    options: vars.options || opts || [],
  };
};

const R = {
  many_roles: {
    en: "Several specialists must work together: name one person to coordinate them (a supervisor, or yourself).",
    fr: "Plusieurs spécialistes doivent travailler ensemble : désignez une personne pour les coordonner (un superviseur, ou vous-même).",
    ar: "عدة مختصين سيعملون معاً: عيّن شخصاً واحداً لتنسيقهم (مشرف، أو أنت).",
  },
  low_budget: {
    en: "The budget is small for {n} specialists ({perRole} each). Expect a smaller scope or ask for quotes first.",
    fr: "Le budget est faible pour {n} spécialistes ({perRole} chacun). Prévoyez un périmètre réduit ou demandez d'abord des devis.",
    ar: "الميزانية صغيرة لـ {n} مختصين ({perRole} لكل واحد). توقّع نطاقاً أصغر أو اطلب عروض أسعار أولاً.",
  },
  urgent_team: {
    en: "A tight deadline with several people raises the risk of delays: split the work into milestones.",
    fr: "Un délai serré avec plusieurs personnes augmente le risque de retard : découpez le travail en jalons.",
    ar: "موعد قريب مع عدة أشخاص يزيد خطر التأخير: قسّم العمل إلى مراحل.",
  },
  card_payments: {
    en: "Card payments (CIB, Edahabia) need a contract with a payment provider such as Chargily, which takes time; plan cash on delivery to start.",
    fr: "Le paiement par carte (CIB, Edahabia) demande un contrat avec un prestataire comme Chargily, ce qui prend du temps ; prévoyez le paiement à la livraison pour démarrer.",
    ar: "الدفع بالبطاقة (CIB، الذهبية) يتطلب عقداً مع مزود دفع مثل Chargily ويأخذ وقتاً؛ خطّط للدفع عند الاستلام في البداية.",
  },
};

export const risk = (id, locale, vars = {}) => ({ id, text: fill(R[id][proseLocale(locale)] || R[id].en, vars) });

const SUMMARY = {
  en: (roles, title) => `${title}: ${roles.length ? roles.join(", ") : "specialist to be defined"}.`,
  fr: (roles, title) => `${title} : ${roles.length ? roles.join(", ") : "spécialiste à préciser"}.`,
  ar: (roles, title) => `${title}: ${roles.length ? roles.join("، ") : "المختص غير محدد بعد"}.`,
};
export const summary = (locale, roles, title) => (SUMMARY[proseLocale(locale)] || SUMMARY.en)(roles, title);
export const roleTitle = (concept, locale) => concept.role[proseLocale(locale)] || concept.role.en;
