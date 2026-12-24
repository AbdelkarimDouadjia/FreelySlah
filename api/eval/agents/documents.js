// Eighteen documents for the document reader, written and labelled by the project's authors (six per
// language) and used to correct its rules. They are examples, not real clients' documents, and nobody else checked the labels.
//   [[must|…]] [[must_not|…]] [[should|…]] [[listed|…]] [[open|…]]   a sentence and what it is
//   [[date:2027-03-15|…]] [[DZD:150000|…]]                           a date and an amount
// Sentences left unlabelled ask for nothing. Some requirements are worded on purpose in ways the
// rules do not know, as people do.
export const DOCUMENTS = [
  { id: "en-shop", language: "en", text: `# Online shop for a pottery workshop
We make pottery in Nedroma and sell at markets.

## Requirements
- [[listed|Catalogue with 60 products]]
- [[must|Customers must be able to pay on delivery]]
- [[must_not|The shop must not show prices to visitors who are not signed in]]
- [[should|Ideally, a page about the workshop]]

## Budget and dates
The budget is [[DZD:180000|180 000 DA]], paid in two parts.
[[must|The shop must open before [[date:2027-04-01|1 April 2027]].]]
[[open|The name of the shop is to be confirmed.]]` },
  { id: "en-app", language: "en", text: `SCOPE OF WORK
This agreement is between the client and the developer.
[[must|The developer shall deliver the source code with the application.]]
[[must|The application has to work without an internet connection.]]
[[must|We expect the app to open in under three seconds.]]
[[should|It should support Arabic and French.]]
[[must_not|The developer may not reuse the client's data.]]

PAYMENT
A first payment of [[DZD:90000|90,000 DZD]] is made on [[date:2027-01-15|15/01/2027]].
The rest, [[DZD:210000|210,000 DZD]], follows the final delivery.
[[open|Hosting: TBD]]` },
  { id: "en-translation", language: "en", text: `Translation of a user manual

The manual has 80 pages, in French.
[[must|All technical terms need to follow the attached glossary.]]
[[must|Please deliver the translation as a Word file.]]
[[must_not|Do not translate the product names.]]
[[should|It would be nice to have a short list of the terms you were unsure about.]]
Delivery: [[date:2027-02-10|February 10, 2027]].
Price agreed: [[USD:450|$450]].
[[open|Who will review the Arabic version?]]` },
  { id: "en-video", language: "en", text: `Promotional video

What we need:
- [[listed|A 60-second video for social networks]]
- [[listed|A shorter version of 15 seconds]]
- [[listed|Subtitles in Arabic]]

The shooting takes place in Oran on [[date:2027-05-12|2027-05-12]].
[[must|A drone permit is required.]]
[[must|The music has to be free of rights.]]
[[must_not|Faces of children cannot appear.]]
Our last video cost [[DZD:95000|95000 DA]]. That was in 2024.` },
  { id: "fr-bakery", language: "fr", text: `CAHIER DES CHARGES

1. Contexte
Notre boulangerie est ouverte depuis 1998.

2. Exigences
- [[must|Le site doit être disponible en français et en arabe.]]
- [[listed|Commande de gâteaux en ligne]]
- [[must_not|Le client ne doit pas créer de compte.]]
- [[should|Idéalement, un tableau de bord simple.]]

3. Budget et délais
Le budget est de [[DZD:150000|150 000 DA]].
[[must|La mise en ligne est exigée avant le [[date:2027-03-15|15 mars 2027]].]]
[[open|Le nom de domaine est à définir.]]` },
  { id: "fr-app", language: "fr", text: `Application de livraison à Oran

Fonctionnalités :
- [[listed|Suivi du livreur sur une carte]]
- [[listed|Paiement à la livraison]]
- [[listed|Historique des commandes]]

[[must|L'application devra fonctionner sur Android 10 et plus.]]
[[must|Il faut prévoir une version pour les commerçants.]]
[[must|Le prestataire s'engage à corriger les défauts pendant trois mois.]]
[[must_not|Les données des clients ne doivent jamais être vendues.]]
Acompte de [[DZD:120000|120.000 DA]] à la signature, le [[date:2027-01-05|05/01/2027]].
[[open|Qui fournit les photos des produits ?]]` },
  { id: "fr-logo", language: "fr", text: `Identité visuelle d'une coopérative

La coopérative regroupe vingt productrices d'huile d'olive de Tizi Ouzou.

Livrables
[[listed|Un logo en deux versions]]
[[listed|Une charte graphique]]
[[listed|Des étiquettes pour trois tailles de bouteille]]

[[must|Le logo doit rester lisible en noir et blanc.]]
[[should|Il serait souhaitable de voir trois propositions.]]
[[must_not|Il est interdit d'utiliser des images générées sans le dire.]]
Remise des fichiers : [[date:2027-06-30|30 juin 2027]]. Montant : [[EUR:600|600 €]].` },
  { id: "fr-contract", language: "fr", text: `CONTRAT DE PRESTATION

Article 1 : Objet
Le prestataire réalise un site vitrine de cinq pages.

Article 2 : Obligations
[[must|Le prestataire doit remettre les accès au client.]]
[[must|Le client fournira les textes avant le [[date:2027-02-01|1er février 2027]].]]
[[must_not|Aucune sous-traitance n'est autorisée sans accord écrit.]]
[[must|Toute modification est obligatoirement écrite.]]

Article 3 : Prix
Le prix est fixé à [[DZD:75000|75000 DA]].
[[open|Les pénalités de retard restent à préciser.]]` },
  { id: "ar-school", language: "ar", text: `موقع لمدرسة خاصة

المتطلبات:
- [[listed|صفحة لكل مستوى دراسي]]
- [[listed|استمارة تسجيل إلكترونية]]
- [[must|يجب أن يعمل الموقع على الهاتف]]
- [[must_not|لا يجوز نشر صور التلاميذ]]

الميزانية [[DZD:200000|200000 دج]].
[[must|التسليم مطلوب قبل [[date:2027-08-20|20 أوت 2027]].]]
[[open|هل نحتاج إلى نسخة بالفرنسية؟]]` },
  { id: "ar-app", language: "ar", text: `تطبيق لحجز المواعيد عند الأطباء

عيادتنا في سطيف وتستقبل خمسين مريضًا في اليوم.
[[must|يجب أن يتلقى المريض تذكيرًا قبل الموعد.]]
[[must|من الضروري حماية بيانات المرضى.]]
[[should|يفضل أن يكون التطبيق بالعربية والفرنسية.]]
[[must_not|يمنع إرسال البيانات إلى شركات أخرى.]]
[[must|نريد أن يستطيع الطبيب تغيير مواعيده بنفسه.]]
الدفعة الأولى [[DZD:60000|60 000 دج]] يوم [[date:2027-01-10|10 جانفي 2027]].
[[open|مكان الاستضافة غير محدد.]]` },
  { id: "ar-book", language: "ar", text: `تصميم غلاف كتاب للأطفال

الكتاب من أربعين صفحة وموجه لأطفال بين ست وتسع سنوات.

المخرجات:
- [[listed|غلاف أمامي وخلفي]]
- [[listed|ملف جاهز للطباعة]]

[[must|لا بد من ذكر اسم الرسام على الغلاف.]]
[[should|يستحسن استعمال ألوان دافئة.]]
[[must_not|لا يجب استعمال صور محمية بحقوق.]]
السعر [[DZD:35000|35000 دينار]] والتسليم في [[date:2027-03-03|2027-03-03]].` },
  { id: "ar-shop", language: "ar", text: `متجر إلكتروني للملابس التقليدية

نبيع القفطان والكاراكو في تلمسان.
[[must|يلزم إضافة الدفع عند الاستلام.]]
[[must|على المتجر أن يعرض الأسعار بالدينار.]]
[[should|ينبغي أن تكون الصور كبيرة.]]
[[must_not|ممنوع نشر رقم هاتف صاحبة المتجر.]]
كلفنا المتجر السابق [[DZD:80000|80000 دج]] سنة 2023.
[[open|موعد الافتتاح يحدد لاحقًا.]]` },
  // these six were unseen at first: 24 of 39 requirements were found before the rules were corrected with them
  { id: "en-site", language: "en", text: `Website for a language school

Background
The school teaches 300 students in Annaba and opened a second building last year.

Deliverables
- [[listed|Five pages: home, courses, teachers, prices, contact]]
- [[listed|A form to book a trial lesson]]

Details
[[must|The site must load well on slow connections.]]
[[must|Teachers need to be able to change their own timetable.]]
[[must|Payment by Edahabia card is mandatory.]]
[[should|The colours should stay close to our current logo.]]
[[must_not|Never publish the students' names.]]
We pay [[DZD:140000|140 000 DA]] in total, half on [[date:2027-02-01|1 February 2027]].
[[open|The photos still have to be agreed.]]` },
  { id: "en-data", language: "en", text: `Cleaning a customer file

You receive an Excel file of 12,000 lines.
[[must|Remove every duplicate customer.]]
[[must|Phone numbers must follow the format 0X XX XX XX XX.]]
[[must|You are required to sign a confidentiality agreement.]]
[[must_not|The file must never leave your computer.]]
[[should|If possible, add the wilaya when it is missing.]]
Deadline: [[date:2027-01-20|20.01.2027]]. Fee: [[DZD:25000|25.000 DA]].` },
  { id: "fr-event", language: "fr", text: `Organisation d'un salon du livre

Prestations attendues :
• [[listed|Plan de la salle]]
• [[listed|Affiches et invitations]]
• [[listed|Accueil des auteurs]]

[[must|Le prestataire est tenu de respecter le règlement de la salle.]]
[[must|Une assurance est obligatoire.]]
[[must|Les affiches doivent être prêtes le [[date:2027-04-10|10 avril 2027]].]]
[[must_not|Il ne faut pas dépasser 400 visiteurs en même temps.]]
[[should|Nous aimerions une traduction en arabe des invitations.]]
Budget total : [[DZD:1200000|1 200 000 DA]].
[[open|Le nombre d'auteurs reste à confirmer.]]` },
  { id: "fr-software", language: "fr", text: `Logiciel de gestion de stock

Nous avons trois dépôts à Blida.

Besoins
1. [[listed|Entrées et sorties par code-barres]]
2. [[listed|Alerte quand un produit manque]]

[[must|Le logiciel doit fonctionner même sans internet.]]
[[must|Chaque utilisateur aura son propre mot de passe.]]
[[must|La formation de l'équipe est incluse dans le prix.]]
[[must_not|Les prix d'achat ne sont pas visibles par les vendeurs.]]
[[should|Il serait bien d'avoir un rapport par mois.]]
Prix : [[DZD:350000|350 000 dinars]], livraison le [[date:2027-09-15|15/09/2027]].` },
  { id: "ar-film", language: "ar", text: `فيلم قصير عن صناعة الفخار

نطاق العمل:
- [[listed|تصوير يومين في الورشة]]
- [[listed|مونتاج فيلم من خمس دقائق]]

[[must|يجب تسليم الملفات الأصلية بعد المونتاج.]]
[[must|يلتزم المصور باحترام مواعيد الورشة.]]
[[must_not|لا يسمح بتصوير الحرفيين دون موافقتهم.]]
[[should|من الأفضل إضافة ترجمة إلى الفرنسية.]]
الأجر [[DZD:110000|110000 دج]] ويبدأ التصوير يوم [[date:2027-04-05|5 أفريل 2027]].
[[open|هل نستعمل موسيقى محلية؟]]` },
  { id: "ar-menu", language: "ar", text: `تصميم قائمة طعام لمطعم

المطعم في بجاية ويقدم أطباق السمك.
المطلوب:
- [[listed|قائمة من أربع صفحات]]
- [[listed|نسخة رقمية برمز QR]]

[[must|يجب أن تكون الأسعار واضحة.]]
[[must|لازم التصميم يكون بالعربية والفرنسية.]]
[[must_not|لا تستعمل صورًا من الإنترنت.]]
[[should|نفضل الألوان الزرقاء.]]
الثمن [[DZD:18000|18 000 دج]]، والتسليم يوم [[date:2027-02-14|14/02/2027]].
[[open|عدد الأطباق سيتم تحديده لاحقًا.]]` },
];
