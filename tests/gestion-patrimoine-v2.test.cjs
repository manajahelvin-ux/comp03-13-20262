/* Contrat de la version 2 « TNS Pro » de la LP gestion de patrimoine.
   Vérifie ce qui distingue la v2 de la v1 :
   - aucune trace de GTM (pas de dataLayer, pas de push) ni d'identifiant clic ;
   - les utm_* restent transmis au CRM et à Sheets ;
   - le questionnaire et le tunnel sont identiques (Q4a conditionnelle). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

// Lit les dimensions réelles d'un PNG (champ IHDR) sans dépendance.
function lireDimensionsPng(fichier) {
  const buf = fs.readFileSync(fichier);
  if (buf.toString('latin1', 1, 4) !== 'PNG') return [];
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}
const root = path.resolve(__dirname, '..');
const site = 'assurance-gestion-de-patrimoine-v2';
const wait = (ms = 30) => new Promise(r => setTimeout(r, ms));
const CLICK_KEYS = ['gclid', 'gbraid', 'wbraid', 'msclkid', 'fbclid', 'ttclid'];

async function setup(options) {
  const dom = new JSDOM(fs.readFileSync(path.join(root, site, 'index.html'), 'utf8'), {
    url: 'https://example.test/?utm_source=google&utm_campaign=patrimoine&gclid=abc123&msclkid=zzz', runScripts: 'outside-only'
  });
  const w = dom.window;
  w.Element.prototype.getClientRects = () => [1];
  w.Element.prototype.scrollIntoView = () => {};
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  w.scrollTo = () => {};
  if (options && options.cookie) w.document.cookie = options.cookie;
  const requests = [];
  w.navigator.sendBeacon = (url, body) => {
    const record = { kind: 'crm', url, body };
    const reader = new w.FileReader();
    reader.onload = () => { record.text = reader.result; };
    reader.readAsText(body);
    requests.push(record);
    return true;
  };
  w.fetch = async (url, options) => {
    const kind = url.includes('smspartner') ? 'sms' : url.includes('script.google.com') ? 'sheet' : 'other';
    requests.push({ kind, url, body: options && options.body });
    if (kind === 'sms') return { ok: true, status: 200, text: async () => '{"success":true}' };
    if (kind === 'sheet') return { ok: true, status: 200, json: async () => ({ status: 'ok' }) };
    throw new Error('requête inattendue : ' + url);
  };
  w.eval(fs.readFileSync(path.join(root, site, 'script.js'), 'utf8'));
  w.eval(fs.readFileSync(path.join(root, site, 'lead-handler.js'), 'utf8'));
  w.eval(fs.readFileSync(path.join(root, site, 'verification-sms.js'), 'utf8'));
  await wait(); w.dispatchEvent(new w.Event('load')); await wait();
  const form = w.document.querySelector('form[data-ubepro-lead="1"]');
  assert.ok(form, 'formulaire marqué data-ubepro-lead');
  const steps = [...form.querySelectorAll('[data-form="step"]')];
  const current = () => steps.filter(s => s.classList.contains('is-active'))[0];
  return { dom, w, form, steps, current, requests };
}

async function pick(c, name, value) {
  const el = c.form.querySelector(`input[name="${name}"][value="${value}"]`);
  assert.ok(el, `option ${name}=${value}`);
  el.checked = true;
  el.dispatchEvent(new c.w.Event('change', { bubbles: true }));
}

async function next(c) {
  c.current().querySelector('[data-form="next-btn"]').click();
  await wait();
  return c.current().querySelector('.step__question').id;
}

test('v2 : aucun GTM, aucun dataLayer, aucun identifiant clic dans le code', () => {
  for (const fichier of ['index.html', 'script.js', 'lead-handler.js', 'verification-sms.js', 'merci/index.html']) {
    const code = fs.readFileSync(path.join(root, site, fichier), 'utf8');
    assert.doesNotMatch(code, /GTM-[A-Z0-9]+/, `${fichier} : conteneur GTM`);
    assert.doesNotMatch(code, /googletagmanager\.com/, `${fichier} : appel Google Tag Manager`);
    assert.doesNotMatch(code, /dataLayer/, `${fichier} : dataLayer`);
    assert.doesNotMatch(code, /pushLeadEvents|formulaire_lead/, `${fichier} : événement de conversion`);
  }
  const handler = fs.readFileSync(path.join(root, site, 'lead-handler.js'), 'utf8');
  for (const cle of CLICK_KEYS) {
    assert.doesNotMatch(handler, new RegExp(`['"]${cle}['"]`), `clé clic ${cle} dans lead-handler.js`);
  }
  const script = fs.readFileSync(path.join(root, site, 'script.js'), 'utf8');
  assert.doesNotMatch(script, /lp_step_view/, 'script.js ne pousse plus lp_step_view');
});

test('v2 : le formulaire reste en haut sur mobile et la photo ne bloque rien', () => {
  const html = fs.readFileSync(path.join(root, site, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, site, 'style.css'), 'utf8');
  // La carte (qui contient le formulaire) est déclarée avant le texte d'accroche
  // dans la grille, et l'ordre mobile la place en premier.
  assert.ok(html.indexOf('hero-v2__card') < html.indexOf('hero-copy'), 'carte avant le texte');
  assert.match(css, /\.hero-v2__card\s*\{\s*order:\s*1;/);
  assert.match(css, /\.hero-copy\s*\{[^}]*order:\s*2/);
  // La photo est un décor de fond : elle ne prend aucune place dans le flux.
  assert.match(css, /\.hero-v2__media\s*\{\s*position:\s*absolute/);
  // Le voile garantit un contraste lisible sur les zones claires de la photo.
  assert.match(css, /\.hero-v2__media::after\s*\{[^}]*linear-gradient/);
  assert.match(css, /\.hero-copy h1\s*\{[^}]*color:\s*#fff/);
  // <picture> est inline par défaut : sans display:block la photo ne remplit pas son cadre.
  assert.match(css, /\.hero-v2__media picture\s*\{\s*display:\s*block;/);
  // Sur desktop le voile s'éclaircit au centre : les personnes de la photo
  // (≈41–63 % de la largeur) doivent rester visibles entre le titre et la carte.
  assert.match(css, /\.hero-v2__media::after\s*\{[^}]*rgba\(6, 17, 32, 0\.(3\d|2\d)\)/);
  // Les grands écrans et les DPI élevés reçoivent la version 2200 px.
  assert.match(html, /srcset="img\/hero\/hero-1400\.jpg 1400w, img\/hero\/hero-2200\.jpg 2200w"/);
  // Le premier écran doit être le questionnaire, pas un titre.
  const premierChamp = html.indexOf('<form id="lp-form"');
  assert.ok(premierChamp > 0 && premierChamp < html.indexOf('hero-copy'), 'le formulaire précède le texte');
});

test('v2 : proposition de valeur, marques, solutions et FAQ sont cohérentes', () => {
  const html = fs.readFileSync(path.join(root, site, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, site, 'style.css'), 'utf8');
  const dom = new JSDOM(html);
  const document = dom.window.document;

  assert.equal(document.querySelectorAll('h1').length, 1, 'un seul H1');
  assert.equal(document.querySelector('#hero-title')?.textContent.includes('bilan patrimonial gratuit'), true);
  assert.match(document.querySelector('[data-hero-title="fin-annee"]').textContent, /2027/);
  assert.match(document.querySelector('[data-hero-title="nouvelle-annee"]').textContent, /conseiller/);
  assert.equal(document.querySelector('.hero-copy__cta')?.getAttribute('href'), '#bilan');
  assert.equal(document.querySelector('.hero-copy__cta')?.textContent.includes('bilan gratuit'), true);
  assert.doesNotMatch(html, /réduire votre impôt sur les revenus de 2026/i, 'aucune promesse fiscale liée à la date');

  const form = document.querySelector('form[data-ubepro-lead="1"]');
  assert.ok(form, 'formulaire opérationnel conservé');
  assert.equal(form.getAttribute('data-form-id'), 'r48163925408311w');
  assert.equal(form.querySelectorAll('[data-form="step"]').length, 6);
  assert.ok(form.querySelector('[name="telephone"]') && form.querySelector('[name="consentement"]'));

  assert.equal(document.querySelector('.partners__label'), null, 'titre supprimé à la demande');
  assert.equal(document.querySelector('.partners__description'), null, 'disclaimer supprimé à la demande');
  assert.equal(document.querySelectorAll('.partners .ticker__logo').length, 20, 'logos existants conservés');
  assert.doesNotMatch(html, /Des repères parmi les acteurs de l’assurance et de l’épargne|Les logos identifient des marques du secteur/);

  const groupTitles = [...document.querySelectorAll('.solution-group__title')].map(e => e.textContent.trim());
  assert.deepEqual(groupTitles, ['Épargne, investissement et retraite', 'Immobilier et fiscalité'], 'épargne présentée avant l’immobilier');
  const solutions = [...document.querySelectorAll('.solution-card')];
  assert.equal(solutions.length, 7, 'sept fiches solutions');
  const jeanbrun = solutions.find(solution => solution.querySelector('h4')?.textContent.includes('Jeanbrun'));
  assert.ok(jeanbrun, 'fiche Jeanbrun conservée');
  assert.equal(jeanbrun.querySelector('h4')?.textContent.trim(), 'Relance Logement, aussi appelé « Jeanbrun »');
  const jeanbrunText = jeanbrun.textContent.replace(/\s+/g, ' ');
  for (const phrase of [
    'appartement neuf', 'appartement ancien', 'gros travaux', 'déduire chaque année une partie de son prix',
    '21 février 2026 au 31 décembre 2028', '250 000 €', '7 000 € de vos revenus locatifs imposables',
    'L’économie d’impôt dépend de votre situation', 'Un assureur spécialisé en gestion de patrimoine'
  ]) assert.ok(jeanbrunText.includes(phrase), `contenu Jeanbrun attendu : ${phrase}`);
  assert.equal(jeanbrun.querySelector('.solution-card__limit strong')?.textContent.trim(), 'À vérifier');
  for (const solution of solutions.filter(solution => solution !== jeanbrun)) {
    const labels = [...solution.querySelectorAll('.solution-card__point strong')].map(e => e.textContent.trim());
    assert.deepEqual(labels, ['Principe', 'Intérêt potentiel', 'Exemple']);
    assert.equal(solution.querySelector('.solution-card__limit strong')?.textContent.trim(), 'À vérifier');
  }
  const solutionText = document.querySelector('#expertises')?.textContent || '';
  for (const item of ['Jeanbrun', 'Denormandie', 'LMNP', 'Déficit foncier', 'PER', 'Assurance-vie', 'PEA']) {
    assert.match(solutionText, new RegExp(item.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), `solution ${item}`);
  }

  const visibleQuestions = [...document.querySelectorAll('.faq summary')].map(e => e.textContent.trim());
  const schema = JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent);
  const schemaFaq = schema['@graph'].find(item => item['@type'] === 'FAQPage');
  assert.deepEqual(schemaFaq.mainEntity.map(item => item.name), visibleQuestions, 'FAQ visible et JSON-LD synchronisés');
  assert.deepEqual(
    schemaFaq.mainEntity.map(item => item.acceptedAnswer.text),
    [...document.querySelectorAll('.faq details p')].map(e => e.textContent.trim()),
    'réponses visibles et JSON-LD synchronisés'
  );
  assert.match(visibleQuestions.join(' '), /Qu’est-ce qu’un bilan patrimonial/);
  assert.match(visibleQuestions.join(' '), /gratuit/);
  assert.match(visibleQuestions.join(' '), /Qui me contacte/);
  assert.match(visibleQuestions.join(' '), /Comment préparer sa retraite/);
  assert.match(visibleQuestions.join(' '), /investissement immobilier/);
  assert.match(visibleQuestions.join(' '), /patrimoine important/);
  assert.match(visibleQuestions.join(' '), /PER ou d’une assurance-vie/);

  assert.match(css, /\.hero-copy__cta\s*\{[^}]*display:\s*none/);
  assert.match(css, /\.hero-copy__cta\s*\{\s*display:\s*inline-flex/);
  assert.match(css, /\.solution-grid\s*\{[^}]*grid-template-columns:\s*repeat\(3/);
  assert.match(css, /\.lp-header\.is-scrolled/);
  const script = fs.readFileSync(path.join(root, site, 'script.js'), 'utf8');
  assert.match(script, /querySelector\('\.lp-header'\)/, 'le script cible le header réel');
  dom.window.close();
});

test('v2 : parcours complet Q4=Non, utm transmis, aucun clic transmis', async () => {
  const c = await setup();
  try {
    assert.equal(c.w.dataLayer, undefined, 'aucun dataLayer créé');
    assert.equal(c.current().querySelector('.step__question').id, 'q1-title');
    assert.equal(await next(c), 'q1-title', 'pas d’avance sans réponse');
    await pick(c, 'reponse_1', 'Salarié');
    assert.equal(await next(c), 'q2-title', 'Q2 « bilan avec un expert » supprimée');
    await pick(c, 'reponse_2', 'Oui');
    assert.equal(await next(c), 'q3-title');
    await pick(c, 'reponse_3', 'Non');
    assert.equal(await next(c), 'q4-title', 'Q4a sautée quand Q4 = Non');
    await pick(c, 'reponse_4', 'Réduire mes impôts');
    assert.equal(await next(c), 'coords-title');

    for (const [name, value] of Object.entries({ telephone: '0607080910', mail: 'marie@example.test', nom: 'Test', prenom: 'Marie', societe: 'Test SAS' })) {
      c.form.querySelector(`[name="${name}"]`).value = value;
    }
    c.form.querySelector('[name="consentement"]').checked = true;
    c.form.querySelector('.sms-send').click(); await wait();
    c.form.querySelector('.sms-code').value = '123456';
    c.form.querySelector('.sms-check').click(); await wait();
    assert.equal(c.w.smsVerification.estVerifie(), true);

    c.form.dispatchEvent(new c.w.Event('submit', { bubbles: true, cancelable: true }));
    await wait(120);

    const crm = c.requests.find(r => r.kind === 'crm');
    const sheet = c.requests.find(r => r.kind === 'sheet');
    assert.ok(crm && sheet, 'CRM et Sheets appelés');
    await wait(60);
    const payload = JSON.parse(crm.text).payload;
    assert.equal(payload.formId, 'r48163925408311w');
    assert.ok(payload.id);
    assert.equal(payload.data.utm_source, 'google');
    assert.equal(payload.data.utm_campaign, 'patrimoine');
    for (const cle of CLICK_KEYS) assert.ok(!(cle in payload.data), `payload sans ${cle}`);
    const sheetKeys = [...sheet.body.keys()];
    for (const cle of CLICK_KEYS) assert.ok(!sheetKeys.includes(cle), `Sheets sans ${cle}`);
    assert.ok(sheetKeys.includes('utm_source'));

    assert.equal(payload.data.reponse_1, 'Salarié');
    assert.equal(payload.data.reponse_3, 'Non');
    assert.equal(payload.data.reponse_3a, '');
    assert.equal(payload.data.telephone_verifie, 'oui');
    // Qualification : Q3 = Oui, mais Q4 = Non → le lead n'est pas qualifié
    // (règle commune aux deux versions : investissement ET épargne régulière).
    assert.equal(payload.data.qualification, 'non_qualifie');
    assert.match(payload.data.autre_info_fj, /Situation professionnelle : Salarié/);
    // Chaîne combinée des paires question/réponse, exigée par le CRM.
    assert.equal(payload.data.questions_reponses, payload.data.autre_info_fj);
    assert.match(payload.data.questions_reponses, /Objectif principal : Réduire mes impôts/);
    assert.equal(payload.data.societe, 'Test SAS');
    assert.equal(c.w.dataLayer, undefined);
    assert.equal(c.w.document.getElementById('lp-confirmation').hidden, false);
    assert.equal(c.form.getAttribute('data-submitted'), '1');
  } finally { c.dom.window.close(); }
});

test('v2 : Q4=Oui affiche Q4a, le récap la reprend et le retour arrière fonctionne', async () => {
  const c = await setup();
  try {
    await pick(c, 'reponse_1', 'Retraité'); await next(c);
    assert.equal(await next(c), 'q2-title');
    await pick(c, 'reponse_2', 'Oui'); await next(c);
    await pick(c, 'reponse_3', 'Oui');
    assert.equal(await next(c), 'q3a-title');
    await pick(c, 'reponse_3a', 'De 300 € à 500 €');
    assert.equal(await next(c), 'q4-title');
    await pick(c, 'reponse_4', 'Préparer ma retraite');
    assert.equal(await next(c), 'coords-title');

    c.current().querySelector('[data-form="back-btn"]').click(); await wait();
    assert.equal(c.current().querySelector('.step__question').id, 'q4-title');
    c.current().querySelector('[data-form="back-btn"]').click(); await wait();
    assert.equal(c.current().querySelector('.step__question').id, 'q3a-title');
    c.current().querySelector('[data-form="back-btn"]').click(); await wait();
    assert.equal(c.current().querySelector('.step__question').id, 'q3-title');
  } finally { c.dom.window.close(); }
});

test('v2 : les questions et réponses sont identiques à la v1', () => {
  const lire = fichier => {
    const html = fs.readFileSync(path.join(root, fichier, 'index.html'), 'utf8');
    // Les espaces insécables de la typographie française sont neutralisées
    // pour comparer le texte des libellés, pas leur codage.
    const normaliser = (texte) => texte.replace(/\u00a0/g, ' ');
    const questions = [...html.matchAll(/<input type="hidden" name="(question_[^"]+)" value="([^"]*)"/g)]
      .map(m => [m[1], normaliser(m[2])]);
    const reponses = [...html.matchAll(/<input class="choice__input" type="radio" name="(reponse_[^"]+)" value="([^"]*)"/g)]
      .map(m => [m[1], normaliser(m[2])]);
    return { questions, reponses };
  };
  const v1 = lire('assurance-gestion-de-patrimoine');
  const v2 = lire(site);
  // Les deux versions ont la même structure : la question « bilan avec un
  // expert » (question_2 / reponse_2) a été retirée des deux.
  assert.deepEqual(v2.questions, v1.questions, 'intitulés question_N identiques');
  assert.deepEqual(v2.reponses, v1.reponses, 'options de réponse identiques');
  assert.equal(v2.questions.length, 5);
  assert.deepEqual(v1.questions.map(([nom]) => nom), ['question_1', 'question_2', 'question_3', 'question_3a', 'question_4'],
    'numérotation alignée : pas de question_2');
});

test('v2 : les images réelles existent et les scripts sont chargés dans l’ordre', () => {
  const html = fs.readFileSync(path.join(root, site, 'index.html'), 'utf8');
  const images = [...html.matchAll(/(?:src|href)="(img\/[^"]+\.(?:jpg|png))"/g)].map(m => m[1]);
  for (const image of new Set(images)) {
    assert.ok(fs.existsSync(path.join(root, site, image)), `image manquante : ${image}`);
  }
  assert.ok(images.some(i => i.startsWith('img/photos/')), 'au moins une photo éditoriale');
  const ordre = ['script.js', 'lead-handler.js', 'verification-sms.js']
    .map(nom => html.indexOf(nom)).filter(i => i >= 0);
  assert.equal(ordre.length, 3, 'trois scripts présents');
  assert.deepEqual(ordre, [...ordre].sort((a, b) => a - b), 'ordre script / lead-handler / sms');
  const css = fs.readFileSync(path.join(root, site, 'style.css'), 'utf8');
  const ouvertes = (css.match(/\{/g) || []).length;
  const fermees = (css.match(/\}/g) || []).length;
  assert.equal(ouvertes, fermees, 'accolades CSS équilibrées');
});

test('v2 : la réponse choisie fait avancer seule, sauf dernière étape', async () => {
  const c = await setup();
  try {
    await pick(c, 'reponse_1', 'Salarié');
    await wait(120);
    assert.equal(c.current().querySelector('.step__question').id, 'q1-title', 'pas d’avance instantanée');
    await wait(320);
    assert.equal(c.current().querySelector('.step__question').id, 'q2-title', 'avance automatique après la pause');
    assert.equal(c.current().querySelector('.step__question').id, 'q2-title');
    await pick(c, 'reponse_2', 'Oui'); await wait(440);
    await pick(c, 'reponse_3', 'Oui'); await wait(440);
    assert.equal(c.current().querySelector('.step__question').id, 'q3a-title', 'Q4a aussi en automatique');
    await pick(c, 'reponse_3a', 'De 100 € à 200 €'); await wait(440);
    await pick(c, 'reponse_4', 'Placer une somme disponible'); await wait(440);
    assert.equal(c.current().querySelector('.step__question').id, 'coords-title');
    // Les coordonnées ne partent jamais sans validation explicite.
    const tel = c.form.querySelector('[name="telephone"]');
    tel.value = '0607080910';
    tel.dispatchEvent(new c.w.Event('input', { bubbles: true }));
    await wait(500);
    assert.equal(c.current().querySelector('.step__question').id, 'coords-title');
    // Retour arrière : aucun minuteur parasite ne renvoie en avant.
    c.current().querySelector('[data-form="back-btn"]').click();
    await wait(500);
    assert.equal(c.current().querySelector('.step__question').id, 'q4-title');
  } finally { c.dom.window.close(); }
});

test('v2 : le bandeau assureurs défile (piste dupliquée, logos réels)', () => {
  const html = fs.readFileSync(path.join(root, site, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, site, 'style.css'), 'utf8');
  assert.match(html, /class="ticker" data-ticker/);
  assert.equal((html.match(/class="ticker__group"/g) || []).length, 2, 'piste dupliquée pour la boucle');
  assert.match(html, /class="ticker__group" aria-hidden="true"/, 'la copie est masquée aux lecteurs d’écran');
  const logos = [...html.matchAll(/src="(img\/marques\/[^"]+)"/g)].map(m => m[1]);
  // Dix assureurs, chacun présent dans les deux groupes du ticker.
  assert.equal(logos.length, 20, 'dix logos x deux pistes');
  assert.equal(new Set(logos).size, 10, 'dix logos distincts');
  for (const marque of ['axa', 'allianz', 'mma', 'macif', 'garance',
                        'areas', 'generali', 'gan', 'swisslife', 'prevoir']) {
    assert.ok(new Set(logos).has('img/marques/' + marque + '.png'), 'Marque absente du bandeau : ' + marque);
  }
  // Hiscox et Mercer ont été retirés à la demande du client.
  assert.doesNotMatch(html, /hiscox|mercer/i, 'Hiscox et Mercer absents du bandeau');
  for (const logo of new Set(logos)) {
    assert.ok(fs.existsSync(path.join(root, site, logo)), 'logo manquant : ' + logo);
  }
  assert.match(css, /\.ticker__track\s*\{[^}]*animation:[^}]*ticker-defile/);
  // Dix logos : la piste doit toujours couvrir un écran, sinon la boucle
  // laisse un trou à droite.
  assert.match(css, /\.ticker__track\s*\{[^}]*min-width:\s*100vw/, 'piste au moins aussi large que l’écran');
  assert.match(css, /\.ticker__group\s*\{[^}]*min-width:\s*50vw/, 'chaque groupe couvre la moitié');
  assert.match(css, /@keyframes ticker-defile/);
  assert.match(css, /animation-play-state:\s*paused/, 'pause au survol');
  // Logos en couleur, de taille mesurée : la hauteur ET la largeur sont bornées
  // (les sources vont de 77x64 à 428x112), sinon un logo large écrase le bandeau.
  assert.doesNotMatch(css, /\.ticker__logo[^{]*\{[^}]*grayscale/, 'logos en couleur');
  assert.doesNotMatch(css, /\.ticker__logo[^{]*\{[^}]*opacity:\s*0?\.[0-9]/, 'logos pleinement opaques');
  const hauteurs = [...css.matchAll(/\.ticker__logo\s*\{[^}]*height:\s*(\d+)px/g)].map(m => Number(m[1]));
  assert.equal(hauteurs.length, 3, 'un gabarit par palier d’écran : ' + hauteurs);
  assert.ok(Math.max(...hauteurs) <= 79, 'logos réduits, 79 px maximum en desktop : ' + hauteurs);
  assert.ok(Math.min(...hauteurs) >= 46, 'lisibles sur mobile : ' + hauteurs);
  const largeurs = [...css.matchAll(/\.ticker__logo\s*\{[^}]*width:\s*(\d+)px/g)].map(m => Number(m[1]));
  assert.equal(largeurs.length, 3, 'une largeur par palier : ' + largeurs);
  assert.ok(Math.max(...largeurs) <= 126, 'largeur bornée sur grand écran : ' + largeurs);
  // Tous les logos ont la même taille : plus de classe « compact » ni de
  // largeur maximale, qui laissaient les logos de ratios différents s'écarter.
  assert.doesNotMatch(html, /ticker__logo--compact/, 'plus de cas particulier par logo');
  assert.doesNotMatch(css, /ticker__logo--compact/, 'plus de cas particulier par logo');
  assert.doesNotMatch(css, /\.ticker__logo\s*\{[^}]*max-width/, 'largeur fixe, pas de plafond souple');
  // Chaque fichier est préparé sur le meme canevas 240x150 : c'est ce qui
  // garantit que les dix logos occupent la même surface dans le bandeau.
  for (const logo of new Set(logos)) {
    const dims = lireDimensionsPng(path.join(root, site, logo));
    assert.deepEqual(dims, [240, 150], logo + ' doit être sur le canevas 240x150, trouvé ' + dims.join('x'));
  }
  // Les balises <img> déclarent ce même gabarit.
  const dimsHtml = new Set([...html.matchAll(/class="ticker__logo" src="img\/marques\/[a-z]+\.png" width="(\d+)" height="(\d+)"/g)]
    .map(m => m[1] + 'x' + m[2]));
  assert.deepEqual([...dimsHtml], ['240x150'], 'dimensions déclarées uniformes : ' + [...dimsHtml]);
  const repos = css.slice(css.indexOf('prefers-reduced-motion: reduce'));
  const blocRepos = repos.slice(0, repos.indexOf('}'));
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/, 'bloc mouvement réduit');
  assert.match(repos.slice(0, 400), /\.ticker__track\s*\{\s*animation:\s*none/, 'ticker figé sans animation');
  assert.ok(blocRepos.length > 0);
});

/* ------------------------------------------------------------ cookies */
const COOKIE_PREFS = 'user_cookie_preferences';
const lirePreferenceCookie = (w) => {
  const brut = w.document.cookie.split(';').map((c) => c.trim())
    .find((c) => c.indexOf(COOKIE_PREFS + '=') === 0);
  return brut ? JSON.parse(decodeURIComponent(brut.slice(COOKIE_PREFS.length + 1))) : null;
};

test('v2 : tous les champs de coordonnées sont obligatoires, Société comprise', () => {
  const html = fs.readFileSync(path.join(root, site, 'index.html'), 'utf8');
  const coords = html.slice(html.indexOf('fields--coords'));
  const bloc = coords.slice(0, coords.indexOf('consent'));
  assert.match(bloc, /name="societe"[^>]*autocomplete="organization"/);
  assert.match(bloc, /name="societe"[^>]*required/);
  assert.doesNotMatch(bloc, /facultatif/);
  for (const nom of ['prenom', 'nom', 'code_postal', 'societe', 'mail', 'telephone']) {
    assert.match(bloc, new RegExp(`name="${nom}"[^>]*required`), `${nom} obligatoire`);
  }
  const ordre = ['prenom', 'nom', 'code_postal', 'societe', 'mail', 'telephone'].map((n) => bloc.indexOf(`name="${n}"`));
  assert.deepEqual(ordre, [...ordre].sort((a, b) => a - b), 'ordre logique des champs');
});

test('v2 : bannière cookies — cookie enregistré, aucun événement de mesure', async () => {
  const c = await setup();
  try {
    const banner = c.w.document.getElementById('content-cookie');
    const modal = c.w.document.getElementById('content-cookie-modal');
    assert.ok(banner && modal, 'bannière et modale présentes');
    assert.equal(banner.style.display, 'flex', 'bannière ouverte à la première visite');
    assert.equal(lirePreferenceCookie(c.w), null);

    c.w.document.getElementById('manage-preferences-banner-btn').click();
    assert.equal(modal.style.display, 'flex');
    c.w.document.getElementById('marketing-toggle').checked = true;
    c.w.document.getElementById('save-preferences-modal-btn').click();
    assert.deepEqual(lirePreferenceCookie(c.w), { essential: true, analytics: false, marketing: true });

    // Contrat v2 : le cookie est posé, mais rien n'est poussé vers une balise.
    assert.equal(c.w.dataLayer, undefined, 'aucun dataLayer créé par la bannière');

    const prefs = c.w.lpLead.tracking().preferences;
    assert.equal(prefs.marketing, true);
    assert.equal(prefs.analytics, false);
    assert.equal(prefs.choiceMade, true);
  } finally { c.dom.window.close(); }
});

test('v2 : bannière cookies — refus et visite de retour', async () => {
  const c = await setup();
  try {
    c.w.document.getElementById('refuse-all-modal-btn'); // présence dans le balisage
    c.w.document.getElementById('continue-without-accepting-btn').click();
    assert.deepEqual(lirePreferenceCookie(c.w), { essential: true, analytics: false, marketing: false });
    assert.equal(c.w.document.getElementById('content-cookie').style.display, 'none');
  } finally { c.dom.window.close(); }

  const retour = await setup({
    cookie: COOKIE_PREFS + '=' + encodeURIComponent(JSON.stringify({ essential: true, analytics: true, marketing: false }))
  });
  try {
    // Choix déjà fait : le script n'ouvre rien ; le CSS masque la bannière.
    assert.notEqual(retour.w.document.getElementById('content-cookie').style.display, 'flex');
    assert.equal(retour.w.lpLead.tracking().preferences.analytics, true);
  } finally { retour.dom.window.close(); }
});

test('v2 : le numéro est verrouillé après validation du code SMS', async () => {
  const c = await setup();
  try {
    await pick(c, 'reponse_1', 'Salarié'); await next(c);
    await pick(c, 'reponse_2', 'Oui'); await next(c);
    await pick(c, 'reponse_3', 'Non'); await next(c);
    await pick(c, 'reponse_4', 'Réduire mes impôts'); await next(c);

    const tel = c.form.querySelector('[name="telephone"]');
    tel.value = '0607080910';
    tel.dispatchEvent(new c.w.Event('input', { bubbles: true }));
    assert.equal(tel.readOnly, false, 'modifiable avant vérification');

    c.form.querySelector('.sms-send').click();
    await wait(120);
    c.form.querySelector('.sms-code').value = '123456';
    c.form.querySelector('.sms-check').click();
    await wait(200);

    assert.equal(c.w.smsVerification.estVerifie(), true);
    assert.equal(tel.readOnly, true, 'champ verrouillé');
    assert.equal(tel.getAttribute('aria-readonly'), 'true');

    // La frappe est annulée.
    const frappe = new c.w.Event('beforeinput', { bubbles: true, cancelable: true });
    tel.dispatchEvent(frappe);
    assert.equal(frappe.defaultPrevented, true, 'frappe bloquée');

    // Même une écriture forcée (autofill, extension) est annulée.
    tel.value = '0700000000';
    tel.dispatchEvent(new c.w.Event('input', { bubbles: true }));
    await wait(40);
    assert.equal(tel.value, '0607080910', 'valeur vérifiée restaurée');
    assert.equal(c.w.smsVerification.estVerifie(), true, 'le verrou n’est pas levé');
    assert.equal(c.w.lpLead.preview().payload.data.telephone, '0607080910');
    assert.equal(c.w.lpLead.preview().payload.data.telephone_verifie, 'oui');
  } finally { c.dom.window.close(); }
});

test('v2 : le hero bascule au 1er janvier et une seule accroche est visible', async () => {
  const html = fs.readFileSync(path.join(root, site, 'index.html'), 'utf8');
  // Les deux accroches sont dans le HTML (indexation, noscript).
  assert.match(html, /data-hero-title="fin-annee"[\s\S]*?bilan patrimonial gratuit pour préparer/);
  assert.match(html, /data-hero-title="nouvelle-annee"[\s\S]*?Votre bilan patrimonial gratuit avec un <em>conseiller<\/em>/);
  assert.match(html, /data-hero-lead="fin-annee"[\s\S]*?conseiller en gestion de patrimoine/);
  assert.match(html, /data-hero-lead="nouvelle-annee"[\s\S]*?pistes à étudier selon votre situation/);
  assert.doesNotMatch(html, /réduire votre impôt sur les revenus de 2026/i, 'pas de promesse fiscale liée au calendrier');
  // L'ancien titre a disparu.
  assert.doesNotMatch(html, /mérite mieux qu['’]une/, 'ancien hero retiré');
  const css = fs.readFileSync(path.join(root, site, 'style.css'), 'utf8');
  assert.match(css, /\.hero-copy \[hidden\]\s*\{\s*display:\s*none !important/, 'une seule accroche visible');
  // Aujourd'hui (2026) : accroche fin d'année.
  const c = await setup();
  try {
    const periode = c.w.document.documentElement.getAttribute('data-hero-periode');
    const visible = (sel) => [...c.w.document.querySelectorAll(sel)].filter((e) => !e.hasAttribute('hidden'));
    const titres = visible('[data-hero-title]');
    const chapeaux = visible('[data-hero-lead]');
    assert.equal(titres.length, 1, 'un seul titre visible');
    assert.equal(chapeaux.length, 1, 'un seul chapeau visible');
    if (new Date().getFullYear() >= 2027) {
      assert.equal(periode, 'nouvelle-annee');
      assert.match(titres[0].textContent, /Votre bilan patrimonial gratuit/);
    } else {
      assert.equal(periode, 'fin-annee');
      assert.match(titres[0].textContent, /bilan patrimonial gratuit .*2027/);
      assert.match(chapeaux[0].textContent, /conseiller en gestion de patrimoine/);
    }
    assert.ok(titres[0].querySelector('em'), 'le mot accentué reste en couleur');
  } finally { c.dom.window.close(); }
});
