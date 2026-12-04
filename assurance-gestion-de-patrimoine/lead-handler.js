/* =====================================================================
   lead-handler.js — Gestion de Patrimoine (Comparateur Pro)
   ---------------------------------------------------------------------
   Contrat aligné sur les landing pages du dépôt (révision 2026-12-03) :

   1. CRM production HelloLead — enveloppe { payload: { formId, id, data } },
      transport « nocors » par défaut (sendBeacon / fetch text/plain) ou
      « cors » si l'API renvoie les en-têtes attendus.
   2. Google Sheets — champs plats, réponse JSON { status: "ok" } vérifiée.
      Le « succès » n'est affiché que si AU MOINS UNE des deux livraisons
      est confirmée ; un beacon accepté ou une réponse opaque ne prouve
      rien et laisse le formulaire en échec (nouvel essai possible).
   3. Vérification du numéro par SMS (verification-sms.js, chargé après
      ce fichier) : le lead ne part jamais sans numéro vérifié.
   4. Tracking : utm_*, ltm_*, gclid, msclkid, wbraid, gbraid, fbclid,
      ttclid — query ET fragment — mémorisé en sessionStorage, transmis
      au CRM et à Sheets. Révision 10/11/2026 du dépôt : la collecte et
      la transmission ont lieu SANS condition de consentement.
   5. Honeypot « website » silencieux : rempli = aucun envoi.
   6. Consentement RGPD explicite (case « consentement » = oui) exigé
      avant la transmission ; requis par le formulaire lui-même.
   7. API QA : window.lpLead (preview, redirectPreview, tracking),
      formulaires autonomes exposés via form.lpLead / form.smsVerification.

   Aucune dépendance (ni jQuery ni framework) : la page est autonome.
   ===================================================================== */
var GT_CONFIG = {
  leadApiUrl: 'https://mc.hellolead.pro/mon_compte/api/webflow/get_information.php',
  leadApiMode: 'nocors',
  leadApiCredentials: 'omit',
  googleScriptUrl: 'https://script.google.com/macros/s/AKfycbwrbyCb9-cAmIRPGNvnb-aM-CkhQAerrkfP3_HSw-ewmThxsn4vbZt5daaq2aOnL01a1w/exec',
  sheetTimeoutMs: 15000,
  formId: 'p31854860271594g',        // à confirmer/enregistrer côté CRM
  formName: 'gestion-patrimoine-form',
  source: 'LP GESTION DE PATRIMOINE',
  redirectUrl: '',
  debug: false
};

(function () {
  'use strict';

  var VERSION = '2026-12-03-gestion-patrimoine.1';
  var forms = [].slice.call(document.querySelectorAll('form[data-ubepro-lead="1"]'));
  if (!forms.length) return;

  var TRACKING_KEY = 'lp_tracking_v1';
  var PAGE_URL_KEY = 'lp_tracking_page_url_v1';
  var CLICK_IDS = ['gclid', 'gbraid', 'wbraid', 'msclkid', 'fbclid', 'ttclid'];
  var TRACKING_DEFS = [
    { key: 'source', aliases: ['ltm_source', 'utm_source', 'source'] },
    { key: 'utm_source', aliases: ['utm_source', 'ltm_source'] },
    { key: 'utm_medium', aliases: ['utm_medium', 'medium'] },
    { key: 'utm_campaign', aliases: ['utm_campaign', 'campaign'] },
    { key: 'utm_content', aliases: ['utm_content', 'content'] },
    { key: 'utm_term', aliases: ['utm_term', 'term'] },
    { key: 'utm_id', aliases: ['utm_id', 'campaign_id'] },
    { key: 'utm_category', aliases: ['utm_category', 'ltm_category', 'categorie', 'category'] },
    { key: 'utm_user', aliases: ['utm_user', 'ltm_user', 'user'] },
    { key: 'ltm_source', aliases: ['ltm_source', 'utm_source'] },
    { key: 'ltm_category', aliases: ['ltm_category', 'utm_category', 'categorie', 'category'] },
    { key: 'ltm_typ', aliases: ['ltm_typ', 'utm_typ', 'typ'] },
    { key: 'ltm_user', aliases: ['ltm_user', 'utm_user'] },
    { key: 'user', aliases: ['user', 'ltm_user', 'utm_user'] },
    { key: 'gclid', aliases: ['gclid'] },
    { key: 'gbraid', aliases: ['gbraid'] },
    { key: 'wbraid', aliases: ['wbraid'] },
    { key: 'msclkid', aliases: ['msclkid'] },
    { key: 'fbclid', aliases: ['fbclid'] },
    { key: 'ttclid', aliases: ['ttclid'] }
  ];

  function clean(value, limit) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, limit || 500);
  }
  function cleanParam(value) { return clean(value, 500).replace(/[<>]/g, ''); }
  function debugLog() {
    if (CONFIG_DEBUG()) {
      console.log.apply(console, ['[lp lead]'].concat([].slice.call(arguments)));
    }
  }
  function CONFIG_DEBUG() { return !!(window.UBE_CONFIG_OVERRIDE || {}).debug; }
  function makeId() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    } catch (e) {}
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    });
  }
  function normalisePhone(value) {
    var phone = String(value || '').trim().replace(/[\s().-]/g, '');
    if (/^\+?0033/.test(phone)) return '0' + phone.replace(/^\+?0033/, '').replace(/\D/g, '');
    if (/^\+33/.test(phone)) return '0' + phone.slice(3).replace(/\D/g, '');
    if (/^33\d{9}$/.test(phone)) return '0' + phone.slice(2);
    return phone.replace(/\D/g, '');
  }
  function versE164(digits) { return /^0[1-9]\d{8}$/.test(digits) ? '+33' + digits.slice(1) : digits; }
  /* Préférences cookies de la bannière Comparateur Pro (lecture seule).
     Révision 10/11/2026 du dépôt : la collecte et la transmission du
     tracking ne dépendent plus du consentement ; ces préférences restent
     exposées pour l'affichage et un refus a posteriori. */
  function lireCookie(nom) {
    try {
      var parts = document.cookie.split(';');
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i].trim();
        if (p.indexOf(nom + '=') === 0) {
          var v = p.slice(nom.length + 1);
          try { return decodeURIComponent(v); } catch (e) { return v; }
        }
      }
    } catch (e) {}
    return '';
  }
  function lirePreferences() {
    try {
      var brut = lireCookie('user_cookie_preferences');
      if (brut) {
        var p = JSON.parse(brut);
        return { necessary: true, analytics: p.analytics === true, marketing: p.marketing === true, choiceMade: true };
      }
    } catch (e) {}
    try {
      var saved = localStorage.getItem('ubeproCookiePreferencesV1');
      if (saved) {
        var parsed = JSON.parse(saved);
        return { necessary: true, analytics: parsed.analytics === true, marketing: parsed.marketing === true, choiceMade: true };
      }
      var legacy = localStorage.getItem('cookiesChoice');
      if (legacy === 'accept') return { necessary: true, analytics: true, marketing: true, choiceMade: true };
      if (legacy === 'refuse') return { necessary: true, analytics: false, marketing: false, choiceMade: true };
    } catch (e) {}
    return { necessary: true, analytics: false, marketing: false, choiceMade: false };
  }

  function safeReferrer() {
    try {
      var r = new URL(document.referrer);
      return clean(r.origin + r.pathname, 1000);
    } catch (e) { return ''; }
  }

  /* ===================== Tracking URL ===================== */
  function parseUrlParams(rawUrl) {
    var params = Object.create(null);
    try {
      var url = new URL(rawUrl || window.location.href, window.location.href);
      function collect(search) {
        new URLSearchParams(search || '').forEach(function (value, key) {
          var k = String(key).trim().toLowerCase();
          var v = cleanParam(value);
          if (k && v) params[k] = v;
        });
      }
      collect(url.search);
      var hash = url.hash.slice(1);
      var hi = hash.indexOf('?');
      collect(hi >= 0 ? hash.slice(hi + 1) : (hash.indexOf('=') >= 0 && hash.charAt(0) !== '/' ? hash : ''));
    } catch (e) {}
    return params;
  }

  var entryUrl = typeof window.__UBE_ENTRY_URL__ === 'string' ? window.__UBE_ENTRY_URL__ : window.location.href;
  var trackingValues = {};
  var trackedPageUrl = '';

  function readStoredTracking() {
    try {
      var saved = JSON.parse(sessionStorage.getItem(TRACKING_KEY) || '{}');
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
      var result = {};
      TRACKING_DEFS.forEach(function (def) {
        if (typeof saved[def.key] === 'string' && saved[def.key]) result[def.key] = cleanParam(saved[def.key]);
      });
      return result;
    } catch (e) { return {}; }
  }
  function captureTracking(rawUrl) {
    var params = parseUrlParams(rawUrl || window.location.href);
    var captured = {};
    TRACKING_DEFS.forEach(function (def) {
      for (var i = 0; i < def.aliases.length; i++) {
        if (params[def.aliases[i]]) { captured[def.key] = params[def.aliases[i]]; break; }
      }
    });
    if (Object.keys(captured).length) {
      trackingValues = Object.assign({}, trackingValues, captured);
      try { sessionStorage.setItem(TRACKING_KEY, JSON.stringify(trackingValues)); } catch (e) {}
      try {
        trackedPageUrl = clean(window.location.href, 2000);
        sessionStorage.setItem(PAGE_URL_KEY, trackedPageUrl);
      } catch (e) {}
    }
    return trackingValues;
  }
  function getTrackingPayload() {
    var current = captureTracking(window.location.href);
    var result = {};
    TRACKING_DEFS.forEach(function (def) { result[def.key] = cleanParam(current[def.key] || ''); });
    return result;
  }
  function getCurrentUrlCategory() {
    var current = parseUrlParams(window.location.href);
    var entry = parseUrlParams(entryUrl);
    return current.categorie || current.utm_category || current.ltm_category || current.category ||
      entry.categorie || entry.utm_category || entry.ltm_category || entry.category || '';
  }

  trackingValues = readStoredTracking();
  captureTracking(entryUrl);
  captureTracking(window.location.href);
  try {
    if (!trackedPageUrl) {
      var savedPage = sessionStorage.getItem(PAGE_URL_KEY);
      if (savedPage) trackedPageUrl = clean(savedPage, 2000);
    }
  } catch (e) {}
  if (!trackedPageUrl) trackedPageUrl = clean(window.location.href, 2000);

  window.lpTracking = Object.freeze({
    version: VERSION,
    inspect: function () {
      return {
        version: VERSION,
        current_url: clean(entryUrl || window.location.href, 1000),
        page_url: clean(trackedPageUrl, 1000),
        values: getTrackingPayload(),
        preferences: lirePreferences()
      };
    }
  });

  /* ===================== Utilitaires formulaire ===================== */
  var FIELD_ALIASES = {
    nom: ['nom'], prenom: ['prenom'], mail: ['mail', 'email'], telephone: ['telephone', 'phone', 'tel'],
    civilite: ['civilite'], code_postal: ['codepostal', 'cp'], ville: ['ville'],
    societe: ['societe', 'entreprise'], siret: ['siret']
  };
  function normaliseNom(n) {
    var s = String(n || '').toLowerCase();
    try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {}
    return s.replace(/[\s_-]+/g, '');
  }
  function nomCorrespond(n, aliases) {
    for (var j = 0; j < aliases.length; j++) {
      if (n === aliases[j]) return true;
      if (n.indexOf(aliases[j]) === 0 && /^\d+$/.test(n.slice(aliases[j].length))) return true;
    }
    return false;
  }
  function fieldEl(form, name) {
    var aliases = FIELD_ALIASES[name];
    if (!aliases) return form.querySelector('[name="' + name + '"]');
    var els = form.querySelectorAll('[name]');
    for (var i = 0; i < els.length; i++) {
      if (nomCorrespond(normaliseNom(els[i].name), aliases)) return els[i];
    }
    return null;
  }
  function textValue(form, name) {
    var el = fieldEl(form, name);
    return el ? String(el.value || '').trim() : '';
  }
  function champExiste(form, name) { return !!fieldEl(form, name); }
  function radioValue(form, name) {
    var el = form.querySelector('input[name="' + name + '"]:checked');
    return el ? String(el.value || '').trim() : '';
  }
  function numerosQuestions(form) {
    var nums = [];
    var fields = form.querySelectorAll('input[type="hidden"][name^="question_"]');
    for (var i = 0; i < fields.length; i++) {
      // Les sous-questions conditionnelles sont suffixées : question_4a.
      var m = (fields[i].name || '').match(/^question_(\d+[a-z]?)$/);
      if (m && nums.indexOf(m[1]) === -1) nums.push(m[1]);
    }
    nums.sort(function (a, b) { return parseInt(a, 10) - parseInt(b, 10); });
    return nums;
  }
  function libelleCourtQuestion(input) {
    if (!input) return '';
    var short = input.getAttribute('data-short');
    if (short) return clean(short, 80);
    return clean(input.value, 80);
  }
  function reponseQuestion(form, num) {
    var checked = form.querySelectorAll('input[type="checkbox"][name^="reponse_' + num + '_"]:checked');
    if (checked.length) {
      var libs = [];
      for (var i = 0; i < checked.length; i++) {
        var lib = textValue(form, 'reponse_lib_' + checked[i].name.replace('reponse_', ''));
        libs.push(lib || String(checked[i].value || ''));
      }
      return libs.join(', ');
    }
    var radio = radioValue(form, 'reponse_' + num);
    var champs = form.querySelectorAll('[name="reponse_' + num + '"]');
    var textes = [];
    for (var j = 0; j < champs.length; j++) {
      var t = (champs[j].type || '').toLowerCase();
      if (t === 'radio' || t === 'checkbox' || t === 'hidden') continue;
      var v = String(champs[j].value || '').trim();
      if (v && textes.indexOf(v) === -1) textes.push(v);
    }
    if (radio && textes.indexOf(radio) === -1) textes.unshift(radio);
    return textes.join(' / ');
  }
  function remplirChampsCaches(form, data) {
    var tracking = getTrackingPayload();
    Object.keys(tracking).forEach(function (k) {
      var input = form.querySelector('input[type="hidden"][name="' + k + '"]');
      if (input && tracking[k]) input.value = tracking[k];
    });
    var cat = form.querySelector('input[type="hidden"][name="categorie"]');
    if (cat && !cat.value) cat.value = getCurrentUrlCategory();
    var pu = form.querySelector('input[type="hidden"][name="page_url"]');
    if (pu) pu.value = clean(trackedPageUrl, 2000);
    var rf = form.querySelector('input[type="hidden"][name="referrer"]');
    if (rf && !rf.value) rf.value = safeReferrer();
    var recap = form.querySelector('input[type="hidden"][name="autre_info_fj"]');
    if (recap && data && data.autre_info_fj) recap.value = data.autre_info_fj;
  }

  function buildData(form, phoneEl, smsApi) {
    var tracking = getTrackingPayload();
    var phone = phoneEl ? normalisePhone(phoneEl.value) : '';
    var data = {
      nom: textValue(form, 'nom'),
      prenom: textValue(form, 'prenom'),
      mail: textValue(form, 'mail').toLowerCase(),
      telephone: phone,
      telephone_verifie: smsApi && typeof smsApi.estVerifie === 'function' && smsApi.estVerifie(phone) ? 'oui' : 'non',
      consentement: radioValue(form, 'consentement') === 'oui' ? 'oui' : 'non',
      source: tracking.ltm_source || tracking.utm_source || tracking.source || GT_CONFIG.source,
      categorie: getCurrentUrlCategory() || tracking.categorie || ''
    };
    ['civilite', 'code_postal', 'ville', 'societe', 'siret'].forEach(function (name) {
      if (champExiste(form, name)) data[name] = textValue(form, name);
    });
    if (!data.societe) data.societe = '';
    if (!data.code_postal) data.code_postal = '';
    data.coordonnee = '1';

    var recap = [];
    numerosQuestions(form).forEach(function (num) {
      var champQuestion = form.querySelector('input[type="hidden"][name="question_' + num + '"]');
      var question = champQuestion ? String(champQuestion.value || '').trim() : '';
      var reponse = reponseQuestion(form, num);
      data['question_' + num] = question;
      data['reponse_' + num] = reponse;
      if (reponse) recap.push(libelleCourtQuestion(champQuestion) + ' : ' + reponse);
    });
    data.autre_info_fj = recap.join('\n');
    // Chaîne combinée « question_1 / reponse_1 / question_2 / … » exigée par
    // le CRM : toutes les paires question/réponse du formulaire dans un
    // seul champ lisible, en plus des champs question_N / reponse_N.
    data.questions_reponses = recap.join('\n');
    // Qualification interne (jamais affichée), commune aux deux versions :
    // plus de 5 000 € à investir (question 2) ET épargne régulière (question 3).
    // La question « bilan avec un expert » a été retirée des deux parcours.
    data.qualification = (data.reponse_2 === 'Oui' && data.reponse_3 === 'Oui')
      ? 'qualifie'
      : 'non_qualifie';

    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id',
      'utm_category', 'utm_user', 'ltm_source', 'ltm_category', 'ltm_typ', 'ltm_user'].forEach(function (key) {
      if (tracking[key]) data[key] = tracking[key];
    });
    CLICK_IDS.forEach(function (key) { if (tracking[key]) data[key] = tracking[key]; });
    if (tracking.user) data.user = tracking.user;

    data.page_url = clean(trackedPageUrl, 2000);
    data.page_referrer = safeReferrer();
    data.user_agent = clean(navigator.userAgent, 300);
    data.langue = clean(navigator.language || '', 20);
    return data;
  }

  /* ===================== Livraisons ===================== */
  function sendCrm(data, formId, submissionId) {
    var config = Object.assign({}, GT_CONFIG, window.UBE_CONFIG_OVERRIDE || {});
    if (!config.leadApiUrl || config.leadApiMode === 'off') {
      return Promise.reject(new Error('API CRM désactivée ou URL absente.'));
    }
    var body = JSON.stringify({ payload: { formId: formId, id: submissionId, data: data } });
    if (config.leadApiMode === 'cors') {
      var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = controller ? window.setTimeout(function () { controller.abort(); }, 6000) : null;
      return fetch(config.leadApiUrl, {
        method: 'POST', mode: 'cors',
        credentials: config.leadApiCredentials === 'include' ? 'include' : 'omit',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: body,
        signal: controller ? controller.signal : undefined
      }).then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json().catch(function () { return null; }).then(function (json) {
          if (!json || json.status !== 'ok') throw new Error((json && json.message) || 'Réponse CRM inattendue.');
          return { state: 'ok', confirmed: true, via: 'cors', response: json };
        });
      }).finally(function () { if (timer) window.clearTimeout(timer); });
    }
    try {
      if (navigator.sendBeacon) {
        var blob = new Blob([body], { type: 'text/plain;charset=UTF-8' });
        if (navigator.sendBeacon(config.leadApiUrl, blob)) {
          return Promise.resolve({ state: 'unverified', confirmed: false, via: 'beacon' });
        }
      }
    } catch (e) { debugLog('sendBeacon CRM échoué ; repli fetch.', e); }
    var controller2 = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer2 = controller2 ? window.setTimeout(function () { controller2.abort(); }, 6000) : null;
    return fetch(config.leadApiUrl, {
      method: 'POST', mode: 'no-cors',
      credentials: config.leadApiCredentials === 'include' ? 'include' : 'omit',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: body, keepalive: true,
      signal: controller2 ? controller2.signal : undefined
    }).then(function () {
      return { state: 'unverified', confirmed: false, via: 'fetch-no-cors' };
    }).finally(function () { if (timer2) window.clearTimeout(timer2); });
  }

  function buildSheetData(data, formId, submissionId) {
    var sheet = {
      form_id: formId,
      id_lead: submissionId,
      nom: data.nom || '',
      prenom: data.prenom || '',
      mail: data.mail || '',
      telephone: data.telephone || '',
      telephone_verifie: data.telephone_verifie || 'non',
      consentement: data.consentement || 'non',
      site: '',
      solution: clean(data.reponse_1 || '', 500),
      enjeu: clean(data.autre_info_fj || '', 500),
      questions_reponses: clean(data.questions_reponses || data.autre_info_fj || '', 1500),
      qualification: data.qualification || ''
    };
    ['question_1', 'reponse_1', 'question_2', 'reponse_2',
      'question_3', 'reponse_3', 'question_3a', 'reponse_3a', 'question_4', 'reponse_4',
      'source', 'categorie'].forEach(function (key) {
      sheet[key] = data[key] || '';
    });
    ['user', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id',
      'utm_category', 'utm_user', 'ltm_source', 'ltm_category', 'ltm_typ', 'ltm_user',
      'gclid', 'msclkid', 'wbraid', 'gbraid', 'fbclid', 'ttclid', 'page_url', 'page_referrer',
      'user_agent', 'langue'].forEach(function (key) {
      if (data[key]) sheet[key] = data[key];
    });
    sheet.website = '';
    return sheet;
  }

  function sendToGoogleSheets(data, formId, submissionId) {
    var config = Object.assign({}, GT_CONFIG, window.UBE_CONFIG_OVERRIDE || {});
    if (!config.googleScriptUrl) return Promise.reject(new Error('URL Google Apps Script manquante.'));
    var body = new URLSearchParams();
    var sheetData = buildSheetData(data, formId, submissionId);
    Object.keys(sheetData).forEach(function (key) {
      body.append(key, String(sheetData[key] == null ? '' : sheetData[key]));
    });
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? window.setTimeout(function () { controller.abort(); }, config.sheetTimeoutMs || 15000) : null;
    return fetch(config.googleScriptUrl, {
      method: 'POST', mode: 'cors', credentials: 'omit',
      body: body,
      signal: controller ? controller.signal : undefined
    }).then(function (response) {
      return response.json().catch(function () { return null; }).then(function (json) {
        if (!response.ok) throw new Error('HTTP ' + response.status + (json && json.message ? ': ' + json.message : ''));
        if (!json || json.status !== 'ok') throw new Error((json && json.message) || 'Réponse Google Sheets inattendue.');
        return { state: 'ok', confirmed: true, response: json };
      });
    }).finally(function () { if (timer) window.clearTimeout(timer); });
  }

  /* ===================== GTM ===================== */
  function pushLeadEvents(data, formId, formName) {
    window.dataLayer = window.dataLayer || [];
    var eventData = {
      event: 'formulaire_lead',
      form_id: formId,
      form_name: formName,
      lead_type: 'gestion_patrimoine',
      qualification: data.qualification,
      telephone_verifie: data.telephone_verifie === 'oui',
      page_url: clean(data.page_url || '', 1000),
      categorie: clean(data.categorie || '', 200),
      lead_source: clean(data.source || '', 200)
    };
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id',
      'utm_category', 'utm_user', 'ltm_source', 'ltm_category', 'ltm_typ', 'ltm_user'].forEach(function (key) {
      if (data[key]) eventData[key] = data[key];
    });
    CLICK_IDS.forEach(function (key) { if (data[key]) eventData[key] = data[key]; });
    eventData.user_data = {
      email: data.mail || '',
      phone_number: versE164(data.telephone || ''),
      address: {
        first_name: data.prenom || '', last_name: data.nom || '',
        postal_code: data.code_postal || '', country: 'FR'
      }
    };
    window.dataLayer.push(eventData);
  }

  /* ===================== Validation ===================== */
  function validateFields(form, phoneEl) {
    var errors = [];
    function setField(el, message) {
      if (!el) { errors.push(message); return; }
      var field = el.closest ? el.closest('.field') : null;
      var errorEl = field ? field.querySelector('.field__error') : null;
      el.setAttribute('aria-invalid', 'true');
      if (errorEl) errorEl.textContent = message;
      errors.push(message);
    }
    function clearField(el) {
      if (!el) return;
      el.removeAttribute('aria-invalid');
      var field = el.closest ? el.closest('.field') : null;
      var errorEl = field ? field.querySelector('.field__error') : null;
      if (errorEl) errorEl.textContent = '';
    }
    var nom = fieldEl(form, 'nom');
    var prenom = fieldEl(form, 'prenom');
    var mail = fieldEl(form, 'mail');
    var phone = phoneEl || fieldEl(form, 'telephone');
    var societe = fieldEl(form, 'societe');
    var consent = form.querySelector('input[name="consentement"]');
    [nom, prenom, mail, phone, societe].forEach(clearField);
    if (consent) { consent.removeAttribute('aria-invalid'); }
    if (!nom || clean(nom.value).length < 2) setField(nom, 'Indiquez votre nom (2 caractères minimum).');
    if (!prenom || clean(prenom.value).length < 2) setField(prenom, 'Indiquez votre prénom.');
    if (!mail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(mail.value).trim())) {
      setField(mail, 'Indiquez une adresse e-mail valide (ex. nom@domaine.fr).');
    }
    if (societe && clean(societe.value).length < 2) {
      setField(societe, 'Indiquez le nom de votre société.');
    }
    var phoneValue = phone ? normalisePhone(phone.value) : '';
    if (!/^0[1-9]\d{8}$/.test(phoneValue)) {
      setField(phone, 'Indiquez un numéro de téléphone français valide (10 chiffres).');
    }
    if (consent && !consent.checked) {
      consent.setAttribute('aria-invalid', 'true');
      errors.push('Vous devez accepter l’utilisation de vos données pour être contacté.');
    }
    return errors;
  }

  /* ===================== Initialisation par formulaire ===================== */
  var STATE = {};
  function initForm(form) {
    var config = Object.assign({}, GT_CONFIG, window.UBE_CONFIG_OVERRIDE || {});
    var formId = clean(form.getAttribute('data-form-id') || config.formId, 60);
    var formName = clean(form.getAttribute('data-form-name') || form.id || config.formName, 80);
    var allSteps = [].slice.call(form.querySelectorAll('[data-form="step"]'));
    // Étape affichée et parcours réellement visible (une étape `data-show-if`
    // n'entre dans le parcours que si la réponse conditionnelle correspond).
    var currentStep = allSteps[0];
    var phoneEl = fieldEl(form, 'telephone');
    var submissionId = makeId();
    var sending = false;

    function visibleSteps() {
      return allSteps.filter(function (step) {
        var cond = step.getAttribute('data-show-if');
        if (!cond) return true;
        var parts = cond.split('=');
        var checked = form.querySelector('input[name="' + parts[0] + '"]:checked');
        return !!checked && String(checked.value) === parts[1];
      });
    }

    var progressFill = document.getElementById('lp-progress-fill');
    var progressStep = document.getElementById('lp-progress-step');
    var progressLabel = document.getElementById('lp-progress-label');
    var progressBar = document.querySelector('.progress');
    var confirmation = document.getElementById('lp-confirmation');
    var statusEl = document.getElementById('lp-form-status');
    var stepsWrap = document.getElementById('lp-steps');
    var counterEl = document.getElementById('lp-step-counter');
    var smsApi = null;

    /* Honeypot anti-spam (créé s'il n'est pas déjà dans le HTML). */
    var honeypot = form.querySelector('input[name="website"]');
    if (!honeypot) {
      honeypot = document.createElement('input');
      honeypot.type = 'text';
      honeypot.name = 'website';
      honeypot.tabIndex = -1;
      honeypot.autocomplete = 'off';
      honeypot.setAttribute('aria-hidden', 'true');
      honeypot.style.cssText = 'position:absolute;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;pointer-events:none';
      form.appendChild(honeypot);
    }
    if (!form.querySelector('input[type="hidden"][name="autre_info_fj"]')) {
      var recapHidden = document.createElement('input');
      recapHidden.type = 'hidden';
      recapHidden.name = 'autre_info_fj';
      form.appendChild(recapHidden);
    }

    function stepAnswersValid(step) {
      var missing = false;
      var radiosChecked = {};
      step.querySelectorAll('input[type="radio"][required]').forEach(function (input) {
        radiosChecked[input.name] = radiosChecked[input.name] ||
          !!step.querySelector('input[type="radio"][name="' + input.name + '"]:checked');
      });
      Object.keys(radiosChecked).forEach(function (name) {
        if (!radiosChecked[name]) {
          missing = true;
          var group = step.querySelector('.choices');
          if (group) group.classList.add('is-invalid');
        }
      });
      return !missing;
    }

    function clearAnswersError(step) {
      var group = step.querySelector('.choices');
      if (group) group.classList.remove('is-invalid');
      var err = step.querySelector('.step__error');
      if (err) err.textContent = '';
    }

    function showError(message) {
      var err = currentStep ? currentStep.querySelector('.step__error') : null;
      if (err) err.textContent = message;
      if (statusEl) statusEl.textContent = '';
    }

    function stepIsFinal(step) {
      if (!step) return false;
      return !!step.querySelector('[data-form="submit-btn"]') || step.hasAttribute('data-final');
    }

    function positionIn(step) {
      return Math.max(visibleSteps().indexOf(step), 0);
    }

    function updateProgress() {
      var list = visibleSteps();
      var position = list.indexOf(currentStep);
      if (position < 0) position = 0;
      var pct = Math.round(((position + 1) / list.length) * 100);
      if (progressFill) progressFill.style.width = pct + '%';
      if (progressStep) progressStep.textContent = 'Étape ' + (position + 1) + ' / ' + list.length;
      if (progressLabel) progressLabel.textContent = pct + ' % réalisé';
      if (progressBar) progressBar.setAttribute('aria-valuenow', String(Math.round((position / Math.max(list.length - 1, 1)) * 100)));
      if (counterEl) counterEl.textContent = 'Étape ' + (position + 1) + ' sur ' + list.length;
      if (form) form.setAttribute('data-current-step', String(position + 1));
    }

    function showStep(step, focus) {
      if (!allSteps.length) return;
      if (!step || visibleSteps().indexOf(step) === -1) step = visibleSteps()[0];
      if (!step) return;
      var list = visibleSteps();
      allSteps.forEach(function (item) {
        var active = item === step;
        item.classList.toggle('is-active', active);
        item.hidden = !active;
        item.setAttribute('aria-hidden', active ? 'false' : 'true');
      });
      var wasDifferent = currentStep !== step;
      currentStep = step;
      updateProgress();
      if (focus) {
        var card = document.querySelector('.lp-card');
        var header = document.querySelector('.site-header');
        if (card) {
          var top = card.getBoundingClientRect().top + window.pageYOffset - (header ? header.offsetHeight + 12 : 12);
          if (top < window.pageYOffset - 2) {
            try { window.scrollTo({ top: Math.max(top, 0), behavior: 'smooth' }); }
            catch (e) { window.scrollTo(0, Math.max(top, 0)); }
          }
        }
        var heading = step.querySelector('.step__question');
        if (heading) {
          try { heading.focus({ preventScroll: true }); }
          catch (e) { try { heading.focus(); } catch (e2) {} }
        }
      }
      if (wasDifferent) {
        try {
          form.dispatchEvent(new CustomEvent('lp-step-change', {
            bubbles: true, detail: { etape: list.indexOf(step) + 1, total: list.length }
          }));
        } catch (e) {}
      }
    }

    function advance() {
      if (!currentStep) return;
      clearAnswersError(currentStep);
      if (!stepAnswersValid(currentStep)) {
        showError('Choisissez une réponse pour continuer.');
        return;
      }
      if (stepIsFinal(currentStep)) {
        submit();
        return;
      }
      var list = visibleSteps();
      var next = list[list.indexOf(currentStep) + 1] || null;
      if (next) showStep(next, true);
    }

    function previous() {
      var list = visibleSteps();
      var position = list.indexOf(currentStep);
      if (position <= 0) return;
      showStep(list[position - 1], true);
    }

    function setChoiceAria(input) {
      var label = input.closest ? input.closest('.choice') : null;
      if (!label) return;
      label.classList.toggle('is-selected', input.checked);
    }

    /* Avancement automatique (actif par défaut, désactivable avec
       data-auto-advance="0" sur le formulaire) : une réponse choisie fait
       passer à la question suivante après un court instant, le temps que la
       sélection soit visible. Le bouton « Continuer » reste disponible, les
       retours arrière sont respectés et les champs de coordonnées ne partent
       jamais tout seuls. */
    var AUTO_ADVANCE = form.getAttribute('data-auto-advance') !== '0';
    var AUTO_DELAY = 320;
    var autoTimer = null;
    function annulerAutoAdvance() {
      if (autoTimer) { window.clearTimeout(autoTimer); autoTimer = null; }
    }
    function planifierAutoAdvance(step) {
      if (!AUTO_ADVANCE || !step || stepIsFinal(step)) return;
      annulerAutoAdvance();
      autoTimer = window.setTimeout(function () {
        autoTimer = null;
        // Le visiteur a pu changer d'avis ou revenir en arrière entre-temps.
        if (currentStep !== step || !stepAnswersValid(step)) return;
        advance();
      }, AUTO_DELAY);
    }

    allSteps.forEach(function (step) {
      step.querySelectorAll('input[type="radio"][required]').forEach(function (input) {
        input.addEventListener('change', function () {
          step.querySelectorAll('input[type="radio"][name="' + input.name + '"]').forEach(setChoiceAria);
          clearAnswersError(step);
          // Une réponse conditionnelle qui change invalide le sous-choix précédent.
          if (input.name === 'reponse_4' && input.value !== 'Oui') {
            form.querySelectorAll('input[name="reponse_4a"]').forEach(function (sub) {
              sub.checked = false;
              var label = sub.closest ? sub.closest('.choice') : null;
              if (label) label.classList.remove('is-selected');
            });
          }
          planifierAutoAdvance(step);
        });
      });
      step.querySelectorAll('[data-form="next-btn"], [data-form="submit-btn"]').forEach(function (button) {
        button.addEventListener('click', function (event) {
          event.preventDefault();
          annulerAutoAdvance();
          advance();
        });
      });
      step.querySelectorAll('[data-form="back-btn"]').forEach(function (button) {
        button.addEventListener('click', function (event) {
          event.preventDefault();
          annulerAutoAdvance();
          previous();
        });
      });
      // Touche entrée dans les champs de coordonnées : avance.
      step.querySelectorAll('.field__input').forEach(function (input) {
        input.addEventListener('keydown', function (event) {
          if (event.key === 'Enter') { event.preventDefault(); advance(); }
        });
      });
    });

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (stepIsFinal(currentStep)) submit();
      else advance();
    });

    function setStatus(message) {
      if (!statusEl) return;
      statusEl.textContent = message || '';
    }

    function showConfirmation(data) {
      if (stepsWrap) stepsWrap.hidden = true;
      if (confirmation) confirmation.hidden = false;
      if (progressBar) progressBar.hidden = true;
      var greeting = document.getElementById('lp-confirmation-name');
      if (greeting) greeting.textContent = data.prenom ? 'Merci ' + data.prenom + ' !' : 'Merci !';
      if (confirmation && confirmation.scrollIntoView) {
        confirmation.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      var card = document.querySelector('.lp-card');
      if (card) card.classList.add('is-complete');
      form.setAttribute('data-submitted', '1');
    }

    function submit() {
      if (sending) return;
      var step = currentStep;
      if (!step) return;
      clearAnswersError(step);
      if (!stepAnswersValid(step)) {
        showError('Choisissez une réponse pour continuer.');
        return;
      }
      var errors = validateFields(form, phoneEl);
      if (errors.length) {
        setStatus(errors[0]);
        var firstInvalid = form.querySelector('[aria-invalid="true"]');
        if (firstInvalid && firstInvalid.focus) firstInvalid.focus();
        return;
      }

      // Vérification SMS : jamais d'envoi sans numéro vérifié.
      smsApi = form.smsVerification || window.smsVerification;
      if (phoneEl) {
        if (!smsApi || typeof smsApi.estVerifie !== 'function') {
          setStatus('Vérification par SMS indisponible. Rechargez la page puis réessayez.');
          return;
        }
        var phone = normalisePhone(phoneEl.value);
        if (!smsApi.estVerifie(phone)) {
          setStatus(/^0[67]\d{8}$/.test(phone)
            ? 'Vérifiez votre numéro avec le code reçu par SMS (bouton « Recevoir le code »).'
            : 'Un numéro mobile français (06 ou 07) vérifié par SMS est requis.');
          if (typeof smsApi.afficher === 'function') smsApi.afficher();
          phoneEl.focus();
          return;
        }
      }
      if (honeypot && clean(honeypot.value)) {
        debugLog('Honeypot rempli ; envoi ignoré.');
        showConfirmation(buildData(form, phoneEl, smsApi));
        return;
      }

      sending = true;
      setStatus('');
      var submitBtn = step.querySelector('[data-form="submit-btn"]');
      var submitText = submitBtn ? submitBtn.textContent : '';
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Envoi en cours…';
      }

      var data = buildData(form, phoneEl, smsApi);
      remplirChampsCaches(form, data);
      debugLog('Payload préparé.', { formId: formId, qualification: data.qualification });

      var crmDelivery = sendCrm(data, formId, submissionId).then(function (result) {
        return { ok: true, result: result };
      }).catch(function (error) { return { ok: false, error: error }; });
      var sheetDelivery = sendToGoogleSheets(data, formId, submissionId).then(function (result) {
        return { ok: true, result: result };
      }).catch(function (error) { return { ok: false, error: error }; });

      Promise.all([crmDelivery, sheetDelivery]).then(function (results) {
        var crm = results[0];
        var sheet = results[1];
        if (!crm.ok) debugLog('Échec du transport CRM.', crm.error);
        if (!sheet.ok) debugLog('Échec du transport Google Sheets.', sheet.error);
        if ((crm.ok && crm.result.confirmed) || (sheet.ok && sheet.result.confirmed)) {
          pushLeadEvents(data, formId, formName);
          try {
            localStorage.setItem('nom', data.nom || '');
            localStorage.setItem('prenom', data.prenom || '');
            localStorage.setItem('mail', data.mail || '');
            localStorage.setItem('telephone', textValue(form, 'telephone'));
            localStorage.setItem('source', data.source || '');
          } catch (e) {}
          showConfirmation(data);
          redirectAfterConfirmation();
        } else {
          sending = false;
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = submitText;
          }
          setStatus('Nous n’avons pas pu transmettre votre demande. Vérifiez votre connexion puis réessayez.');
        }
      });
    }

    /* --- Lecture des réponses pour l'aperçu QA et la qualification --- */
    function preview() {
      if (!smsApi) smsApi = form.smsVerification || window.smsVerification;
      return { payload: { formId: formId, id: submissionId, data: buildData(form, phoneEl, smsApi) } };
    }

    /* --- Relais de la vérification SMS sur le champ téléphone --- */
    if (phoneEl) {
      phoneEl.addEventListener('input', function () {
        phoneEl.removeAttribute('aria-invalid');
        var field = phoneEl.closest ? phoneEl.closest('.field') : null;
        var errorEl = field ? field.querySelector('.field__error') : null;
        if (errorEl) errorEl.textContent = '';
        setStatus('');
      });
    }
    form.querySelectorAll('input[name="consentement"]').forEach(function (input) {
      input.addEventListener('change', function () { input.removeAttribute('aria-invalid'); });
    });

    /* --- Page de confirmation dédiée (facultative) --------------------------
       L'affichage « Merci » reste dans la page (meilleure conversion). Une
       redirection n'a lieu que si le formulaire porte `data-redirect` ou si
       l'URL contient ltm_typ, après confirmation de la livraison, vers une
       destination de même origine uniquement (pas de redirection ouverte).
       Cible conseillée : ../merci/ (page fournie, en noindex). */
    function redirectTarget() {
      try {
        var link = new URLSearchParams(location.search).get('ltm_typ') ||
          parseUrlParams(entryUrl).ltm_typ || '';
        var raw = link ? '/' + link.replace(/^\/+/, '') : (form.getAttribute('data-redirect') || '');
        if (!raw) return '';
        var target = new URL(raw, location.href);
        if (!/^https?:$/.test(target.protocol)) return '';
        if (target.origin !== location.origin && target.origin !== 'https://www.comparateurpro.fr') return '';
        return target.href;
      } catch (e) { return ''; }
    }
    function redirectAfterConfirmation() {
      var target = redirectTarget();
      if (!target) return;
      window.setTimeout(function () { location.href = target; }, 4000);
    }

    /* --- API du formulaire --- */
    var api = Object.freeze({
      version: VERSION,
      config: {
        formId: formId,
        formName: formName,
        leadApiUrl: config.leadApiUrl,
        leadApiMode: config.leadApiMode,
        googleScriptUrl: config.googleScriptUrl,
        source: config.source
      },
      preview: preview,
      googleSheetPreview: function () {
        var data = preview().payload.data;
        return buildSheetData(data, formId, submissionId);
      },
      redirectPreview: function () { return redirectTarget(); },
      tracking: window.lpTracking.inspect,
      goToStep: function (index) {
        var list = visibleSteps();
        if (list[index]) showStep(list[index], false);
      },
      stepCount: function () { return visibleSteps().length; }
    });
    form.lpLead = api;
    if (!form.smsVerification) {
      try {
        Object.defineProperty(form, 'smsVerification', {
          configurable: true,
          get: function () { return window.smsVerification; }
        });
      } catch (e) { /* navigateurs anciens : window.smsVerification reste disponible */ }
    }
    STATE[formId] = api;

    // Un choix restauré par le navigateur (retour arrière) doit retrouver
    // son état visuel sélectionné.
    allSteps.forEach(function (step) {
      step.querySelectorAll('input[type="radio"]:checked').forEach(setChoiceAria);
    });

    showStep(visibleSteps()[0], false);
  }

  forms.forEach(initForm);

  window.lpLead = STATE[Object.keys(STATE)[0]] || null;
  window.ubeproLead = window.lpLead;
})();
