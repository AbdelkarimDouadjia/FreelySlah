// Copy of api/config/catalog.js — keep both in sync.

export const CATEGORIES = {
  "Programming & Tech": ["Web Development", "Mobile Apps", "Software Development", "WordPress", "Data & AI", "DevOps & Cloud", "Cybersecurity"],
  "Graphics & Design": ["Logo Design", "UI/UX Design", "Web Design", "Illustration", "Brand Identity", "Print Design", "3D Design"],
  "Digital Marketing": ["SEO", "Social Media Marketing", "Content Marketing", "Email Marketing", "Paid Ads"],
  "Writing & Translation": ["Content Writing", "Copywriting", "Technical Writing", "Translation", "Proofreading"],
  "Video & Animation": ["Video Editing", "Motion Graphics", "Animation", "Whiteboard Videos"],
  "Music & Audio": ["Voice Over", "Mixing & Mastering", "Music Production", "Podcast Editing"],
  Business: ["Virtual Assistant", "Market Research", "Business Plans", "Accounting", "Legal Consulting"],
  "Education & Tutoring": ["Languages", "Mathematics", "Programming Lessons", "Exam Preparation"],
  Lifestyle: ["Fitness", "Cooking", "Photography", "Gaming"],
  "Construction & Crafts": [
    "Building", "Plumbing", "Electrical", "Carpentry", "Tailoring", "Painting", "Tiling",
    "Welding & Ironwork", "Aluminium & Glazing", "Air Conditioning", "Gas & Heating",
  ],
  "Home & Local Services": ["Cleaning", "Moving", "Appliance Repair", "Car Mechanics", "Hairdressing & Beauty", "Events & Catering", "Gardening"],
};

// Local professions: the work usually happens at the client's place (or the client comes to a
// workshop), so services in these categories default to on-site with a travel radius.
export const ON_SITE_CATEGORIES = ["Construction & Crafts", "Home & Local Services"];

// Trades where clients should look for a licence, approval or certificate (safety-critical
// installations, structural work). The platform records and verifies documents the
// professional declares; it does not decide what the law requires; see docs/LOCAL_PROFESSIONS.md.
export const CREDENTIAL_ADVISED = ["Electrical", "Gas & Heating", "Building", "Air Conditioning"];

export const PRODUCT_CATEGORIES = [
  "Electronics",
  "Fashion & Clothing",
  "Bags & Accessories",
  "Home & Furniture",
  "Handmade & Crafts",
  "Beauty & Health",
  "Books & Stationery",
  "Food & Groceries",
  "Sports & Outdoors",
  "Digital Products",
  "Kids & Toys",
  "Other",
];

export const WILAYAS = [
  "Adrar", "Chlef", "Laghouat", "Oum El Bouaghi", "Batna", "Béjaïa", "Biskra", "Béchar", "Blida", "Bouira",
  "Tamanrasset", "Tébessa", "Tlemcen", "Tiaret", "Tizi Ouzou", "Algiers", "Djelfa", "Jijel", "Sétif", "Saïda",
  "Skikda", "Sidi Bel Abbès", "Annaba", "Guelma", "Constantine", "Médéa", "Mostaganem", "M'Sila", "Mascara", "Ouargla",
  "Oran", "El Bayadh", "Illizi", "Bordj Bou Arréridj", "Boumerdès", "El Tarf", "Tindouf", "Tissemsilt", "El Oued", "Khenchela",
  "Souk Ahras", "Tipaza", "Mila", "Aïn Defla", "Naâma", "Aïn Témouchent", "Ghardaïa", "Relizane", "Timimoun", "Bordj Badji Mokhtar",
  "Ouled Djellal", "Béni Abbès", "In Salah", "In Guezzam", "Touggourt", "Djanet", "El M'Ghair", "El Meniaa",
];
