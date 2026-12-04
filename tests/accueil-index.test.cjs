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
  ['assurance-rc-pro/', 'Responsabilité civile professionnelle', 'personne'],
  ['assurance-multirisques/', 'Multirisque professionnelle', 'entreprise'],
  ['assurance-marchandise/', 'Marchandises transportées', 'entreprise'],
  ['assurance-assurance-professionnelle-iard-v2/', 'Assurance professionnelle IARD', 'pro entreprise'],
  ['assurance-consultants-societe-conseil/', 'Consultants & sociétés de conseil', 'pro'],
  ['assurance-estheticienne-institut-beaute/', 'Esthéticiennes & instituts de beauté', 'pro'],
  ['assurance-agriculteur/', 'Agriculteurs & exploitations', 'pro'],
  ['assurance-protection-sociale-collective/', 'Protection sociale collective', 'entreprise'],
  ['assurance-gestion-de-patrimoine-v2/', 'Gestion de patrimoine', 'patrimoine'],
];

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

  for (const [href, titre, familles] of PRODUITS) {
    const carte = cartes.find(c => c.querySelector(`a.card__link[href="${href}"]`));
    assert.ok(carte, 'carte manquante pour ' + href);
    assert.equal(carte.querySelector('.card__title').textContent.trim(), titre);
    assert.equal(carte.getAttribute('data-familles'), familles, 'familles de ' + href);
  }
  dom.window.close();
});

test('accueil : chaque lien pointe vers une LP réellement présente dans le dépôt', () => {
  const dom = new JSDOM(html());
  const d = dom.window.document;
  const liens = [...d.querySelectorAll('a[href]')]
    .map(a => a.getAttribute('href'))
    .filter(href => href && !/^(#|https?:|mailto:|tel:)/.test(href));
  assert.ok(liens.length >= PRODUITS.length + 2, 'liens internes présents');
  for (const href of liens) {
    const cible = path.join(root, href.replace(/\/$/, ''), 'index.html');
    assert.ok(fs.existsSync(cible), 'cible manquante pour ' + href);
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
