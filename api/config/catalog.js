// Categories and locations. Categories, their translations and search words live in taxonomy.js.
// The web app has a generated copy (npm run catalog:sync); also served at GET /api/meta/catalog.

import { PRODUCT_TAXONOMY, TAXONOMY } from "./taxonomy.js";

/** { category: [trade, …] } */
export const CATEGORIES = Object.fromEntries(TAXONOMY.map((c) => [c.name, c.subs.map(([name]) => name)]));

/** "Welding & Ironwork" → "welding-ironwork": the address of the category or trade page. */
export const slugify = (name) =>
  name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Local professions: the work usually happens at the client's place (or the client comes to a
// workshop), so services in these categories default to on-site with a travel radius.
export const ON_SITE_CATEGORIES = TAXONOMY.filter((c) => c.onSite).map((c) => c.name);

// Trades where clients should look for a licence, approval or certificate (safety-critical
// installations, structural work). The platform records and verifies documents the
// professional declares; it does not decide what the law requires; see docs/LOCAL_PROFESSIONS.md.
export const CREDENTIAL_ADVISED = [
  "Electrical", "Gas & Heating", "Building", "Air Conditioning", "Solar Panels", "Architecture & Plans",
  "Home Nursing", "Physiotherapy", "Veterinary Care", "Legal Consulting",
];

export const PRODUCT_CATEGORIES = PRODUCT_TAXONOMY.map(([name]) => name);

// Official numbering, 1 to 69. Law 26-06 of 4 April 2026 added 59 to 69.
export const WILAYAS = [
  "Adrar", "Chlef", "Laghouat", "Oum El Bouaghi", "Batna", "Béjaïa", "Biskra", "Béchar", "Blida", "Bouira",
  "Tamanrasset", "Tébessa", "Tlemcen", "Tiaret", "Tizi Ouzou", "Algiers", "Djelfa", "Jijel", "Sétif", "Saïda",
  "Skikda", "Sidi Bel Abbès", "Annaba", "Guelma", "Constantine", "Médéa", "Mostaganem", "M'Sila", "Mascara", "Ouargla",
  "Oran", "El Bayadh", "Illizi", "Bordj Bou Arréridj", "Boumerdès", "El Tarf", "Tindouf", "Tissemsilt", "El Oued", "Khenchela",
  "Souk Ahras", "Tipaza", "Mila", "Aïn Defla", "Naâma", "Aïn Témouchent", "Ghardaïa", "Relizane", "Timimoun", "Bordj Badji Mokhtar",
  "Ouled Djellal", "Béni Abbès", "In Salah", "In Guezzam", "Touggourt", "Djanet", "El M'Ghair", "El Meniaa", "Aflou", "Barika",
  "El Kantara", "Bir El Ater", "El Aricha", "Ksar Chellala", "Aïn Oussera", "Messaad", "Ksar El Boukhari", "Bou Saâda", "El Abiodh Sidi Cheikh",
];

// Arabic names, in the same order as WILAYAS (official numbering).
export const WILAYAS_AR = [
  "أدرار", "الشلف", "الأغواط", "أم البواقي", "باتنة", "بجاية", "بسكرة", "بشار", "البليدة", "البويرة",
  "تمنراست", "تبسة", "تلمسان", "تيارت", "تيزي وزو", "الجزائر العاصمة", "الجلفة", "جيجل", "سطيف", "سعيدة",
  "سكيكدة", "سيدي بلعباس", "عنابة", "قالمة", "قسنطينة", "المدية", "مستغانم", "المسيلة", "معسكر", "ورقلة",
  "وهران", "البيض", "إليزي", "برج بوعريريج", "بومرداس", "الطارف", "تندوف", "تيسمسيلت", "الوادي", "خنشلة",
  "سوق أهراس", "تيبازة", "ميلة", "عين الدفلى", "النعامة", "عين تموشنت", "غرداية", "غليزان", "تيميمون", "برج باجي مختار",
  "أولاد جلال", "بني عباس", "عين صالح", "عين قزام", "تقرت", "جانت", "المغير", "المنيعة", "أفلو", "بريكة",
  "القنطرة", "بئر العاتر", "العريشة", "قصر الشلالة", "عين وسارة", "مسعد", "قصر البخاري", "بوسعادة", "الأبيض سيدي الشيخ",
];
