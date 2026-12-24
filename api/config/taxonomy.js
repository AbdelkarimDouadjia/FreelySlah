// Every service category and trade, with its French and Arabic name and the words people type for it.
//
// Entry: [name, French, Arabic, "search words separated by |"]. The English name is the value stored
// on services and projects, so it must never be renamed: add a new entry instead.
// A search word ending in "*" matches any ending ("plomb*" finds plombier, plomberie). Words are
// compared without accents or Arabic diacritics (services/search.js).
//
// After editing, run `npm run catalog:sync` in api/: it regenerates the web app's copy
// (frontend/src/constants/catalog.js) and adds the names to its French and Arabic dictionaries.

const cat = (name, fr, ar, icon, words, subs, extra = {}) => ({ name, fr, ar, icon, words, subs, ...extra });

export const TAXONOMY = [
  cat("Construction & Crafts", "Bâtiment et artisanat", "البناء والحرف", "tool", "artisan*|batiment|travaux|bricolage|bricoleur*|handyman|craftsman|حرفي|حرفيين|اشغال|بريكولاج", [
    ["Plumbing", "Plomberie", "السباكة", "plomb*|plumb*|fuite*|chauffe-eau|chauffe eau|sanitaire*|robinet*|canalisation*|debouch*|leak*|سباك*|ترصيص|بلومبي|تسرب|سخان|حنفيه"],
    ["Electrical", "Électricité", "الكهرباء", "electric*|elektri*|cablage|prise*|disjoncteur*|court-circuit|wiring|كهرباء*|كهربائي|تريسيان|تريسيتي|triciti|trisiti"],
    ["Building", "Maçonnerie et construction", "البناء والترميم", "macon*|construction|builder*|mason*|renov*|gros oeuvre|beton|dalle|extension|بناء|بناي|ماصو|ماصون|ترميم|اسمنت|binaa"],
    ["Painting", "Peinture en bâtiment", "الدهان والصباغة", "peintur*|peintre*|paint*|enduit|papier peint|wallpaper|دهان*|صباغ*|طلاء|sbagha"],
    ["Tiling", "Carrelage et faïence", "التبليط والسيراميك", "carrel*|faience|tiling|tiler*|tiles|marbre|marble|تبليط|زليج|بلاط|كارو|رخام|zlij"],
    ["Plastering & Drywall", "Plâtre et placo", "الجبس والبلاكو", "platr*|placo*|plaster*|drywall|faux plafond*|ba13|staff|جبس|بلاكو|سقف مستعار|بلاتر"],
    ["Carpentry", "Menuiserie bois", "النجارة", "menuis*|carpent*|ebenist*|meuble*|placard*|cuisine equipee|dressing|wood*|نجار*|خزانه|مطبخ|ماوبل|اثاث|nejjar"],
    ["Aluminium & Glazing", "Aluminium et vitrerie", "الألمنيوم والزجاج", "alu*|pvc|fenetre*|baie vitree|vitr*|glaz*|window*|double vitrage|المنيوم|الومنيوم|شباك|نوافذ|زجاج"],
    ["Welding & Ironwork", "Soudure et ferronnerie", "الحدادة واللحام", "soud*|ferronn*|weld*|portail*|grille*|rampe*|metal*|charpente metallique|لحام|حداد*|بورطاي|باب حديد"],
    ["Air Conditioning", "Climatisation et froid", "التكييف والتبريد", "clim*|frigorist*|air condition*|chambre froide|split|hvac|cooling|تكييف|مكيف*|كليماتيزور|تبريد|klima"],
    ["Gas & Heating", "Gaz et chauffage", "الغاز والتدفئة", "gaz|gas|chauffag*|chaudier*|radiateur*|heating|boiler*|غاز|تدفئه|شوفاج|شوديار"],
    ["Roofing & Waterproofing", "Toiture et étanchéité", "الأسطح والعزل", "toit*|toiture|etanche*|roof*|waterproof*|infiltration*|isolation|tuile*|عزل|سطح|تسقيف|تسرب السطح"],
    ["Solar Panels", "Panneaux solaires", "الألواح الشمسية", "solair*|solar|photovoltai*|panneau*|طاقه شمسيه|الواح شمسيه|شمسي"],
    ["Locksmith", "Serrurerie", "الأقفال والمفاتيح", "serrur*|locksmith|cle|cles|porte claquee|blindee|قفل|اقفال|مفاتيح|سروري"],
    ["Interior Design & Decoration", "Décoration et architecture d'intérieur", "الديكور والتصميم الداخلي", "decor*|architecte d'interieur|architecture d'interieur|interior design*|amenagement|ديكور|تصميم داخلي"],
    ["Architecture & Plans", "Architecture et plans", "الهندسة المعمارية والمخططات", "architect*|plan de maison|plans|permis de construire|autocad|topograph*|bureau d'etude*|مهندس معماري|مخطط بناء|رخصه البناء"],
    ["Upholstery", "Tapisserie et salons", "تنجيد الأثاث والصالونات", "tapiss*|upholster*|salon marocain|matelas|canape*|rideau*|curtain*|تنجيد|صالون|ستائر|مطارح"],
    ["Tailoring", "Couture et retouches", "الخياطة", "coutur*|tailor*|sewing|retouche*|caftan*|karakou|gandoura|robe kabyle|خياط*|قفطان|كاراكو|قندوره|khiyata"],
    ["Shoe & Leather Repair", "Cordonnerie et maroquinerie", "تصليح الأحذية والجلود", "cordonn*|chaussure*|shoe*|cuir|leather|maroquin*|اسكافي|احذيه|جلد|جلود"],
    ["Well Drilling & Pumps", "Forage et pompes", "حفر الآبار والمضخات", "forage*|puits|pompe*|drill*|borehole|citerne|حفر بئر|ابار|بئر|مضخه"],
  ], { onSite: true }),

  cat("Home & Local Services", "Maison et services de proximité", "خدمات المنزل والقرب", "home", "maison|domicile|a domicile|home service*|proximite|منزل|خدمات منزليه|في البيت", [
    ["Cleaning", "Ménage et nettoyage", "التنظيف", "nettoy*|menage|femme de menage|clean*|lavage tapis|vitres|desinfection|تنظيف|نظافه|عامله نظافه"],
    ["Moving", "Déménagement", "نقل الأثاث", "demenag*|moving|movers|transport de meubles|monte-meuble*|رحيل|ترحيل|نقل اثاث|نقل الاثاث|دمناجمو"],
    ["Appliance Repair", "Réparation électroménager", "تصليح الأجهزة المنزلية", "electromenager|machine a laver|frigo*|refrigerateur|lave-linge|lave-vaisselle|cuisiniere|appliance*|washing machine|fridge|ثلاجه|غساله|كهرومنزلي*|فريجيدار"],
    ["Phone & Computer Repair", "Réparation téléphone et PC", "تصليح الهواتف والحواسيب", "reparation telephone|reparation pc|ecran casse|smartphone*|telephone*|ordinateur*|laptop*|phone repair|computer repair|depannage informatique|تصليح هاتف|تصليح الهواتف|شاشه|حاسوب"],
    ["CCTV & Satellite", "Caméras, alarmes et paraboles", "الكاميرات والهوائيات", "camera* de surveillance|videosurveillance|surveillance|alarme*|parabole*|satellite|cctv|interphone|كاميرات|كاميرا مراقبه|بارابول|هوائي"],
    ["Furniture Assembly", "Montage de meubles", "تركيب الأثاث", "montage de meuble*|montage meuble*|assembl*|monter un meuble|kit|تركيب اثاث|تركيب الاثاث"],
    ["Gardening", "Jardinage", "البستنة", "jardin*|garden*|pelouse|gazon|elagage|paysag*|plantes|حديقه|بستاني|بستنه|تقليم|جنان"],
    ["Pest Control", "Désinsectisation et dératisation", "مكافحة الحشرات والقوارض", "desinsect*|deratis*|cafard*|punaise*|insecte*|rats|pest control|مكافحه الحشرات|صراصير|فئران|حشرات"],
    ["Laundry & Ironing", "Pressing et repassage", "الغسيل والكي", "pressing|repassage|laundry|ironing|blanchisserie|كي الملابس|غسيل الملابس|مصبغه"],
    ["Home Cooking", "Cuisine à domicile", "الطبخ المنزلي", "cuisinier*|cuisiniere a domicile|plats maison|plat du jour|home cook*|couscous|طبخ منزلي|طباخه|اكل بيتي|كسكس"],
    ["Hairdressing & Beauty", "Coiffure et beauté", "الحلاقة والتجميل", "coiff*|hair*|maquill*|makeup|make-up|esthetic*|manucure|henne|beauty|barb*|حلاق*|تجميل|ماكياج|مزينه|حناء"],
    ["Delivery & Errands", "Livraison et courses", "التوصيل وقضاء الحاجات", "livr*|coursier*|courses|deliver*|errand*|توصيل|ليفرور|قضاء الحاجات"],
    ["Events & Catering", "Traiteur et réceptions", "تموين الحفلات", "traiteur*|cater*|buffet|reception*|طباخ|تموين|وليمه|طبخ الاعراس"],
    ["Car Mechanics", "Mécanique auto", "ميكانيك السيارات", "mecani*|mechanic*|garage|vidange|moteur|frein*|embrayage|ميكانيك*|طونوبيل|محرك|mikanik"],
  ], { onSite: true }),

  cat("Transport & Vehicles", "Transport et véhicules", "النقل والمركبات", "truck", "transport*|vehicule*|voiture*|auto|car|cars|نقل|سياره|سيارات", [
    ["Goods Transport", "Transport de marchandises", "نقل البضائع", "transport de marchandise*|camion*|fourgon*|truck*|fret|freight|شاحنه|نقل البضائع|كاميو"],
    ["Private Driver", "Chauffeur privé", "سائق خاص", "chauffeur*|driver*|navette*|transfert aeroport|airport transfer|سائق|شيفور"],
    ["Towing & Roadside Help", "Dépannage et remorquage", "سحب السيارات والإسعاف", "remorqu*|depannage auto|depannage voiture|panne*|tow*|roadside|batterie a plat|جر السيارات|ديباناج|دباناج|عطل السياره"],
    ["Car Electrics & Diagnostics", "Électricité auto et diagnostic", "كهرباء السيارات والتشخيص", "electricien auto|electricite auto|diagnostic auto|scanner auto|autoradio|auto electric*|كهرباء السيارات|سكانير"],
    ["Bodywork & Car Paint", "Carrosserie et peinture auto", "هيكل ودهان السيارات", "carross*|tolier*|tolerie|peinture auto|bodywork|debosselage|طولي|هيكل السياره|دهان السيارات"],
    ["Car Wash & Detailing", "Lavage et detailing auto", "غسيل وتلميع السيارات", "lavage auto|lavage voiture|detailing|polissage|car wash|غسيل السيارات|تلميع"],
    ["Tyres", "Pneus et parallélisme", "الإطارات", "pneu*|tyre*|tire*|parallelisme|crevaison|عجلات|اطارات|بنو"],
  ], { onSite: true }),

  cat("Events & Weddings", "Événements et mariages", "الحفلات والأعراس", "gift", "mariage*|wedding*|evenement*|event*|fete*|anniversaire*|birthday|عرس|اعراس|حفله|حفلات|زواج|عيد ميلاد|3ers", [
    ["Event Planning", "Organisation d'événements", "تنظيم الحفلات", "organis*|wedding planner|event plan*|seminaire*|conference*|تنظيم حفلات|منظم حفلات|تنظيم الاعراس"],
    ["Wedding Photo & Video", "Photo et vidéo de mariage", "تصوير الأعراس", "photographe mariage|photo mariage|video mariage|wedding photo*|album mariage|تصوير الاعراس|مصور اعراس"],
    ["Decoration & Flowers", "Décoration et fleurs", "التزيين والزهور", "fleur*|florist*|flower*|ballon*|decoration mariage|decoration de table|زهور|ورود|تزيين|بالونات"],
    ["DJ & Live Music", "DJ et groupes de musique", "دي جي وفرق موسيقية", "dj|disc jockey|orchestre*|zorna|karkabou|gnawa|chanteur*|live music|دي جي|فرقه موسيقيه|زرنه|مغني"],
    ["Cakes & Sweets", "Gâteaux et pâtisserie", "الحلويات والكعك", "gateau*|patiss*|cake*|sweets|makrout|baklawa|cupcake*|حلويات|كعك|طارط|بقلاوه|قطو"],
    ["Hall & Equipment Rental", "Location de salles et matériel", "كراء القاعات والعتاد", "salle des fetes|salle de fete|location salle|location chaise*|chapiteau*|sono|sonorisation|قاعه حفلات|كراء قاعه|كراء كراسي"],
    ["Traditional Dress Rental", "Location de tenues traditionnelles", "كراء الألبسة التقليدية", "location robe*|robe de mariee|tenue traditionnelle|tesdira|dress rental|كراء فستان|فستان العروس|تصديره"],
  ], { onSite: true }),

  cat("Care & Wellbeing", "Soins et bien-être", "الرعاية والصحة", "heart", "soin*|bien-etre|bien etre|sante|care|health|رعايه|صحه", [
    ["Childcare", "Garde d'enfants", "رعاية الأطفال", "baby*|garde d'enfant*|garde enfant*|nounou*|nourrice*|creche*|childcare|nanny|مربيه|حضانه|رعايه الاطفال"],
    ["Elderly Care", "Aide aux personnes âgées", "رعاية كبار السن", "personne* agee*|auxiliaire de vie|aide a domicile|garde malade|garde-malade|elderly|senior care|رعايه المسنين|كبار السن|مرافقه مريض"],
    ["Home Nursing", "Soins infirmiers à domicile", "التمريض المنزلي", "infirmi*|nurse*|nursing|injection*|pansement*|perfusion*|ممرض*|تمريض|حقن"],
    ["Physiotherapy", "Kinésithérapie", "العلاج الفيزيائي", "kine*|physiotherap*|reeducation|massage*|hijama|تدليك|علاج فيزيائي|اعاده التاهيل|حجامه"],
    ["Nutrition", "Nutrition et diététique", "التغذية والحمية", "nutrition*|dietet*|regime*|diet*|تغذيه|حميه|رجيم"],
    ["Coaching", "Coaching et développement personnel", "الكوتشينغ والتنمية الذاتية", "coach*|developpement personnel|orientation scolaire|كوتش*|تنميه بشريه|توجيه"],
  ], { onSite: true }),

  cat("Agriculture & Animals", "Agriculture et animaux", "الفلاحة والحيوانات", "sun", "agricol*|agricultur*|ferme*|farm*|animal*|animaux|فلاحه|زراعه|حيوانات|مزرعه", [
    ["Farm Work", "Travaux agricoles", "الأشغال الفلاحية", "travaux agricole*|recolte*|labour*|tracteur*|moisson*|harvest*|olive*|جني الزيتون|حرث|حصاد|جرار"],
    ["Irrigation & Greenhouses", "Irrigation et serres", "الري والبيوت البلاستيكية", "irrigation|goutte a goutte|serre*|greenhouse*|سقي|ري بالتنقيط|بيوت بلاستيكيه"],
    ["Beekeeping & Livestock", "Apiculture et élevage", "تربية النحل والمواشي", "apicul*|abeille*|bee*|elevage*|mouton*|livestock|نحل|تربيه المواشي|غنم|اغنام"],
    ["Veterinary Care", "Soins vétérinaires", "البيطرة", "veterinaire*|vet|vaccin animal|بيطري|طبيب بيطري"],
    ["Pet Care", "Garde et toilettage d'animaux", "العناية بالحيوانات الأليفة", "chat|chats|chien*|toilettage|dressage|pet*|dog*|cats|قطط|كلاب|حيوانات اليفه"],
  ], { onSite: true }),

  cat("Education & Tutoring", "Cours et formation", "الدروس والتكوين", "book", "cours|formation*|prof|profs|professeur*|soutien scolaire|tutor*|teacher*|lesson*|دروس|استاذ|تكوين|دروس خصوصيه|تعليم", [
    ["Languages", "Langues", "اللغات", "langue*|anglais|francais|allemand|espagnol|turc|ielts|tcf|tef|toefl|english lesson*|french lesson*|لغه|لغات|انجليزيه|فرنسيه|المانيه"],
    ["Mathematics", "Mathématiques", "الرياضيات", "math*|رياضيات"],
    ["Physics & Science", "Physique et sciences", "الفيزياء والعلوم", "physi*|chimie|chemistry|sciences|biologie|فيزياء|كيمياء|علوم"],
    ["Exam Preparation", "Préparation aux examens", "التحضير للامتحانات", "bac|bem|baccalaureat|examen*|exam*|concours|باكالوريا|بكالوريا|امتحان*|شهاده التعليم المتوسط"],
    ["Primary School Support", "Soutien scolaire primaire", "دعم التعليم الابتدائي", "primaire|aide aux devoirs|devoirs|homework|primary school|ابتدائي|واجبات"],
    ["Quran & Arabic", "Coran et langue arabe", "القرآن واللغة العربية", "coran|quran|tajwid|arabe|arabic|قران|تجويد|العربيه|تحفيظ"],
    ["Programming Lessons", "Cours de programmation", "دروس البرمجة", "cours de programmation|cours informatique|apprendre a coder|learn to code|coding lesson*|دروس برمجه|تعلم البرمجه"],
    ["Computer Skills", "Bureautique et informatique", "الإعلام الآلي", "bureautique|word|excel|powerpoint|office|computer skills|اعلام الي|بيروتيك"],
    ["Music & Art Lessons", "Cours de musique et d'art", "دروس الموسيقى والفن", "guitare|piano|oud|solfege|cours de musique|dessin|drawing|music lesson*|غيتار|بيانو|عود|رسم"],
    ["Driving Lessons", "Cours de conduite", "دروس السياقة", "auto-ecole|auto ecole|permis de conduire|cours de conduite|driving lesson*|رخصه السياقه|تعليم السياقه|مدرسه السياقه"],
  ]),

  cat("Programming & Tech", "Développement et informatique", "البرمجة والتقنية", "code", "informatique|programm*|dev|developp*|developer*|software|tech|برمجه|مبرمج|مطور|معلوماتيه", [
    ["Web Development", "Développement web", "تطوير المواقع", "site*|web*|site web|site internet|developpeur web|web dev*|landing page*|dev|developer*|developpeur*|programmer|programmeur*|react|php|laravel|موقع*|سيت|مواقع"],
    ["E-commerce Stores", "Boutiques en ligne", "المتاجر الإلكترونية", "e-commerce|ecommerce|boutique en ligne|boutique online|shopify|woocommerce|youcan|online store*|online shop*|vente en ligne|متجر*|متجر الكتروني|حانوت اونلاين"],
    ["WordPress", "WordPress", "ووردبريس", "wordpress|elementor|ووردبريس"],
    ["Mobile Apps", "Applications mobiles", "تطبيقات الهاتف", "application*|appli|mobile app*|android|ios|flutter|react native|تطبيق*|ابليكاسيون"],
    ["Software Development", "Logiciels et applications métier", "تطوير البرمجيات", "logiciel*|software|erp|crm|gestion de stock|caisse|desktop|برنامج|برمجيات|برنامج تسيير"],
    ["Data & AI", "Données et intelligence artificielle", "البيانات والذكاء الاصطناعي", "data|ia|ai|intelligence artificielle|machine learning|dashboard*|power bi|ذكاء اصطناعي|بيانات"],
    ["Chatbots & Automation", "Chatbots et automatisation", "روبوتات المحادثة والأتمتة", "chatbot*|bot|bots|automatis*|automat*|zapier|n8n|make.com|scraping|روبوت محادثه|اتمته"],
    ["DevOps & Cloud", "Hébergement, DevOps et cloud", "الاستضافة والسحابة", "hebergement|hosting|serveur*|server*|devops|vps|cloud|docker|domaine|استضافه|سيرفر|دومين"],
    ["Cybersecurity", "Cybersécurité", "الأمن السيبراني", "cyber*|securite informatique|pentest*|site pirate|hack*|امن معلوماتي|الامن السيبراني"],
    ["IT Support", "Assistance informatique", "الدعم التقني", "assistance informatique|maintenance informatique|support technique|it support|reseau*|network*|imprimante*|wifi|صيانه معلوماتيه|شبكات|واي فاي"],
    ["Game Development", "Création de jeux", "تطوير الألعاب", "jeu video|jeux video|game dev*|unity|unreal|لعبه|العاب"],
    ["Software Testing", "Tests et assurance qualité", "اختبار البرمجيات", "test logiciel|testeur*|qa|quality assurance|software test*|اختبار البرامج"],
  ]),

  cat("Graphics & Design", "Graphisme et design", "التصميم والجرافيك", "pen", "graphis*|graphic*|design*|infograph*|photoshop|illustrator|canva|تصميم|جرافيك|غرافيك|مصمم", [
    ["Logo Design", "Création de logo", "تصميم الشعارات", "logo*|لوغو|لوجو|شعار*"],
    ["Brand Identity", "Identité visuelle", "الهوية البصرية", "identite visuelle|charte graphique|brand*|marque|هويه بصريه|علامه تجاريه"],
    ["Social Media Design", "Visuels réseaux sociaux", "تصاميم مواقع التواصل", "visuel*|post instagram|publication facebook|miniature*|thumbnail*|social media design|تصميم منشورات|منشورات|صور مصغره"],
    ["UI/UX Design", "Design UI/UX", "تصميم الواجهات", "ui|ux|figma|maquette*|wireframe*|prototyp*|واجهات|واجهه المستخدم"],
    ["Web Design", "Web design", "تصميم المواقع", "webdesign*|web design*|design web|designer web|تصميم مواقع|تصميم المواقع"],
    ["Print Design", "Flyers, affiches et impression", "تصاميم الطباعة", "flyer*|affiche*|brochure*|carte* de visite|depliant*|menu restaurant|print*|imprim*|roll-up|مطويات|بطاقه زياره|ملصق*|طباعه"],
    ["Packaging Design", "Packaging et étiquettes", "تصميم التغليف", "packaging|emballage*|etiquette*|label*|تغليف|علبه|ملصقات منتج"],
    ["Illustration", "Illustration et dessin", "الرسم التوضيحي", "illustrat*|dessinateur*|portrait*|caricature*|manga|رسام|رسم توضيحي|كاريكاتير"],
    ["Photo Editing", "Retouche photo", "تعديل الصور", "retouche photo|retouch*|detourage|photo edit*|photo montage|تعديل الصور|فوتوشوب"],
    ["Presentation Design", "Présentations", "تصميم العروض", "presentation*|powerpoint|pitch deck|slides|بوربوينت|عرض تقديمي"],
    ["3D Design", "Modélisation 3D", "التصميم ثلاثي الأبعاد", "3d|modelisation|sketchup|blender|rendu*|solidworks|ثلاثي الابعاد"],
    ["Merchandise & T-shirts", "T-shirts et objets personnalisés", "القمصان والهدايا المخصصة", "t-shirt*|tee-shirt*|tshirt*|personnalis*|goodies|mug*|broderie|قميص|هدايا مخصصه|تطريز"],
  ]),

  cat("Digital Marketing", "Marketing digital", "التسويق الرقمي", "trending", "marketing|publicite*|pub|promotion|advertis*|تسويق|ترويج|اشهار", [
    ["Social Media Marketing", "Réseaux sociaux et community management", "إدارة صفحات التواصل", "reseaux sociaux|social media|community manag*|facebook|instagram|tiktok|page facebook|gestion de page|فيسبوك|انستغرام|تيك توك|ادارة صفحه|سوشيال ميديا"],
    ["Paid Ads", "Publicité en ligne", "الإعلانات الممولة", "ads|google ads|facebook ads|meta ads|sponsor*|campagne*|اعلانات|اعلان ممول|سبونسور"],
    ["SEO", "Référencement (SEO)", "تحسين محركات البحث", "seo|referencement|premiere page google|محركات البحث|سيو"],
    ["Content Marketing", "Marketing de contenu", "تسويق المحتوى", "strategie de contenu|content marketing|content creat*|createur de contenu|ugc|صانع محتوى|تسويق المحتوى"],
    ["Email Marketing", "E-mailing", "التسويق بالبريد", "email marketing|emailing|e-mailing|newsletter*|mailchimp|التسويق بالبريد"],
    ["Influencer Marketing", "Influenceurs", "التسويق عبر المؤثرين", "influenc*|مؤثر*|انفلونسر"],
    ["Marketing Strategy", "Stratégie marketing", "الاستراتيجية التسويقية", "strategie marketing|marketing strateg*|plan marketing|استراتيجيه تسويق"],
  ]),

  cat("Video & Animation", "Vidéo et animation", "الفيديو والأنيميشن", "video", "video*|film*|فيديو*", [
    ["Video Editing", "Montage vidéo", "مونتاج الفيديو", "video|videos|فيديو|montage|montage video|monteur*|video edit*|premiere pro|capcut|مونتاج|مونتير"],
    ["Short Videos & Reels", "Reels et vidéos courtes", "ريلز وفيديوهات قصيرة", "reel*|shorts|tiktok video*|video courte*|ريلز|فيديو قصير"],
    ["Video Shooting", "Tournage et prise de vue", "التصوير بالفيديو", "tournage|cameraman|cadreur*|videaste*|video shoot*|كاميرامان|تصوير فيديو"],
    ["Drone Filming", "Vidéo par drone", "التصوير بالدرون", "drone*|prise de vue aerienne|درون"],
    ["Motion Graphics", "Motion design", "موشن جرافيك", "motion*|after effects|intro video|موشن"],
    ["Animation", "Animation 2D et 3D", "الرسوم المتحركة", "animat*|dessin anime|cartoon*|انيميشن|رسوم متحركه"],
    ["Whiteboard Videos", "Vidéos tableau blanc", "فيديوهات السبورة", "whiteboard|tableau blanc|video explicative|explainer|سبوره"],
  ]),

  cat("Writing & Translation", "Rédaction et traduction", "الكتابة والترجمة", "edit", "redact*|ecrire|ecriture|writ*|texte*|كتابه|نصوص", [
    ["Translation", "Traduction", "الترجمة", "traduc*|tradui*|translat*|interpret*|ترجمه|مترجم*"],
    ["Content Writing", "Rédaction web et articles", "كتابة المحتوى", "article*|blog*|redacteur*|redaction web|content writ*|محتوى|مقال*"],
    ["Copywriting", "Copywriting", "الكتابة الإعلانية", "copywrit*|accroche*|slogan*|texte publicitaire|كتابه اعلانيه|سلوغان"],
    ["CV & Cover Letters", "CV et lettres de motivation", "السيرة الذاتية ورسائل التحفيز", "cv|curriculum*|lettre de motivation|resume|cover letter*|linkedin|سيره ذاتيه|رساله تحفيز"],
    ["Proofreading", "Relecture et correction", "التدقيق اللغوي", "relecture|correct*|proofread*|orthographe|memoire de fin|تدقيق لغوي|تصحيح"],
    ["Technical Writing", "Rédaction technique", "الكتابة التقنية", "redaction technique|technical writ*|documentation|cahier des charges|كتابه تقنيه|دفتر الشروط"],
    ["Transcription & Subtitles", "Transcription et sous-titres", "التفريغ والترجمة المرئية", "transcri*|sous-titr*|sous titr*|subtitl*|saisie de texte|تفريغ صوتي|ترجمه مرئيه"],
  ]),

  cat("Business", "Entreprise et administratif", "الأعمال والإدارة", "briefcase", "entreprise*|business|administrat*|societe|شركه|مؤسسه|اداره|اعمال", [
    ["Accounting", "Comptabilité et fiscalité", "المحاسبة والضرائب", "comptab*|account*|bilan*|fiscal*|impot*|g50|tva|paie|bookkeep*|محاسب*|ضرائب|حصيله|جبايه"],
    ["Administrative Paperwork", "Démarches administratives", "الإجراءات الإدارية", "demarche*|dossier*|paperasse|visa|cnrc|registre de commerce|registre du commerce|casnos|cnas|auto-entrepreneur|auto entrepreneur|paperwork|ملف*|وثائق|سجل تجاري|فيزا|مقاول ذاتي"],
    ["Business Plans", "Business plan et étude de projet", "دراسات الجدوى", "business plan*|plan d'affaire*|etude technico*|anade|ansej|angem|cnac|startup*|start-up*|دراسه جدوى|دراسه تقنيه|مؤسسه ناشئه"],
    ["Legal Consulting", "Conseil juridique", "الاستشارات القانونية", "juridi*|avocat*|legal|lawyer*|notaire*|contrat*|statuts|محامي|قانون*|عقد|عقود"],
    ["Virtual Assistant", "Assistance virtuelle", "المساعد الافتراضي", "assistant* virtuel*|virtual assistant*|secretar*|secretaire*|standard telephonique|call center|سكرتيره|مساعد افتراضي"],
    ["Data Entry", "Saisie de données", "إدخال البيانات", "saisie|data entry|saisie de donnees|ادخال البيانات|ادخال بيانات"],
    ["Market Research", "Étude de marché", "دراسة السوق", "etude de marche|market research|sondage*|enquete*|survey*|دراسه السوق|استبيان"],
    ["Human Resources", "Ressources humaines et recrutement", "الموارد البشرية والتوظيف", "ressources humaines|recrut*|rh|hr|human resources|توظيف|موارد بشريه"],
    ["Import, Export & Customs", "Import-export et douane", "الاستيراد والتصدير والجمارك", "import*|export*|douan*|customs|transit*|sourcing|chine|جمارك|استيراد|تصدير|عبور"],
  ]),

  cat("Music & Audio", "Musique et audio", "الموسيقى والصوت", "music", "musique|music|audio|son|sound|موسيقى|صوت", [
    ["Voice Over", "Voix off", "التعليق الصوتي", "voix off|voix-off|voice over|voiceover|voice-over|doublage|تعليق صوتي|دوبلاج|فويس اوفر"],
    ["Mixing & Mastering", "Mixage et mastering", "المكساج والماسترينغ", "mixage|mastering|mixing|ميكساج|مكساج"],
    ["Music Production", "Production musicale", "الإنتاج الموسيقي", "beat*|beatmak*|composition|compositeur*|arrangement|jingle*|music produc*|تلحين|توزيع موسيقي"],
    ["Podcast Editing", "Montage de podcasts", "مونتاج البودكاست", "podcast*|بودكاست"],
  ]),

  cat("Lifestyle", "Style de vie et loisirs", "نمط الحياة والترفيه", "camera", "loisir*|lifestyle|hobby|ترفيه|هوايات", [
    ["Photography", "Photographie", "التصوير الفوتوغرافي", "photograph*|photo|photos|shooting*|studio photo|photo produit|تصوير|مصور|تصاور|tsawer"],
    ["Fitness", "Sport et fitness", "الرياضة واللياقة", "sport*|fitness|musculation|personal trainer|coach sportif|coach sport|yoga|gym|رياضه|لياقه|مدرب رياضي"],
    ["Cooking", "Cours de cuisine et recettes", "دروس الطبخ", "cours de cuisine|recette*|cooking|chef|دروس طبخ|وصفات"],
    ["Travel & Guides", "Voyages et guides", "السفر والمرشدون", "voyage*|guide touristique|excursion*|randonnee*|omra|hadj|travel*|tour guide|سفر|مرشد سياحي|رحله*|عمره"],
    ["Gaming", "Jeux et e-sport", "الألعاب الإلكترونية", "gaming|gamer|esport*|e-sport*|playstation|ps4|ps5|ببجي|قيمينغ"],
  ]),
];

/** Product categories of the shop: [name, French, Arabic, search words]. */
export const PRODUCT_TAXONOMY = [
  ["Phones & Tablets", "Téléphones et tablettes", "الهواتف واللوحات", "telephone*|smartphone*|iphone*|samsung|xiaomi|redmi|tablette*|phone*|هاتف|هواتف|تيليفون"],
  ["Computers", "Informatique", "الحواسيب", "ordinateur*|pc|laptop*|imprimante*|clavier*|souris|ecran*|computer*|حاسوب|حواسيب|بيسي"],
  ["Electronics", "Électronique", "الإلكترونيات", "electroni*|casque*|ecouteur*|headphone*|montre connectee|tv|televiseur*|camera*|chargeur*|الكترونيات|سماعات|تلفاز|شاحن"],
  ["Home Appliances", "Électroménager", "الأجهزة المنزلية", "electromenager|frigo*|machine a laver|four|mixeur*|climatiseur*|appliance*|ثلاجه|غساله|فرن|خلاط"],
  ["Fashion & Clothing", "Mode et vêtements", "الأزياء والملابس", "vetement*|robe*|pantalon*|chemise*|veste*|jean*|casquette*|chapeau*|chaussure*|clothes|clothing|dress*|shirt*|trouser*|cap|hat|shoes|ملابس|حوايج|فستان|سروال|قميص|جاكيت|حذاء|قبعه"],
  ["Traditional Clothing", "Tenues traditionnelles", "الملابس التقليدية", "caftan*|karakou|gandoura*|burnous|djellaba|robe kabyle|chedda|قفطان|كاراكو|قندوره|برنوس|جلابه|شده"],
  ["Bags & Accessories", "Sacs et accessoires", "الحقائب والإكسسوارات", "sac*|bag*|valise*|portefeuille*|ceinture*|lunette*|glasses|wallet*|backpack*|cartable*|حقيبه|حقائب|شنطه|صاك|نظارات|محفظه|حزام"],
  ["Jewellery & Watches", "Bijoux et montres", "المجوهرات والساعات", "bijou*|bague*|collier*|bracelet*|montre*|jewel*|watch*|or 18|argent|مجوهرات|ذهب|فضه|ساعه|خاتم|سلسله"],
  ["Home & Furniture", "Maison et meubles", "المنزل والأثاث", "meuble*|table*|chaise*|lampe*|decoration|vaisselle|furniture|lamp*|chair*|اثاث|طاوله|كرسي|ديكور|اواني"],
  ["Carpets & Textiles", "Tapis et textiles", "الزرابي والمنسوجات", "tapis|couverture*|couette*|rideau*|drap*|carpet*|rug*|blanket*|زربيه|زرابي|بطانيه|ستائر|غطاء"],
  ["Handmade & Crafts", "Fait main et artisanat", "الصناعات اليدوية", "artisanat*|fait main|handmade|poterie|ceramique|vannerie|cuivre|craft*|pottery|صناعه يدويه|فخار|نحاس|سيراميك|تقليدي"],
  ["Food & Groceries", "Alimentation et terroir", "المواد الغذائية ومنتجات محلية", "miel|huile d'olive|datte*|deglet nour|epice*|confiture*|honey|olive oil|dates|spice*|food|عسل|زيت زيتون|تمر|دقله نور|توابل|ماكله"],
  ["Beauty & Health", "Beauté et santé", "الجمال والصحة", "cosmeti*|parfum*|creme*|savon*|maquillage|shampo*|perfume*|soap*|makeup|عطر|كريم|صابون|ماكياج|تجميل"],
  ["Kids & Toys", "Enfants et jouets", "الأطفال والألعاب", "jouet*|bebe*|enfant*|poussette*|toy*|baby|kids|العاب|اطفال|بيبي|عربه اطفال"],
  ["Books & Stationery", "Livres et papeterie", "الكتب والقرطاسية", "livre*|cahier*|roman*|stylo*|book*|notebook*|كتاب|كتب|كراس|ادوات مدرسيه"],
  ["Sports & Outdoors", "Sport et plein air", "الرياضة والهواء الطلق", "sport*|ballon*|velo*|camping|tente*|haltere*|bike*|رياضه|كره|دراجه|تخييم|خيمه"],
  ["Car Parts & Accessories", "Pièces et accessoires auto", "قطع غيار السيارات", "piece* auto|piece* detachee*|pneu*|batterie auto|jante*|autoradio|car part*|قطع غيار|بياس|عجلات"],
  ["Tools & Hardware", "Outillage et quincaillerie", "العدد والأدوات", "outil*|perceuse*|visseuse*|quincaillerie|tool*|drill*|ادوات|عتاد|شنيول"],
  ["Garden & Agriculture", "Jardin et agriculture", "الحديقة والفلاحة", "jardin*|plante*|graine*|arrosage|pot de fleur|plant*|seed*|نباتات|بذور|حديقه"],
  ["Digital Products", "Produits numériques", "المنتجات الرقمية", "ebook*|e-book*|template*|preset*|licence*|digital|numerique*|كتاب الكتروني|قوالب|منتج رقمي"],
  ["Other", "Autre", "أخرى", ""],
];
