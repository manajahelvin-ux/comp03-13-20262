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
   4. Mesure d'audience du tunnel : chaque étape affichée pousse
      `lp_step_view` dans le dataLayer (aucune donnée personnelle).
   5. Année du pied de page.
   ===================================================================== */
(function () {
  'use strict';

  var reduceMotion = false;
  try { reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  /* ---------- 1. Header ---------- */
  var header = document.querySelector('.site-header');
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

  /* ---------- 4. Tunnel : étape affichée (sans donnée personnelle) ---------- */
  var form = document.querySelector('form[data-ubepro-lead="1"]');
  if (form) {
    form.addEventListener('lp-step-change', function (event) {
      var detail = event.detail || {};
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({
        event: 'lp_step_view',
        step: detail.etape || 0,
        step_total: detail.total || 0,
        form_id: form.getAttribute('data-form-id') || ''
      });
    });
  }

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

  /* ---------- 6. Pied de page ---------- */
  var year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();
})();
