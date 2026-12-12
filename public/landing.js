'use strict';
// Landing page script. Three jobs:
// 1. Someone who installed the app before v2 (start page "/") still lands in the app, not on this page.
// 2. The "Try a made-up call" box: the app's own rules (rules.js) and fixed replies (templates.js), run here in the
//    browser, plus the same recorded voice clips the app plays. If rules are not sure, the server's AI second look
//    (/api/check) may raise the level, never lower it, exactly as in the app.
// 3. Draw the sound bars in "How it works" and register the service worker.
(function () {
  const standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone;
  if (standalone) { location.replace('/app/'); return; }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  // The step lists come in one after another the first time they scroll into view. Only with JS, an observer and
  // full motion; otherwise they are simply shown.
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
    document.querySelectorAll('.steps, .abhyas-steps').forEach((l) => { l.classList.add('reveal'); io.observe(l); });
  }

  const R = window.PP_RULES, T = window.PP_TEMPLATES;
  const $ = (s) => document.querySelector(s);
  const HEAD = { HIGH: { en: 'Stop.', hi: 'रुकिए!', bn: 'থামুন!' }, UNSURE: { en: 'Be careful.', hi: 'सावधान रहिए', bn: 'সাবধান থাকুন' }, ASK: { en: 'One question', hi: 'एक सवाल', bn: 'একটা প্রশ্ন' } };
  const FAMILY = { en: 'your family', hi: 'अपने परिवार को', bn: 'পরিবারকে' };
  const RAISE = { ASK: 0, UNSURE: 1, HIGH: 2 };
  let run = 0, audio = null;

  // Which language a typed line is in: the script decides; Latin text gets English replies.
  const langOf = (s) => /[ঀ-৿]/.test(s) ? 'bn' : /[ऀ-ॿ]/.test(s) ? 'hi' : 'en';
  const el = (tag, attrs, kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (k === 'text') n.textContent = v; else n.setAttribute(k, v); }
    (kids || []).forEach((c) => n.append(c));
    return n;
  };
  const replyText = (key, lang) => T.fill(T[key][lang], { family: FAMILY[lang] });

  function stopAudio() { if (audio) { audio.pause(); audio = null; } }
  // Play the verdict clip, then the reason clip: the same files the app uses (public/audio/<lang>/<KEY>.mp3).
  function hear(key, why, lang, btn) {
    stopAudio();
    const queue = [key].concat(why ? [why] : []).map((k) => '/audio/' + lang + '/' + k + '.mp3');
    btn.setAttribute('aria-pressed', 'true');
    const next = () => {
      const src = queue.shift();
      if (!src) { btn.setAttribute('aria-pressed', 'false'); audio = null; return; }
      audio = new Audio(src);
      audio.onended = next;
      audio.onerror = () => { btn.setAttribute('aria-pressed', 'false'); };
      audio.play().catch(() => btn.setAttribute('aria-pressed', 'false'));
    };
    next();
  }

  const ANS = { money: { en: 'Money', hi: 'पैसे', bn: 'টাকা' }, otp: { en: 'An OTP', hi: 'ओटीपी', bn: 'ওটিপি' }, app: { en: 'To install an app', hi: 'ऐप डाउनलोड', bn: 'অ্যাপ নামাতে' }, none: { en: 'None of these', hi: 'इनमें से कुछ नहीं', bn: 'এসবের কিছুই না' } };
  const NEVER_SAFE = 'It never says "safe". Not sure means: check with the family before paying anyone.';
  let last = null; // { text, lang }

  // While an answer shows, the sample lines and the box step aside, so the card does not grow off the screen.
  function choosing(on) {
    $('#lines').hidden = !on; $('#ask').hidden = !on; $('#try-help').hidden = !on;
    if (on) { $('#answer').hidden = true; $('#answer').textContent = ''; stopAudio(); }
  }

  function render(risk, scamType, lang, checking, key) {
    const box = $('#answer');
    key = key || risk;
    const why = scamType && risk !== 'ASK' ? T.whyKey(scamType) : null;
    box.className = 'answer ' + (key === 'NONE_OF_THESE' ? 'ask' : key.toLowerCase());
    box.textContent = '';
    const hearBtn = el('button', { type: 'button', class: 'btn hear', 'aria-pressed': 'false' }, [
      document.createRange().createContextualFragment('<svg class="ico" aria-hidden="true"><use href="#i-speaker"/></svg>'), document.createTextNode(lang === 'en' ? 'Hear it' : lang === 'hi' ? 'सुनिए' : 'শুনুন')]);
    hearBtn.addEventListener('click', () => hear(key, why, lang, hearBtn));
    const head = key === 'NONE_OF_THESE' ? { en: 'Okay', hi: 'ठीक है', bn: 'ঠিক আছে' } : HEAD[key];
    box.append(el('div', { class: 'answer-head' }, [el('b', { lang, text: head[lang] }), hearBtn]));
    const body = el('div', { class: 'answer-body' });
    body.append(el('p', { class: 'reply', lang, text: replyText(key, lang) }));
    if (lang !== 'en') body.append(el('p', { class: 'en', lang: 'en', text: replyText(key, 'en') }));
    if (why && T.WHY[why]) body.append(el('p', { class: 'why', lang, text: T.WHY[why][lang] }));
    if (key === 'ASK' && !checking) {
      const row = el('div', { class: 'answers' });
      Object.keys(ANS).forEach((a) => {
        const b = el('button', { type: 'button', class: 'btn ' + (a === 'none' ? 'btn-line' : 'btn-ink') + ' btn-small', lang, text: ANS[a][lang] });
        b.addEventListener('click', () => {
          if (a === 'none') { render('ASK', null, lang, false, 'NONE_OF_THESE'); return; }
          const r = R.analyze(last.text, a); render(r.risk, r.scamType, lang, false);
        });
        row.append(b);
      });
      body.append(row);
    }
    if (checking) body.append(el('p', { class: 'checking', text: 'Taking a second look…' }));
    if (key !== 'HIGH') body.append(el('p', { class: 'safe-note', text: NEVER_SAFE }));
    const again = el('button', { type: 'button', class: 'btn btn-line btn-small again', text: 'Try another' });
    again.addEventListener('click', () => { choosing(true); const f = document.querySelector('.line'); if (f) f.focus(); });
    body.append(again);
    box.append(body);
    choosing(false);
    box.hidden = false;
    // restart the stamp animation on every new answer, and keep the answer in view
    box.classList.remove('stamp'); void box.offsetWidth; box.classList.add('stamp');
    const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
  }

  async function check(text, lang) {
    text = String(text || '').trim();
    if (!text) return;
    stopAudio();
    last = { text, lang };
    const mine = ++run;
    const a = R.analyze(text);
    const sure = a.risk === 'HIGH';
    render(a.risk, a.scamType, lang, !sure);
    if (sure) return;
    // Rules were not sure: the server's AI second look can only raise the level.
    try {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 7000);
      const r = await fetch('/api/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ transcript: text, lang }), signal: ctl.signal });
      clearTimeout(timer);
      if (mine !== run) return;
      const b = r.ok ? await r.json() : null;
      if (b && RAISE[b.risk] > RAISE[a.risk]) render(b.risk, b.scamType, lang, false);
      else render(a.risk, a.scamType, lang, false);
    } catch (e) { if (mine === run) render(a.risk, a.scamType, lang, false); }
  }

  const lines = Array.from(document.querySelectorAll('.line'));
  lines.forEach((b) => b.addEventListener('click', () => check(b.textContent, b.dataset.lang)));
  const form = $('#ask');
  if (form) form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#ask-text').value;
    check(v, langOf(v));
  });

  // The sound bars: a loud, jagged caller; then the pause; then a calm, even family line. Fixed seed, same every load.
  function bars(host, n, loud) {
    if (!host) return;
    let s = loud ? 7 : 3;
    const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const frag = document.createDocumentFragment();
    for (let i = 0; i < n; i++) {
      const h = loud ? 18 + rnd() * 82 * (0.55 + 0.45 * Math.sin(i / 5)) : 10 + rnd() * 16;
      const b = document.createElement('i'); b.style.setProperty('--h', Math.max(8, Math.min(100, h)).toFixed(0) + '%');
      frag.append(b);
    }
    host.append(frag);
  }
  bars($('#wave-caller'), 90, true);
  bars($('#wave-family'), 60, false);
})();
