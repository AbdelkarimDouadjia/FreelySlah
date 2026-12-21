/**
 * Demo data for local development, demos and screenshots.
 *   npm run seed            -> adds demo data if the database has no gigs yet
 *   npm run seed -- --reset -> wipes the database first (NEVER on production)
 * Every demo account uses the password "password123".
 */
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import env from "../config/env.js";
import User from "../models/user.model.js";
import Gig from "../models/gig.model.js";
import Product from "../models/product.model.js";
import Project from "../models/project.model.js";
import Order from "../models/order.model.js";
import Payment from "../models/payment.model.js";
import Review from "../models/review.model.js";
import News from "../models/news.model.js";
import { calcFees, newInvoiceNumber } from "../services/orders.js";
import { postEntry } from "../services/ledger.js";
import { ensureAdmin } from "./ensureAdmin.js";

const reset = process.argv.includes("--reset");

// Demo accounts and fake orders must never reach a real marketplace
// A production server only accepts demo data when it is declared a demo server (DEMO_MODE=true),
// and a demo server can never take real payments (see assertProductionConfig).
if (env.isProd && (!env.DEMO_MODE || env.LIVE_PAYMENTS_APPROVED)) {
  console.error("Refusing to seed demo data in production. Only a server with DEMO_MODE=true (and no live payments) can hold demo data.");
  process.exit(1);
}
const PASSWORD = bcrypt.hashSync("password123", 10);

const BIOS = {
  Amina: "I build web shops and business apps with React and Node.js. Eight years of shipping for Algerian SMEs: CIB/EDAHABIA payments, cash on delivery, Arabic and French interfaces.",
  Samir: "Brand designer from Oran. Logos, packaging and full identities for cafés, bakeries and start-ups, drawn by hand first, then finished in Illustrator and Figma.",
  Leila: "Trilingual writer and translator (Arabic, French, English). Business plans, websites and SEO articles that read as if they were written in each language.",
  Omar: "Video editor and motion designer. YouTube channels, product films and explainers, with subtitles in Arabic and French.",
  Ahmed: "Leather and travel bags, chosen one by one in Aïn Defla and shipped to all 58 wilayas.",
  Yasmine: "Everyday clothing and accessories, designed in Tizi Ouzou, in small runs.",
  Karim: "Licensed plumber in Algiers. Leaks, water heaters, bathrooms and kitchens. I come, look, and quote before any work starts.",
  Nadia: "Building electrician with a CFPA certificate. Safe home wiring, electrical panels and lighting, with a clear quote after the visit.",
  Fatima: "Seamstress for traditional dress: karakou, caftan, gandoura and alterations, made to your measurements in Aïn Defla.",
  Rachid: "Mover with a truck and a team of two. Apartments, offices and moves between wilayas, furniture wrapped and protected.",
};

const people = [
  { fname: "Amina", lname: "Benali", city: "Algiers", img: "/images/service1.png", occupation: "Full-Stack Developer", type: "service", skills: ["React", "Node.js", "MongoDB"] },
  { fname: "Samir", lname: "Haddad", city: "Oran", img: "/images/service3.png", occupation: "Illustrator & Brand Designer", type: "service", skills: ["Illustrator", "Branding", "Figma"] },
  { fname: "Leila", lname: "Mansouri", city: "Blida", img: "/images/service5.png", occupation: "Content Writer (AR/FR/EN)", type: "service", skills: ["Copywriting", "Translation", "SEO"] },
  { fname: "Omar", lname: "Kaci", city: "Constantine", img: "/images/service7.png", occupation: "Video Editor", type: "service", skills: ["Premiere Pro", "After Effects"] },
  { fname: "Ahmed", lname: "Zerrouki", city: "Aïn Defla", img: "/images/service16.png", occupation: "Bag store owner", type: "product", store: "Ahmed Bags" },
  { fname: "Yasmine", lname: "Belkacem", city: "Tizi Ouzou", img: "/images/service4.png", occupation: "Fashion designer", type: "product", store: "Yasmine Wear" },
  // Local professions (on-site work)
  { fname: "Karim", lname: "Boudiaf", city: "Algiers", img: "/images/service9.png", occupation: "Plumber", type: "service", skills: ["Plumbing", "Water Heaters"], edu: "Vocational training certificate (CFPA)", field: "Plumbing and sanitary installations" },
  {
    fname: "Nadia", lname: "Hamidi", city: "Blida", img: "/images/service10.png", occupation: "Electrician", type: "service", skills: ["Electrical Installation", "Home Wiring"],
    edu: "Vocational training certificate (CFPA)", field: "Building electricity",
    credential: { kind: "certificate", title: "Building electrician certificate (demo)", issuer: "Vocational training centre (demo)", year: 2019, trades: ["Electrical"] },
  },
  { fname: "Fatima", lname: "Saidi", city: "Aïn Defla", img: "/images/service8.png", occupation: "Tailor, traditional dress", type: "service", skills: ["Tailoring", "Sewing"], edu: "Vocational training certificate (CFPA)", field: "Sewing and dressmaking" },
  { fname: "Rachid", lname: "Mebarki", city: "Médéa", img: "/images/service13.png", occupation: "Mover", type: "service", skills: ["Moving", "Furniture Transport"], edu: "Driving licence C", field: "Heavy goods transport" },
];

const gigs = [
  { who: 0, title: "I will build a modern React & Node.js web application", desc: "A fast web application with a React front end, a Node.js API and a MongoDB database. You get a working staging link from the first week, then one release a week until launch.", category: "Programming & Tech", sub: "Web Development", img: "/images/product/1.jpg", prices: [15000, 35000, 70000], tags: ["react", "node", "website"] },
  { who: 0, title: "I will develop your e-commerce store with online payments", desc: "An online shop ready to sell in Algeria: product pages, cart, CIB/EDAHABIA payment through Chargily and cash on delivery, with an order dashboard for you.", category: "Programming & Tech", sub: "Web Development", img: "/images/product/2.jpg", prices: [25000, 50000, 90000], tags: ["ecommerce", "chargily"] },
  { who: 1, title: "I will design a unique logo and brand identity", desc: "Three logo directions sketched by hand, then the chosen one finished with colours, type and a one-page brand sheet you can give to any printer.", category: "Graphics & Design", sub: "Logo Design", img: "/images/product/3.jpg", prices: [4000, 9000, 18000], tags: ["logo", "branding"] },
  { who: 1, title: "I will draw custom digital illustrations", desc: "Illustrations for books, packaging, menus or social media, in a style we agree on with a first rough sketch.", category: "Graphics & Design", sub: "Illustration", img: "/images/product/4.jpg", prices: [3000, 7000, 15000], tags: ["illustration", "art"] },
  { who: 2, title: "I will write SEO blog articles in Arabic, French or English", desc: "Articles researched for your keywords and written natively in Arabic, French or English, with titles, meta descriptions and internal links.", category: "Writing & Translation", sub: "Content Writing", img: "/images/product/5.jpg", prices: [2000, 5000, 9000], tags: ["seo", "articles"] },
  { who: 2, title: "I will translate your documents between Arabic, French and English", desc: "Business plans, contracts, websites and catalogues translated by a native speaker, with your terms kept consistent from page to page.", category: "Writing & Translation", sub: "Translation", img: "/images/product/6.jpg", prices: [1500, 4000, 8000], tags: ["translation"] },
  { who: 3, title: "I will edit your YouTube videos professionally", desc: "Cuts, colour, sound clean-up, captions and a thumbnail. Send the raw files; get a video ready to upload.", category: "Video & Animation", sub: "Video Editing", img: "/images/product/7.jpg", prices: [3500, 8000, 16000], tags: ["youtube", "editing"] },
  { who: 3, title: "I will create a 2D motion graphics explainer video", desc: "A 60 to 90 second explainer: script, voice-over, illustrated scenes and animation, in Arabic, French or English.", category: "Video & Animation", sub: "Motion Graphics", img: "/images/product/8.jpg", prices: [8000, 18000, 35000], tags: ["motion", "explainer"] },
  // Local trades: the first tier is a paid visit and estimate, the work itself is quoted on site
  {
    who: 6, title: "I will fix leaks and install water heaters at your home", desc: "I come to your home, find the leak or the fault and give you a written quote before any work. Water heaters, taps, toilets, bathroom and kitchen pipes.", category: "Construction & Crafts", sub: "Plumbing", img: "/images/gigs/plumbing.webp",
    prices: [2000, 6000, 15000], tiers: ["Visit and estimate", "Repair", "Installation"], tags: ["plombier", "fuite", "chauffe-eau", "سباك"],
    mode: "onsite", radius: 60, quote: true,
  },
  {
    who: 7, title: "I will install or repair the electrical wiring of your home", desc: "Visit and diagnosis, then repair or full installation: sockets, lighting, electrical panel and earthing, to current safety standards.", category: "Construction & Crafts", sub: "Electrical", img: "/images/gigs/electrical.webp",
    prices: [2500, 8000, 30000], tiers: ["Visit and estimate", "Repair", "Full installation"], tags: ["electricien", "tableau electrique", "كهربائي"],
    mode: "onsite", radius: 80, quote: true,
  },
  {
    who: 8, title: "I will sew a traditional karakou or caftan to your measurements", desc: "Measurements taken at the workshop or at your home, fabric chosen together, two fittings, and a karakou, caftan or gandoura sewn and embroidered by hand.", category: "Construction & Crafts", sub: "Tailoring", img: "/images/gigs/tailoring.webp",
    prices: [6000, 15000, 35000], tiers: ["Alterations", "Gandoura", "Karakou or caftan"], tags: ["couture", "karakou", "caftan", "خياطة"],
    mode: "both", radius: 30,
  },
  {
    who: 9, title: "I will move your furniture within or between wilayas", desc: "A truck, two movers, blankets and straps. Furniture wrapped, carried, loaded and set up again in your new home.", category: "Home & Local Services", sub: "Moving", img: "/images/gigs/moving.webp",
    prices: [5000, 12000, 30000], tiers: ["Small move", "Apartment (F3)", "Between wilayas"], tags: ["demenagement", "déménageur", "ترحيل"],
    mode: "onsite", radius: 300, quote: true,
  },
];

const products = [
  { who: 4, title: "Leather travel bag", desc: "Full-grain leather weekend bag with brass zips and a shoulder strap. 45 × 25 × 28 cm.", category: "Bags & Accessories", price: 6500, img: "/images/product/bag1.jpg" },
  { who: 4, title: "Classic black backpack", desc: "Water-resistant backpack with a padded 15-inch laptop sleeve and two side pockets.", category: "Bags & Accessories", price: 4800, img: "/images/product/bag2.jpg" },
  { who: 4, title: "Green sport duffel bag", desc: "Light duffel bag for the gym or a weekend away, with a separate shoe pocket.", category: "Bags & Accessories", price: 3900, img: "/images/product/bag3.jpg" },
  { who: 4, title: "Burgundy satchel", desc: "Structured satchel in burgundy leather, adjustable strap, fits an A4 folder.", category: "Bags & Accessories", price: 7200, img: "/images/product/bag4.jpg" },
  { who: 4, title: "Elegant handbag", desc: "Small handbag with a top handle and a removable chain strap, for every day or evenings out.", category: "Bags & Accessories", price: 5400, img: "/images/product/bag5.jpg" },
  { who: 5, title: "Cotton t-shirt (white)", desc: "Heavy 100 % cotton t-shirt, pre-washed so it keeps its size. Sizes S to XXL.", category: "Fashion & Clothing", price: 1800, img: "/images/product/tshirt1.jpg" },
  { who: 5, title: "Printed t-shirt", desc: "Cotton t-shirt with a print designed in Tizi Ouzou. Sizes S to XXL.", category: "Fashion & Clothing", price: 2200, img: "/images/product/tshirt2.jpg" },
  { who: 5, title: "Slim chino pants", desc: "Slim-fit stretch cotton chinos, in beige, navy and olive.", category: "Fashion & Clothing", price: 3500, img: "/images/product/pant1.jpg" },
  { who: 5, title: "Summer hat", desc: "Woven straw hat with a wide brim and a cotton band.", category: "Fashion & Clothing", price: 1500, img: "/images/product/hat1.jpg" },
  { who: 5, title: "Wireless earbuds", desc: "Bluetooth 5.3 earbuds with a charging case: 6 hours of music, 24 with the case.", category: "Electronics", price: 4500, img: "/images/product/elc1.jpg" },
];

const projects = [
  { title: "Website for a dental clinic in Algiers", desc: "A three-page site for our clinic in Hydra: services, team, opening hours and an appointment request form. It must load fast on phones and rank for \"dentiste Hydra\".", age: 2, category: "Programming & Tech", sub: "Web Development", skills: ["WordPress", "SEO"], budgetType: "fixed", fixedPrice: 45000, level: "Intermediate", duration: "1 to 3 months" },
  { title: "Logo for a traditional pastry shop", desc: "We open a pastry shop for traditional cakes in Khemis Miliana. We want a logo that works on boxes, the shop sign and Instagram, in Arabic and Latin letters.", age: 4, category: "Graphics & Design", sub: "Logo Design", skills: ["Logo", "Branding"], budgetType: "fixed", fixedPrice: 8000, level: "Entry", duration: "Less than 1 month" },
  { title: "Translate a 20-page business plan to French", desc: "Our business plan is written in Arabic. We need a clean French version for a bank meeting in three weeks. Tables and figures stay as they are.", age: 6, category: "Writing & Translation", sub: "Translation", skills: ["Translation", "French"], budgetType: "fixed", fixedPrice: 12000, level: "Intermediate", duration: "Less than 1 month" },
  { title: "Mobile app developer for a delivery startup", desc: "We deliver groceries in Aïn Defla. We need an Android and iOS app for customers and a simple one for drivers, with live order tracking.", age: 9, category: "Programming & Tech", sub: "Mobile Apps", skills: ["Flutter", "Firebase"], budgetType: "hourly", hourlyRateFrom: 1500, hourlyRateTo: 3000, level: "Expert", duration: "3 to 6 months" },
  { title: "Social media manager for a clothing brand", desc: "We sell traditional clothing online. We need someone to plan and post on Instagram and Facebook four times a week and answer messages in Arabic and French.", age: 12, category: "Digital Marketing", sub: "Social Media Marketing", skills: ["Instagram", "Facebook Ads"], budgetType: "hourly", hourlyRateFrom: 800, hourlyRateTo: 1500, level: "Intermediate", duration: "More than 6 months" },
];

const tier = (title, price, days, rev) => ({
  title,
  description: `${title} package`,
  deliveryDays: days,
  revisions: rev,
  images: 1,
  pages: 1,
  options: { sourceFiles: title !== "Basic", tableOfContents: false, socialMediaKit: title === "Premium" },
  price,
});

const run = async () => {
  await mongoose.connect(env.MONGO);
  if (reset) {
    if (env.isProd) throw new Error("Refusing to reset a production database.");
    await mongoose.connection.dropDatabase();
    console.log("Database wiped.");
  } else if (await Gig.exists({})) {
    console.log("Database already has data. Use --reset to start over.");
    return;
  }
  await mongoose.syncIndexes();

  const sellers = [];
  for (const [i, p] of people.entries()) {
    sellers.push(
      await User.create({
        username: `${p.fname}${p.lname}`.toLowerCase(),
        fname: p.fname,
        lname: p.lname,
        displayName: `${p.fname} ${p.lname[0]}.`,
        email: `${p.fname.toLowerCase()}@demo.freelyslah.com`,
        password: PASSWORD,
        emailVerified: true,
        emailVerifiedAt: new Date(),
        country: "Algeria",
        city: p.city,
        state: p.city,
        img: p.img,
        desc: BIOS[p.fname] || `Hi, I'm ${p.fname}, ${p.occupation.toLowerCase()} based in ${p.city}.`,
        userOccupation: p.occupation,
        profileTitle: p.occupation,
        isSeller: true,
        freelancerType: p.type,
        profileCompleted: true,
        isIdVerified: i % 2 === 0,
        ...(i % 2 === 0 && { userIdType: "National ID", userIdNumber: `DEMO-${String(1000 + i * 37)}`, userIssuedD: "2021-03-14", userExpiredD: "2031-03-13" }),
        hourlyRateFrom: 1000 + i * 200,
        hourlyRateTo: 2500 + i * 300,
        availability: "More than 30 hrs/week",
        experienceLevel: ["entry", "intermediate", "expert"][i % 3],
        ...(p.credential && {
          credentials: [{ ...p.credential, status: "verified", reviewedBy: "seed", reviewedAt: new Date() }],
          verifiedTrades: p.credential.trades,
        }),
        userProfile: [
          {
            userSkills: (p.skills || []).map((skill) => ({ skill })),
            userLanguages: [
              { language: "Arabic", proficiency: "Native" },
              { language: "French", proficiency: "Fluent" },
              { language: "English", proficiency: "Conversational" },
            ],
            userEducation: [
              p.edu
                ? { school: "Training centre", degree: p.edu, fieldOfStudy: p.field, startYear: "2015", endYear: "2017" }
                : { school: "Université Djilali Bounaama", degree: "Bachelor", fieldOfStudy: "Computer Science", startYear: "2021", endYear: "2024" },
            ],
            workExperience: [],
            userProjects: [],
          },
        ],
        userStore: p.store
          ? { storeName: p.store, storeLocation: p.city, storeCat: "Bags & Accessories", storeDesc: `Welcome to ${p.store}! Quality products from ${p.city}, delivered across the 58 wilayas.`, storeImg: p.img, deliveryTime: "1-3 days" }
          : undefined,
      })
    );
  }

  const client = await User.create({
    username: "louizaz",
    fname: "Louiza",
    lname: "Zerinini",
    email: "client@demo.freelyslah.com",
    password: PASSWORD,
    emailVerified: true,
    emailVerifiedAt: new Date(),
    country: "Algeria",
    city: "Khemis Miliana",
    state: "Aïn Defla",
    img: "/images/service12.png",
    profileCompleted: true,
    userOccupation: "Small business owner",
  });

  const createdGigs = [];
  for (const g of gigs) {
    const [b, s, p] = g.prices;
    createdGigs.push(
      await Gig.create({
        userId: String(sellers[g.who]._id),
        title: g.title,
        serviceDescription: `<p>${g.desc}</p><ul>${(g.tiers || ["Basic", "Standard", "Premium"]).map((x, k) => `<li><strong>${x}</strong>: from ${g.prices[k].toLocaleString("en")} DA</li>`).join("")}</ul>`,
        category: g.category,
        subCategory: g.sub,
        serviceSearchTags: g.tags,
        serviceImages: [g.img],
        coverImage: 0,
        maxProjects: 5,
        serviceRequirement: [{ text: "Describe your project and share any references", typeR: "Free text", mandatory: true, choices: [] }],
        pricingTiers: g.tiers
          ? [tier(g.tiers[0], b, 1, 0), tier(g.tiers[1], s, 2, 1), tier(g.tiers[2], p, 5, 1)]
          : [tier("Basic", b, 3, 1), tier("Standard", s, 5, 2), tier("Premium", p, 7, 4)],
        location: sellers[g.who].state,
        ...(g.mode && { serviceMode: g.mode, serviceRadiusKm: g.radius, priceOnQuote: Boolean(g.quote) }),
        // On-site trades take appointments (visits) Sunday to Thursday, 08:00–16:00 Algerian time
        ...(g.mode === "onsite" && { booking: { enabled: true, from: "08:00", to: "16:00", slotMinutes: 60, leadHours: 12 } }),
      })
    );
  }

  const createdProducts = [];
  for (const p of products) {
    const seller = sellers[p.who];
    createdProducts.push(
      await Product.create({
        userId: String(seller._id),
        title: p.title,
        description: p.desc,
        images: [p.img],
        category: p.category,
        price: p.price,
        stock: 10,
        location: seller.city,
        shippingFee: 500,
        deliveryDays: 3,
      })
    );
  }

  const daysAgo = (n) => new Date(Date.now() - n * 86400000);
  for (const p of projects) {
    const project = await Project.create({
      userId: client._id,
      title: p.title,
      description: p.desc,
      category: p.category,
      subCategory: p.sub,
      skills: p.skills,
      budgetType: p.budgetType,
      fixedPrice: p.fixedPrice,
      hourlyRateFrom: p.hourlyRateFrom,
      hourlyRateTo: p.hourlyRateTo,
      scopeLevel: p.level,
      scopeDuration: p.duration,
      scopeHiring: "One freelancer",
      location: "Algeria",
    });
    // createdAt is immutable in Mongoose: date the demo post through the driver
    await Project.collection.updateOne({ _id: project._id }, { $set: { createdAt: daysAgo(p.age) } });
  }

  // A team project (several freelancers under the client's budget) with a supervisor seat
  await Project.create({
    userId: client._id,
    title: "Launch an online store for a traditional clothing brand",
    description:
      "We sell traditional Algerian clothing and want to sell online. We need a designer for the brand and the store mockups, a developer to build the store with cash on delivery, and someone for social media and photos. A supervisor will coordinate the team.",
    category: "Programming & Tech",
    subCategory: "Web Development",
    skills: ["E-commerce", "React", "Figma", "Social Media Marketing"],
    budgetType: "fixed",
    fixedPrice: 180000,
    budget: 180000,
    isTeam: true,
    roles: [
      { title: "Web developer", skills: ["React", "Node.js", "MongoDB"], budget: 90000 },
      { title: "Brand & UI designer", skills: ["Figma", "Branding", "Illustrator"], budget: 40000 },
      { title: "Content & social media", skills: ["Copywriting", "SEO", "Social Media Marketing"], budget: 30000 },
    ],
    supervisor: { enabled: true, feePercent: 10 },
    scopeLevel: "Intermediate level",
    scopeDuration: "1 to 3 months",
    scopeHiring: "Team",
    location: "Aïn Defla",
  });

  // A couple of completed orders with reviews so ratings are visible
  const reviewTexts = [
    "Amina understood our shop from the first call. The site was online on day four and the payment works with my EDAHABIA card.",
    "Clear questions before starting, a staging link every few days and a clean handover. I will hire her again.",
    "Samir sent three real directions, not variations of one. The final logo looks great on our boxes.",
  ];
  const deliveryNotes = [
    "The application is online on the staging link. The source code and a short guide to run it are attached.",
    "Your shop is ready: payments, cash on delivery and the order dashboard are in place. Admin access is in the guide.",
    "Here is the final logo in colour, black and white, and the one-page brand sheet.",
  ];
  for (const [i, gig] of createdGigs.slice(0, 3).entries()) {
    const price = gig.pricingTiers[0].price;
    const order = await Order.create({
      type: "gig",
      buyerId: String(client._id),
      sellerId: gig.userId,
      gigId: String(gig._id),
      tier: { title: "Basic", deliveryDays: 3, revisions: 1, price },
      title: gig.title,
      img: gig.serviceImages[0],
      price,
      ...calcFees(price),
      status: "completed",
      paymentMethod: "mock",
      paymentStatus: "released",
      isCompleted: true,
      progress: 100,
      paidAt: daysAgo(30 - i * 6),
      deliveredAt: daysAgo(26 - i * 6),
      completedAt: daysAgo(25 - i * 6),
      deliveries: [{ message: deliveryNotes[i], files: [], createdAt: daysAgo(26 - i * 6) }],
      invoiceNumber: newInvoiceNumber(),
      reviewed: true,
    });
    await Order.collection.updateOne({ _id: order._id }, { $set: { createdAt: daysAgo(30 - i * 6) } });
    // a matching (test) payment, so demo data reconciles like real data
    const payment = await Payment.create({
      buyerId: String(client._id), orderIds: [String(order._id)], provider: "mock", amount: price,
      status: "paid", paidAt: daysAgo(30 - i * 6), fulfilledAt: daysAgo(30 - i * 6),
    });
    await Order.updateOne({ _id: order._id }, { paymentId: String(payment._id) });
    const star = 5 - (i % 2);
    await Review.create({ gigId: String(gig._id), itemType: "gig", sellerId: gig.userId, orderId: String(order._id), userId: String(client._id), star, desc: reviewTexts[i] });
    await Gig.updateOne({ _id: gig._id }, { $inc: { totalStars: star, starNumber: 1, sales: 1 } });
    await User.updateOne({ _id: gig.userId }, { $inc: { ratingSum: star, ratingCount: 1 } });
    await postEntry({
      userId: gig.userId,
      amount: order.sellerEarning,
      type: "earning",
      key: `earning:${order._id}`,
      orderId: String(order._id),
      description: `Earning for "${order.title}"`,
    });
  }

  await News.create([
    { title: "Welcome to FreelySlah 🎉", content: "FreelySlah is now open! Hire Algerian freelancers, sell your services and products, and get paid securely with EDAHABIA/CIB cards or cash on delivery." },
    { title: "Secure payments with escrow", content: "Every service payment is held safely until you confirm the work is delivered. If something goes wrong, open a dispute and our team will help." },
  ]);

  await ensureAdmin();

  console.log(`Seeded ${sellers.length} freelancers, 1 client, ${createdGigs.length} gigs, ${createdProducts.length} products, ${projects.length + 1} projects.`);
  console.log("Demo logins (password: password123):");
  console.log("  client     -> client@demo.freelyslah.com");
  console.log("  freelancer -> amina@demo.freelyslah.com");
  console.log("  store      -> ahmed@demo.freelyslah.com");
};

run()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
