# Guide d'annotation (annotateurs)

> Traduction de la version anglaise (`en.md`), pas encore relue par un locuteur natif. En cas de doute, la version anglaise fait foi.

Vous recevez deux fichiers à remplir dans un tableur (LibreOffice, Excel ou Google Sheets), puis à enregistrer
en CSV : `<vous>-relevance.csv` et `<vous>-needs.csv`. Travaillez seul : ne regardez pas les annotations des
autres. On ne vous dit pas quel système a trouvé quel freelance, et l'ordre des lignes ne veut rien dire.

## 1. Pertinence (fichier `-relevance.csv`, colonne `relevance_0_3`)

Pour chaque ligne : ce freelance est-il quelqu'un que le client devrait contacter pour **cette** demande, en
jugeant uniquement sur le profil ?

| Note | Signification |
|---|---|
| 3 | Convient bien : fait exactement ce type de travail, et peut se déplacer chez le client quand le travail est sur place |
| 2 | Pourrait le faire : le bon métier avec une limite (une autre wilaya pour un travail sur place, un profil plus large) |
| 1 | Lié, mais on ne l'engagerait pas normalement pour cela |
| 0 | Pas pertinent |

- Jugez le profil, pas le nom ni la langue dans laquelle il est écrit. Un profil en français peut convenir à une demande en darija.
- Le travail sur place (plomberie, électricité, bâtiment, couture…) dépend de la distance. Le travail à distance (web, design, traduction) non.
- Hésitation entre deux notes : choisissez la plus basse et écrivez une remarque.
- Impossible de juger (vous ne comprenez pas la demande, par exemple) : laissez la case **vide**. Ne devinez jamais.

Certaines demandes listent **tous** les freelances au lieu d'une sélection. Annotez-les de la même façon : elles
mesurent ce que la sélection aurait manqué.

## 2. Besoins et détails (fichier `-needs.csv`), une ligne par demande

| Colonne | Quoi écrire |
|---|---|
| `needs` | Les métiers demandés, avec les identifiants de `concepts.csv`, séparés par `\|` (ex. `web\|graphic`). `-` si aucun métier de la liste. Métier absent de la liste : `-` et décrivez-le dans la remarque |
| `wilaya` | La wilaya où se fait le travail, par nom ou numéro (ex. `Blida` ou `9`). `-` si la demande ne le dit pas |
| `on_site` | `oui` si le travail doit être fait sur place (chez le client), `non` s'il peut être fait à distance |
| `budget_dzd` | Le budget en dinars, en nombre simple (ex. `15000`). Convertissez « 1,5 million » en anciens centimes = `15000` seulement si la demande est claire ; si c'est ambigu, écrivez `-` et expliquez dans la remarque. `-` si aucun budget n'est donné |
| `deadline` | `oui` si la demande donne une date ou un délai (« avant le Ramadan », « dans 2 semaines »), sinon `non` |

Laissez une case vide si vous ne pouvez pas décider : elle ne sera pas comptée.

## Confidentialité

Les demandes et les profils ont été anonymisés avant de vous être envoyés. Si vous voyez encore un nom, un
numéro de téléphone, une adresse ou quoi que ce soit qui identifie quelqu'un, arrêtez-vous et prévenez le
coordinateur. Ne copiez les fichiers nulle part ailleurs.
