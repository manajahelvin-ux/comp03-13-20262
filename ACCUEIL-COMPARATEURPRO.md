# Page d'accueil `comparateurpro.fr` — note d'intégration

Cette page est le `index.html` **à la racine du dépôt**. Elle sert de page
d'atterrissage commune au domaine `comparateurpro.fr`.

## À quoi elle sert

Deux usages, une seule page :

1. **Après l'envoi d'un formulaire.** Chaque landing page redirige vers
   cette page une fois le lead transmis. Elle confirme la réception et
   donne trois informations : ce qui se passe maintenant, sous quel délai,
   et ce qu'il reste à faire (rien).
2. **À l'arrivée spontanée.** Quelqu'un qui tape `comparateurpro.fr` tombe
   ici : la page remercie de la visite et propose les dix comparateurs.

Le message est le même dans les deux cas — « merci, et voici la suite » —
plutôt que deux pages distinctes à maintenir.

## Pourquoi elle incite à choisir

La page est une page de **confirmation**, pas une page de vente. Elle
rassure d'abord (le lead est bien arrivé, un conseiller appelle sous 48 h),
puis propose. Trois principes appliqués :

- **Une seule action visible par section.** Le hero ne demande rien : le
  client vient d'envoyer un formulaire, le solliciter à nouveau tout de
  suite le fait fuir. Le CTA jaune n'apparaît qu'en bas.
- **Les cartes sont des produits, pas des promesses.** Chaque carte dit ce
  qu'elle couvre en une phrase, et son bouton porte un libellé propre
  (« Comparer ma RC Pro », « Demander mon bilan ») plutôt qu'un
  « Comparer » générique.
- **Le bilan patrimonial est mis en avant.** Cette LP a la valeur unitaire
  la plus élevée et le parcours le plus engageant : elle reçoit le badge
  « Bilan gratuit » et un contour bleu, seule carte traitée ainsi.

## Détails techniques

| Sujet | Choix |
|---|---|
| CSS | **inline dans la page** — rien à charger en plus à la racine du domaine, aucun risque de 404 sur une feuille externe |
| Polices | pila système (Poppins, Inter, puis police du système) : aucun appel à un CDN |
| JavaScript | un seul script inline, ~40 lignes : année du pied de page et filtres |
| Filtres | `hidden` sur les cartes, attributs `data-familles` ; **aucune carte n'est retirée du DOM**, donc les liens restent indexables et accessibles au clavier |
| Compteur | `<p aria-live="polite">` qui annonce le nombre d'assurances affichées après filtrage |
| Images | logo et logos assureurs **repris de `assurance-gestion-de-patrimoine-v2/img/`** ; `width`/`height` déclarés partout pour éviter le saut de mise en page |
| Indexation | `noindex, follow` : une page de confirmation n'a pas à se placer dans Google, mais ses liens vers les LP doivent être suivis |
| Balisage | **aucun** `dataLayer`, `gtag` ni conteneur de balisage, comme les autres pages du lot sans GTM |

## Les dix LP référencées

| # | Carte | Lien |
|---|---|---|
| 1 | Responsabilité civile professionnelle | `assurance-rc-pro/` |
| 2 | Multirisque professionnelle | `assurance-multirisques/` |
| 3 | Marchandises transportées | `assurance-marchandise/` |
| 4 | Assurance professionnelle IARD | `assurance-assurance-professionnelle-iard-v2/` |
| 5 | Consultants & sociétés de conseil | `assurance-consultants-societe-conseil/` |
| 6 | Esthéticiennes & instituts de beauté | `assurance-estheticienne-institut-beaute/` |
| 7 | Agriculteurs & exploitations | `assurance-agriculteur/` |
| 8 | Protection sociale collective | `assurance-protection-sociale-collective/` |
| 9 | Gestion de patrimoine | `assurance-gestion-de-patrimoine-v2/` |

La liste initiale citait `assurance-gestion-de-patrimoine` deux fois (points
5 et 8), et ne comptait pas `assurance-marchandise`. La page référence donc
**neuf LP distinctes pour dix entrées demandées** : la v2 de gestion de
patrimoine est utilisée (c'est celle qui porte le bandeau des dix assureurs
et la bascule d'accroche 2027), et la place libérée par le doublon est
occupée par `assurance-marchandise`.

Pour ajouter une LP, il suffit d'une carte dans `#liste-produits` : elle
hérite du style, du filtre et du compteur.

## Branchement des redirections (à faire côté LP)

Chaque LP redirige aujourd'hui vers son propre `/merci/`. Pour envoyer vers
cette page, remplacer la destination après succès par l'URL absolue du
domaine principal :

```js
// après confirmation d'envoi, à la place de « merci/ »
window.location.replace('https://comparateurpro.fr/');
```

Le point d'insertion est la ligne `if (to) { location.href = to; return; }`
des scripts de LP (`script.js`), alimentée par `data-redirect`.

**Cette modification n'a pas été faite** : elle touche les dix LP, dont
certaines n'ont pas été adaptées dans ce lot. À valider avant de la lancer.

## Vérifications

- `node --test accueil-index.test.cjs` → **6/6**
- Le test contrôle notamment : présence des neuf LP avec leur libellé et
  leur famille, **existence réelle de chaque cible** dans le dépôt,
  dimensions déclarées sur toutes les images, fonctionnement des filtres
  avec `aria-pressed`, et absence de toute ressource distante.
- Suite complète : **404 tests, 395 OK**, mêmes 9 échecs préexistants
  (sans rapport avec cette page).
