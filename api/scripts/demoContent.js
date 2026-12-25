/**
 * Demo content shared by seed.js (new database) and updateDemo.js (a demo that is already online).
 * Names are fictional and portraits are stock pictures. No reviews are written here: a review only
 * exists after an order, even in the demo.
 */
const P = "/images/product/";

/** The two shops of the first seed. Each text describes what its photo shows. */
export const SHOP_PRODUCTS = [
  { shop: "ahmed", img: `${P}bag1.jpg`, title: "Taupe leather shoulder bag", desc: "Soft leather bag with a short shoulder strap and a zip. Holds a wallet, a phone and a small bottle.", category: "Bags & Accessories", price: 6500 },
  { shop: "ahmed", img: `${P}bag2.jpg`, title: "Classic black backpack", desc: "Water-resistant backpack with a padded 15-inch laptop sleeve and a zipped front pocket.", category: "Bags & Accessories", price: 4800 },
  { shop: "ahmed", img: `${P}bag3.jpg`, title: "Light green tote bag", desc: "Light bag with long handles, for the gym, the beach or the market.", category: "Bags & Accessories", price: 3900 },
  { shop: "ahmed", img: `${P}bag4.jpg`, title: "Burgundy satchel backpack", desc: "Structured backpack in burgundy with two front buckles. Fits an A4 folder and a 13-inch laptop.", category: "Bags & Accessories", price: 7200 },
  { shop: "ahmed", img: `${P}bag5.jpg`, title: "Cream backpack with brown straps", desc: "Slim cream backpack with brown trim, a top handle and a laptop pocket.", category: "Bags & Accessories", price: 5400 },
  { shop: "yasmine", img: `${P}tshirt1.jpg`, title: "Brown roll-neck jumper", desc: "Warm knitted jumper with a high collar, for winter in the mountains. Sizes S to XXL.", category: "Fashion & Clothing", price: 3800 },
  { shop: "yasmine", img: `${P}tshirt2.jpg`, title: "Washed grey t-shirt", desc: "Heavy cotton t-shirt with a loose cut and a washed finish. Sizes S to XXL.", category: "Fashion & Clothing", price: 2200 },
  { shop: "yasmine", img: `${P}pant1.jpg`, title: "Wide brown trousers", desc: "High-waisted trousers with a wide, straight leg and a front pleat. Sizes 36 to 46.", category: "Fashion & Clothing", price: 3500 },
  { shop: "yasmine", img: `${P}hat1.jpg`, title: "Black ribbed beanie", desc: "Soft ribbed beanie with a folded edge. One size.", category: "Fashion & Clothing", price: 1200 },
  { shop: "yasmine", img: `${P}elc1.jpg`, title: "Wireless earbuds", desc: "Bluetooth earbuds with a charging case: 6 hours of music, 24 with the case.", category: "Electronics", price: 4500 },
];

/** People added to a demo that is already online. */
export const MORE_PEOPLE = [
  {
    key: "mehdi", fname: "Mehdi", lname: "Larbi", city: "Béjaïa", img: "/images/service15.png", occupation: "Carpenter and joiner", rate: [1500, 3000],
    skills: ["Carpentry", "Furniture", "Kitchens"],
    bio: "Carpenter in Béjaïa. Fitted kitchens, wardrobes, doors and repairs in solid wood or MDF. I measure on site and send a drawing before I cut anything.",
    gigs: [{
      title: "I will build a made-to-measure wardrobe or kitchen", category: "Construction & Crafts", sub: "Carpentry", img: "/scenes/carpenter.webp",
      desc: "I measure your room, send you a drawing and a written quote, then build in my workshop and fit it at your home.",
      tiers: [["Visit and drawing", 3000, 2], ["Wardrobe", 65000, 15], ["Fitted kitchen", 180000, 30]], tags: ["menuisier", "cuisine", "placard", "نجار"], mode: "both", radius: 80, quote: true,
    }],
  },
  {
    key: "ines", fname: "Ines", lname: "Rahmani", city: "Sétif", img: "/images/service2.png", occupation: "UI/UX designer", rate: [1800, 3500],
    skills: ["Figma", "UI/UX Design", "Web Design"],
    bio: "I design apps and websites that people understand at first sight, in Arabic, French and English, including right-to-left screens.",
    gigs: [{
      title: "I will design the screens of your mobile app in Figma", category: "Graphics & Design", sub: "UI/UX Design", img: "/images/product/10.jpg",
      desc: "User flow, wireframes, then finished screens in Figma with components your developer can use directly.",
      tiers: [["5 screens", 18000, 5], ["12 screens", 38000, 10], ["Full app", 80000, 20]], tags: ["figma", "app design", "ui", "تصميم"],
    }],
  },
  {
    key: "yacine", fname: "Yacine", lname: "Cherif", city: "Tipaza", img: "/images/service11.png", occupation: "Photographer and video maker", rate: [2000, 4000],
    skills: ["Photography", "Video Editing", "Lighting"],
    bio: "Product, restaurant and event photography between Tipaza and Algiers. I bring the lights; you get retouched files within a week.",
    gigs: [{
      title: "I will film and photograph your shop, restaurant or event", category: "Lifestyle", sub: "Photography", img: "/scenes/crew.webp",
      desc: "Half a day or a full day on site with camera and lights. You receive retouched photos and short vertical videos ready for social media.",
      tiers: [["Two hours", 9000, 5], ["Half day", 18000, 6], ["Full day with video", 35000, 8]], tags: ["photographe", "shooting", "video", "مصور"], mode: "onsite", radius: 100,
    }],
  },
  {
    key: "samia", fname: "Samia", lname: "Bouaziz", city: "Annaba", img: "/images/service14.png", occupation: "Accountant for small businesses", rate: [2000, 3500],
    skills: ["Accounting", "Business Plans", "Excel"],
    bio: "Fifteen years in company accounts. I help shops, craftspeople and young companies keep clean books and prepare a file a bank can read.",
    gigs: [{
      title: "I will prepare the business plan for your loan request", category: "Business", sub: "Business Plans", img: "/scenes/review.webp",
      desc: "One interview, then a clear plan: market, costs, three-year forecast and funding table, in French or Arabic, with the Excel file.",
      tiers: [["Forecast table", 12000, 4], ["Business plan", 28000, 8], ["Plan and bank meeting preparation", 40000, 12]], tags: ["comptable", "business plan", "etude", "محاسبة"],
    }],
  },
  {
    key: "nassim", fname: "Nassim", lname: "Ouali", city: "Boumerdès", img: "/images/service6.png", occupation: "Gardener", rate: [1000, 2000],
    skills: ["Gardening", "Planting", "Irrigation"],
    bio: "Gardens, terraces and shared courtyards around Boumerdès: planting, pruning, drip irrigation and monthly care.",
    gigs: [{
      title: "I will plant and look after your garden or terrace", category: "Home & Local Services", sub: "Gardening", img: "/scenes/seller-gardener.webp",
      desc: "A first visit to see the soil and the light, a planting plan, then the work. Plants are chosen for our climate and your water bill.",
      tiers: [["Visit and advice", 2000, 1], ["One day of work", 7000, 2], ["Terrace planted", 25000, 5]], tags: ["jardinier", "jardin", "terrasse", "بستاني"], mode: "onsite", radius: 50, quote: true,
    }],
  },
  {
    key: "bilal", fname: "Bilal", lname: "Ferhat", city: "Tlemcen", img: "/images/banner6.png", occupation: "Caterer", rate: [1500, 3000],
    skills: ["Catering", "Traditional Cooking", "Events"],
    bio: "Family caterer in Tlemcen. Engagements, business lunches and evening receptions, from 20 to 150 guests, with service on request.",
    gigs: [{
      title: "I will cater your family event or business lunch", category: "Home & Local Services", sub: "Events & Catering", img: "/scenes/chef.webp",
      desc: "We agree on the menu and the number of guests, I shop the day before and cook on the day. Allergies and children's meals are planned with you.",
      tiers: [["20 guests", 30000, 3], ["50 guests", 70000, 5], ["100 guests", 130000, 7]], tags: ["traiteur", "fete", "repas", "طباخ"], mode: "onsite", radius: 80,
    }],
  },
  {
    key: "lydia", fname: "Lydia", lname: "Amrane", city: "Algiers", img: "/images/banner5.png", occupation: "Cleaning professional", rate: [800, 1500],
    skills: ["Cleaning", "Upholstery", "Offices"],
    bio: "Homes, offices and sofas in Algiers. I bring the machines and the products, and I leave a list of what was done.",
    gigs: [{
      title: "I will deep-clean your sofa, carpets or whole home", category: "Home & Local Services", sub: "Cleaning", img: "/scenes/seller-cleaning.webp",
      desc: "Injection and extraction cleaning for sofas, mattresses and carpets, or a full clean after works or before moving in.",
      tiers: [["One sofa", 4500, 1], ["Apartment F3", 9000, 1], ["After works", 18000, 2]], tags: ["nettoyage", "menage", "canape", "تنظيف"], mode: "onsite", radius: 30,
    }],
  },
];

/** More products for the existing shops. */
export const MORE_PRODUCTS = [
  { shop: "ahmed", img: `${P}bag6.jpg`, title: "Blue laptop briefcase", desc: "Padded briefcase for a 15-inch laptop, with a shoulder strap and a pocket for the charger.", category: "Bags & Accessories", price: 4200 },
  { shop: "yasmine", img: `${P}tshirt3.jpg`, title: "Light blue blouse", desc: "Cotton blouse with a small collar and gathered sleeves. Sizes 36 to 46.", category: "Fashion & Clothing", price: 3200 },
  { shop: "yasmine", img: `${P}tshirt4.jpg`, title: "Striped cotton shirt", desc: "Loose shirt with fine stripes, easy to iron. Sizes 36 to 46.", category: "Fashion & Clothing", price: 3400 },
  { shop: "yasmine", img: `${P}pant2.jpg`, title: "Khaki cargo trousers", desc: "Straight trousers with side pockets, in strong cotton. Sizes 36 to 46.", category: "Fashion & Clothing", price: 3900 },
  { shop: "yasmine", img: `${P}hat2.jpg`, title: "Black sailor cap", desc: "Wool cap with a short peak and a buckle. One size, adjustable.", category: "Fashion & Clothing", price: 1900 },
  { shop: "yasmine", img: `${P}access2.jpg`, title: "Round glasses frame", desc: "Light metal frame with a rose finish. Your optician can fit your lenses.", category: "Bags & Accessories", price: 2400 },
];

export const MORE_PROJECTS = [
  { title: "Renovate the kitchen of an apartment in Bab Ezzouar", desc: "Kitchen of 9 m²: remove the old tiles, redo the plumbing under the sink, tile the floor and one wall, and fit new cupboards. Photos and measurements will be shared. We want a written quote after a visit.", category: "Construction & Crafts", sub: "Building", skills: ["Tiling", "Plumbing", "Carpentry"], fixedPrice: 220000, level: "Intermediate level", duration: "Less than 1 month", place: "Algiers", age: 1 },
  { title: "Product photos for an olive oil brand", desc: "We bottle olive oil in Tizi Ouzou and need 15 photos for our website and labels: the three bottle sizes on a white background and a few in the olive grove.", category: "Lifestyle", sub: "Photography", skills: ["Photography", "Retouching"], fixedPrice: 28000, level: "Intermediate level", duration: "Less than 1 month", place: "Tizi Ouzou", age: 2 },
  { title: "Monthly accounts for a small restaurant", desc: "Restaurant with six employees in Annaba. We need someone to sort invoices, follow cash and prepare the monthly summary for our accountant. Around ten hours a month.", category: "Business", sub: "Accounting", skills: ["Accounting", "Excel"], fixedPrice: 15000, level: "Entry level", duration: "3 to 6 months", place: "Annaba", age: 3 },
  // A team where one role asks only for what an AI agent covers: the Team builder shows both ways of filling it
  {
    title: "Sales report and web page for three clothing shops",
    desc: "We run three clothing shops in Algiers, Blida and Oran, and each one keeps its sales in its own Excel file. We need the three lists put into one table, a report with the totals by shop and by month, and a simple web page where the partners can read it.",
    category: "Programming & Tech", sub: "Web Development", skills: ["Excel", "Data analysis", "React"], fixedPrice: 95000, level: "Intermediate level", duration: "Less than 1 month", place: "Algiers", age: 1,
    roles: [
      { title: "Put the sales lists together", skills: ["Excel"], budget: 20000 },
      { title: "Sales report", skills: ["Data analysis", "Reporting"], budget: 20000, after: [0] },
      { title: "Web page for the partners", skills: ["React"], budget: 50000, after: [1] },
    ],
    proposals: [
      { who: "samia", role: 0, price: 18000, days: 4, hours: 15, letter: "I sort sales and invoice files for small businesses every month. I will give you one clean table, with the shop and the month on each line." },
      { who: "samia", role: 1, price: 19000, days: 5, hours: 10, letter: "Once the table is ready I can write the report: totals by shop and by month, with a short summary for the partners." },
      { who: "amina", role: 2, price: 48000, days: 9, hours: 20, letter: "I can build the page in React with a sign-in for the partners, and show the totals from your report." },
    ],
  },
];

export const NEWS = [
  { title: "Welcome to FreelySlah", image: "/scenes/team.webp", content: "<p>FreelySlah brings freelancers, craftspeople, shops and AI agents together in one place, for projects in Algeria. This is the demonstration version: the profiles are examples and the payments are simulated, so you can try everything without risk.</p>" },
  { title: "How protected payments work", image: "/scenes/deal.webp", content: "<p>When you order a service, the amount is held until you approve the delivery. If the work does not match what was agreed, ask for changes or open a dispute, and the team looks at both sides.</p><p>In this demonstration version the payments are simulated: no real money moves.</p>" },
  { title: "Write a project brief that gets good proposals", image: "/scenes/blueprint.webp", content: "<p>Four things make the difference:</p><ul><li><strong>The result</strong>: what must exist when the work is finished.</li><li><strong>The limits</strong>: your budget and your date.</li><li><strong>What you already have</strong>: photos, texts, measurements, access.</li><li><strong>How you will decide</strong>: price, delay or experience.</li></ul><p>If you are not sure, choose “Analyse my project” on the form: it suggests the skills and the questions to answer.</p>" },
  { title: "Your first service in three minutes", image: "/scenes/seller-potter.webp", content: "<p>Publishing a service now takes one page. Start the title with “I will…”, give one clear price and add a photo of your own work. You see the amount you receive after the fee while you type.</p><p>One price is enough to start. You can add packages later.</p>" },
];

/** More services of people already in the demo, written the way sellers here write: in French, Arabic or both. */
export const MORE_GIGS = [
  {
    who: "bilal", title: "Gâteaux et plateaux de pâtisseries pour vos fêtes", category: "Events & Weddings", sub: "Cakes & Sweets", img: "/scenes/baker.webp",
    desc: "Gâteaux d'anniversaire, makrout, baklawa et plateaux salés pour fiançailles, mariages et réunions. Commande quatre jours à l'avance, livraison à Tlemcen et environs.",
    tiers: [["Plateau 20 personnes", 6500, 4], ["Plateau 50 personnes", 14000, 5], ["Buffet de mariage", 60000, 10]], tags: ["gateau", "patisserie", "mariage", "حلويات"], mode: "onsite", radius: 60,
  },
  {
    who: "samia", title: "دروس Excel عن بُعد للمبتدئين وأصحاب المحلات", category: "Education & Tutoring", sub: "Computer Skills", img: "/scenes/videocall.webp",
    desc: "حصص مباشرة عبر الفيديو: الجداول، الفواتير، متابعة المخزون والمصاريف. نعمل على ملفاتك أنت، وتحصل على نموذج جاهز بعد كل حصة.",
    tiers: [["حصة واحدة", 1500, 2], ["5 حصص", 6500, 15], ["10 حصص", 12000, 30]], tags: ["excel", "cours", "informatique", "دروس"],
  },
  {
    who: "amina", title: "Cours de programmation web pour lycéens et étudiants", category: "Education & Tutoring", sub: "Programming Lessons", img: "/scenes/coder.webp",
    desc: "HTML, CSS, JavaScript puis un vrai petit projet que vous mettez en ligne. Séances d'une heure en visio, exercices corrigés entre deux séances.",
    tiers: [["Une séance", 2000, 2], ["Huit séances", 14000, 30]], tags: ["cours", "programmation", "javascript", "برمجة"],
  },
  {
    who: "leila", title: "Gestion de votre page Instagram et Facebook", category: "Digital Marketing", sub: "Social Media Marketing", img: "/scenes/typing.webp",
    desc: "Calendrier du mois, textes en arabe et en français, réponses aux messages courants et un bilan simple : ce qui a marché, ce qu'on change.",
    tiers: [["8 publications", 9000, 30], ["16 publications", 16000, 30], ["16 publications et messages", 25000, 30]], tags: ["instagram", "facebook", "community manager", "تسويق"],
  },
  {
    who: "rachid", title: "Transport de marchandises et livraison entre wilayas", category: "Transport & Vehicles", sub: "Goods Transport", img: "/scenes/courier.webp",
    desc: "Fourgon avec chauffeur pour vos cartons, meubles ou stocks. Prix annoncé avant le départ, photos à la charge et à la remise.",
    tiers: [["Dans la wilaya", 4000, 1], ["Jusqu'à 200 km", 12000, 2], ["Jusqu'à 500 km", 28000, 3]], tags: ["transport", "livraison", "fourgon", "نقل"], mode: "onsite", radius: 500,
  },
];
