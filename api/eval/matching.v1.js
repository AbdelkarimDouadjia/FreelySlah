// Matching evaluation set, version 1 ("seed").
//
// HOW IT WAS MADE — read before quoting any number:
// - Written by hand by the developer (an AI assistant working on this repository), not by independent
//   annotators. The same author wrote the multilingual lexicon used by the bm25c and hybrid systems,
//   so results are biased in their favour. This set checks that the harness works and shows large
//   effects (e.g. cross-lingual retrieval); it is not evidence of real-world quality.
// - Each freelancer has a hidden `specialty` (what they really do); each project has `needs` (the
//   specialties it really requires) and `onSite`. Systems never see these fields.
// - Relevance labels (0–3) are derived from them by `grade()` below, so the rule is explicit:
//     3  specialty needed, and in the project's wilaya when the work is on site
//     2  a strongly related specialty (web developer for an online store)
//     1  a related specialty, or the right specialty in another wilaya for on-site work
//     0  otherwise
// - Profiles and briefs are fictional; names are omitted. Several contain deliberate traps
//   (a translator who "translated e-commerce sites", a photographer for an "online shop").
// Replace or extend with labels from real users and independent annotators before any claim.

export const VERSION = "matching.v1-seed";

const F = (id, specialty, lang, wilaya, title, bio, skills, gig, [ratingSum, ratingCount] = [0, 0], verified = false) => ({
  id,
  specialty,
  lang,
  wilaya,
  title,
  bio,
  skills,
  gigs: [gig],
  ratingSum: ratingSum * ratingCount,
  ratingCount,
  verified,
});
const G = (category, subCategory, title, tags) => ({ category, subCategory, title, tags });
const PT = "Programming & Tech";
const GD = "Graphics & Design";
const DM = "Digital Marketing";
const WT = "Writing & Translation";
const VA = "Video & Animation";
const CC = "Construction & Crafts";

export const freelancers = [
  // web
  F("w1", "web", "fr", "Algiers", "Développeuse full-stack MERN", "Je crée des applications web sur mesure avec React et Node. 5 ans d'expérience, plusieurs plateformes pour des PME algériennes.", ["React", "Node.js", "MongoDB"], G(PT, "Web Development", "Je développe votre plateforme web sur mesure", ["react", "node", "mern"]), [4.8, 12], true),
  F("w2", "web", "en", "Oran", "WordPress developer", "I build fast WordPress sites for restaurants, clinics and schools.", ["WordPress", "PHP", "Elementor"], G(PT, "WordPress", "Professional WordPress website", ["wordpress", "elementor"]), [4.5, 8]),
  F("w3", "web", "ar", "Constantine", "مطور مواقع ويب", "أصمم وأبرمج مواقع الشركات باستخدام Laravel و Vue.", ["Laravel", "Vue.js", "MySQL"], G(PT, "Web Development", "برمجة موقع شركتك", ["laravel", "vue"]), [4.6, 5]),
  F("w4", "web", "darija_latn", "Sétif", "Dev web freelance", "Ndir les sites web l les commerces, rapide w m9ad. Next.js w Tailwind.", ["Next.js", "Tailwind CSS", "React"], G(PT, "Web Development", "Site web l commerce ta3ek", ["nextjs", "tailwind"]), [4.2, 3]),
  F("w5", "web", "en", "Algiers", "Backend engineer (Django)", "APIs, admin dashboards and booking systems in Python and Django.", ["Python", "Django", "PostgreSQL"], G(PT, "Web Development", "Booking system and API development", ["django", "python", "api"]), [4.9, 20], true),
  F("w6", "web", "fr", "Blida", "Intégrateur web junior", "Intégration HTML/CSS de maquettes Figma, responsive.", ["HTML", "CSS", "JavaScript"], G(PT, "Web Development", "Intégration de votre maquette", ["html", "css"])),
  // e-commerce
  F("e1", "ecommerce", "fr", "Oran", "Spécialiste Shopify et WooCommerce", "Boutiques en ligne clés en main : catalogue, paiement à la livraison, suivi des commandes, intégration Chargily.", ["Shopify", "WooCommerce", "E-commerce", "Payment Integration"], G(PT, "Web Development", "Votre boutique en ligne prête à vendre", ["shopify", "woocommerce", "ecommerce"]), [4.7, 15], true),
  F("e2", "ecommerce", "ar", "Algiers", "مطور متاجر إلكترونية", "أنشئ متجرك الإلكتروني مع الدفع عند الاستلام وربط شركات التوصيل.", ["E-commerce", "Laravel", "Payment Integration"], G(PT, "Web Development", "متجر إلكتروني كامل", ["متجر", "ecommerce"]), [4.4, 6]),
  F("e3", "ecommerce", "darija_arab", "Béjaïa", "نصاوب الحوانت أونلاين", "نصاوبلك متجر إلكتروني تبيع فيه سلعتك، الخلاص عند الاستلام والتوصيل لـ 58 ولاية.", ["WooCommerce", "WordPress"], G(PT, "Web Development", "متجر أونلاين لسلعتك", ["woocommerce"]), [4.0, 2]),
  F("e4", "ecommerce", "en", "Sétif", "Full-stack e-commerce developer", "Custom online shops with React, Node and Stripe or Chargily payments, inventory and admin.", ["React", "Node.js", "E-commerce", "Stripe"], G(PT, "Web Development", "Custom online store", ["ecommerce", "react"]), [4.8, 9]),
  // mobile
  F("m1", "mobile", "en", "Algiers", "Flutter developer", "Cross-platform Android and iOS apps: delivery, booking, loyalty.", ["Flutter", "Firebase", "Dart"], G(PT, "Mobile Apps", "Your Android and iOS app in Flutter", ["flutter", "android", "ios"]), [4.9, 14], true),
  F("m2", "mobile", "fr", "Oran", "Développeur Android natif", "Applications Android en Kotlin, publication sur le Play Store.", ["Kotlin", "Android"], G(PT, "Mobile Apps", "Application Android professionnelle", ["kotlin", "android"]), [4.3, 4]),
  F("m3", "mobile", "ar", "Constantine", "مطور تطبيقات الهاتف", "تطوير تطبيقات أندرويد وآيفون بـ React Native لخدمات التوصيل والمطاعم.", ["React Native", "Firebase"], G(PT, "Mobile Apps", "تطبيق جوال لمشروعك", ["react native"]), [4.5, 7]),
  F("m4", "mobile", "darija_latn", "Tizi Ouzou", "Dev mobile", "Ndir les applications android w iphone, livraison, réservation, kolch.", ["Flutter", "Firebase"], G(PT, "Mobile Apps", "Application l business ta3ek", ["flutter"]), [3.9, 3]),
  // UI/UX
  F("u1", "uiux", "en", "Algiers", "Product designer (UI/UX)", "User research, wireframes and Figma prototypes for web and mobile products.", ["Figma", "UI Design", "UX Research"], G(GD, "UI/UX Design", "UI/UX design for your app", ["figma", "ux"]), [4.9, 11]),
  F("u2", "uiux", "fr", "Oran", "Designer UI", "Maquettes Figma modernes pour sites et applications, design system.", ["Figma", "UI Design"], G(GD, "UI/UX Design", "Maquette Figma de votre application", ["figma", "maquette"]), [4.4, 5]),
  F("u3", "uiux", "ar", "Algiers", "مصممة واجهات وتجربة مستخدم", "أصمم واجهات التطبيقات والمواقع بـ Figma مع نماذج تفاعلية.", ["Figma", "Prototyping"], G(GD, "UI/UX Design", "تصميم واجهات تطبيقك", ["figma"]), [4.7, 6]),
  // brand
  F("b1", "brand", "fr", "Algiers", "Designer graphique et identité visuelle", "Logos, chartes graphiques, packaging et supports print pour marques algériennes.", ["Logo Design", "Branding", "Adobe Illustrator"], G(GD, "Logo Design", "Logo et charte graphique", ["logo", "branding"]), [4.8, 25], true),
  F("b2", "brand", "en", "Constantine", "Illustrator and brand designer", "Hand-drawn logos and brand identities, menus and packaging.", ["Illustration", "Logo Design"], G(GD, "Brand Identity", "Brand identity package", ["logo", "brand"]), [4.6, 10]),
  F("b3", "brand", "ar", "Sétif", "مصمم جرافيك", "تصميم شعارات وهويات بصرية ومطويات وبطاقات زيارة.", ["Logo Design", "Photoshop"], G(GD, "Logo Design", "تصميم شعار احترافي", ["شعار", "logo"]), [4.3, 6]),
  F("b4", "brand", "darija_arab", "Oran", "ديزاينر", "نصمملك اللوغو والكارط فيزيت والفلاير تاع الحانوت تاعك.", ["Logo Design"], G(GD, "Print Design", "لوغو وفلاير", ["logo"]), [4.0, 3]),
  // social media and ads
  F("s1", "social", "fr", "Algiers", "Community manager", "Gestion de pages Facebook et Instagram, calendrier éditorial, création de visuels.", ["Social Media Marketing", "Canva"], G(DM, "Social Media Marketing", "Gestion de vos réseaux sociaux", ["facebook", "instagram"]), [4.6, 18]),
  F("s2", "social", "darija_latn", "Oran", "Social media manager", "Ngéri les pages facebook w instagram ta3 les commerces, posts w stories kol nhar.", ["Social Media Marketing"], G(DM, "Social Media Marketing", "Page facebook ta3ek professionnelle", ["facebook"]), [4.1, 4]),
  F("s3", "ads", "en", "Blida", "Meta ads specialist", "Sponsored campaigns on Facebook, Instagram and TikTok with tracking and reporting.", ["Meta Ads", "Paid Ads"], G(DM, "Paid Ads", "Facebook ads campaign", ["ads", "facebook ads"]), [4.7, 13]),
  F("s4", "social", "ar", "Algiers", "مختصة في التسويق الرقمي", "إدارة صفحات التواصل الاجتماعي وإطلاق حملات إعلانية ممولة.", ["Social Media Marketing", "Meta Ads"], G(DM, "Social Media Marketing", "إدارة صفحتك على فيسبوك وانستغرام", ["فيسبوك"]), [4.5, 9]),
  // SEO and writing
  F("o1", "seo", "fr", "Constantine", "Consultant SEO", "Audit, optimisation technique et rédaction pour le référencement sur Google.", ["SEO", "Google Analytics"], G(DM, "SEO", "Audit SEO complet", ["seo"]), [4.5, 7]),
  F("o2", "seo", "en", "Algiers", "SEO and content strategist", "Keyword research and on-page SEO for e-commerce sites.", ["SEO", "Content Strategy"], G(DM, "SEO", "SEO for your online store", ["seo"]), [4.2, 5]),
  F("c1", "writing", "fr", "Algiers", "Rédactrice web", "Articles de blog, fiches produits et textes de sites en français.", ["Content Writing", "Copywriting"], G(WT, "Content Writing", "Rédaction d'articles SEO", ["rédaction", "articles"]), [4.7, 16]),
  F("c2", "writing", "ar", "Blida", "كاتب محتوى", "كتابة مقالات ومحتوى تسويقي باللغة العربية الفصحى.", ["Content Writing"], G(WT, "Content Writing", "مقالات عربية احترافية", ["مقالات"]), [4.4, 8]),
  F("c3", "writing", "en", "Oran", "Copywriter", "Ad copy, landing pages and email sequences that convert.", ["Copywriting"], G(WT, "Copywriting", "Persuasive copy", ["copywriting"]), [4.6, 6]),
  // translation
  F("t1", "translation", "fr", "Algiers", "Traductrice arabe-français-anglais", "Traduction de documents commerciaux, sites web et contrats ; j'ai traduit plusieurs sites e-commerce.", ["Translation", "Proofreading"], G(WT, "Translation", "Traduction AR/FR/EN", ["traduction"]), [4.9, 22], true),
  F("t2", "translation", "ar", "Tlemcen", "مترجم معتمد", "ترجمة رسمية للوثائق من العربية إلى الفرنسية والإنجليزية.", ["Translation"], G(WT, "Translation", "ترجمة الوثائق", ["ترجمة"]), [4.6, 10]),
  F("t3", "translation", "en", "Annaba", "English-Arabic translator", "Subtitles, app localisation and website translation.", ["Translation", "Localization"], G(WT, "Translation", "Translate your app", ["translation"]), [4.3, 4]),
  // video
  F("v1", "video", "fr", "Oran", "Monteur vidéo", "Montage de vidéos YouTube, reels et publicités, étalonnage.", ["Video Editing", "Premiere Pro"], G(VA, "Video Editing", "Montage vidéo pro", ["montage"]), [4.7, 12]),
  F("v2", "video", "darija_arab", "Algiers", "مونتير", "نديرلك المونتاج تاع الفيديوهات والريلز تاع تيك توك وانستغرام.", ["Video Editing"], G(VA, "Video Editing", "مونتاج ريلز", ["مونتاج"]), [4.2, 5]),
  F("v3", "animation", "en", "Constantine", "Motion designer", "2D animation and motion graphics for ads and explainers.", ["Motion Graphics", "After Effects"], G(VA, "Motion Graphics", "Animated explainer video", ["motion"]), [4.8, 9]),
  // photo
  F("p1", "photo", "fr", "Algiers", "Photographe produits et événements", "Shooting produits pour e-commerce, mariages et événements à Alger.", ["Photography", "Lightroom"], G("Lifestyle", "Photography", "Shooting photo produits", ["photo"]), [4.8, 14]),
  F("p2", "photo", "ar", "Oran", "مصور فوتوغرافي", "تصوير الأعراس والمنتجات والمناسبات في وهران.", ["Photography"], G("Lifestyle", "Photography", "تصوير منتجاتك", ["تصوير"]), [4.5, 6]),
  // business
  F("a1", "accounting", "fr", "Algiers", "Comptable agréé", "Tenue de comptabilité, déclarations G50, bilans annuels pour TPE et commerçants.", ["Accounting", "Tax Declarations"], G("Business", "Accounting", "Comptabilité de votre entreprise", ["comptabilité"]), [4.7, 11]),
  F("a2", "accounting", "ar", "Sétif", "محاسب", "مسك الحسابات والتصريحات الجبائية الشهرية والحصيلة السنوية.", ["Accounting"], G("Business", "Accounting", "مسك المحاسبة", ["محاسبة"]), [4.4, 5]),
  F("bp1", "businessplan", "fr", "Blida", "Consultant création d'entreprise", "Business plans et dossiers ANADE/CNAC, études de marché et prévisions financières.", ["Business Plans", "Market Research"], G("Business", "Business Plans", "Dossier ANADE complet", ["business plan", "anade"]), [4.6, 9]),
  F("bp2", "businessplan", "darija_arab", "Tizi Ouzou", "نديرلك دراسة الجدوى", "دراسة تقنية اقتصادية لملفات لونساج والقرض البنكي.", ["Business Plans"], G("Business", "Business Plans", "دراسة جدوى", ["دراسة"]), [4.1, 3]),
  // tutoring
  F("tu1", "tutoring_math", "fr", "Algiers", "Professeur de mathématiques", "Cours particuliers de maths pour BEM et BAC, en ligne ou à domicile.", ["Mathematics", "Exam Preparation"], G("Education & Tutoring", "Mathematics", "Cours de maths BAC", ["maths", "bac"]), [4.9, 30]),
  F("tu2", "tutoring_english", "ar", "Oran", "أستاذة لغة إنجليزية", "دروس خصوصية في الإنجليزية لتلاميذ المتوسط والثانوي.", ["English", "Tutoring"], G("Education & Tutoring", "Languages", "دروس إنجليزية", ["دروس"]), [4.6, 8]),
  // trades
  F("pl1", "plumbing", "fr", "Algiers", "Plombier sanitaire", "Recherche de fuites, chauffe-eau, installation sanitaire. Intervention rapide sur Alger.", ["Plumbing"], G(CC, "Plumbing", "Dépannage plomberie", ["plomberie"]), [4.8, 19]),
  F("pl2", "plumbing", "darija_arab", "Oran", "بلومبي", "نصلح الفويت تاع الما والشوفو، ونركب السانيتار. نخدم في وهران وما جاورها.", ["Plumbing"], G(CC, "Plumbing", "تصليح الترصيص", ["plombier"]), [4.5, 7]),
  F("pl3", "plumbing", "ar", "Blida", "سباك", "أعمال الترصيص الصحي وتركيب السخانات.", ["Plumbing"], G(CC, "Plumbing", "ترصيص صحي", ["سباكة"]), [4.2, 4]),
  F("el1", "electrical", "fr", "Algiers", "Électricien bâtiment", "Installation électrique, mise aux normes, tableaux.", ["Electrical Installation"], G(CC, "Electrical", "Installation électrique", ["électricité"]), [4.7, 10]),
  F("el2", "electrical", "darija_latn", "Constantine", "Triciti", "Ndir triciti ta3 les maisons w les locaux, Qsentina.", ["Electrical Installation"], G(CC, "Electrical", "Triciti ta3 dar", ["triciti"]), [4.0, 3]),
  F("el3", "electrical", "ar", "Oran", "كهربائي معتمد", "تركيب وصيانة الشبكات الكهربائية للمنازل والمحلات في وهران.", ["Electrical Installation"], G(CC, "Electrical", "تركيب الكهرباء", ["كهرباء"]), [4.6, 8]),
  F("h1", "hvac", "fr", "Oran", "Frigoriste", "Installation et entretien de climatiseurs, chambres froides.", ["Air Conditioning", "Refrigeration"], G(CC, "Electrical", "Installation de climatiseur", ["clim"]), [4.5, 6]),
  F("h2", "hvac", "darija_arab", "Algiers", "تاع الكليماتيزور", "نركب ونصلح الكليماتيزور في العاصمة.", ["Air Conditioning"], G(CC, "Electrical", "تركيب الكليماتيزور", ["كليماتيزور"]), [4.3, 5]),
  F("pa1", "painting", "fr", "Blida", "Peintre en bâtiment", "Peinture intérieure et extérieure, enduit, décoration.", ["House Painting"], G(CC, "Building", "Peinture d'appartement", ["peinture"]), [4.6, 9]),
  F("pa2", "painting", "darija_latn", "Algiers", "Sbagha", "Nesbegh les apparts w les villas f dzayer, khedma n9iya.", ["House Painting"], G(CC, "Building", "Sbagha ta3 dar", ["sbagha"]), [4.4, 6]),
  F("ti1", "tiling", "fr", "Oran", "Carreleur", "Pose de carrelage, faïence, dalle de sol.", ["Tiling"], G(CC, "Building", "Pose de carrelage", ["carrelage"]), [4.7, 8]),
  F("ti2", "tiling", "ar", "Algiers", "مبلط", "تبليط الأرضيات وتركيب الزليج والفايونس.", ["Tiling"], G(CC, "Building", "تبليط وزليج", ["تبليط"]), [4.5, 5]),
  F("bu1", "building", "fr", "Sétif", "Maçon, entreprise de construction", "Gros œuvre, rénovation complète, extension de maisons.", ["Building", "Masonry"], G(CC, "Building", "Travaux de maçonnerie", ["maçonnerie"]), [4.6, 12]),
  F("bu2", "building", "ar", "Algiers", "مقاول بناء", "بناء وترميم المنازل والأشغال الكبرى.", ["Building"], G(CC, "Building", "بناء وترميم", ["بناء"]), [4.4, 7]),
  F("ta1", "tailoring", "fr", "Tlemcen", "Couturière caftan et karakou", "Confection sur mesure de caftans, karakous et robes de soirée.", ["Tailoring", "Sewing"], G(CC, "Tailoring", "Caftan sur mesure", ["couture", "caftan"]), [4.9, 16]),
  F("ta2", "tailoring", "darija_arab", "Tizi Ouzou", "خياطة", "نخيط الجبة القبائلية والقندورة على المقاس.", ["Tailoring"], G(CC, "Tailoring", "خياطة على المقاس", ["خياطة"]), [4.6, 7]),
  F("ca1", "carpentry", "ar", "Constantine", "نجار", "صناعة الأثاث والخزائن والمطابخ حسب الطلب.", ["Carpentry"], G(CC, "Carpentry", "أثاث على المقاس", ["نجارة"]), [4.5, 6]),
];

const P = (id, split, lang, title, description, skills, category, subCategory, location, needs, onSite = false) => ({
  id,
  split,
  lang,
  title,
  description,
  skills,
  category,
  subCategory,
  location,
  needs,
  onSite,
});

export const projects = [
  // ---- dev ----
  P("P1", "dev", "en", "Online store for my cosmetics brand", "We sell natural cosmetics and need an online shop with cash on delivery and a product catalogue.", ["E-commerce"], PT, "Web Development", "Algiers", ["ecommerce"]),
  P("P2", "dev", "fr", "Application de livraison pour restaurant", "Nous voulons une application Android et iPhone pour commander des repas, avec suivi du livreur.", ["Flutter"], PT, "Mobile Apps", "Oran", ["mobile"]),
  P("P3", "dev", "ar", "شعار وهوية بصرية لمخبزة", "نحتاج إلى شعار جديد وهوية بصرية كاملة لمخبزتنا مع تصميم الأكياس والعلب.", ["شعار"], GD, "Logo Design", "", ["brand"]),
  P("P4", "dev", "darija_arab", "نحوس على بلومبي", "عندي فويت تاع الما في الكوزينة ولازم واحد يجي يصلحها في وهران", [], CC, "Plumbing", "Oran", ["plumbing"], true),
  P("P5", "dev", "darija_latn", "Page facebook l magasin", "N7eb wa7ed ygéri la page facebook w instagram ta3 le magasin ta3i, posts w sponsor.", [], DM, "Social Media Marketing", "", ["social", "ads"]),
  P("P6", "dev", "fr", "Traduction de mon site en arabe et anglais", "Mon site vitrine est en français, je veux le traduire en arabe et en anglais.", ["Traduction"], WT, "Translation", "", ["translation"]),
  P("P7", "dev", "en", "Accounting for a small shop", "I need someone to keep my shop's books and file the monthly G50 tax declarations.", ["Accounting"], "Business", "Accounting", "", ["accounting"]),
  P("P8", "dev", "ar", "دهان شقة في البليدة", "أريد دهان شقة من ثلاث غرف في البليدة مع إصلاح الجدران.", [], CC, "Building", "Blida", ["painting"], true),
  P("P9", "dev", "fr", "Maquette Figma pour une application de réservation", "Je cherche un designer pour concevoir les écrans de notre application de réservation de terrains de foot.", ["Figma"], GD, "UI/UX Design", "", ["uiux"]),
  P("P10", "dev", "darija_arab", "مونتاج فيديوهات تيك توك", "حاب واحد يديرلي المونتاج تاع فيديوهات تيك توك والريلز للحانوت تاعي كل سمانة", [], VA, "Video Editing", "", ["video"]),
  P("P11", "dev", "en", "Business plan for ANADE funding", "I want to open a small bakery and need a business plan and a full ANADE file.", ["Business Plans"], "Business", "Business Plans", "", ["businessplan"]),
  P("P12", "dev", "fr", "Climatisation pour mon local à Alger", "Installation de trois climatiseurs dans un local commercial à Alger.", [], CC, "Electrical", "Algiers", ["hvac"], true),
  // ---- test (never used to choose weights) ----
  P("T1", "test", "ar", "متجر إلكتروني لبيع الملابس", "أريد متجراً إلكترونياً لبيع الملابس النسائية مع الدفع عند الاستلام والتوصيل إلى كل الولايات.", [], PT, "Web Development", "", ["ecommerce"]),
  P("T2", "test", "darija_latn", "Site web l clinique", "N7eb site web l la clinique ta3i, fih les services w prise de rendez-vous.", [], PT, "Web Development", "", ["web"]),
  P("T3", "test", "fr", "Électricien pour rénovation à Constantine", "Refaire toute l'installation électrique d'une maison F4 à Constantine.", [], CC, "Electrical", "Constantine", ["electrical"], true),
  P("T4", "test", "en", "Logo for my coffee shop", "Looking for a logo and a simple menu design for a new coffee shop in Oran.", ["Logo Design"], GD, "Logo Design", "Oran", ["brand"]),
  P("T5", "test", "darija_arab", "نحوس على خياطة", "حابة واحدة تخيطلي قفطان للعرس، عندي القماش", [], CC, "Tailoring", "", ["tailoring"]),
  P("T6", "test", "ar", "دروس خصوصية في الرياضيات", "أبحث عن أستاذ رياضيات لابني المقبل على امتحان البكالوريا.", [], "Education & Tutoring", "Mathematics", "", ["tutoring_math"]),
  P("T7", "test", "fr", "Campagne sponsorisée Instagram", "Lancer une campagne publicitaire sponsorisée sur Instagram et Facebook pour une nouvelle marque de chaussures.", ["Publicité"], DM, "Paid Ads", "", ["ads"]),
  P("T8", "test", "en", "Android app for a gym", "Members should book classes and pay subscriptions from an Android app.", ["Android"], PT, "Mobile Apps", "", ["mobile"]),
  P("T9", "test", "darija_latn", "Carreleur f Wahran", "N7taj carreleur ybeddel le carrelage ta3 la cuisine w la salle de bain, f Wahran.", [], CC, "Building", "Oran", ["tiling"], true),
  P("T10", "test", "ar", "كتابة مقالات لمدونة", "نحتاج كاتباً لكتابة عشرين مقالاً بالعربية لمدونة عن الطبخ الجزائري.", [], WT, "Content Writing", "", ["writing"]),
  P("T11", "test", "fr", "Photos de mes produits", "Shooting photo de 40 produits artisanaux pour ma boutique en ligne, à Alger.", ["Photographie"], "Lifestyle", "Photography", "Algiers", ["photo"], true),
  P("T12", "test", "en", "Getting my online store found on Google", "My online store gets no visitors; I need SEO work so it ranks on Google.", ["SEO"], DM, "SEO", "", ["seo"]),
];

// Related specialties: 2 = strongly related, 1 = related.
const RELATED = {
  web: { ecommerce: 2, mobile: 1 },
  ecommerce: { web: 2 },
  mobile: { web: 1 },
  uiux: { brand: 1 },
  brand: { uiux: 1 },
  social: { ads: 1 },
  ads: { social: 1 },
  seo: { writing: 1 },
  writing: { seo: 1, translation: 1 },
  translation: { writing: 1 },
  video: { animation: 1 },
  animation: { video: 1 },
  painting: { building: 1, tiling: 1 },
  tiling: { building: 1, painting: 1 },
  building: { painting: 1, tiling: 1 },
  electrical: { hvac: 1 },
  hvac: { electrical: 1 },
  tutoring_math: { tutoring_english: 1 },
  accounting: { businessplan: 1 },
  businessplan: { accounting: 1 },
};

/** Relevance (0–3) of a freelancer for a project, from the hidden annotations only. */
export const grade = (project, freelancer) => {
  let g = 0;
  for (const need of project.needs) {
    const base = need === freelancer.specialty ? 3 : RELATED[need]?.[freelancer.specialty] || 0;
    g = Math.max(g, base);
  }
  if (project.onSite && g > 0 && freelancer.wilaya !== project.location) g = g === 3 ? 1 : 0;
  return g;
};
