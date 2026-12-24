/* ===========================================================================
   The Risk of You — email capture popup
   ---------------------------------------------------------------------------
   One file, no dependencies, no markup to add. Drop it in and add

       <script src="js/signup-popup.js" defer></script>

   after config.js on any page you want it on. It builds its own styles and
   its own DOM, and posts to the same endpoint as the page's existing form,
   so every signup lands in Contacts with everything else.

   Design decisions worth knowing, because they are the difference between a
   popup that earns emails and one that earns a bounce:

   - It never fires on arrival. Someone who has been reading for eight
     seconds and is halfway down the page has shown interest. Someone who
     landed two seconds ago has not, and interrupting them costs the visit.
   - It shows once. If they subscribe it never returns. If they dismiss it,
     it stays away for thirty days. Both are remembered per browser.
   - One field. Every extra field is people lost, and the sheet only needs
     the address.
   - The input is 16px. Below that, Safari on iPhone zooms the page in on
     focus and the layout jumps, which on a popup reads as broken.

   PRIVACY: nothing is read or stored except a dismissal timestamp and a
   subscribed flag, both in localStorage on the visitor's own browser.
   =========================================================================== */
(function () {
  'use strict';

  var C = window.TROY_CONFIG || {};
  if (!C.API_URL) return;              // nothing to post to, so do nothing

  /* --- tuning, all in one place ------------------------------------- */
  var MIN_SECONDS   = 8;               // on page before it may fire
  var MIN_SCROLL    = 0.45;            // fraction read before it may fire
  var SNOOZE_DAYS   = 30;              // after a dismissal
  var SRC           = 'episodes-popup';// shows in the Source column
  var KEY_DONE      = 'troy_sub_done';
  var KEY_SNOOZE    = 'troy_sub_snooze';

  /* localStorage throws in private mode in some browsers, and an analytics
     nicety is never worth taking the page down with it. */
  function ls(k, v) {
    try {
      if (v === undefined) return window.localStorage.getItem(k);
      window.localStorage.setItem(k, v);
    } catch (e) { return null; }
  }

  if (ls(KEY_DONE)) return;
  var snoozed = Number(ls(KEY_SNOOZE) || 0);
  if (snoozed && Date.now() - snoozed < SNOOZE_DAYS * 864e5) return;

  /* --- tracking ------------------------------------------------------
     Pushes a dataLayer event AND a virtual page view, because conversions
     here are counted by destination URL in GTM. If the page already has a
     tracker, use it so the two cannot drift apart. */
  function track(name, path, params) {
    try {
      if (typeof window.LR !== 'undefined' && window.LR && window.LR.track) {
        return window.LR.track(name, path, params);
      }
      window.dataLayer = window.dataLayer || [];
      var o = { event: 'troy_' + name };
      if (path) o.troy_path = path;
      if (params) for (var k in params) if (params.hasOwnProperty(k)) o[k] = params[k];
      window.dataLayer.push(o);
      if (path && window.history && window.history.pushState) {
        window.history.pushState({}, '', path);
      }
    } catch (e) {}
  }

  /* --- styles --------------------------------------------------------
     Scoped under .tsp- so nothing here can reach the rest of the page.
     Colours are the site's, taken from the brand palette rather than
     invented, so the popup does not read as a third-party widget. */
  var css =
    '.tsp-wrap{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;' +
      'justify-content:center;padding:20px;background:rgba(20,22,13,.72);' +
      '-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);opacity:0;' +
      'transition:opacity .22s ease}' +
    '.tsp-wrap.in{opacity:1}' +
    '.tsp-box{position:relative;width:100%;max-width:420px;background:#F5F1E6;' +
      'color:#14160D;border-radius:16px;padding:28px 26px 24px;' +
      'box-shadow:0 24px 60px rgba(0,0,0,.42);transform:translateY(10px) scale(.98);' +
      'transition:transform .22s ease}' +
    '.tsp-wrap.in .tsp-box{transform:none}' +
    '.tsp-x{position:absolute;top:10px;right:10px;width:34px;height:34px;border:0;' +
      'border-radius:50%;background:transparent;color:#6E6F62;font-size:21px;' +
      'line-height:1;cursor:pointer}' +
    '.tsp-x:hover{background:rgba(20,22,13,.07);color:#14160D}' +
    '.tsp-k{margin:0 0 6px;font-family:inherit;font-weight:700;font-size:11px;line-height:1.4;letter-spacing:1.4px;' +
      'text-transform:uppercase;color:#6E6F62}' +
    '.tsp-h{margin:0 0 8px;font-family:inherit;font-weight:700;font-size:25px;line-height:1.2;letter-spacing:-.2px}' +
    '.tsp-p{margin:0 0 18px;font-family:inherit;font-weight:400;font-size:14.5px;line-height:1.55;color:#4A4B40}' +
    '.tsp-f{display:flex;gap:8px}' +
    /* 16px exactly. Any smaller and Safari on iPhone zooms on focus. */
    '.tsp-in{flex:1;min-width:0;font-family:inherit;font-weight:400;font-size:16px;line-height:1.2;padding:13px 14px;' +
      'border:1px solid #DDD8C6;border-radius:10px;background:#fff;color:#14160D}' +
    '.tsp-in:focus{outline:2px solid #D9E021;outline-offset:-1px;border-color:#D9E021}' +
    '.tsp-go{flex:none;font-family:inherit;font-weight:700;font-size:15px;line-height:1.2;padding:13px 20px;border:0;' +
      'border-radius:10px;background:#14160D;color:#F5F1E6;cursor:pointer}' +
    '.tsp-go:hover{background:#2A2D1C}' +
    '.tsp-go[disabled]{opacity:.55;cursor:default}' +
    '.tsp-note{margin:11px 0 0;font-family:inherit;font-weight:400;font-size:12.5px;line-height:1.5;color:#6E6F62}' +
    '.tsp-err{color:#ED1C24}' +
    '.tsp-ok{text-align:center;padding:8px 0 4px}' +
    '.tsp-ok .tsp-h{margin-bottom:6px}' +
    '@media(max-width:420px){.tsp-f{flex-wrap:wrap}.tsp-go{width:100%}}' +
    '@media(prefers-reduced-motion:reduce){.tsp-wrap,.tsp-box{transition:none}}';

  var el = document.createElement('style');
  el.appendChild(document.createTextNode(css));
  document.head.appendChild(el);

  /* --- the popup ------------------------------------------------------ */
  var wrap, input, btn, note, shown = false;

  function close(reason) {
    if (!wrap) return;
    wrap.classList.remove('in');
    ls(KEY_SNOOZE, String(Date.now()));
    track('SignupPopupClose', null, { reason: reason || 'dismiss' });
    setTimeout(function () {
      if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
      wrap = null;
    }, 240);
    document.removeEventListener('keydown', onKey);
  }

  function onKey(e) { if (e.key === 'Escape') close('escape'); }

  function submit() {
    var v = (input.value || '').trim();
    if (!/^[^@\s]+@[^@\s.]+\.[^@\s]{2,}$/.test(v)) {
      note.textContent = 'That email does not look right.';
      note.className = 'tsp-note tsp-err';
      input.focus();
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Sending';
    note.textContent = '';
    note.className = 'tsp-note';

    /* No Content-Type header on purpose. Setting application/json makes the
       browser send a CORS preflight, which an Apps Script web app does not
       answer, and the post fails before it is ever sent. A plain string body
       keeps it a simple request. */
    fetch(C.API_URL, {
      method: 'POST',
      body: JSON.stringify({ action: 'signup', email: v, src: SRC, cross: false })
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error((j && j.error) || 'failed');
        ls(KEY_DONE, '1');
        track('SignupPopupSubmit', '/signup/popup/', { already: !!j.already });
        var box = wrap.querySelector('.tsp-box');
        box.innerHTML =
          '<div class="tsp-ok">' +
            '<p class="tsp-h">' + (j.already ? 'You are already on it.' : 'Done.') + '</p>' +
            '<p class="tsp-p">' +
              (j.already
                ? 'That address is already on the list, so nothing changed.'
                : 'Next episode lands in your inbox the day it drops.') +
            '</p>' +
          '</div>';
        setTimeout(function () { close('done'); }, 2200);
      })
      .catch(function () {
        btn.disabled = false;
        btn.textContent = 'Keep me posted';
        note.textContent = 'That did not go through. Try again in a moment.';
        note.className = 'tsp-note tsp-err';
      });
  }

  function show() {
    if (shown) return;
    shown = true;

    wrap = document.createElement('div');
    wrap.className = 'tsp-wrap';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', 'Get every episode by email');
    wrap.innerHTML =
      '<div class="tsp-box">' +
        '<button class="tsp-x" type="button" aria-label="Close">&times;</button>' +
        '<p class="tsp-k">The Risk of You</p>' +
        '<p class="tsp-h">Do not miss one.</p>' +
        '<p class="tsp-p">Every episode, the day it drops. One email, nothing else.</p>' +
        '<div class="tsp-f">' +
          '<input class="tsp-in" type="email" inputmode="email" autocomplete="email" ' +
            'placeholder="you@email.com" aria-label="Your email">' +
          '<button class="tsp-go" type="button">Keep me posted</button>' +
        '</div>' +
        '<p class="tsp-note">Unsubscribe any time. We never pass your address on.</p>' +
      '</div>';
    document.body.appendChild(wrap);

    input = wrap.querySelector('.tsp-in');
    btn   = wrap.querySelector('.tsp-go');
    note  = wrap.querySelector('.tsp-note');

    btn.addEventListener('click', submit);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    wrap.querySelector('.tsp-x').addEventListener('click', function () { close('x'); });
    wrap.addEventListener('click', function (e) { if (e.target === wrap) close('backdrop'); });
    document.addEventListener('keydown', onKey);

    /* Not focused on open. Autofocus on a phone throws the keyboard up over
       the popup before the person has read a word of it. */
    requestAnimationFrame(function () { wrap.classList.add('in'); });
    track('SignupPopupShow', null, { src: SRC });
  }

  /* --- when to fire ---------------------------------------------------
     Two routes in, and whichever happens first wins. Exit intent is the
     better moment but only exists with a mouse, so phones get scroll
     depth instead. Both wait out MIN_SECONDS first. */
  var armed = false;
  setTimeout(function () { armed = true; }, MIN_SECONDS * 1000);

  function read() {
    var h = document.documentElement;
    var denom = (h.scrollHeight - h.clientHeight) || 1;
    return (window.pageYOffset || h.scrollTop) / denom;
  }

  window.addEventListener('scroll', function () {
    if (armed && !shown && read() >= MIN_SCROLL) show();
  }, { passive: true });

  document.addEventListener('mouseout', function (e) {
    if (armed && !shown && !e.relatedTarget && e.clientY <= 0) show();
  });
})();
