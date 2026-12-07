# Intégration — `assurance-gestion-de-patrimoine-v2`

Deuxième version de la landing page « Gestion de Patrimoine », calquée sur le
design de `assurance-tns-pro-v2-adw` : photo pleine largeur, carte de
formulaire blanche à droite, boutons jaunes, bandeaux gris, pied de page bleu.

**Différence volontaire avec la v1 : aucun Google Tag Manager, aucun `dataLayer`,
aucun identifiant clic** (`gclid`, `gbraid`, `wbraid`, `msclkid`, `fbclid`,
`ttclid`). Le reste du contrat technique est identique : CRM HelloLead, Google
Sheets, vérification SMS, tracking `utm_*` / `ltm_*`.

- Dossier : `assurance-gestion-de-patrimoine-v2/`
- Page de confirmation : `assurance-gestion-de-patrimoine-v2/merci/` (noindex)
- Domaine cible : `https://assurance-gestion-de-patrimoine-v2.lp.comparateurpro.fr`

## Design repris de `assurance-tns-pro-v2-adw`

| Élément | Reprise |
|---|---|
| Hero | photo plein cadre (conseillère, bureau) + carte formulaire 550 px à droite |
| Carte | fond blanc, coins arrondis, ombre portée, largeur 550 px sur desktop |
| Titres | Poppins 700 ; texte courant Inter (Roboto en repli) |
| Boutons | jaune `#f7d827` pour « Continuer / Recevoir mon bilan », bordure grise pour « Précédent » |
| Accents | bleu `#0072cc` (progression, liens, pied de page) |
| Bandeaux | gris `#f5f5f5` pour le déroulé, blanc pour les leviers et la FAQ |
| Bandeau logos | logos existants conservés sans titre ni disclaimer visible, à la demande ; aucune relation commerciale n’est affirmée |
| Pied de page | fond bleu `#0072cc`, liens légaux en blanc |

Mobile : la carte du formulaire est déclarée en premier (`order: 1`) et la photo
est un simple fond (`position: absolute`) — le premier écran est le
questionnaire, le titre passe en dessous. La grille bascule en deux colonnes à
partir de 900 px.

## Contenu du dossier

| Fichier | Rôle |
|---|---|
| `index.html` | Landing page (HTML5 sémantique, SEO + JSON-LD FAQ) |
| `style.css` | Design v2, mobile d'abord, sans framework ni dépendance distante |
| `script.js` | Confort d'interface (header, apparitions douces, CTA flottant) — **aucune mesure d'audience** |
| `lead-handler.js` | Questionnaire multi-étapes, validation, CRM, Sheets, UTM — **sans GTM ni identifiant clic** |
| `verification-sms.js` | Vérification du mobile par SMS (module commun du dépôt) |
| `fonts-global.css` + `fonts/` | Poppins (titres) et Inter (texte), auto-hébergées |
| `img/photos/` | 4 photos réelles (Pexels), 2 tailles chacune |
| `img/hero-v2.jpg`, `hero-v2-900.jpg` | Photo du hero, 1600 px et 900 px |
| `merci/index.html` | Confirmation stand-alone, `noindex, nofollow` |
| `robots.txt`, `sitemap.xml` | Indexation de la LP, exclusion de `/merci/` |

## Proposition de valeur du hero : bascule au 1er janvier

Deux accroches cohabitent ; le formulaire reste le premier élément sur mobile :

| Période | Titre | Accroche |
|---|---|---|
| jusqu’au 31 décembre 2026 | Un bilan patrimonial gratuit pour préparer **2027** | Impôts, retraite, immobilier : faites le point avec un conseiller en gestion de patrimoine et repérez les pistes à étudier selon votre situation. |
| à partir du 1er janvier 2027 | Votre bilan patrimonial gratuit avec un conseiller | Fiscalité, retraite, immobilier, transmission : décrivez vos priorités et échangez sur les pistes à étudier selon votre situation, sans engagement. |

`script.js` choisit la variante à partir de l’année courante. La copie évite de
promettre une réduction d’impôt liée à une date et reste evergreen après 2027.
Le CTA « Commencer mon bilan gratuit » est visible sur desktop ; sur mobile, le
questionnaire et ses boutons de navigation restent prioritaires.

## Questionnaire (identique à la v1, moins la question « bilan avec un expert »)

La v2 pose **cinq questions** : situation professionnelle, plus de 5 000 € à
investir, épargne régulière, montant épargné (si Q4 = Oui) et objectif
principal. La question « Souhaitez-vous faire le point avec un expert… ? »
(`question_2` / `reponse_2`) a été **supprimée** : le questionnaire enchaîne
désormais Q1 → Q3.

Conséquences techniques :

- `data.qualification` repose sur deux conditions : plus de 5 000 € à investir
  (`reponse_2 = Oui`) **et** épargne régulière (`reponse_3 = Oui`). Règle
  identique en v1.
- Depuis l'alignement de la v1, les deux versions envoient exactement les mêmes
  clés, avec une **numérotation continue** de 1 à 4 : `question_1`,
  `question_2`, `question_3`, `question_3a`, `question_4` (la sous-question
  garde le suffixe `a`).
- `question_2` / `reponse_2` ne sont plus envoyés au CRM ni au Sheet ; ils
  disparaissent aussi de `questions_reponses`.


| Étape | Champ CRM | Question | Réponses |
|---|---|---|---|
| 1 | `reponse_1` | Situation professionnelle actuelle | Salarié · Chef d'entreprise · Profession libérale · Retraité · Autre statut |
| 2 | `reponse_2` | Souhaitez-vous faire le point avec un expert… | Oui / Non |
| 3 | `reponse_3` | Plus de 5 000 € à investir | Oui / Non |
| 4 | `reponse_4` | Possibilité d'épargner régulièrement | Oui / Non |
| 4a | `reponse_4a` | Montant épargné chaque mois | **Affichée uniquement si Q4 = Oui** (7 tranches) |
| 5 | `reponse_5` | Objectif principal | 6 réponses fournies |
| 6 | `prenom`, `nom`, `mail`, `telephone`, `consentement` | Coordonnées + case RGPD | — |

Le compteur affiche « Question n / total » (6 ou 7 selon Q4) et « x % ».
`question_N` / `reponse_N` reprennent le schéma maison ; le récapitulatif
`autre_info_fj` utilise les libellés courts.

## Identité CRM

| Réglage | Valeur |
|---|---|
| `formId` | `r48163925408311w` — **à enregistrer côté CRM** |
| `formName` | `gestion-patrimoine-v2-form` |
| Catégorie | `462` (Assurances), voir `tests/registre-formid.json` et `tools/migrer_formid.py` |
| Source | `LP GESTION DE PATRIMOINE` |
| `leadApiUrl` | `https://mc.hellolead.pro/.../get_information.php` (mode `nocors`) |
| `googleScriptUrl` | Apps Script du dépôt (réponse `{ "status": "ok" }` vérifiée) |

## Ce qui a été retiré (demande explicite)

| Élément | v1 | v2 |
|---|---|---|
| Conteneur Google Tag Manager | `GTM-53SH7D7F` (scripts + `noscript`) | **absent** |
| `dataLayer` / événement `formulaire_lead` | oui | **absent** |
| `lp_step_view` (mesure d'étape) | oui | **absent** |
| Identifiants clic | capturés et transmis au CRM / Sheets | **non capturés, non transmis** |
| Tracking UTM / LTM | oui | **conservé** (CRM + Sheets) |
| CRM, Sheets, SMS, RGPD | oui | **conservés** |

Le fichier `tests/pages-sans-gtm.json` n'est pas modifié (il décrit un autre
périmètre et son décompte est verrouillé à 99). La conformité « sans GTM » de
cette page est couverte par `tests/gestion-patrimoine-v2.test.cjs`.

## Tests

```
node --test tests/gestion-patrimoine-v2.test.cjs   # 14/14
node --test tests/gestion-patrimoine.test.cjs      # 13/13 (v1, contrôle croisé)
```

Les tests v2 vérifient : absence de GTM / `dataLayer` / clés clic ; formulaire
prioritaire sur mobile ; cohérence du hero, des repères de marque, des sept
fiches de solutions et des 11 FAQ (JSON-LD inclus) ; parcours Q4 = Non puis
Q4 = Oui, champs, SMS, tracking UTM, CRM / Sheets et confirmation.

## Photos

| Fichier | Sujet | Source |
|---|---|---|
| `img/hero-v2.jpg` (1600 px) / `hero-v2-900.jpg` | conseillère à son bureau | visuel du dépôt (`assurance-tns-pro-v2-adw/img/hero-background.jpg`) |
| `img/photos/immobilier-880.jpg` / `-560.jpg` | remise de clés | Pexels — photo 8293700 |
| `img/photos/transmission-880.jpg` / `-560.jpg` | couple senior et conseillère | Pexels — photo 8441778 |

## Vérification SMS : numéro verrouillé

Une fois le code validé, le champ téléphone passe en `readOnly` : il reste
lisible et envoyé avec le formulaire, mais n'est plus modifiable
(`aria-readonly="true"`, fond grisé, curseur interdit). Toute frappe est
annulée (`beforeinput`, `keydown`, `paste`, `drop`) et, si une écriture
programmatique passe malgré tout (autofill, extension), la valeur vérifiée est
restaurée et le verrou conservé. Le verrou n'est levé que par `resetAll()`.

## Bandeau assureurs : dix logos, tailles bornées

### Logo AXA : le fichier officiel fourni par le client

Le logo d'origine était celui de l'entité néerlandaise (**AXA
Verzekeringen**), avec la mention « VERZEKERINGEN » sous le carré.
Le client a déposé le fichier officiel `axa-logo-solid-rgb-1.svg` (carré
bleu `#00008F`, barre rouge `#FF1721`, lettrage blanc) à la racine du
dossier v2.

Ce SVG est conservé tel quel comme source de référence. Il est rasterisé
en `img/marques/axa.png` (224×224, fond transparent) — le reste du bandeau
étant en PNG et le CSS pilotant la hauteur. Les deux `<img>` du ticker
portent `width="112" height="112"`.

### Dix assureurs

Le bandeau affiche **dix assureurs**, chacun dupliqué dans les deux
groupes de la piste :

AXA · Allianz · MMA · Macif · Garance · AREAS · Generali · GAN ·
SwissLife · Prévoir

Les cinq derniers ont été ajoutés à la demande du client. Sources :

| Marque | Fichier | Source |
|---|---|---|
| AREAS | `areas.png` | site officiel areas.fr (logo vectoriel) |
| Generali | `generali.png` | presse.generali.fr |
| GAN | `gan.png` | worldvectorlogo (logo GAN Assurances) |
| SwissLife | `swisslife.png` | brandfetch swisslife.fr |
| Prévoir | `prevoir.png` | newsassurancespro.com |

Le bandeau étant **sur fond blanc**, les logos à fond blanc s'y fondent
sans détourage (pas de bord visible).

### Une seule taille pour les dix logos

Les dix logos sont préparés sur un **canevas commun de 240×150** (ratio
1,6), le visuel y étant centré et redimensionné à **surface optique
égale** (~11 000 px² de contenu). C'est ce qui les rend réellement de la
même taille : un simple « même hauteur » aurait laissé Allianz (ratio
3,8:1) écraser AXA (ratio 1,1:1) et GAN (0,8:1).

Côté CSS il n'y a donc plus qu'un gabarit, sans cas particulier :

| Palier | Taille affichée |
|---|---|
| mobile (≤ 559 px) | 74 × 46 px |
| base | 104 × 65 px |
| grand écran (≥ 900 px) | 126 × 79 px |

La classe `.ticker__logo--compact` (réservée au MMA) et les plafonds
`max-width` ont été supprimés : les dix marques partagent désormais le
même traitement. Couverture de la boucle vérifiée jusqu'à 3840 px.

## Champ « Société » (obligatoire)

L'étape coordonnées comporte un champ **Société** (`name="societe"`,
`autocomplete="organization"`, 120 caractères), placé après le code postal.
Il est **obligatoire** : `required` sur la balise et validation dans
`lead-handler.js` (« Indiquez le nom de votre société. »). Tous les champs de
l'étape coordonnées sont désormais obligatoires.

## Réponses combinées transmises au CRM

En plus des paires `question_1`/`reponse_1`, `question_2`/`reponse_2`…, le
payload CRM porte un champ **`questions_reponses`** qui réunit toutes les
questions et réponses du formulaire, une par ligne, dans l'ordre du parcours :

```
Situation professionnelle : Chef d'entreprise, salarié ou non salarié
Bilan avec un expert : Oui
Plus de 5 000 € à investir : Oui
Épargne régulière : Oui
Épargne mensuelle : De 200 € à 300 €
Objectif principal : Investir dans l'immobilier
```

Le même contenu alimente `autre_info_fj` (déjà utilisé par le Sheet, colonne
« enjeu ») et la colonne `questions_reponses` du Sheet.

## Bannière de consentement cookies

Même bannière que la v1 (`#content-cookie` + modale `#content-cookie-modal`),
aux couleurs de la v2. Le choix est enregistré dans le cookie
**`user_cookie_preferences`** (JSON encodé, 365 jours, `path=/`,
`SameSite=Lax`), relu par `lead-handler.js` et exposé via
`lpLead.tracking().preferences`.

**Contrat v2 respecté** : aucun `dataLayer`, aucun `gtag`, aucun conteneur GTM.
Le cookie est posé et les préférences sont lisibles, mais aucune balise de
mesure n'est appelée.

## Typographie : ponctuation jamais orpheline

Les espaces avant `?`, `!`, `;`, `:` et `»` sont des espaces insécables
(`U+00A0`), ainsi que l'espace qui suit ces signes : un signe de ponctuation ne
peut plus passer seul à la ligne. Les blocs de texte courants
(`.step__question`, `.step__hint`, `.choice__label`, `.field__label`,
`.consent`, `.field__error`, `.form-status`, `.form-note`, messages SMS)
reçoivent `text-wrap: pretty`, `overflow-wrap: break-word`, `hyphens: none` et
`orphans`/`widows: 2`.

## Mise à jour CRO / UX — 2026-12-07

- Hero recentré sur le bilan gratuit, l’accompagnement et la préparation des
  projets 2027 ; CTA desktop relié à l’ancre de formulaire existante. Le
  sélecteur du header collant est réaligné sur `.lp-header` pour le défilement.
- Bandeau de logos conservé sans titre ni disclaimer visibles, à la demande ;
  aucun partenariat ou référencement n’est explicitement revendiqué.
- Parcours après formulaire explicité et rôle du conseiller décrit sans ajouter
  de diplôme, certification ou témoignage non vérifiable.
- La carte Relance Logement / « Jeanbrun » reprend le fonctionnement, les dates
  d’achat et l’exemple de déduction fournis par le client ; elle reste soumise
  aux conditions indiquées et à une vérification réglementaire avant diffusion.
  Denormandie, LMNP, déficit foncier, PER, assurance-vie et PEA restent décrits
  avec leur intérêt potentiel et leurs limites.
- Les fiches sont ordonnées avec l’épargne, la retraite et le PEA en premier,
  puis l’immobilier et la fiscalité.
- FAQ visible et JSON-LD synchronisés (11 questions). Les formulaires, champs,
  étapes, CRM, Sheets, SMS, consentement, tracking UTM et contrat « sans GTM »
  n’ont pas été modifiés.

### Validations métier / réglementaires restant nécessaires

- Confirmer le texte applicable, la dénomination officielle, les dates du 21
  février 2026 au 31 décembre 2028, l’éligibilité du logement et des travaux,
  le niveau de loyer, le montant déductible et l’exemple 250 000 € / 7 000 €.
- Confirmer les droits d’utilisation des dix logos et la nature des relations
  commerciales éventuelles ; aucun partenariat n’est revendiqué dans le texte
  visible de la page.
- Valider le statut, les qualifications, la rémunération et les éventuels liens
  commerciaux du conseiller avant d’afficher une preuve de compétence plus
  précise.
- Faire relire les résumés fiscaux (notamment LMNP, déficit foncier, Denormandie,
  PER et PEA) à la date de mise en ligne ; aucun rendement ni économie d’impôt
  n’est garanti.
- Aucun témoignage client n’est ajouté faute de preuve d’authenticité et
  d’autorisation de diffusion.

## Avant mise en ligne

- [ ] Enregistrer `r48163925408311w` côté CRM HelloLead (catégorie 462) et
      vérifier le routage du formulaire `gestion-patrimoine-v2-form`.
- [ ] Test réel de bout en bout (CRM + Sheets + SMS) sur le domaine final.
- [ ] Vérifier qu'aucun conteneur n'est injecté par un script externe : c'est
      l'intérêt de cette version, elle ne doit pas être « corrigée » par erreur.
- [ ] Vérifier `../mentions-legales/` et la politique de confidentialité sur le
      domaine final.
- [ ] Contrôler le rendu mobile (Android) : le formulaire doit rester le
      premier élément visible.
