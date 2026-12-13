'use strict';
// Landing page script. Three jobs:
// 1. Someone who installed the app before v2 (start page "/") still lands in the app, not on this page.
// 2. The "Try a made-up call" box: the app's own rules (rules.js) and fixed replies (templates.js), run here in the
//    browser, plus the same recorded voice clips the app plays. If rules are not sure, the server's AI second look
//    (/api/check) may raise the level, never lower it, exactly as in the app.
// 3. Motion (v3.8): the pinned "pause" hero, the sticky phone story, the section tabs, counters and reveals.
//    Without JS everything is shown as is; with reduce-motion the page fades instead of travelling.
(function () {
  const standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone;
  if (standalone) { location.replace('/app/'); return; }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  const CALM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.classList.add('js');
  if (CALM) document.documentElement.classList.add('calm');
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
  const NEVER_SAFE = 'It never says \u201Csafe\u201D. Not sure means: check with the family before paying anyone.';
  let last = null; // { text, lang }

  // While an answer shows, the sample lines and the box step aside, so the card does not grow off the screen.
  function choosing(on) {
    $('#lines').hidden = !on; $('#ask').hidden = !on; $('#try-help').hidden = !on;
    if (on) { $('#answer').hidden = true; $('#answer').textContent = ''; delete $('#answer').dataset.shown; stopAudio(); }
  }

  function render(risk, scamType, lang, checking, key) {
    const box = $('#answer');
    key = key || risk;
    const why = scamType && risk !== 'ASK' ? T.whyKey(scamType) : null;
    // a new answer arrives behind the ॥ sweep; the AI's second look returning soon after continues the same sweep
    // (negative delay) instead of cutting or replaying it
    const fresh = box.dataset.shown !== key; box.dataset.shown = key;
    if (fresh) box.shownAt = performance.now();
    const age = performance.now() - (box.shownAt || 0);
    box.style.setProperty('--t', fresh ? '0ms' : -Math.round(age) + 'ms');
    box.className = 'answer ' + (key === 'NONE_OF_THESE' ? 'ask' : key.toLowerCase()) + (fresh || age < 600 ? ' stamp' : '');
    const hadFocus = box.contains(document.activeElement); // the second look rebuilds the card: keep the reader's place
    box.textContent = '';
    const hearBtn = el('button', { type: 'button', class: 'btn hear', lang }, [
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
    if (!fresh && hadFocus) { const b = box.querySelector('.answer-head b'); if (b) { b.tabIndex = -1; b.focus({ preventScroll: true }); } }
    if (fresh) {
      const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      box.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
      const headText = box.querySelector('.answer-head b'); // the tapped line is now hidden: put focus on the answer
      if (headText) { headText.tabIndex = -1; headText.focus({ preventScroll: true }); }
    }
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

  motion();

  // ---------------------------------------------------------------- motion
  function motion() {
    const clamp = (x) => Math.max(0, Math.min(1, x));
    const ease = (x) => 1 - Math.pow(1 - clamp(x), 3);           // ease-out cubic, for scroll-linked values
    const span = (p, a, b) => ease((p - a) / (b - a));              // 0..1 while p goes from a to b

    // 1. the hero: pinned while you scroll; noise -> the two bars drop -> calm
    const hero = $('.hero'), canvas = $('#pause-wave');
    const st = { p: 0, noise: 1, calm: 0, t: 0, visible: true };
    let calmP = 0;
    function heroProgress() {
      if (!hero) return 0;
      if (CALM) return calmP;             // reduced motion: no pinning; the three states change on a timer instead
      const r = hero.getBoundingClientRect(), room = r.height - innerHeight;
      return room > 0 ? clamp(-r.top / room) : 0;
    }
    const heroVals = {};
    function setHero(p) {
      st.p = p;
      const drop = span(p, .1, .36), drop2 = span(p, .15, .41), calm = span(p, .32, .64), settle = span(p, .62, .84), settle2 = span(p, .74, .94);
      st.noise = 1 - span(p, .16, .52); st.calm = calm;
      const v = { '--p': p, '--drop': drop, '--drop2': drop2, '--noise': st.noise, '--calm': calm, '--settle': settle, '--settle2': settle2 };
      for (const k in v) { const x = v[k].toFixed(3); if (heroVals[k] !== x) { heroVals[k] = x; hero.style.setProperty(k, x); } } // unchanged values cost no style work
    }
    // the waveform: jagged and fast while the caller rushes, a slow even line after the pause
    const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
    let cw = 0, ch = 0;
    function size() {
      if (!ctx) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1), r = canvas.getBoundingClientRect();
      cw = r.width; ch = r.height; canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function draw() {
      if (!ctx || !cw) return;
      ctx.clearRect(0, 0, cw, ch);
      const n = st.noise, gap = cw < 420 ? 6 : 8, w = gap - 3, count = Math.ceil(cw / gap), mid = ch * .5, t = st.t;
      ctx.globalAlpha = .28 + .55 * n + .25 * (1 - n);
      ctx.fillStyle = n > .5 ? '#FFFFFF' : '#FFF1C2';
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const x = i * gap;
        const jag = Math.abs(Math.sin(i * .37 + t * 3.1) * Math.sin(i * .11 - t * 1.7)) * (.55 + .45 * Math.abs(Math.sin(i * 1.7 + t * 5)));
        const even = .06 + .035 * Math.sin(i * .16 - t * .9);
        const h = Math.max(3, ((jag * .82 + .05) * n + even * (1 - n)) * ch * .78);
        if (ctx.roundRect) ctx.roundRect(x, mid - h / 2, w, h, w / 2); else ctx.rect(x, mid - h / 2, w, h);
      }
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    let last = 0, raf = 0;
    function loop(now) {
      raf = 0;
      if (!st.visible) return;
      if (document.hidden) return;
      if (now - last < 32) { raf = requestAnimationFrame(loop); return; } // 30 fps is plenty for this line
      const dt = Math.min(.05, (now - (last || now)) / 1000); last = now;
      st.t += dt * (.25 + 1.1 * st.noise);   // the line slows down as it calms
      draw();
      raf = requestAnimationFrame(loop);
    }
    function startLoop() { if (!raf && !CALM) { last = 0; raf = requestAnimationFrame(loop); } }

    // 2. the sticky phone: the beat nearest the middle of the screen picks the phone screen; each change is the ॥ wipe,
    //    left to right going down the page and right to left going back up. Web Animations, so a fast scroll just
    //    retargets: the previous wipe is finished instantly and the next one starts.
    const beats = Array.from(document.querySelectorAll('.beat')), screens = Array.from(document.querySelectorAll('.scr')), wipe = $('.wipe');
    let shown = 0, scrAnim = null, wipeAnim = null;
    screens.forEach((s, k) => { s.inert = k !== 0; });
    const WIPE = { duration: 450, easing: 'cubic-bezier(.23, 1, .32, 1)' };
    function showScreen(i) {
      if (i === shown || !screens[i]) return;
      const down = i > shown;
      if (scrAnim) scrAnim.finish(); if (wipeAnim) wipeAnim.cancel();
      screens.forEach((s) => s.classList.remove('was-on'));
      const prev = screens[shown]; prev.classList.remove('is-on'); prev.classList.add('was-on');
      const next = screens[i]; next.classList.add('is-on');
      beats.forEach((b, k) => b.classList.toggle('is-on', k === i));
      screens.forEach((s, k) => { s.inert = k !== i; });
      shown = i;
      if (!next.animate) return;
      if (CALM) { scrAnim = next.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 }); return; }
      scrAnim = next.animate([{ clipPath: down ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)' }, { clipPath: 'inset(0 0 0 0)' }], WIPE);
      if (wipe) {
        const w = wipe.parentNode.clientWidth;
        const from = down ? -40 : w + 10, to = down ? w + 10 : -40;
        wipeAnim = wipe.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], WIPE);
      }
    }

    // 3. scrubbed sections (the gap-it-fills line): --p from entering the screen to its middle
    const scrubs = Array.from(document.querySelectorAll('[data-scrub]'));

    // 4. the tabs: the haldi pill slides under the section in view (a clip, not a width change)
    const tabs = Array.from(document.querySelectorAll('.tab')), pill = $('.tab-pill'), tabBox = $('.tabs');
    const secs = tabs.map((a) => document.querySelector(a.getAttribute('href')));
    let activeTab = -1, lockUntil = 0;
    function placePill() {
      if (!pill) return;
      const a = tabs[activeTab];
      if (!a) { pill.style.setProperty('--on', '0'); return; }
      pill.style.setProperty('--sw', tabBox.scrollWidth + 'px');
      pill.style.setProperty('--x', a.offsetLeft + 'px'); pill.style.setProperty('--w', a.offsetWidth + 'px'); pill.style.setProperty('--on', '1');
    }
    function setTab(k) {
      if (k === activeTab) return;
      tabs.forEach((a, i) => { if (i === k) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); });
      activeTab = k; placePill();
      const a = tabs[k];
      if (k < 0 && tabBox) tabBox.scrollTo({ left: 0, behavior: CALM ? 'auto' : 'smooth' });
      if (a && tabBox && tabBox.scrollWidth > tabBox.clientWidth) { // keep the active tab visible in the scrolling row
        tabBox.scrollTo({ left: a.offsetLeft - (tabBox.clientWidth - a.offsetWidth) / 2, behavior: CALM ? 'auto' : 'smooth' });
      }
    }
    // a tab click moves the pill at once and holds it there while the page scrolls to the section
    tabs.forEach((a, i) => a.addEventListener('click', () => { setTab(i); lockUntil = performance.now() + 1500; }));
    if ('onscrollend' in window) addEventListener('scrollend', () => { lockUntil = 0; onScroll(); });

    // one scroll handler, one frame at a time: read every position first, then write
    let ticking = false;
    function onScroll() {
      if (ticking) return; ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const vh = innerHeight, mid = vh * .55, line = vh * .35;
        // reads
        const hp = hero ? heroProgress() : 0;
        let best = 0, bestD = Infinity;
        beats.forEach((b, k) => { const r = b.getBoundingClientRect(); const d = Math.abs(r.top + r.height / 2 - mid); if (d < bestD) { bestD = d; best = k; } });
        const scrubTops = scrubs.map((el) => (el.querySelector('.track') || el).getBoundingClientRect().top);
        let k = -1;
        secs.forEach((sec, i) => { if (sec && sec.getBoundingClientRect().top <= line) k = i; });
        // writes
        if (hero) { setHero(hp); if (CALM) draw(); }
        showScreen(best);
        // linear, from when the timeline itself is 85% down the screen to 35%: it draws while you can see it
        scrubs.forEach((el, i) => { const x = CALM ? '1' : clamp((vh * .85 - scrubTops[i]) / (vh * .5)).toFixed(3); if (el.dataset.p !== x) { el.dataset.p = x; el.style.setProperty('--p', x); } });
        if (performance.now() > lockUntil) setTab(k);
      });
    }
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', () => { size(); draw(); placePill(); onScroll(); });

    // 5. things that arrive once when they scroll in: headings, the trust rules, the alert, the ringing phone, counters
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in'); io.unobserve(e.target);
      e.target.querySelectorAll('[data-count]').forEach(count);
      if (e.target.hasAttribute('data-count')) count(e.target);
    }), { rootMargin: '0px 0px -14% 0px' });
    document.querySelectorAll('.rise, .rules, .tg, .pcall, .ticks, .try, .fam-copy, .close').forEach((el) => io.observe(el));
    // numbers count once they are well on screen, not at the bottom edge
    const ioNum = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in'); ioNum.unobserve(e.target); e.target.querySelectorAll('[data-count]').forEach(count);
    }), { rootMargin: '0px 0px -32% 0px' });
    document.querySelectorAll('.scale .big, .nums p').forEach((el) => ioNum.observe(el));
    // the hero waveform only runs while the hero is on screen
    if (hero) new IntersectionObserver((es) => { st.visible = es[0].isIntersecting; if (st.visible) startLoop(); }).observe(hero);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && st.visible) startLoop(); });

    // reduced motion: noise, then the pause, then the answer, each held, no travel (opacity fades in CSS)
    if (CALM && hero) {
      const step = (p) => { calmP = p; setHero(p); draw(); };
      setTimeout(() => step(.3), 1400); setTimeout(() => step(1), 2900);
    }
    // the tab row on phones scrolls sideways: fade only the edge that has more tabs beyond it
    function tabEdges() {
      if (!tabBox) return;
      tabBox.classList.toggle('more-left', tabBox.scrollLeft > 4);
      tabBox.classList.toggle('more-right', tabBox.scrollLeft + tabBox.clientWidth < tabBox.scrollWidth - 4);
    }
    if (tabBox) { tabBox.addEventListener('scroll', tabEdges, { passive: true }); addEventListener('resize', tabEdges); tabEdges(); }

    function count(el) {
      const target = Number(el.getAttribute('data-count')), pre = el.getAttribute('data-pre') || '', post = el.getAttribute('data-post') || '';
      const fmt = (v) => pre + Math.round(v).toLocaleString('en-US') + post;
      if (CALM || !target) { el.textContent = fmt(target); return; }
      const t0 = performance.now(), dur = 1000;
      const step = (now) => { const k = ease((now - t0) / dur); el.textContent = fmt(target * k); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }

    // counters start at zero (only when they will count up)
    if (!CALM) document.querySelectorAll('[data-count]').forEach((el) => { el.textContent = (el.getAttribute('data-pre') || '') + '0' + (el.getAttribute('data-post') || ''); });
    size(); if (hero) setHero(heroProgress()); draw(); startLoop(); onScroll();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(placePill);
  }

  // ---------- the mock incoming calls are real buttons ----------
  // Green answers: the practice call starts at once. Red hangs up: an angry buzz, then the screen says what to use instead.
  let buzzCtx = null;
  function buzz() {
    if (navigator.vibrate) navigator.vibrate([110, 50, 110, 50, 220]);
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    buzzCtx = buzzCtx || new AC(); if (buzzCtx.state === 'suspended') buzzCtx.resume();
    const c = buzzCtx, t0 = c.currentTime + 0.02;
    [[0, 0.11, 123], [0.16, 0.11, 123], [0.32, 0.26, 98]].forEach(([at, len, hz]) => {
      const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), t = t0 + at;
      o.type = 'sawtooth'; o.frequency.value = hz; f.type = 'lowpass'; f.frequency.value = 1500;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.012);
      g.gain.setValueAtTime(0.16, t + len); g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.04);
      o.connect(f); f.connect(g); g.connect(c.destination); o.start(t); o.stop(t + len + 0.06);
    });
  }
  document.querySelectorAll('[data-mock]').forEach((mock) => {
    let timer = 0;
    mock.addEventListener('click', (e) => {
      const b = e.target.closest('[data-call]'); if (!b) return;
      if (b.dataset.call === 'answer') { location.href = '/abhyas/?call=police&lang=en'; return; }
      buzz();
      const shaker = mock.closest('.phone') || mock; // the whole handset shakes, not just its screen
      shaker.classList.remove('buzzing'); void shaker.offsetWidth; shaker.classList.add('buzzing');
      let cut = mock.querySelector('.hangup-card');
      if (!cut) {
        cut = document.createElement('a'); cut.className = 'hangup-card'; cut.href = '/app/';
        cut.innerHTML = '<span class="hc-ended">Call ended · 00:07</span><svg aria-hidden="true"><use href="#mark"/></svg><span>Use Pehle Poocho</span>'
          + '<span class="hc-go">Open the app<svg aria-hidden="true"><use href="#i-arrow"/></svg></span>';
        cut.addEventListener('pointermove', () => { cut.dataset.hover = '1'; });
        cut.addEventListener('pointerleave', () => { delete cut.dataset.hover; });
        cut.addEventListener('focusout', () => { clearTimeout(timer); timer = setTimeout(hide, 1200); });
        mock.append(cut);
      } else cut.classList.remove('out');
      // keyboard and screen-reader users (no pointer: detail 0) get focus on the card and it waits for them; a tap leaves focus alone
      if (e.detail === 0) cut.focus({ preventScroll: true });
      clearTimeout(timer);
      const hide = () => {
        if (cut.dataset.hover || cut.matches(':focus-within')) { timer = setTimeout(hide, 1500); return; } // being read or about to be tapped
        const had = document.activeElement === cut;
        cut.classList.add('out'); setTimeout(() => { cut.remove(); if (had && b.checkVisibility && b.checkVisibility({ visibilityProperty: true })) b.focus({ preventScroll: true }); }, 320);
      };
      timer = setTimeout(hide, 5200);
    });
  });
})();
