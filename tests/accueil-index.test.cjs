const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const html = () => fs.readFileSync(path.join(root, 'index.html'), 'utf8');

// Les LP qui doivent figurer sur la page d'accueil, avec leur libellé et la
// famille de filtre attendue. C'est le contrat de la page : si une LP est
// renommée ou déplacée, ce test casse avant la mise en production.
const PRODUITS = [
  ['assurance-rc-pro', 'Responsabilité civile professionnelle', 'personne'],
  ['assurance-multirisques', 'Multirisque professionnelle', 'entreprise'],
  ['assurance-marchandise', 'Marchandises transportées', 'entreprise'],
  ['assurance-assurance-professionnelle-iard-v2', 'Assurance professionnelle IARD', 'pro entreprise'],
  ['assurance-consultants-societe-conseil', 'Consultants & sociétés de conseil', 'pro'],
  ['assurance-estheticienne-institut-beaute', 'Esthéticiennes & instituts de beauté', 'pro'],
  ['assurance-agriculteur', 'Agriculteurs & exploitations', 'pro'],
  ['assurance-protection-sociale-collective', 'Protection sociale collective', 'entreprise'],
  // La v2 porte le bandeau des dix assureurs et la bascule d'accroche 2027 :
  // c'est elle qui est déployée sur le sous-domaine public.
  ['assurance-gestion-de-patrimoine', 'Gestion de patrimoine', 'patrimoine', 'assurance-gestion-de-patrimoine-v2'],
];

// Chaque carte pointe vers le sous-domaine de sa LP, avec le tracking.
const urlAttendue = (slug) =>
  `https://${slug}.lp.comparateurpro.fr/?ltm_source=ADW-mrc&ltm_category=462`;

test('accueil : la page existe à la racine et se présente comme page de remerciement', () => {
  assert.ok(fs.existsSync(path.join(root, 'index.html')), 'index.html attendu à la racine');
  const dom = new JSDOM(html());
  const d = dom.window.document;
  assert.equal(d.documentElement.lang, 'fr');
  assert.match(d.title, /merci/i);
  // Page de confirmation : elle ne doit pas être indexée comme une LP.
  assert.match(d.querySelector('meta[name="robots"]').content, /noindex/);
  assert.ok(d.querySelector('h1'), 'un titre principal');
  assert.equal(d.querySelectorAll('h1').length, 1, 'un seul h1');
  dom.window.close();
});

test('accueil : chaque LP est listée avec son lien, son libellé et sa famille', () => {
  const dom = new JSDOM(html());
  const d = dom.window.document;
  const cartes = [...d.querySelectorAll('#liste-produits > li')];
  assert.equal(cartes.length, PRODUITS.length, 'une carte par LP');

  for (const [slug, titre, familles] of PRODUITS) {
    const href = urlAttendue(slug);
    const carte = cartes.find(c => c.querySelector(`a.card__link[href="${href}"]`));
    assert.ok(carte, 'carte manquante pour ' + slug);
    assert.equal(carte.querySelector('.card__title').textContent.trim(), titre);
    assert.equal(carte.getAttribute('data-familles'), familles, 'familles de ' + slug);
  }
  dom.window.close();
});

test('accueil : chaque lien pointe vers une LP réellement présente dans le dépôt', () => {
  const dom = new JSDOM(html());
  const d = dom.window.document;
  const liens = [...d.querySelectorAll('a[href]')]
    .map(a => a.getAttribute('href'))
    .filter(href => href && !/^(#|mailto:|tel:)/.test(href));

  const versLp = liens.filter(href => href.includes('.lp.comparateurpro.fr'));
  assert.equal(versLp.length, PRODUITS.length, 'un lien par LP');

  for (const [slug, , , dossier] of PRODUITS) {
    const href = urlAttendue(slug);
    assert.ok(liens.includes(href), 'lien manquant : ' + href);
    // Le sous-domaine annoncé doit correspondre à un dossier réel du dépôt.
    const reel = dossier || slug;
    assert.ok(fs.existsSync(path.join(root, reel, 'index.html')),
      'dossier de LP absent pour le sous-domaine ' + slug + ' → ' + reel);
  }

  // Les liens internes restants (section, mentions légales) existent aussi.
  for (const href of liens.filter(x => !x.includes('.lp.comparateurpro.fr'))) {
    assert.ok(/^https?:/.test(href) || fs.existsSync(path.join(root, href.replace(/\/$/, ''), 'index.html')),
      'cible locale manquante : ' + href);
  }
  dom.window.close();
});

test('accueil : les images sont présentes et déclarent leurs dimensions', () => {
  const dom = new JSDOM(html());
  const d = dom.window.document;
  const images = [...d.querySelectorAll('img')];
  assert.ok(images.length >= 10, 'logo + logos assureurs');
  for (const img of images) {
    const src = img.getAttribute('src');
    assert.ok(fs.existsSync(path.join(root, src)), 'image manquante : ' + src);
    // Sans width/height, le bandeau de logos saute au chargement (CLS).
    assert.ok(img.getAttribute('width'), 'width déclaré : ' + src);
    assert.ok(img.getAttribute('height'), 'height déclaré : ' + src);
    assert.ok(img.hasAttribute('alt'), 'alt présent : ' + src);
  }
  dom.window.close();
});

test('accueil : les filtres masquent réellement les cartes et tiennent aria-pressed à jour', () => {
  const dom = new JSDOM(html(), { url: 'https://comparateurpro.fr/', runScripts: 'dangerously' });
  const w = dom.window;
  const d = w.document;
  const cartes = [...d.querySelectorAll('#liste-produits > li')];
  const bouton = f => d.querySelector(`[data-filtre="${f}"]`);

  // Au chargement : tout est visible.
  assert.equal(cartes.filter(c => !c.hidden).length, PRODUITS.length);

  for (const [famille, attendus] of [
    ['pro', ['Consultants & sociétés de conseil', 'Esthéticiennes & instituts de beauté',
             'Agriculteurs & exploitations', 'Assurance professionnelle IARD']],
    ['entreprise', ['Multirisque professionnelle', 'Marchandises transportées',
                    'Assurance professionnelle IARD', 'Protection sociale collective']],
    ['patrimoine', ['Gestion de patrimoine']],
  ]) {
    bouton(famille).dispatchEvent(new w.Event('click', { bubbles: true }));
    const visibles = cartes.filter(c => !c.hidden)
      .map(c => c.querySelector('.card__title').textContent.trim())
      .sort();
    assert.deepEqual(visibles, [...attendus].sort(), 'filtre ' + famille);
    assert.equal(bouton(famille).getAttribute('aria-pressed'), 'true');
    for (const autre of ['tous', 'pro', 'entreprise', 'personne', 'patrimoine']) {
      if (autre !== famille) {
        assert.equal(bouton(autre).getAttribute('aria-pressed'), 'false', 'aria-pressed ' + autre);
      }
    }
  }

  // Retour à la vue complète.
  bouton('tous').dispatchEvent(new w.Event('click', { bubbles: true }));
  assert.equal(cartes.filter(c => !c.hidden).length, PRODUITS.length);
  assert.equal(bouton('tous').getAttribute('aria-pressed'), 'true');
  w.close();
});

test('accueil : la page ne charge aucune ressource distante', () => {
  const source = html();
  // La page vit à la racine du domaine : aucun appel à un CDN, aucune police
  // distante, aucun pixel tiers. Tout est local, y compris le CSS.
  assert.doesNotMatch(source, /<script[^>]+src=["']https?:/i, 'script distant');
  assert.doesNotMatch(source, /<link[^>]+href=["']https?:[^"']*\.css/i, 'CSS distant');
  assert.doesNotMatch(source, /fonts\.googleapis|fonts\.gstatic/i, 'police distante');
  assert.doesNotMatch(source, /<img[^>]+src=["']https?:/i, 'image distante');
});

test('accueil : le bandeau des assureurs défile, en couleur et sans trou', () => {
  const source = html();
  const dom = new JSDOM(source);
  const d = dom.window.document;

  // Structure : une piste, deux groupes identiques (la copie est masquée
  // aux lecteurs d'écran), dix logos par groupe.
  assert.ok(d.querySelector('.ticker[data-ticker]'), 'conteneur du bandeau');
  const groupes = [...d.querySelectorAll('.ticker__group')];
  assert.equal(groupes.length, 2, 'piste dupliquée pour la boucle');
  assert.match(source, /class="ticker__group" aria-hidden="true"/, 'copie masquée aux lecteurs d’écran');

  const logos = [...d.querySelectorAll('.ticker__logo')];
  assert.equal(logos.length, 20, 'dix logos × deux groupes');
  const sources = new Set(logos.map(i => i.getAttribute('src')));
  assert.equal(sources.size, 10, 'dix assureurs distincts');

  // Les deux groupes doivent être strictement identiques, sinon la boucle
  // saute à la jonction.
  // On compare les sources d'images, pas le HTML brut : la copie porte des
  // alt vides (elle est aria-hidden), ce qui est justement le comportement
  // attendu.
  const src = (groupe) => [...groupe.querySelectorAll('.ticker__logo')]
    .map(i => i.getAttribute('src'));
  assert.deepEqual(src(groupes[1]), src(groupes[0]), 'les deux groupes montrent les mêmes logos dans le même ordre');

  // Couleur : plus aucun filtre de désaturation ni d'opacité réduite, qui
  // laissaient les logos gris.
  assert.doesNotMatch(source, /\.ticker__logo[^{]*\{[^}]*grayscale/, 'logos en couleur');
  assert.doesNotMatch(source, /\.ticker__logo[^{]*\{[^}]*opacity:\s*0?\.\d/, 'logos pleinement opaques');

  // Défilement continu, avec la largeur minimale qui garantit l'absence de trou.
  assert.match(source, /@keyframes ticker-defile/, 'animation déclarée');
  assert.match(source, /translate3d\(-50%/, 'translation de -50 % (boucle invisible)');
  assert.match(source, /\.ticker__track\s*\{[^}]*min-width:\s*100vw/, 'piste au moins aussi large que l’écran');
  assert.match(source, /\.ticker__group\s*\{[^}]*min-width:\s*50vw/, 'chaque groupe couvre la moitié');

  // Pause au survol et respect de prefers-reduced-motion.
  assert.match(source, /animation-play-state:\s*paused/);
  assert.match(source, /prefers-reduced-motion:\s*reduce/);
  assert.match(source, /\.ticker__track\s*\{\s*animation:\s*none/, 'bandeau figé si mouvement réduit');
  dom.window.close();
});
