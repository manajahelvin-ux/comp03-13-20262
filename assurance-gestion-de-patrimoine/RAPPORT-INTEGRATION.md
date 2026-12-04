# Intégration — `assurance-gestion-de-patrimoine`

Landing page d'acquisition « Gestion de Patrimoine » pour **Comparateur Pro**.
Même contrat technique que les LP du dépôt (CRM HelloLead, Google Sheets, GTM,
vérification SMS, tracking UTM/gclid/msclkid), mais page **autonome** : aucun
export Webflow, aucun jQuery, aucun `script.js` de 1,4 Mo.

- Dossier : `assurance-gestion-de-patrimoine/`
- Page de confirmation : `assurance-gestion-de-patrimoine/merci/` (noindex)
- Domaine cible : `https://assurance-gestion-de-patrimoine.lp.comparateurpro.fr`

## Contenu du dossier

| Fichier | Rôle |
|---|---|
| `index.html` | Landing page complète (HTML5 sémantique, SEO + JSON-LD FAQ) |
| `style.css` | Design premium marine/or, mobile d'abord, sans framework |
| `script.js` | Confort d'interface : header, apparitions douces, CTA flottant, `lp_step_view` |
| `lead-handler.js` | Questionnaire multi-étapes, validation, CRM, Sheets, tracking, GTM |
| `verification-sms.js` | Vérification du mobile par SMS (copie du module commun du dépôt) |
| `fonts-global.css` + `fonts/` | Poppins auto-hébergée (aucun appel Google Fonts) |
| `img/` | Logo Comparateur Pro (PNG), favicon |
| `img/photos/` | 8 photos éditoriales réelles (Pexels, libres de droits), 2 tailles chacune |
| `merci/index.html` | Confirmation stand-alone, `noindex, nofollow` |
| `robots.txt`, `sitemap.xml` | Indexation de la LP, exclusion de `/merci/` |

Poids total du dossier : **≈ 580 Ko** (dont ≈ 240 Ko de photos, 8 fichiers).
Aucune requête bloquante hors Google Tag Manager.

## Questionnaire (strictement celui fourni)

| Étape | Champ CRM | Question | Réponses |
|---|---|---|---|
| 1 | `reponse_1` | Situation professionnelle actuelle | Salarié · Chef d'entreprise · Profession libérale · Retraité · Autre statut |
| 2 | `reponse_2` | Souhaitez-vous faire le point avec un expert… | Oui / Non |
| 3 | `reponse_3` | Plus de 5 000 € à investir | Oui / Non |
| 4 | `reponse_4` | Possibilité d'épargner régulièrement | Oui / Non |
| 4a | `reponse_4a` | Montant épargné chaque mois | **Affichée uniquement si Q4 = Oui** (7 tranches) |
| 5 | `reponse_5` | Objectif principal | 6 réponses fournies |
| 6 | `prenom`, `nom`, `mail`, `telephone`, `consentement` | Coordonnées + case RGPD | — |

- Une question par écran, boutons de sélection, progression visuelle
  (« Étape n / total » et « x % réalisé ») : le total passe de 6 à 7 étapes
  selon Q4, sans que le visiteur ne voie d'étape sautée.
- Aucune réponse → impossible d'avancer ; retour arrière conservant les choix.
- Le champ `consentement` est **obligatoire** (case RGPD avec lien vers la
  politique de confidentialité du dépôt).
- Qualification interne envoyée au CRM (`qualification` = `qualifie` si
  Q2 = Oui **et** Q3 = Oui, sinon `non_qualifie`) : routage prioritaire possible
  côté CRM, jamais affichée au visiteur.
- `question_N` (libellé complet) et `reponse_N` sont transmis selon le schéma
  maison ; le récapitulatif `autre_info_fj` utilise des libellés courts
  (`data-short`) pour rester lisible dans le CRM.

## Photographies

Les visuels sont de vraies photos (aucune illustration abstraite), recadrées et
compressées à deux largeurs pour rester légères sur mobile :

| Fichier | Sujet | Source |
|---|---|---|
| `signature-960.jpg` / `signature-560.jpg` | signature d'un dossier (bandeau desktop) | Pexels — photo 8293700 |
| `immobilier-880.jpg` / `-560.jpg` | remise de clés, achat immobilier | Pexels — photo 8293700 |
| `transmission-880.jpg` / `-560.jpg` | couple senior et conseillère | Pexels — photo 8441778 |
| `conseil-800.jpg` / `-520.jpg` | conseillère avec une cliente | Pexels — photo 8124195 |

Chaque photo est servie en `srcset`/`sizes` avec `loading="lazy"`. Sur mobile, la
photo du bandeau n'est pas affichée : le formulaire reste le premier élément.

## Identité CRM

| Réglage | Valeur |
|---|---|
| `formId` | `p31854860271594g` — **à enregistrer côté CRM** |
| `formName` | `gestion-patrimoine-form` |
| Catégorie | `462` (Assurances), voir `tests/registre-formid.json` et `tools/migrer_formid.py` |
| `source` de secours | `LP GESTION DE PATRIMOINE` |
| CRM | `https://mc.hellolead.pro/mon_compte/api/webflow/get_information.php` |
| Transport CRM | `nocors` (sendBeacon / fetch `text/plain`), `cors` possible via `window.UBE_CONFIG_OVERRIDE` |
| Google Sheets | Apps Script partagé AGV/AMR (`…/exec`) utilisé par les LP du dépôt |

Le lead part en parallèle vers le CRM (enveloppe `{payload:{formId,id,data}}`)
et vers Sheets (champs plats). Le « Merci » n'apparaît que si **au moins une**
livraison est confirmée (réponse JSON `status:"ok"`) ; un `sendBeacon` accepté
ne prouve rien et laisse le formulaire en échec avec un message clair.
Chaque formulaire expose `form.lpLead` / `form.smsVerification`, et la page
`window.lpLead`.

## Vérification SMS

Le module commun (`verification-sms.js`, SMS Partner / HelloLead) bloque
l'envoi tant que le mobile (06/07) n'est pas vérifié par le code à 6 chiffres.
Le champ `telephone_verifie` part à `oui`/`non` dans le CRM et dans Sheets.
La vérification est **comptée dans l'audit du dépôt** (`tools/audit_fonctionnalites.py`
→ la page apparaît « équipée »).

## Questionnaire aligné sur la v2

La question « Souhaitez-vous faire le point avec un expert… ? » a été
**retirée** de la v1, comme en v2 : le parcours enchaîne désormais
**Q1 → Q3** et compte cinq questions (plus la sous-question Q4a).

Les deux versions envoient donc exactement les mêmes clés au CRM, avec une
**numérotation continue** de 1 à 4 :

`question_1`, `reponse_1`, `question_2`, `reponse_2`, `question_3`,
`reponse_3`, `question_3a`, `reponse_3a`, `question_4`, `reponse_4`
(plus `questions_reponses` et `autre_info_fj`).

| Étape | Question | Clé |
|---|---|---|
| 1 | Situation professionnelle | `question_1` / `reponse_1` |
| 2 | Plus de 5 000 € à investir | `question_2` / `reponse_2` |
| 3 | Épargne régulière | `question_3` / `reponse_3` |
| 3a | Montant épargné (si Q3 = Oui) | `question_3a` / `reponse_3a` |
| 4 | Objectif principal | `question_4` / `reponse_4` |

**Qualification** (identique dans les deux versions) : le lead est
`qualifie` s'il dispose de plus de 5 000 € à investir (`reponse_2 = Oui`)
**et** s'il épargne régulièrement (`reponse_3 = Oui`).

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

Reprise de la bannière de l'originale Comparateur Pro, aux couleurs de la page
(`#content-cookie` + modale `#content-cookie-modal`). Le choix est enregistré
dans le cookie **`user_cookie_preferences`** (JSON encodé, 365 jours,
`path=/`, `SameSite=Lax`) — cookie déjà lu par `lead-handler.js` et exposé via
`lpLead.tracking().preferences`. Chaque enregistrement pousse
`cookie_preferences_updated` dans le dataLayer et met à jour le Consent Mode V2
(`gtag('consent', 'update')`).

- Trois catégories : Essentiels (toujours actifs, non décochables), Analytiques,
  Marketing.
- Actions : Accepter, Gérer les préférences, Continuer sans accepter, Enregistrer
  les préférences, Accepter tout, Refuser tout, Fermer.
- Fermer la modale sans choisir ne pose aucun cookie et ramène à la bannière.
- Bannière masquée par défaut en CSS : elle ne s'affiche que si `script.js`
  s'exécute et qu'aucun choix n'est encore enregistré.

## Tracking

- Collecte : `utm_source/medium/campaign/content/term/id/category/user`,
  `ltm_source/category/typ/user`, `gclid`, `gbraid`, `wbraid`, `msclkid`,
  `fbclid`, `ttclid` — **query et fragment**, mémorisés en `sessionStorage`.
- Révision 10/11/2026 du dépôt : collecte et transmission **sans condition de
  consentement** (les préférences cookies restent lisibles via
  `lpLead.tracking().preferences` pour l'affichage et un refus a posteriori).
- GTM `GTM-53SH7D7F` : événement `formulaire_lead` à la confirmation, avec
  `form_id`, `lead_type: gestion_patrimoine`, `qualification`, `user_data`
  (conversions améliorées : e-mail, téléphone E.164, prénom/nom), UTM et click IDs.
  Étape affichée : `lp_step_view` (aucune donnée personnelle).
- URLs de test :
  ```
  https://assurance-gestion-de-patrimoine.lp.comparateurpro.fr/?utm_source=google&utm_medium=cpc&utm_campaign=test_patrimoine&gclid=TEST123&msclkid=MS456
  ```

## Conversion et mobile

- **Formulaire en premier en haut de page sur mobile** (ordre CSS
  `order: 1`, aucun défilement avant la première question) ; le titre H1 et les
  arguments suivent immédiatement sous le formulaire.
- Sur ordinateur : H1 à gauche, formulaire à droite (`position: sticky`).
- CTA flottant sur mobile quand le formulaire sort de l'écran.
- Une question par écran (conseil demandé), cibles tactiles ≥ 44 px,
  champs à 16 px (pas de zoom iOS), `prefers-reduced-motion` respecté.

## SEO / performance

- `<title>`, meta description, canonical, Open Graph, Twitter Card, JSON-LD
  (`WebPage` + `FAQPage`), un seul `h1`, structure `main`/`sections`/`h2`.
- Polices locales préchargées, logo préchargé avec `fetchpriority="high"`,
  images dimensionnées, `defer` sur les scripts, aucune dépendance distante
  autre que GTM.
- `robots.txt` + `sitemap.xml` fournis ; `/merci/` en `noindex`.

## Mise en production — checklist

- [ ] Enregistrer `p31854860271594g` côté CRM HelloLead (catégorie 462) et
      envoyer un **lead réel de test** ; vérifier sa réception.
- [ ] Vérifier la réception dans Google Sheets (colonnes `solution`, `enjeu`,
      `qualification`, `reponse_4a`).
- [ ] Tester un parcours complet avec un vrai numéro mobile (SMS reçu,
      code vérifié, « Merci » affiché).
- [ ] Aperçu GTM : `formulaire_lead` (une seule fois), `lp_step_view`,
      conversions améliorées `user_data`.
- [ ] Contrôle Lighthouse mobile (performance, accessibilité, SEO) sur le
      domaine final ; comparer avec les LP existantes.
- [ ] Vérifier les liens `../mentions-legales/` et
      `../politique-de-confidentialite-donnees-personnelles/` sur le domaine final.
- [ ] Si la LP est embarquée en iframe Webflow : renseigner `publicLandingPath`
      et tester la collecte d'URL publique.
- [ ] Facultatif : activer une redirection vers `/merci/` en ajoutant
      `data-redirect="../merci/"` sur la balise `<form>` (la confirmation
      intégrée reste le comportement par défaut, plus favorable à la conversion).

## QA automatisée

```sh
npm ci --prefix tests
node --test tests/gestion-patrimoine.test.cjs
```

8 tests couvrent : structure SEO/GTM, questionnaire exact et Q4a conditionnelle,
navigation et validation étape par étape, parcours Q4 = Non, coordonnées +
RGPD + SMS + confirmation de livraison, honeypot et qualification, tracking,
assets et page de confirmation. L'audit statique du dépôt classe la page
« équipée » (`python3 tools/audit_fonctionnalites.py`).
