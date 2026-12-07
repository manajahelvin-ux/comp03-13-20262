/* =====================================================================
   script.js — Gestion de Patrimoine (Comparateur Pro)
   ---------------------------------------------------------------------
   Rôle volontairement limité : ce fichier ne gère ni la logique du
   questionnaire (lead-handler.js) ni la vérification SMS
   (verification-sms.js). Il apporte :

   1. Header : ombre au défilement (repère de lecture).
   2. Animations d'apparition très légères (IntersectionObserver),
      désactivées si prefers-reduced-motion.
   3. Défilement vers le formulaire avec compensation du header collant.
   4. Version 2 sans balisage : aucun événement de mesure d'étape.
   5. Année du pied de page.
   6. Bascule du hero au 1er janvier : accroche de préparation 2027 en fin
      d'année, puis proposition patrimoniale evergreen à partir de 2027.
   7. Bannière de consentement cookies (cookie `user_cookie_preferences`,
      365 jours). Aucun événement de mesure n'est émis, conformément
      au contrat de la v2.
   ===================================================================== */
(function () {
  'use strict';

  var reduceMotion = false;
  try { reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  /* ---------- 1. Header ---------- */
  var header = document.querySelector('.lp-header');
  function onScroll() {
    if (!header) return;
    header.classList.toggle('is-scrolled', window.pageYOffset > 8);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- 2. Apparition douce des sections ---------- */
  var revealables = document.querySelectorAll('.section h2, .expertise, .trust, .process li, .faq details');
  if ('IntersectionObserver' in window && !reduceMotion) {
    document.documentElement.classList.add('js-reveal');
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    revealables.forEach(function (element) { observer.observe(element); });
    // Filet de sécurité : si l'observateur ne se déclenche pas (onglet en
    // arrière-plan, navigateur atypique), rien ne doit rester invisible.
    window.setTimeout(function () {
      revealables.forEach(function (element) { element.classList.add('is-visible'); });
    }, 3000);
  } else {
    revealables.forEach(function (element) { element.classList.add('is-visible'); });
  }

  /* ---------- 3. Défilement vers le formulaire ---------- */
  document.querySelectorAll('a[href="#bilan"]').forEach(function (link) {
    link.addEventListener('click', function (event) {
      var target = document.getElementById('bilan');
      if (!target) return;
      event.preventDefault();
      var offset = header ? header.offsetHeight + 10 : 10;
      var top = target.getBoundingClientRect().top + window.pageYOffset - offset;
      try { window.scrollTo({ top: Math.max(top, 0), behavior: reduceMotion ? 'auto' : 'smooth' }); }
      catch (e) { window.scrollTo(0, Math.max(top, 0)); }
      var firstChoice = target.querySelector('.step.is-active input[type="radio"]');
      if (firstChoice) {
        window.setTimeout(function () { firstChoice.focus({ preventScroll: true }); }, reduceMotion ? 0 : 350);
      }
    });
  });

  /* ---------- 4. Aucune mesure d'audience (version 2) ---------- */

  /* ---------- 5. CTA flottant : visible seulement quand le formulaire sort de l'écran ---------- */
  var floatCta = document.querySelector('.cta-float');
  var card = document.querySelector('.lp-card');
  if (floatCta && card && 'IntersectionObserver' in window) {
    var ctaObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        floatCta.classList.toggle('is-visible', !entry.isIntersecting && window.pageYOffset > 220);
      });
    }, { threshold: 0.12 });
    ctaObserver.observe(card);
    // Une fois la demande envoyée, l'incitation disparaît.
    var formEl = document.querySelector('form[data-ubepro-lead="1"]');
    if (formEl) {
      new MutationObserver(function () {
        if (formEl.getAttribute('data-submitted') === '1') {
          floatCta.classList.remove('is-visible');
          floatCta.hidden = true;
        }
      }).observe(formEl, { attributes: true, attributeFilter: ['data-submitted'] });
    }
  }

  /* ---------- 4bis. Pied de page ---------- */
  var year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();

  /* ---------- 6. Bascule du hero au 1er janvier ---------- */
  /* Deux accroches sont dans le HTML : une accroche de préparation pour
     2027 jusqu'au 31 décembre 2026, puis une proposition patrimoniale
     evergreen à partir du 1er janvier 2027. Aucune promesse de réduction
     d'impôt n'est liée à la date. Le script choisit la variante visible.
     Les deux variantes restent dans le HTML pour les moteurs de recherche et
     pour un test sans JavaScript : c'est le script qui choisit. */
  var heroTitres = document.querySelectorAll('[data-hero-title]');
  var heroChapeaux = document.querySelectorAll('[data-hero-lead]');
  if (heroTitres.length && heroChapeaux.length) {
    var annee = new Date().getFullYear();
    var periode = annee >= 2027 ? 'nouvelle-annee' : 'fin-annee';
    var afficher = function (elements, cle) {
      for (var i = 0; i < elements.length; i++) {
        var actif = elements[i].getAttribute('data-hero-' + (cle === elements ? '' : '') + '') ;
        void actif;
      }
    };
    void afficher;
    var basculer = function (elements, attribut) {
      for (var i = 0; i < elements.length; i++) {
        var visible = elements[i].getAttribute(attribut) === periode;
        if (visible) elements[i].removeAttribute('hidden');
        else elements[i].setAttribute('hidden', '');
      }
    };
    basculer(heroTitres, 'data-hero-title');
    basculer(heroChapeaux, 'data-hero-lead');
    // Repère pour le contrôle qualité et les tests.
    document.documentElement.setAttribute('data-hero-periode', periode);
  }

  /* ---------- 7. Bannière de consentement cookies ---------- */
  /* Reprise de la bannière de l'originale Comparateur Pro, aux couleurs de la
     v2. Le choix est enregistré dans `user_cookie_preferences` (365 jours),
     cookie déjà lu par lead-handler.js. Aucune balise de mesure n'est appelée
     ici : la v2 reste sans suivi. */
  var COOKIE_NAME = 'user_cookie_preferences';
  var COOKIE_DAYS = 365;

  function setCookie(name, value, days) {
    var expires = '';
    if (days) {
      var date = new Date();
      date.setTime(date.getTime() + days * 24 * 60 * 60 * 1000);
      expires = '; expires=' + date.toUTCString();
    }
    document.cookie = name + '=' + value + expires + '; path=/; SameSite=Lax';
  }
  function getCookie(name) {
    var parts = document.cookie.split(';');
    for (var i = 0; i < parts.length; i++) {
      var c = parts[i].trim();
      if (c.indexOf(name + '=') === 0) return c.slice(name.length + 1);
    }
    return null;
  }
  function lireChoix() {
    var brut = getCookie(COOKIE_NAME);
    if (!brut) return null;
    try {
      var p = JSON.parse(brut);
      return { essential: true, analytics: p.analytics === true, marketing: p.marketing === true };
    } catch (e) {
      return null;
    }
  }
  function enregistrerPreferences(preferences) {
    var choix = {
      essential: true,
      analytics: preferences.analytics === true,
      marketing: preferences.marketing === true
    };
    setCookie(COOKIE_NAME, encodeURIComponent(JSON.stringify(choix)), COOKIE_DAYS);
    fermerTout();
  }

  var cookieBanner = document.getElementById('content-cookie');
  var cookieModal = document.getElementById('content-cookie-modal');
  var acceptAllBannerBtn = document.getElementById('accept-all-banner-btn');
  var continueWithoutAcceptingBtn = document.getElementById('continue-without-accepting-btn');
  var managePreferencesBannerBtn = document.getElementById('manage-preferences-banner-btn');
  var savePreferencesModalBtn = document.getElementById('save-preferences-modal-btn');
  var acceptAllModalBtn = document.getElementById('accept-all-modal-btn');
  var refuseAllModalBtn = document.getElementById('refuse-all-modal-btn');
  var modalCloseBtn = document.getElementById('modal-close-btn');
  var analyticsToggle = document.getElementById('analytics-toggle');
  var marketingToggle = document.getElementById('marketing-toggle');
  var essentialsToggle = document.getElementById('essentials-toggle');

  if (cookieBanner) {
    if (essentialsToggle) essentialsToggle.disabled = true;

    var fermerTout = function () {
      if (cookieBanner) cookieBanner.style.display = 'none';
      if (cookieModal) cookieModal.style.display = 'none';
      document.body.style.overflow = '';
    };
    var ouvrirBanniere = function () {
      if (cookieBanner) cookieBanner.style.display = 'flex';
      if (cookieModal) cookieModal.style.display = 'none';
      document.body.style.overflow = 'hidden';
    };
    var ouvrirModal = function () {
      var choix = lireChoix() || { analytics: false, marketing: false };
      if (analyticsToggle) analyticsToggle.checked = choix.analytics === true;
      if (marketingToggle) marketingToggle.checked = choix.marketing === true;
      if (cookieModal) cookieModal.style.display = 'flex';
      if (cookieBanner) cookieBanner.style.display = 'none';
      document.body.style.overflow = 'hidden';
    };
    var preferencesUI = function () {
      return {
        essential: true,
        analytics: analyticsToggle ? analyticsToggle.checked : false,
        marketing: marketingToggle ? marketingToggle.checked : false
      };
    };

    // Première visite : la bannière s'affiche ; choix déjà enregistré : rien.
    if (!getCookie(COOKIE_NAME)) ouvrirBanniere();

    if (acceptAllBannerBtn) acceptAllBannerBtn.addEventListener('click', function () {
      enregistrerPreferences({ analytics: true, marketing: true });
    });
    if (continueWithoutAcceptingBtn) continueWithoutAcceptingBtn.addEventListener('click', function (event) {
      event.preventDefault();
      enregistrerPreferences({ analytics: false, marketing: false });
    });
    if (managePreferencesBannerBtn) managePreferencesBannerBtn.addEventListener('click', ouvrirModal);
    if (savePreferencesModalBtn) savePreferencesModalBtn.addEventListener('click', function () {
      enregistrerPreferences(preferencesUI());
    });
    if (acceptAllModalBtn) acceptAllModalBtn.addEventListener('click', function () {
      enregistrerPreferences({ analytics: true, marketing: true });
    });
    if (refuseAllModalBtn) refuseAllModalBtn.addEventListener('click', function () {
      enregistrerPreferences({ analytics: false, marketing: false });
    });
    if (modalCloseBtn) modalCloseBtn.addEventListener('click', function () {
      // Fermer sans choisir ramène à la bannière : aucun cookie n'est écrit.
      if (getCookie(COOKIE_NAME)) fermerTout(); else ouvrirBanniere();
    });
  }
})();
