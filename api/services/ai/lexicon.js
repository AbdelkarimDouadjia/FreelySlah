// Multilingual vocabulary for reading Algerian project briefs written in English, French, Modern
// Standard Arabic or Algerian Darija (in Arabic script or in Latin "arabizi" such as "n7eb site").
// It works without any AI provider, and the AI path uses it to normalise skills.
//
// The aliases were written by the developer and need review by native speakers before any quality
// claim; see docs/AI_REQUIREMENTS.md.
import { CATEGORIES, WILAYAS, WILAYAS_AR } from "../../config/catalog.js";

// ---------- normalisation ----------

/** Lower case, no Latin accents, no Arabic diacritics or tatweel, unified alef / ta marbuta / ya. */
export const normalize = (text = "") =>
  String(text)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // Latin accents
    .replace(/[ً-ٰٟـ]/g, "") // Arabic diacritics and tatweel
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const ARABIC = /[؀-ۿ]/;
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Builds a matcher for one alias.
 * - Latin: whole word; "*" after a word allows any ending ("plomb*" matches "plombier", "carte* visite").
 * - Arabic: the word may carry the usual attached prefixes (و ف ب ل ال لل), and any ending.
 */
export const matcher = (alias) => {
  const a = normalize(alias);
  if (ARABIC.test(a)) {
    const core = a.replace(/^ال/, "").replace(/\*$/, ""); // any ending already, so a "*" adds nothing
    return new RegExp(`(^|[^\\u0600-\\u06FF])(و|ف|ب|ل|ك)?(ال|لل)?${escape(core)}`, "u");
  }
  const prefix = a.endsWith("*");
  const body = escape(prefix ? a.slice(0, -1) : a).replace(/\\\*/g, "\\p{L}*");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${body}${prefix ? "" : "(?![\\p{L}\\p{N}])"}`, "u");
};

// ---------- concepts: what the client needs ----------
// Each concept maps many ways of saying a need to a role, searchable skills and a catalog place.
// onSite: the work happens at the client's place, so a wilaya is needed.

const C = (id, role, skills, category, sub, aliases, extra = {}) => ({ id, role, skills, category, sub, aliases, ...extra });

export const CONCEPTS = [
  C("ecommerce", { en: "E-commerce developer", fr: "Développeur e-commerce", ar: "مطور متجر إلكتروني" }, ["E-commerce", "Payment Integration", "React", "Node.js"], "Programming & Tech", "Web Development", [
    "e-commerce", "ecommerce", "online store", "online shop", "boutique en ligne", "vente en ligne", "site de vente", "shopify", "woocommerce",
    "متجر الكتروني", "متجر", "بيع اونلاين", "البيع عبر الانترنت", "بيع عبر الانترنت", "حانوت اونلاين", "boutique online", "nbi3 online", "vente online",
  ], { software: true }),
  C("web", { en: "Web developer", fr: "Développeur web", ar: "مطور مواقع" }, ["React", "Node.js", "MongoDB"], "Programming & Tech", "Web Development", [
    "website", "web site", "web app", "web application", "landing page", "site web", "site internet", "site vitrine", "site", "sit", "wordpress", "page web",
    "موقع الكتروني", "موقع ويب", "موقع انترنت", "سيت", "سيت ويب", "صفحه ويب",
  ], { software: true }),
  C("mobile", { en: "Mobile developer", fr: "Développeur mobile", ar: "مطور تطبيقات" }, ["React Native", "Flutter", "Firebase"], "Programming & Tech", "Mobile Apps", [
    "mobile app", "mobile application", "android", "ios", "iphone", "application mobile", "appli*", "app", "flutter",
    "تطبيق", "ابليكاسيون", "اندرويد", "ايفون", "aplication", "application", "appli",
  ], { software: true }),
  C("uiux", { en: "UI/UX designer", fr: "Designer UI/UX", ar: "مصمم واجهات" }, ["Figma", "UI Design", "Prototyping"], "Graphics & Design", "UI/UX Design", [
    "ui", "ux", "ui/ux", "figma", "maquette*", "wireframe*", "prototype*", "interface utilisateur", "user interface",
    "تصميم واجهات", "واجهه المستخدم", "ماكيت",
  ]),
  C("brand", { en: "Brand designer", fr: "Designer graphique", ar: "مصمم هوية بصرية" }, ["Logo Design", "Branding", "Adobe Illustrator"], "Graphics & Design", "Brand Identity", [
    "logo*", "brand*", "identite visuelle", "charte graphique", "flyer*", "affiche*", "carte de visite", "packaging", "graphic design", "design graphique",
    "لوغو", "لوجو", "شعار", "هويه بصريه", "تصميم جرافيك", "تصميم غرافيك", "مطويات", "بطاقه زياره",
  ]),
  C("social", { en: "Social media manager", fr: "Community manager", ar: "مسير صفحات التواصل" }, ["Social Media Marketing", "Content Creation", "Meta Ads"], "Digital Marketing", "Social Media Marketing", [
    "social media", "facebook", "instagram", "tiktok", "reseaux sociaux", "community manag*", "marketing digital", "digital marketing", "page facebook",
    "فيسبوك", "فايسبوك", "انستغرام", "انستقرام", "تيك توك", "مواقع التواصل", "سوشيال ميديا", "التسويق الرقمي", "تسويق", "صفحه فيسبوك",
  ]),
  C("ads", { en: "Ads specialist", fr: "Spécialiste publicité", ar: "مختص إشهار" }, ["Meta Ads", "Google Ads", "Paid Ads"], "Digital Marketing", "Paid Ads", [
    "ads", "google ads", "facebook ads", "publicite*", "sponsoris*", "sponsor", "campagne*",
    "اشهار", "اعلانات", "اعلان ممول", "سبونسور",
  ]),
  C("seo", { en: "SEO specialist", fr: "Spécialiste SEO", ar: "مختص تحسين محركات البحث" }, ["SEO", "Google Analytics"], "Digital Marketing", "SEO", [
    "seo", "referencement", "google search", "محركات البحث", "الظهور في جوجل",
  ]),
  C("writing", { en: "Content writer", fr: "Rédacteur", ar: "كاتب محتوى" }, ["Content Writing", "Copywriting"], "Writing & Translation", "Content Writing", [
    "article*", "blog*", "copywrit*", "redaction", "rediger", "contenu", "content writ*", "texte*",
    "محتوى", "مقالات", "مقال", "كتابه نصوص", "كتابه",
  ]),
  C("translation", { en: "Translator", fr: "Traducteur", ar: "مترجم" }, ["Translation", "Proofreading"], "Writing & Translation", "Translation", [
    "translat*", "traduc*", "tradui*", "ترجمه", "مترجم", "nterjem", "traduction",
  ]),
  C("video", { en: "Video editor", fr: "Monteur vidéo", ar: "مونتير فيديو" }, ["Video Editing", "Adobe Premiere Pro"], "Video & Animation", "Video Editing", [
    "video*", "montage", "youtube", "reels", "clip*", "فيديو", "مونتاج", "يوتيوب", "ريلز", "فيديوهات",
  ]),
  C("animation", { en: "Motion designer", fr: "Motion designer", ar: "مصمم موشن" }, ["Motion Graphics", "After Effects", "Animation"], "Video & Animation", "Motion Graphics", [
    "motion design", "motion graphic*", "animation*", "انيميشن", "رسوم متحركه", "موشن",
  ]),
  C("photo", { en: "Photographer", fr: "Photographe", ar: "مصور" }, ["Photography", "Adobe Lightroom"], "Lifestyle", "Photography", [
    "photo*", "shooting", "photograph*", "تصوير", "مصور", "تصاور", "صور المنتجات", "tsawer", "tswira",
  ], { onSite: true }),
  C("voice", { en: "Voice-over artist", fr: "Voix off", ar: "معلق صوتي" }, ["Voice Over"], "Music & Audio", "Voice Over", [
    "voice over", "voix off", "voiceover", "تعليق صوتي", "فويس اوفر",
  ]),
  C("data", { en: "Data specialist", fr: "Spécialiste data", ar: "مختص بيانات" }, ["Python", "Data Analysis", "Power BI"], "Programming & Tech", "Data & AI", [
    "data", "dashboard*", "tableau de bord", "machine learning", "intelligence artificielle", "chatbot", "analyse de donnees", "excel", "power bi",
    "ذكاء اصطناعي", "تحليل البيانات", "بيانات", "لوحه تحكم",
  ], { software: true }),
  C("devops", { en: "DevOps engineer", fr: "Ingénieur DevOps", ar: "مهندس استضافة وسيرفرات" }, ["Docker", "Linux", "CI/CD"], "Programming & Tech", "DevOps & Cloud", [
    "hosting", "hebergement", "serveur*", "server*", "deploy*", "devops", "vps", "cloud", "nom de domaine", "domain name",
    "استضافه", "سيرفر", "خادم", "دومين",
  ], { software: true }),
  C("security", { en: "Security specialist", fr: "Expert cybersécurité", ar: "مختص أمن معلوماتي" }, ["Cybersecurity", "Penetration Testing"], "Programming & Tech", "Cybersecurity", [
    "cybersecur*", "securite informatique", "pentest*", "piratage", "hack*", "امن معلوماتي", "اختراق", "الامن السيبراني",
  ], { software: true }),
  C("accounting", { en: "Accountant", fr: "Comptable", ar: "محاسب" }, ["Accounting", "Bookkeeping", "Tax Declarations"], "Business", "Accounting", [
    "comptab*", "accounting", "accountant", "bilan*", "fiscal*", "impots", "g50", "محاسب*", "محاسبه", "ضرائب", "حصيله",
  ]),
  C("businessplan", { en: "Business consultant", fr: "Consultant business plan", ar: "مستشار دراسات الجدوى" }, ["Business Plans", "Market Research", "Financial Modeling"], "Business", "Business Plans", [
    "business plan", "plan d'affaires", "etude de marche", "etude technico", "ansej", "anade", "cnac", "angem", "startup", "start-up",
    "دراسه جدوى", "دراسه تقنيه اقتصاديه", "مخطط اعمال", "دراسه السوق", "لونساج",
  ]),
  C("legal", { en: "Legal consultant", fr: "Conseiller juridique", ar: "مستشار قانوني" }, ["Legal Consulting", "Contract Drafting"], "Business", "Legal Consulting", [
    "juridique", "avocat", "legal", "statuts", "contrat*", "registre du commerce", "قانوني", "محامي", "عقد", "سجل تجاري", "القانون الاساسي",
  ]),
  C("tutoring", { en: "Tutor", fr: "Professeur", ar: "أستاذ دروس خصوصية" }, ["Tutoring", "Exam Preparation"], "Education & Tutoring", "Exam Preparation", [
    "cours", "tutor*", "lesson*", "soutien scolaire", "bac", "bem", "prof", "professeur", "دروس", "دروس خصوصيه", "الدروس الخصوصيه", "بكالوريا", "باكالوريا", "شهاده التعليم المتوسط", "استاذ",
  ]),
  // ---- local trades (on site) ----
  C("building", { en: "Builder", fr: "Maçon", ar: "بنّاء" }, ["Building", "Masonry"], "Construction & Crafts", "Building", [
    "construction", "macon*", "maconnerie", "batiment", "renovation", "renover", "gros oeuvre", "construire",
    "بناء", "ماصو", "ماصون", "ترميم", "اشغال البناء", "binaa",
  ], { onSite: true, sized: true }),
  C("plumbing", { en: "Plumber", fr: "Plombier", ar: "سبّاك" }, ["Plumbing"], "Construction & Crafts", "Plumbing", [
    "plomb*", "plumb*", "fuite", "chauffe-eau", "sanitaire*", "سباك", "ترصيص", "بلومبي", "plombi", "تسرب الماء", "سخان",
  ], { onSite: true }),
  C("electrical", { en: "Electrician", fr: "Électricien", ar: "كهربائي" }, ["Electrical Installation"], "Construction & Crafts", "Electrical", [
    "electri*", "cablage", "tableau electrique", "كهرباء", "كهربائي", "تريسيتي", "تريسيان", "triciti", "trisiti",
  ], { onSite: true }),
  C("carpentry", { en: "Carpenter", fr: "Menuisier", ar: "نجّار" }, ["Carpentry", "Furniture Making"], "Construction & Crafts", "Carpentry", [
    "menuis*", "carpent*", "meuble*", "placard*", "cuisine equipee", "نجار", "نجاره", "منجره", "خزانه", "ماوبل", "nejjar",
  ], { onSite: true }),
  C("painting", { en: "House painter", fr: "Peintre en bâtiment", ar: "دهّان" }, ["House Painting", "Plastering"], "Construction & Crafts", "Painting", [
    "peinture", "peintre", "paint", "painting", "repaint*", "house paint*", "enduit", "دهان", "صباغه", "طلاء", "sbagha", "dahan",
  ], { onSite: true, sized: true }),
  C("tiling", { en: "Tiler", fr: "Carreleur", ar: "مبلّط" }, ["Tiling"], "Construction & Crafts", "Tiling", [
    "carrel*", "faience", "dalle de sol", "tiling", "tiles", "تبليط", "زليج", "بلاط", "كارو", "zlij",
  ], { onSite: true, sized: true }),
  C("aluminium", { en: "Aluminium and PVC fabricator", fr: "Menuisier aluminium", ar: "حرفي ألمنيوم" }, ["Aluminium Joinery", "PVC Windows"], "Construction & Crafts", "Aluminium & Glazing", [
    "aluminium", "alu", "pvc", "fenetre*", "baie vitree", "المنيوم", "الومنيوم", "شبابيك", "نوافذ",
  ], { onSite: true }),
  C("hvac", { en: "AC and refrigeration technician", fr: "Frigoriste", ar: "تقني تبريد وتكييف" }, ["Air Conditioning", "Refrigeration"], "Construction & Crafts", "Air Conditioning", [
    "climatis*", "clim", "air condition*", "frigori*", "chambre froide", "تكييف", "مكيف", "كليماتيزور", "تبريد", "klima",
  ], { onSite: true }),
  C("welding", { en: "Welder and metalworker", fr: "Soudeur, ferronnier", ar: "لحّام وحدّاد" }, ["Welding", "Metalwork"], "Construction & Crafts", "Welding & Ironwork", [
    "soud*", "ferronn*", "welding", "welder", "portail", "rampe", "لحام", "تلحيم", "حداد", "حداده", "بورطاي",
  ], { onSite: true }),
  C("tailoring", { en: "Tailor", fr: "Couturier", ar: "خيّاط" }, ["Tailoring", "Sewing"], "Construction & Crafts", "Tailoring", [
    "couture", "couturier*", "tailor*", "sewing", "caftan", "karakou", "robe kabyle", "blouza", "gandoura",
    "خياط", "خياطه", "قفطان", "كاراكو", "قندوره", "جبه قبائليه", "بلوزه", "khiyata", "khyata",
  ]),
  C("mechanic", { en: "Car mechanic", fr: "Mécanicien", ar: "ميكانيكي" }, ["Car Repair", "Vehicle Diagnostics"], "Home & Local Services", "Car Mechanics", [
    "mecani*", "mechanic", "garage", "voiture", "vidange", "ميكانيك", "ميكانيكي", "طونوبيل", "سياره", "mikanik",
  ], { onSite: true }),
  C("cleaning", { en: "Cleaner", fr: "Agent de nettoyage", ar: "عامل تنظيف" }, ["Cleaning"], "Home & Local Services", "Cleaning", [
    "nettoyage", "menage", "cleaning", "تنظيف", "تنقيه",
  ], { onSite: true }),
  C("events", { en: "Event organiser", fr: "Organisateur d'événements", ar: "منظم حفلات" }, ["Event Planning", "Catering"], "Home & Local Services", "Events & Catering", [
    "mariage", "wedding", "fete", "evenement*", "traiteur", "catering", "عرس", "حفل", "حفلات", "طباخ", "3ers",
  ], { onSite: true }),
  C("gas", { en: "Gas and heating installer", fr: "Installateur gaz et chauffage", ar: "مركّب غاز وتدفئة" }, ["Gas Installation", "Central Heating"], "Construction & Crafts", "Gas & Heating", [
    "gaz", "gas", "chauffage", "chaudiere", "radiateur*", "heating", "boiler", "غاز", "تدفئه", "شوفاج", "شوديار", "chauffage central",
  ], { onSite: true }),
  C("moving", { en: "Mover", fr: "Déménageur", ar: "ناقل أثاث" }, ["Moving", "Furniture Transport"], "Home & Local Services", "Moving", [
    "demenag*", "moving", "movers", "transport de meubles", "رحيل", "ترحيل", "نقل الاثاث", "دمناجمو", "dmenagement",
  ], { onSite: true }),
  C("appliance", { en: "Appliance repairer", fr: "Réparateur électroménager", ar: "مصلح أجهزة كهرومنزلية" }, ["Appliance Repair"], "Home & Local Services", "Appliance Repair", [
    "electromenager", "machine a laver", "frigo", "refrigerateur", "four", "appliance*", "washing machine", "fridge",
    "ثلاجه", "غساله", "الات كهرومنزليه", "فريجيدار", "frigidaire",
  ], { onSite: true }),
  C("hair", { en: "Hairdresser and beautician", fr: "Coiffeur, esthéticienne", ar: "حلاق ومزينة" }, ["Hairdressing", "Makeup"], "Home & Local Services", "Hairdressing & Beauty", [
    "coiff*", "hairdress*", "maquill*", "makeup", "make-up", "esthetic*", "حلاق", "حلاقه", "تجميل", "ماكياج", "مزينه", "coiffeuse",
  ], { onSite: true }),
  C("garden", { en: "Gardener", fr: "Jardinier", ar: "بستاني" }, ["Gardening", "Landscaping"], "Home & Local Services", "Gardening", [
    "jardin*", "garden*", "pelouse", "elagage", "paysag*", "حديقه", "بستاني", "تقليم", "جنان",
  ], { onSite: true }),
].map((c) => ({ ...c, matchers: c.aliases.map(matcher) }));

/** Concepts mentioned in the text, most specific first (e-commerce before web), with the words that matched. */
export const findConcepts = (text) => {
  const t = normalize(text);
  const found = [];
  for (const c of CONCEPTS) {
    const hits = c.aliases.filter((a, i) => c.matchers[i].test(t));
    if (hits.length) found.push({ ...c, hits });
  }
  // A store is also a website: keep one developer role for both
  const ids = new Set(found.map((c) => c.id));
  // With an online store, garments and sweets are the products sold, not tailoring or catering work
  return found.filter((c) => !(ids.has("ecommerce") && ["web", "tailoring", "events"].includes(c.id)));
};

// ---------- skills: canonical names for matching ----------

const SKILL_ALIASES = {
  React: ["react", "reactjs", "react.js"],
  "Node.js": ["node", "nodejs", "node.js", "express", "expressjs"],
  MongoDB: ["mongo", "mongodb"],
  "React Native": ["react native", "react-native"],
  Flutter: ["flutter", "dart"],
  WordPress: ["wordpress", "wp", "ووردبريس"],
  "Logo Design": ["logo", "logos", "logo design", "لوغو", "شعار"],
  "Adobe Illustrator": ["illustrator", "adobe illustrator", "ai design"],
  "Adobe Photoshop": ["photoshop", "adobe photoshop", "فوتوشوب"],
  "Adobe Premiere Pro": ["premiere", "premiere pro", "adobe premiere"],
  "After Effects": ["after effects", "aftereffects", "ae"],
  "Video Editing": ["video editing", "montage", "montage video", "مونتاج"],
  Translation: ["translation", "traduction", "ترجمة", "ترجمه"],
  "Content Writing": ["content writing", "redaction", "rédaction", "كتابة المحتوى"],
  "Social Media Marketing": ["social media", "community management", "smm", "réseaux sociaux", "reseaux sociaux"],
  SEO: ["seo", "référencement", "referencement"],
  Plumbing: ["plumbing", "plomberie", "سباكة", "ترصيص"],
  "Electrical Installation": ["electrical", "electricity", "électricité", "electricite", "كهرباء"],
  Tailoring: ["tailoring", "couture", "خياطة"],
  Photography: ["photography", "photo", "photographie", "تصوير"],
  Figma: ["figma"],
  Python: ["python", "بايثون"],
};
const SKILL_INDEX = new Map(Object.entries(SKILL_ALIASES).flatMap(([canon, list]) => [canon, ...list].map((a) => [normalize(a), canon])));

/** The canonical spelling of a skill when it is known ("reactjs" → "React", "ترجمة" → "Translation"), else the trimmed input. */
export const canonicalSkill = (skill) => SKILL_INDEX.get(normalize(skill)) || String(skill).trim();

// ---------- language ----------

const DARIJA_ARABIC = ["بغيت", "نحب", "حاب", "حابه", "حابين", "راني", "راهو", "راهي", "راهم", "واش", "كيفاش", "وقتاش", "شحال", "بزاف", "ديال", "تاع", "نتاع", "تاعي", "تاعنا", "تاعو", "باش", "هاد", "هادا", "هادي", "ماكانش", "كاين", "كاينه", "بصح", "نخدم", "درك", "ضرك", "دروك", "غدوه", "مليح", "نتوما", "يخلص", "نخلص", "برك", "عندي بزاف", "واحد ال"];
const DARIJA_LATIN = ["nheb", "n7eb", "n7ab", "bghit", "rani", "raho", "rahi", "wesh", "wech", "wach", "kifach", "kifech", "wa9tach", "chhal", "ch7al", "bezaf", "bzaf", "ta3", "nta3", "dyal", "bach", "hadi", "hada", "makach", "kayen", "bessah", "bsah", "khdma", "khedma", "nkhdem", "dorka", "drk", "ghodwa", "mlih", "3andi", "3and", "lazem", "brk", "berk", "ykhalas", "nkhalas", "sahbi", "khoya"];
const FR = ["le", "la", "les", "des", "une", "un", "pour", "avec", "est", "je", "nous", "et", "du", "dans", "sur", "mon", "ma", "mes", "qui", "veux", "besoin", "votre", "notre", "pas", "faire"];
const EN = ["the", "and", "for", "with", "is", "i", "we", "my", "of", "to", "a", "in", "need", "want", "our", "your", "that", "be", "will", "should"];
const darijaLatinWord = /^(?=.*[a-z])(?=.*[379])[a-z0-9']+$/; // "n7eb", "3andi", "wa9t"

/** { language: "en" | "fr" | "ar" | "darija", script: "latn" | "arab" } */
/** hint: the interface language, used when the text gives no signal (too short, only names or numbers). */
export const detectLanguage = (text = "", hint = null) => {
  const raw = String(text);
  const arabic = (raw.match(/[؀-ۿ]/g) || []).length;
  const latin = (raw.match(/[A-Za-zÀ-ÿ]/g) || []).length;
  const t = normalize(raw);
  const words = t.split(/[^\p{L}\p{N}']+/u).filter(Boolean);
  const set = new Set(words);
  if (arabic > latin) {
    const darija = DARIJA_ARABIC.filter((w) => (w.includes(" ") ? t.includes(w) : set.has(w))).length;
    return { language: darija >= 1 ? "darija" : "ar", script: "arab" };
  }
  const darija = DARIJA_LATIN.filter((w) => set.has(w)).length + words.filter((w) => darijaLatinWord.test(w) && !/^\d+$/.test(w)).length;
  const fr = words.filter((w) => FR.includes(w)).length;
  const en = words.filter((w) => EN.includes(w)).length;
  if (darija >= 2 && darija >= Math.min(fr, en)) return { language: "darija", script: "latn" };
  if (!fr && !en && !darija && ["fr", "en"].includes(hint)) return { language: hint, script: "latn", guessed: true };
  if (!fr && !en && !darija && !latin && hint === "ar") return { language: "ar", script: "arab", guessed: true };
  return { language: fr > en ? "fr" : "en", script: "latn" };
};

// ---------- facts in the text ----------

// A place name is a whole word: without that, "فيزياء" (physics) contains "اليزي" (Illizi). Attached
// prefixes stay allowed ("بوهران"), and "ال" is optional only where it is the article (not in "إليزي").
const placeMatcher = (alias) => {
  const a = normalize(alias);
  if (!ARABIC.test(a)) return matcher(alias);
  const core = alias.startsWith("ال") ? a.replace(/^ال/, "(?:ال|ل)?") : a;
  return new RegExp(`(^|[^\\u0600-\\u06FF])[وفبلك]?${core}(?![\\u0600-\\u06FF])`, "u");
};

const WILAYA_ALIASES = [
  ...WILAYAS.map((name) => [name, [name]]),
  ...WILAYAS_AR.map((ar, i) => [WILAYAS[i], [ar]]),
  ["Algiers", ["alger", "algiers", "dzayer", "العاصمه", "الجزائر العاصمه"]],
  ["Oran", ["wahran"]],
  ["Constantine", ["qsentina", "ksentina"]],
  ["Béjaïa", ["bgayet", "bougie"]],
  ["Tizi Ouzou", ["tizi"]],
  ["Sidi Bel Abbès", ["sba", "bel abbes"]],
  ["Bordj Bou Arréridj", ["bba", "bordj"]],
].flatMap(([name, list]) => list.map((alias) => ({ name, re: placeMatcher(alias) })));

/** The first wilaya named in the text, as its catalog (Latin) name. "الجزائر" alone is the country, so it doesn't count. */
export const findWilaya = (text) => {
  const t = normalize(text);
  const hit = WILAYA_ALIASES.find((w) => w.re.test(t));
  return hit ? hit.name : null;
};

/** The text without this wilaya, whichever name it was given ("تيزي وزو", "tizi"): the longest name goes first. */
export const withoutWilaya = (text, name) =>
  WILAYA_ALIASES.filter((w) => w.name === name).sort((a, b) => b.re.source.length - a.re.source.length)
    .reduce((t, w) => t.replace(new RegExp(w.re.source, "gu"), " "), normalize(text)).trim();

// starts at the first digit and is bounded, so a long run of digits is read once, not once per digit
const NUMBER = "(?<!\\d)(\\d{1,15}(?:[.,]\\d{1,6})?)";
// "000" alone: "150 000." is an amount, "2000 flyers" is not
const UNIT = "(k|000(?=\\s*(?:$|[.,;:!?)]|max|دج))|da|dzd|dinars?|دج|دينار|مليون|ملاين|million|millions|melyoun|malyoun|mlyoun|milliards?|مليار|ملاير)";

// "120.000 DA", "1,200,000": groups of three digits are thousands, not decimals, except in "1.500 million"
const GROUPED = /(?<![\d.,])\d{1,3}(?:[.,]\d{3})+(?!\d)(?!\s*(?:k|mill?i|milliard|mel?youn|malyoun|مليون|ملاين|مليار|ملاير))/gu;

const AMOUNT = new RegExp(`${NUMBER}\\s*${UNIT}(?![a-z])(\\s*(da|dzd|dinars?|دج|دينار)(?![a-z]))?`, "gu"); // "3 dates" and "5 kg" are not money

/**
 * Amounts in the text, in DZD. In everyday Algerian speech "مليون / melyoun / million" without
 * "DA" means a million *centimes*, i.e. 10,000 DZD; with "DA" or "dinars" it means 1,000,000 DZD.
 * Ambiguous amounts are returned with both readings so the client can be asked.
 */
export const findAmounts = (text) => {
  const t = normalize(text).replace(GROUPED, (m) => m.replace(/[.,]/g, "")).replace(/(\d)[  ](?=\d{3}\b)/g, "$1"); // "150 000" → "150000"
  const out = [];
  for (const m of t.matchAll(AMOUNT)) {
    const n = Number(m[1].replace(",", "."));
    const unit = m[2];
    const explicitDinar = Boolean(m[4]);
    const push = (a) => out.push({ ...a, raw: m[0].trim() });
    if (/^(k)$/.test(unit)) push({ amount: n * 1000 });
    else if (unit === "000") push({ amount: n * 1000 });
    else if (/^(da|dzd|dinars?|دج|دينار)$/.test(unit)) push({ amount: n });
    else if (/^(milliards?|مليار|ملاير)$/.test(unit)) push(explicitDinar ? { amount: n * 1e9 } : { amount: n * 1e7, alternative: n * 1e9, ambiguous: true });
    else push(explicitDinar ? { amount: n * 1e6 } : { amount: n * 1e4, alternative: n * 1e6, ambiguous: true });
  }
  // "budget 150000", "ميزانيه 80000": a bare number after a budget word
  if (!out.length) {
    const bare = t.match(/(budget|prix|price|cout|ميزانيه|السعر|سعر|mizania|mizanya)\D{0,15}(\d{4,})/u);
    if (bare) out.push({ amount: Number(bare[2]) });
  }
  return out.filter((a) => a.amount > 0);
};

const TIME = new RegExp(
  [
    "\\d+\\s*(jours?|days?|semaines?|weeks?|mois|months?|يوم|ايام|اسبوع|اسابيع|شهر|اشهر|شهور|simana|simanat|chhar|chhor|nhar|iyam)",
    "\\b(urgent|asap|au plus vite|des que possible|avant le|before|deadline|delai|d'ici)\\b",
    "(مستعجل|عاجل|في اقرب وقت|قبل|خلال|zerba|dghya)",
    "\\b(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre|january|february|march|april|may|june|july|august|september|october|november|december|ramadan|رمضان|العيد|aid)\\b",
  ].join("|"),
  "u"
);
/** The part of the text that states a deadline or a duration, if any. */
export const findDeadline = (text) => {
  const m = normalize(text).match(TIME);
  return m ? m[0] : null;
};

export const mentions = {
  payment: /(cod|paiement a la livraison|cash on delivery|cib|edahabia|eddahabia|baridimob|baridi mob|chargily|ccp|الدفع عند الاستلام|الدفع|الذهبيه|بريدي موب|خلاص|payment|paiement|khlas)/u,
  languages: /(arabe|francais|anglais|arabic|french|english|bilingue|multilingue|trilingue|العربيه|الفرنسيه|الانجليزيه|لغات|لغتين|langues?|languages?)/u,
  content: /(contenu|textes?|photos?|images?|content|logo existant|محتوى|نصوص|صور|تصاور)/u,
  platform: /(android|ios|iphone|web|navigateur|browser|اندرويد|ايفون|ويب)/u,
  maintenance: /(maintenance|hebergement|hosting|support|mise a jour|updates?|صيانه|استضافه|تحديث)/u,
  size: /(\d+\s*(m2|m²|metres?|meters?|متر|م2|mitro)|surface|superficie|مساحه|f[1-6]\b|pieces?|غرف|بيوت)/u,
};

export const categoryOk = (category, sub) => Boolean(CATEGORIES[category]?.includes(sub));
