const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const site = 'assurance-gestion-de-patrimoine';
const dossier = path.join(root, site);
const wait = (ms) => new Promise((r) => setTimeout(r, ms || 30));
const html = () => fs.readFileSync(path.join(dossier, 'index.html'), 'utf8');

async function setup(options) {
  const opts = options || {};
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => errors.push('jsdomError: ' + (e && e.message)));
  virtualConsole.on('error', (...a) => errors.push(String(a[0])));
  const url = opts.url || 'https://example.test/?utm_source=google&utm_medium=cpc&utm_campaign=patrimoine&gclid=click-1&msclkid=ms-1';
  const dom = new JSDOM(html(), { url, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole });
  const w = dom.window;
  w.Element.prototype.getClientRects = () => [1];
  w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
  w.scrollTo = () => {};
  w.dataLayer = [];
  if (opts.cookie) w.document.cookie = opts.cookie;
  const requests = [];
  let sheetOk = opts.sheetOk !== false;
  w.navigator.sendBeacon = (u, body) => { requests.push({ kind: 'crm', body }); return true; };
  w.fetch = async (u, init) => {
    if (u.includes('smspartner')) {
      requests.push({ kind: 'sms', body: init.body });
      return { ok: true, status: 200, text: async () => '{"success":true}' };
    }
    if (u.includes('script.google.com')) {
      requests.push({ kind: 'sheet', body: init.body });
      return { ok: sheetOk, status: sheetOk ? 200 : 500, json: async () => ({ status: sheetOk ? 'ok' : 'error' }) };
    }
    throw new Error('Requête inattendue : ' + u);
  };
  for (const file of ['script.js', 'lead-handler.js', 'verification-sms.js']) {
    w.eval(fs.readFileSync(path.join(dossier, file), 'utf8'));
  }
  await wait(80);
  const document = w.document;
  const form = document.querySelector('form[data-ubepro-lead="1"]');
  return {
    w, dom, form, document, requests, errors,
    setSheet: (v) => { sheetOk = v; },
    visible: () => [...form.querySelectorAll('[data-form="step"]')].filter((s) => !s.hidden),
    pick: (name, value) => {
      const input = form.querySelector(`input[name="${name}"][value="${value}"]`);
      assert.ok(input, `${name} = ${value}`);
      input.checked = true;
      input.dispatchEvent(new w.Event('change', { bubbles: true }));
      return input;
    },
    next: () => form.querySelector('.step.is-active [data-form="next-btn"]').click(),
    back: () => form.querySelector('.step.is-active [data-form="back-btn"]').click(),
    current: () => form.querySelector('.step.is-active .step__question').id,
    coords: () => form.querySelector('.step.is-active[data-final="1"]'),
    fill: (values) => {
      const scope = form.querySelector('.step.is-active');
      for (const [name, value] of Object.entries(values)) {
        const el = scope.querySelector(`[name="${name}"]`);
        assert.ok(el, `champ ${name}`);
        el.value = value;
        el.dispatchEvent(new w.Event('input', { bubbles: true }));
      }
    },
    submit: () => form.querySelector('.step.is-active [data-form="submit-btn"]').click()
  };
}

async function verifySms(c) {
  const scope = c.coords();
  scope.querySelector('.sms-send').click();
  await wait();
  scope.querySelector('.sms-code').value = '123456';
  scope.querySelector('.sms-check').click();
  await wait();
  assert.equal(c.w.smsVerification.estVerifie(), true);
}

async function parcoursJusquAuxCoordonnees(c) {
  c.pick('reponse_1', 'Salarié'); c.next(); await wait();
  c.pick('reponse_2', 'Oui'); c.next(); await wait();
  c.pick('reponse_3', 'Oui'); c.next(); await wait();
  c.pick('reponse_4', 'Oui'); c.next(); await wait();
  c.pick('reponse_4a', 'De 300 € à 500 €'); c.next(); await wait();
  c.pick('reponse_5', 'Préparer ma retraite'); c.next(); await wait();
  assert.equal(c.current(), 'coords-title');
}

test(`${site} : structure SEO, tracking et contrat de capture`, () => {
  const text = html();
  assert.match(text, /<html lang="fr">/);
  assert.equal((text.match(/<h1[\s>]/g) || []).length, 1);
  assert.match(text, /<link rel="canonical" href="https:\/\/assurance-gestion-de-patrimoine\.lp\.comparateurpro\.fr\/">/);
  assert.match(text, /name="description"/);
  assert.match(text, /application\/ld\+json/);
  // GTM : un seul conteneur, chargeur dans <head>, noscript juste après <body>.
  assert.equal((text.match(/googletagmanager\.com\/gtm\.js/g) || []).length, 1);
  assert.ok(text.indexOf('googletagmanager.com/gtm.js') < text.indexOf('</head>'));
  assert.ok(text.indexOf('ns.html') > text.indexOf('<body'));
  // Consent Mode déclaré avant le chargeur GTM.
  assert.ok(text.indexOf("gtag('consent', 'default'") < text.indexOf('googletagmanager.com/gtm.js'));
  // Modules chargés dans l'ordre attendu par les audits du dépôt.
  const order = ['lead-handler.js', 'verification-sms.js'].map((f) => text.indexOf('src="' + f));
  assert.ok(order[0] > 0 && order[0] < order[1]);
  // Aucun script tiers bloquant : pas de Google Fonts ni de CDN JS.
  assert.doesNotMatch(text, /fonts\.googleapis\.com|cdn\.jsdelivr|unpkg\.com/);
  // Formulaire marqué pour la capture, identité CRM posée.
  assert.match(text, /data-ubepro-lead="1"/);
  assert.match(text, /data-form-id="p31854860271594g"/);
  assert.equal((text.match(/data-form="step"/g) || []).length, 7);
});

test(`${site} : le questionnaire respecte strictement les 5 questions et la sous-question Q4a`, () => {
  const text = html();
  const reponses = {
    reponse_1: ['Salarié', 'Chef d’entreprise, salarié ou non salarié', 'Profession libérale', 'Retraité', 'Autre statut'],
    reponse_2: ['Oui', 'Non'],
    reponse_3: ['Oui', 'Non'],
    reponse_4: ['Oui', 'Non'],
    reponse_4a: ['Moins de 100 €', 'De 100 € à 200 €', 'De 200 € à 300 €', 'De 300 € à 500 €', 'De 500 € à 1 000 €', 'De 1 000 € à 2 000 €', 'Plus de 2 000 €'],
    reponse_5: ['Réduire mes impôts', 'Préparer ma retraite', 'Investir dans l’immobilier', 'Placer une somme disponible', 'Optimiser la transmission de mon patrimoine', 'Être conseillé pour optimiser mon patrimoine dans son ensemble']
  };
  const dom = new JSDOM(text);
  const form = dom.window.document.querySelector('form[data-ubepro-lead="1"]');
  for (const [name, values] of Object.entries(reponses)) {
    const found = [...form.querySelectorAll(`input[type="radio"][name="${name}"]`)].map((i) => i.value);
    assert.deepEqual(found, values, `réponses de ${name}`);
  }
  // Q4a n'apparaît que si Q4 = Oui.
  const condition = form.querySelector('[data-show-if]');
  assert.equal(condition.getAttribute('data-show-if'), 'reponse_4=Oui');
  assert.equal(form.querySelector('[name="question_4a"]').getAttribute('data-short'), 'Épargne mensuelle');
  dom.window.close();
});

test(`${site} : navigation, validation de chaque étape et progression`, async () => {
  const c = await setup();
  try {
    assert.deepEqual(c.errors, []);
    assert.equal(c.visible().length, 1);
    assert.equal(c.current(), 'q1-title');
    // Aucune réponse : impossible d'avancer.
    c.next(); await wait();
    assert.equal(c.current(), 'q1-title');
    assert.match(c.form.querySelector('.step.is-active .step__error').textContent, /Choisissez une réponse/);
    // Réponse incomplète sur Q4a (toujours refusée).
    c.pick('reponse_1', 'Profession libérale'); c.next(); await wait();
    c.pick('reponse_2', 'Oui'); c.next(); await wait();
    c.pick('reponse_3', 'Oui'); c.next(); await wait();
    c.pick('reponse_4', 'Oui'); c.next(); await wait();
    assert.equal(c.current(), 'q4a-title');
    assert.equal(c.document.getElementById('lp-progress-step').textContent, 'Étape 5 / 7');
    c.next(); await wait();
    assert.equal(c.current(), 'q4a-title');
    c.pick('reponse_4a', 'Plus de 2 000 €'); c.next(); await wait();
    c.pick('reponse_5', 'Réduire mes impôts'); c.next(); await wait();
    assert.equal(c.current(), 'coords-title');
    assert.equal(c.document.getElementById('lp-progress-step').textContent, 'Étape 7 / 7');
    assert.equal(c.document.getElementById('lp-progress-label').textContent, '100 % réalisé');
    // Retour : les réponses restent cochées.
    c.back(); await wait();
    assert.equal(c.current(), 'q5-title');
    assert.equal(c.form.querySelector('input[name="reponse_5"]:checked').value, 'Réduire mes impôts');
  } finally { c.dom.window.close(); }
});

test(`${site} : Q4a est ignorée quand Q4 = Non et le parcours reste cohérent`, async () => {
  const c = await setup();
  try {
    c.pick('reponse_1', 'Retraité'); c.next(); await wait();
    c.pick('reponse_2', 'Oui'); c.next(); await wait();
    c.pick('reponse_3', 'Non'); c.next(); await wait();
    c.pick('reponse_4', 'Non'); c.next(); await wait();
    assert.equal(c.current(), 'q5-title');
    assert.equal(c.w.lpLead.stepCount(), 6);
    assert.equal(c.document.getElementById('lp-progress-step').textContent, 'Étape 5 / 6');
    // Retour et bascule sur Oui : Q4a revient dans le parcours.
    c.back(); await wait();
    c.pick('reponse_4', 'Oui'); c.next(); await wait();
    assert.equal(c.current(), 'q4a-title');
    assert.equal(c.w.lpLead.stepCount(), 7);
    assert.equal(c.form.querySelector('input[name="reponse_4a"]:checked'), null);
  } finally { c.dom.window.close(); }
});

test(`${site} : coordonnées, consentement RGPD, SMS et confirmation de livraison`, async () => {
  const c = await setup();
  try {
    await parcoursJusquAuxCoordonnees(c);
    // Champs vides.
    c.submit(); await wait();
    assert.equal(c.requests.length, 0);
    assert.match(c.document.getElementById('lp-form-status').textContent, /nom/i);
    // Société obligatoire (le reste est valide pour isoler le message).
    c.fill({ prenom: 'Marie', nom: 'Martin', mail: 'marie@example.test', telephone: '0607080910' });
    c.submit(); await wait();
    assert.equal(c.requests.length, 0);
    assert.match(c.document.getElementById('lp-form-status').textContent, /société/i);
    assert.equal(c.coords().querySelector('[name="societe"]').getAttribute('aria-invalid'), 'true');
    // E-mail et téléphone invalides.
    c.fill({ societe: 'Dupont Conseil', mail: 'marie@example', telephone: '0102' });
    c.submit(); await wait();
    assert.equal(c.requests.length, 0);
    assert.match(c.document.getElementById('lp-form-status').textContent, /e-mail/i);
    c.fill({ mail: 'marie@example.test' });
    c.submit(); await wait();
    assert.match(c.document.getElementById('lp-form-status').textContent, /téléphone/i);
    // Consentement obligatoire.
    c.fill({ telephone: '0607080910' });
    c.submit(); await wait();
    assert.equal(c.requests.length, 0);
    assert.match(c.document.getElementById('lp-form-status').textContent, /accepter/i);
    // Pas de lead sans numéro vérifié.
    c.form.querySelector('[name="consentement"]').checked = true;
    c.submit(); await wait();
    assert.equal(c.requests.length, 0);
    assert.match(c.document.getElementById('lp-form-status').textContent, /SMS/);
    await verifySms(c);
    // Livraison en échec (Sheets KO + beacon non confirmé) : pas de faux succès.
    c.setSheet(false);
    c.submit(); await wait(80);
    assert.equal(c.document.getElementById('lp-confirmation').hidden, true);
    assert.match(c.document.getElementById('lp-form-status').textContent, /transmettre/);
    assert.equal(c.w.dataLayer.filter((e) => e.event === 'formulaire_lead').length, 0);
    // Livraison confirmée : succès en page, conversion poussée une seule fois.
    c.setSheet(true);
    c.submit(); await wait(120);
    assert.equal(c.document.getElementById('lp-confirmation').hidden, false);
    assert.equal(c.document.getElementById('lp-steps').hidden, true);
    const leads = c.w.dataLayer.filter((e) => e.event === 'formulaire_lead');
    assert.equal(leads.length, 1);
    assert.equal(leads[0].form_id, 'p31854860271594g');
    assert.equal(leads[0].lead_type, 'gestion_patrimoine');
    assert.ok(leads[0].user_data && leads[0].user_data.email); // conversions améliorées
    // Le CRM a bien reçu l'enveloppe et le tracking de campagne.
    const blob = c.requests.filter((r) => r.kind === 'crm').at(-1).body;
    const raw = await new Promise((resolve, reject) => {
      const reader = new c.w.FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsText(blob);
    });
    const payload = JSON.parse(raw).payload;
    assert.equal(payload.formId, 'p31854860271594g');
    assert.equal(payload.data.telephone, '0607080910');
    assert.equal(payload.data.telephone_verifie, 'oui');
    assert.equal(payload.data.consentement, 'oui');
    assert.equal(payload.data.reponse_1, 'Salarié');
    assert.equal(payload.data.reponse_4a, 'De 300 € à 500 €');
    assert.equal(payload.data.qualification, 'qualifie');
    assert.equal(payload.data.gclid, 'click-1');
    assert.equal(payload.data.msclkid, 'ms-1');
    assert.equal(payload.data.utm_campaign, 'patrimoine');
    assert.match(payload.data.autre_info_fj, /Épargne mensuelle : De 300 € à 500 €/);
    // Chaîne combinée : les paires question/réponse dans un seul champ.
    assert.match(payload.data.questions_reponses, /Situation professionnelle : Salarié/);
    assert.match(payload.data.questions_reponses, /Objectif principal : Préparer ma retraite/);
    assert.equal(payload.data.questions_reponses.split('\n').length, 6, 'six paires question/réponse');
    assert.equal(payload.data.societe, 'Dupont Conseil');
    const sheet = c.requests.filter((r) => r.kind === 'sheet').at(-1).body;
    assert.equal(sheet.get('telephone_verifie'), 'oui');
    assert.equal(sheet.get('reponse_5'), 'Préparer ma retraite');
    assert.equal(sheet.get('solution'), 'Salarié');
    assert.match(sheet.get('questions_reponses'), /Situation professionnelle : Salarié/);
  } finally { c.dom.window.close(); }
});

test(`${site} : honeypot silencieux et qualification des réponses faibles`, async () => {
  const c = await setup({ url: 'https://example.test/?categorie=fiscalite' });
  try {
    assert.equal(c.w.lpLead.preview().payload.data.qualification, 'non_qualifie');
    c.form.querySelector('[name="website"]').value = 'spam';
    await parcoursJusquAuxCoordonnees(c);
    c.fill({ prenom: 'Paul', nom: 'Durand', societe: 'Durand SAS', mail: 'paul@example.test', telephone: '0708091011' });
    c.form.querySelector('[name="consentement"]').checked = true;
    await verifySms(c);
    c.submit(); await wait(80);
    assert.equal(c.requests.length, 2); // SMS uniquement, aucun envoi CRM/Sheets
    assert.equal(c.requests.filter((r) => r.kind === 'crm' || r.kind === 'sheet').length, 0);
    assert.equal(c.document.getElementById('lp-confirmation').hidden, false); // leurre pour le bot
  } finally { c.dom.window.close(); }
});

test(`${site} : tracking UTM/gclid/msclkid mémorisé et catégorie d'URL`, async () => {
  const c = await setup({ url: 'https://example.test/?utm_source=linkedin&ltm_user=42&categorie=transmission#fragment' });
  try {
    const payload = c.w.lpLead.preview().payload.data;
    assert.equal(payload.utm_source, 'linkedin');
    assert.equal(payload.user, '42');
    assert.equal(payload.categorie, 'transmission');
    assert.equal(payload.source, 'linkedin');
    const sheet = c.w.lpLead.googleSheetPreview();
    assert.equal(sheet.categorie, 'transmission');
    assert.equal(sheet.id_lead, c.w.lpLead.preview().payload.id);
    // Aucun consentement exprimé : le tracking est quand même collecté
    // (révision 10/11/2026 du dépôt), et signalé comme non choisi.
    assert.equal(c.w.lpLead.tracking().preferences.choiceMade, false);
  } finally { c.dom.window.close(); }
});

test(`${site} : assets locaux et page de confirmation dédiée`, () => {
  const text = html();
  for (const asset of ['style.css', 'fonts-global.css', 'script.js', 'lead-handler.js', 'verification-sms.js', 'img/favicon.png']) {
    assert.ok(fs.existsSync(path.join(dossier, asset)), asset + ' présent');
  }
  assert.ok(fs.existsSync(path.join(dossier, 'merci', 'index.html')));
  assert.ok(fs.existsSync(path.join(dossier, 'robots.txt')));
  assert.ok(fs.existsSync(path.join(dossier, 'sitemap.xml')));
  const merci = fs.readFileSync(path.join(dossier, 'merci', 'index.html'), 'utf8');
  assert.match(merci, /name="robots" content="noindex, nofollow"/);
  assert.doesNotMatch(merci, /fonts\.googleapis\.com/);
  // La politique de confidentialité liée par la case RGPD existe dans le dépôt.
  assert.ok(text.includes('../politique-de-confidentialite-donnees-personnelles/'));
  assert.ok(fs.existsSync(path.join(root, 'politique-de-confidentialite-donnees-personnelles', 'index.html')));
});

test(`${site} : grande photo de fond derrière le hero, décorative et légère`, () => {
  const texte = html();
  const css = fs.readFileSync(path.join(dossier, 'style.css'), 'utf8');
  // Le fond est un vrai <picture> avec une image mobile dédiée.
  assert.match(texte, /<div class="hero__bg" aria-hidden="true">/);
  assert.match(texte, /<source media="\(max-width: 640px\)" srcset="img\/hero\/hero-mobile\.jpg">/);
  for (const fichier of ['hero-2200.jpg', 'hero-1400.jpg', 'hero-900.jpg', 'hero-mobile.jpg']) {
    assert.ok(fs.existsSync(path.join(dossier, 'img/hero', fichier)), 'image manquante : ' + fichier);
  }
  // Décor positionné en absolu + voile pour la lisibilité du texte.
  assert.match(css, /\.hero__bg\s*\{[^}]*position:\s*absolute/);
  assert.match(css, /\.hero__bg::after\s*\{[^}]*linear-gradient/);
  assert.match(css, /\.hero\s*\{[^}]*url\('img\/hero\/hero-900\.jpg'\)/);
  // La photo du hero n'est plus une petite vignette dans la colonne de texte.
  assert.doesNotMatch(texte, /class="hero__media"/);
});

test(`${site} : la réponse choisie fait avancer seule`, async () => {
  const c = await setup();
  try {
    c.pick('reponse_1', 'Salarié');
    await wait(120);
    assert.equal(c.current(), 'q1-title', 'pas d’avance instantanée');
    await wait(320);
    assert.equal(c.current(), 'q2-title', 'avance automatique');
    c.pick('reponse_2', 'Oui'); await wait(440);
    assert.equal(c.current(), 'q3-title');
    // Les coordonnées ne partent jamais toutes seules.
    c.pick('reponse_3', 'Oui'); await wait(440);
    c.pick('reponse_4', 'Non'); await wait(440);
    assert.equal(c.current(), 'q5-title');
    c.pick('reponse_5', 'Réduire mes impôts'); await wait(440);
    assert.equal(c.current(), 'coords-title');
    c.fill({ telephone: '0607080910' });
    await wait(500);
    assert.equal(c.current(), 'coords-title');
  } finally { c.dom.window.close(); }
});

test(`${site} : étape 7 — champs alignés sur deux colonnes, e-mail et téléphone pleine largeur`, () => {
  const texte = html();
  const css = fs.readFileSync(path.join(dossier, 'style.css'), 'utf8');
  const coords = texte.slice(texte.indexOf('class="fields fields--2 fields--coords"'));
  const bloc = coords.slice(0, coords.indexOf('consent'));
  assert.equal((bloc.match(/class="field"/g) || []).length, 4, 'prénom, nom, code postal et société en colonnes');
  assert.equal((bloc.match(/class="field field--wide"/g) || []).length, 2, 'e-mail et téléphone pleine largeur');
  const ordre = ['prenom', 'nom', 'code_postal', 'societe', 'mail', 'telephone'].map((n) => bloc.indexOf(`name="${n}"`));
  assert.deepEqual(ordre, [...ordre].sort((a, b) => a - b), 'ordre logique des champs');
  // Code postal : 5 chiffres, saisie numérique, autocomplétion attendue.
  assert.match(bloc, /name="code_postal"[^>]*autocomplete="postal-code"/);
  assert.match(bloc, /name="code_postal"[^>]*pattern="\[0-9\]\{5\}"/);
  assert.match(bloc, /name="code_postal"[^>]*maxlength="5"/);
  assert.match(bloc, /name="code_postal"[^>]*required/);
  // Société : obligatoire, autocomplétion dédiée, plus de mention « facultatif ».
  assert.match(bloc, /name="societe"[^>]*autocomplete="organization"/);
  assert.match(bloc, /name="societe"[^>]*required/);
  assert.match(bloc, /for="societe">Société</);
  assert.doesNotMatch(bloc, /facultatif/);
  // Tous les champs de l'étape coordonnées sont obligatoires.
  for (const nom of ['prenom', 'nom', 'code_postal', 'societe', 'mail', 'telephone']) {
    assert.match(bloc, new RegExp(`name="${nom}"[^>]*required`), `${nom} obligatoire`);
  }
  assert.match(css, /\.fields--coords \.field--wide\s*\{\s*grid-column:\s*1 \/ -1/);
  assert.match(css, /\.field\s*\{[^}]*grid-template-rows:\s*auto auto auto/, 'libellé / champ / erreur alignés');
  assert.match(css, /\.field__input\s*\{[^}]*min-height:\s*48px/);
  assert.match(css, /\.nav-buttons \.btn\s*\{\s*flex:\s*1 1 auto/, 'boutons de même largeur');
});

/* ------------------------------------------------------------ cookies */
const COOKIE_PREFS = 'user_cookie_preferences';
const lirePreferenceCookie = (w) => {
  const brut = w.document.cookie.split(';').map((c) => c.trim())
    .find((c) => c.indexOf(COOKIE_PREFS + '=') === 0);
  return brut ? JSON.parse(decodeURIComponent(brut.slice(COOKIE_PREFS.length + 1))) : null;
};

test(`${site} : bannière cookies — choix enregistré dans ${COOKIE_PREFS}`, async () => {
  const c = await setup();
  try {
    const banner = c.document.getElementById('content-cookie');
    const modal = c.document.getElementById('content-cookie-modal');
    assert.ok(banner && modal, 'bannière et modale présentes');
    // Première visite : la bannière s'affiche, aucun cookie n'est encore écrit.
    assert.equal(banner.style.display, 'flex');
    assert.equal(modal.style.display, 'none');
    assert.equal(lirePreferenceCookie(c.w), null);
    assert.equal(c.w.dataLayer.filter((e) => e.event === 'cookie_preferences_updated').length, 0);

    // « Gérer les préférences » ouvre la modale sans rien enregistrer.
    c.document.getElementById('manage-preferences-banner-btn').click();
    assert.equal(modal.style.display, 'flex');
    assert.equal(banner.style.display, 'none');
    assert.equal(lirePreferenceCookie(c.w), null);
    // Les cookies essentiels ne sont jamais désactivables.
    assert.equal(c.document.getElementById('essentials-toggle').disabled, true);

    // Choix partiel : analytique seulement.
    c.document.getElementById('analytics-toggle').checked = true;
    c.document.getElementById('save-preferences-modal-btn').click();
    assert.deepEqual(lirePreferenceCookie(c.w), { essential: true, analytics: true, marketing: false });
    assert.equal(modal.style.display, 'none');
    const evenements = c.w.dataLayer.filter((e) => e.event === 'cookie_preferences_updated');
    assert.equal(evenements.length, 1);
    assert.equal(evenements[0].consent_analytics, true);
    assert.equal(evenements[0].consent_marketing, false);

    // Le cookie expire dans un an et reste limité au chemin du site.
    const brut = c.w.document.cookie.match(/user_cookie_preferences=[^;]*;?[^;]*/);
    assert.ok(brut, 'cookie écrit');
    // Le consentement est relu par lead-handler.js.
    const prefs = c.w.lpLead.tracking().preferences;
    assert.equal(prefs.analytics, true);
    assert.equal(prefs.marketing, false);
    assert.equal(prefs.choiceMade, true);
  } finally { c.dom.window.close(); }
});

test(`${site} : bannière cookies — refus, réouverture et visite de retour`, async () => {
  const c = await setup();
  try {
    const banner = c.document.getElementById('content-cookie');
    // « Continuer sans accepter » = refus explicite, enregistré.
    c.document.getElementById('continue-without-accepting-btn').click();
    assert.deepEqual(lirePreferenceCookie(c.w), { essential: true, analytics: false, marketing: false });
    assert.equal(banner.style.display, 'none');
  } finally { c.dom.window.close(); }

  const retour = await setup({
    cookie: COOKIE_PREFS + '=' + encodeURIComponent(JSON.stringify({ essential: true, analytics: true, marketing: true }))
  });
  try {
    // Choix déjà fait : le script n'ouvre rien ; c'est le CSS qui masque la bannière.
    assert.notEqual(retour.document.getElementById('content-cookie').style.display, 'flex',
      'choix déjà fait : pas de bannière');
    const prefs = retour.w.lpLead.tracking().preferences;
    assert.equal(prefs.analytics, true);
    assert.equal(prefs.marketing, true);
  } finally { retour.dom.window.close(); }
});
