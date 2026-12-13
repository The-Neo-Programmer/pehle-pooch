(function () {
  'use strict';
  const I = window.PP_I18N, R = window.PP_RULES, T = window.PP_TEMPLATES;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  // ---------- small helpers ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem('pp.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('pp.' + k, JSON.stringify(v)); } catch (e) { /* storage blocked: fine */ } },
  };
  function h(tag, attrs, kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of [].concat(kids || [])) if (kid != null) el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  }
  const icon = (id, cls) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', cls || 'ico'); s.setAttribute('aria-hidden', 'true');
    const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#' + id); s.append(u); return s; };

  const state = {
    lang: ['bn', 'hi', 'en'].includes(store.get('lang', 'bn')) ? store.get('lang', 'bn') : 'bn',
    config: { features: {}, people: {}, budget: {}, audio: [] },
    settings: Object.assign({ elderName: '', elderPhone: '', familyName: '', familyPhone: '' }, store.get('settings', {})),
    prefs: Object.assign({ textScale: 1, sound: true, codeWord: false }, store.get('prefs', {})),
    recording: false, busy: false, retries: 0, alertedRetry: false,
    log: [], last: null, current: null, session: 0, followUp: null, clips: new Set(),
    family: (store.get('family', []) || []).filter((f) => f && f.token).slice(0, 4), pair: null, familyView: store.get('familyView', null),
  };
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const RISK_CLASS = { HIGH: 'high', UNSURE: 'unsure', ASK: 'ask', RETRY: 'retry', NONE_OF_THESE: 'retry', RECOVERY: 'high' };
  const SR_LANG = { bn: 'bn-IN', hi: 'hi-IN', en: 'en-IN' };

  // People come from Telegram pairing: the first person connected is the protected person (this phone's owner),
  // everyone after is family. Phone numbers are not typed in any more; alerts and calls go through Telegram and 1930.
  function person(key) {
    const fam = state.family || [];
    if (key === 'elderName') return ((fam[0] && fam[0].name) || state.config.people.elderName || '').trim();
    if (key === 'familyName') return ((fam[1] && fam[1].name) || '').trim();
    return '';
  }
  const guardians = () => (state.family || []).slice(1);
  const famPayload = (list) => (list || state.family).map((f) => ({ token: f.token, name: f.name }));
  // the Telegram chat a pairing token belongs to (to spot the same person connecting twice)
  const chatOf = (tk) => { try { return String(JSON.parse(atob(String(tk).split('.')[0].replace(/-/g, '+').replace(/_/g, '/'))).c); } catch (e) { return String(tk); } };
  const FAMILY_MAX = 4; // the protected person plus three family members
  function familyWord(lang) {
    const name = person('familyName');
    const d = I[lang];
    return name ? d.familyNamed.replace('{name}', name) : d.familyDefault;
  }
  const t = (key, vars) => {
    let s = I[state.lang][key] || key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace('{' + k + '}', v);
    return s;
  };
  const reply = (key, lang) => T.fill((T[key] || T.WHY[key] || T.BACK[key])[lang], { family: familyWord(lang) });

  // ---------- chrome: language, labels ----------
  function applyLang() {
    document.documentElement.lang = state.lang;
    $('#headline').textContent = t('headline');
    $('#privacy').textContent = t('privacy');
    $('#mic-label').textContent = state.recording ? t('micListening') : t('micIdle');
    $('#mic').setAttribute('aria-label', state.recording ? t('micListening') : t('micIdle'));
    $$('.seg-btn[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === state.lang)));
    $('#guide-1').textContent = t('guide1'); $('#guide-2').textContent = t('guide2'); $('#guide-3').textContent = t('guide3');
    $('#example-label').textContent = t('exampleLabel'); $('#example').textContent = t('example');
    $('#example').setAttribute('lang', state.lang); $('#offline').textContent = t('offline');
    $('#typed-label').textContent = t(state.typeMode === 'message' ? 'msgLabel' : 'typeLabel');
    $('#typed-send').textContent = t('typeSend');
    $('#consent-title').textContent = t('consentTitle');
    $('#consent-body').textContent = t('consentBody'); $('#consent-body').setAttribute('lang', state.lang);
    $('#consent-en').textContent = state.lang === 'en' ? '' : I.en.consentBody; $('#consent-en').hidden = state.lang === 'en';
    $('#consent-ok').textContent = state.lang === 'en' ? I.en.consentOk : t('consentOk') + ' / ' + I.en.consentOk;
    // settings and every other static string
    $$('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    $$('[data-i18n-ph]').forEach((el) => el.setAttribute('placeholder', t(el.dataset.i18nPh)));
    $$('[data-i18n-aria]').forEach((el) => el.setAttribute('aria-label', t(el.dataset.i18nAria)));
    if (!$('#settings').hidden) { renderChips(); renderLog(); renderFamily(); renderAlertHistory(); }
    if (state.current) renderVerdict(state.current.key, state.current.opts);
  }
  function updateGuide() {
    const idle = !state.recording && !state.busy && $('#status').hidden && $('#heard').hidden && $('#verdict').hidden && $('#typebox').hidden;
    $('#guide').hidden = !idle || Boolean(store.get('used', 0)); // the how-to steps fold away after the first real use
  }
  function setStatus(text) { const s = $('#status'); s.hidden = !text; s.textContent = text || ''; $('#stage').setAttribute('aria-busy', String(state.busy)); updateGuide(); }
  function setHeard(text) {
    const q = $('#heard'); q.hidden = !text; q.textContent = '';
    if (text) q.append(h('span', { class: 'heard-label', text: t(state.fromMessage ? 'heardMsg' : 'heard') }), document.createTextNode(text));
    updateGuide();
  }
  function setMic(on) {
    if (on !== state.recording) { cue(on ? 'start' : 'stop'); keepAwake(on); }
    state.recording = on;
    const m = $('#mic'); m.setAttribute('aria-pressed', String(on));
    $('#mic-label').textContent = on ? t('micListening') : t('micIdle');
    m.setAttribute('aria-label', on ? t('micListening') : t('micIdle'));
    if (!on) m.style.setProperty('--level', '0');
    updateGuide();
  }

  // ---------- verdict ----------
  function clearStage() {
    state.current = null; $('#verdict').hidden = true; $('#verdict').textContent = ''; $('#elder').classList.remove('has-verdict');
    $('#typebox').hidden = true; setHeard(''); setStatus('');
    updateGuide();
  }
  function renderVerdict(key, opts) {
    opts = opts || {};
    const v = $('#verdict');
    const fresh = !state.current || state.current.key !== key;
    state.current = { key, opts };
    // a quick re-render (the alert or AI check finishing) continues the entrance instead of cutting or restarting it
    if (fresh) state.shownAt = performance.now();
    const age = performance.now() - (state.shownAt || 0);
    v.style.setProperty('--t', fresh ? '0ms' : -Math.round(age) + 'ms');
    v.className = 'verdict ' + (RISK_CLASS[key] || 'retry') + (fresh || age < 700 ? '' : ' settled');
    v.textContent = '';
    const iconId = key === 'HIGH' || key === 'RECOVERY' ? 'i-stop' : key === 'UNSURE' ? 'i-warn' : 'i-care';
    const headKey = { HIGH: 'headHIGH', UNSURE: 'headUNSURE', ASK: 'headASK', RETRY: 'headRETRY', NONE_OF_THESE: 'headRETRY', RECOVERY: 'headRECOVERY' }[key];
    v.append(h('div', { class: 'verdict-head' }, [icon(iconId, 'verdict-ico'), h('h2', { text: t(headKey) })]));
    v.append(h('p', { class: 'reply', text: reply(key, state.lang), lang: state.lang }));
    if (state.lang !== 'en') v.append(h('p', { class: 'caption', lang: 'en', text: reply(key, 'en') }));
    // the reason, said after the verdict: "Police never arrest anyone on a video call."
    if (opts.why && T.WHY[opts.why]) v.append(h('p', { class: 'why', lang: state.lang, text: T.WHY[opts.why][state.lang] }));
    if (opts.codeWord) v.append(h('p', { class: 'why codeword', lang: state.lang, text: t('codeWordLine') }));
    // v3.7 "Say this back": one calm sentence to say to the caller, then hang up. Only after a call, never for a message.
    if (opts.back && T.BACK[opts.back]) {
      v.append(h('div', { class: 'sayback' }, [
        h('p', { class: 'sayback-label', lang: state.lang, text: T.BACK.BACK_INTRO[state.lang] }),
        h('p', { class: 'sayback-line', lang: state.lang, text: T.BACK[opts.back][state.lang] }),
        state.lang !== 'en' ? h('p', { class: 'caption', lang: 'en', text: T.BACK[opts.back].en }) : null,
        h('button', { type: 'button', class: 'btn btn-quiet sayback-slow', onclick: () => speakSeq([opts.back], true, 0.8) }, [icon('i-speaker'), t('backSlow')]),
      ].filter(Boolean)));
    }
    if (key === 'HIGH' || key === 'UNSURE') v.append(h('p', { class: 'reassure', text: t('reassure') }));
    if (key === 'RECOVERY') v.append(h('ol', { class: 'rec-steps' }, ['recStep1', 'recStep2', 'recStep3'].map((k) => h('li', { text: t(k) }))));
    const actions = h('div', { class: 'actions' });
    if (key === 'ASK') {
      [['ansMoney', 'money'], ['ansOtp', 'otp'], ['ansApp', 'app']].forEach(([k, ans]) =>
        actions.append(h('button', { type: 'button', class: 'btn btn-primary', text: t(k), onclick: () => answerAsk(ans) })));
      actions.append(h('button', { type: 'button', class: 'btn', text: t('ansNone'), onclick: noneOfThese }));
    }
    // One tap opens WhatsApp with a short message already written; the elder picks who gets it and presses Send.
    // Official click-to-chat link: no account, no key, nothing sent by our server, never the words that were said.
    const waBtn = () => h('a', { class: 'btn btn-wa', href: 'https://wa.me/?text=' + encodeURIComponent(t(key === 'RECOVERY' ? 'waTextPaid' : 'waText')),
      target: '_blank', rel: 'noopener noreferrer' }, t('waFamily'));
    if (key === 'RECOVERY') {
      actions.append(h('a', { class: 'btn btn-primary', href: 'tel:1930' }, [icon('i-phone'), t('call1930')]));
      actions.append(waBtn());
      const fam = person('familyPhone');
      if (fam) actions.append(h('a', { class: 'btn', href: 'tel:' + fam.replace(/[^+\d]/g, '') }, [icon('i-phone'), t('callFamily', { family: familyWord(state.lang) })]));
      actions.append(h('a', { class: 'btn', href: 'https://cybercrime.gov.in/', target: '_blank', rel: 'noopener noreferrer' }, t('recReport')));
    }
    if (key === 'HIGH' || key === 'UNSURE') {
      const fam = person('familyPhone');
      if (fam) actions.append(h('a', { class: 'btn btn-primary', href: 'tel:' + fam.replace(/[^+\d]/g, '') }, [icon('i-phone'), t('callFamily', { family: familyWord(state.lang) })]));
      actions.append(h('a', { class: fam ? 'btn' : 'btn btn-primary', href: 'tel:1930' }, [icon('i-phone'), t('call1930')]));
      actions.append(waBtn());
      actions.append(h('p', { class: 'note', text: t('note1930') }));
    }
    // one status line under the main buttons: "taking a second look", then the alert result in the same place
    const noteText = opts.alert || (opts.checking ? t('checking') : '');
    if (noteText) actions.append(h('p', { class: 'note alert-note' + (opts.alert ? '' : ' checking'), text: noteText }));
    // the two "again" buttons are smaller and side by side; the main action stays the biggest thing
    actions.append(h('div', { class: 'again-row' }, [
      h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => speakSeq(sequence(key, opts), true) }, [icon('i-speaker'), t('hearAgain')]),
      h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => { clearStage(); startRecording(); } }, [icon('i-mic'), t('sayAgain')]),
    ]));
    // "I already paid" goes last, away from the main action, so it is not tapped by mistake
    if (key === 'HIGH' || key === 'UNSURE') actions.append(h('button', { type: 'button', class: 'btn btn-urgent', onclick: openRecovery }, t('alreadyPaid')));
    v.append(actions);
    v.hidden = false;
    updateGuide();
    $('#elder').classList.add('has-verdict'); // the mic hides while a verdict is up; "Say again" brings it back
    if (key !== 'RETRY') store.set('used', 1);
    if (fresh) v.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  // The family-alert result arrives a moment after the answer, often just as the elder reaches for "Call family".
  // Change only that line, never rebuild the card under their finger.
  function patchVerdictNote(text) {
    if (!state.current) return;
    state.current.opts.alert = text;
    state.current.opts.checking = false;
    const v = $('#verdict');
    let note = v.querySelector('.alert-note');
    if (!text) { if (note) note.style.visibility = 'hidden'; return; } // keep its space: nothing below it jumps
    if (!note) {
      const row = v.querySelector('.again-row'); if (!row) return;
      note = h('p', { class: 'note alert-note' }); row.parentNode.insertBefore(note, row);
    }
    note.classList.remove('checking'); note.style.visibility = ''; note.textContent = text;
  }

  // ---------- small cues: beep, buzz, keep the screen awake ----------
  let audioCtx = null, wake = null;
  function cue(kind) {
    try { if (navigator.vibrate) navigator.vibrate(kind === 'start' ? 25 : 15); } catch (e) { /* ignore */ }
    if (!state.prefs.sound) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      audioCtx = audioCtx || new AC(); if (audioCtx.state === 'suspended') audioCtx.resume();
      const notes = kind === 'start' ? [660, 880] : [880, 660];
      notes.forEach((f, i) => {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t0 = audioCtx.currentTime + i * 0.11;
        o.frequency.value = f; o.type = 'sine'; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.09, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.1);
        o.connect(g).connect(audioCtx.destination); o.start(t0); o.stop(t0 + 0.12);
      });
    } catch (e) { /* no sound: fine */ }
  }
  async function keepAwake(on) {
    try {
      if (on && navigator.wakeLock) wake = await navigator.wakeLock.request('screen');
      else if (!on && wake) { await wake.release(); wake = null; }
    } catch (e) { /* not supported or refused */ }
  }

  // ---------- speaking the verdict ----------
  // Every fixed line was recorded once (scripts/make_tts.js) as public/audio/<lang>/<KEY>.mp3, so the app speaks
  // Bengali and Hindi even on phones with no such voice, with no speech service call at run time.
  // Order of fallbacks for each line: recording -> the device's own voice -> large captions + a buzz.
  let currentAudio = null, speakToken = 0;
  // What to say for a card: the verdict, then the reason, then the code-word reminder.
  function sequence(key, opts) {
    opts = opts || {};
    return [key, opts.why || null, opts.codeWord ? 'CODE_WORD' : null, opts.back ? 'BACK_INTRO' : null, opts.back || null].filter(Boolean);
  }
  function stopSpeaking() {
    speakToken++;
    try { if (currentAudio) { currentAudio.pause(); currentAudio = null; } if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) { /* ignore */ }
  }
  function playClip(src, token, rate) {
    return new Promise((resolve) => {
      const a = new Audio(src); currentAudio = a;
      if (rate) { a.playbackRate = rate; a.preservesPitch = true; } // slower, same voice
      let done = false; const finish = (ok) => { if (done) return; done = true; clearTimeout(cap); resolve(ok); };
      const cap = setTimeout(() => finish(true), 20000); // never wait forever on a stuck clip
      a.addEventListener('ended', () => finish(true));
      a.addEventListener('error', () => finish(false));
      a.play().catch(() => finish(false));
      if (token !== speakToken) finish(true);
    });
  }
  function sayWithDevice(text, lang, rate) {
    return new Promise((resolve) => {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return resolve(false);
      const voice = speechSynthesis.getVoices().find((v) => v.lang && v.lang.toLowerCase().startsWith(lang));
      if (!voice && lang !== 'en') return resolve(false);
      const u = new SpeechSynthesisUtterance(text);
      u.lang = voice ? voice.lang : 'en-IN'; if (voice) u.voice = voice; u.rate = rate ? Math.min(0.85, rate) : 0.85;
      const cap = setTimeout(() => resolve(true), 20000);
      u.onend = () => { clearTimeout(cap); resolve(true); }; u.onerror = () => { clearTimeout(cap); resolve(false); };
      speechSynthesis.speak(u);
    });
  }
  // Speaks the lines in order. Resolves true when all were said (or shown), false if a newer speech replaced it.
  async function speakSeq(keys, force, rate) {
    stopSpeaking();
    const token = speakToken, lang = state.lang;
    let buzzed = false;
    for (const key of keys) {
      if (token !== speakToken) return false;
      const clip = lang + '/' + key + '.mp3';
      let ok = false;
      if (state.clips.has(clip)) ok = await playClip('/audio/' + clip, token, rate);
      if (!ok && token === speakToken) ok = await sayWithDevice(reply(key, lang), lang, rate);
      if (!ok && !buzzed && !force) { // no voice at all: the large captions carry the message; buzz the phone once
        buzzed = true;
        try { if (navigator.vibrate) navigator.vibrate(key === 'HIGH' || key === 'RECOVERY' ? [250, 120, 250, 120, 250] : [200]); } catch (e) { /* ignore */ }
      }
    }
    return token === speakToken;
  }
  const speak = (key, force) => speakSeq([key], force);
  async function loadClips() {
    const r = await api('/audio/manifest.json', null, 5000);
    if (r.ok && r.body && Array.isArray(r.body.files)) state.clips = new Set(r.body.files);
    // keep the main verdicts for this language ready for offline use (the service worker stores what is fetched)
    ['HIGH', 'UNSURE', 'ASK', 'RETRY'].forEach((k) => { const f = state.lang + '/' + k + '.mp3'; if (state.clips.has(f)) fetch('/audio/' + f).catch(() => {}); });
  }

  // ---------- api ----------
  async function api(path, opts, timeoutMs) {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), timeoutMs || 8000);
    try {
      const res = await fetch(path, Object.assign({ signal: ctl.signal }, opts));
      let body = null; try { body = await res.json(); } catch (e) { /* no body */ }
      return { ok: res.ok, status: res.status, body };
    } catch (e) { return { ok: false, status: 0, body: null }; }
    finally { clearTimeout(timer); }
  }
  const postJson = (path, obj, ms) => api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) }, ms);

  // Alerts go to family members paired from this phone, or else to the chat set up on the server.
  const alertsOn = () => Boolean(state.config.features.alerts || (state.config.features.pairing && guardians().length));
  async function sendAlert(entry, risk, scamType, summary) {
    if (!alertsOn()) { entry.alert = 'off'; return { sent: false, reason: 'off' }; }
    const r = await postJson('/api/alert', { risk, scamType, summary, elderName: person('elderName'), family: famPayload(guardians()) }, 10000);
    const sent = Boolean(r.ok && r.body && r.body.sent);
    entry.alert = sent ? 'sent' : (r.body && r.body.reason) || 'failed';
    // a short history on this phone only: level, kind and time, never the words
    const hist = store.get('alertlog', []) || [];
    hist.unshift({ at: Date.now(), risk, scamType, sent });
    store.set('alertlog', hist.slice(0, 20));
    renderAlertHistory();
    return { sent, reason: entry.alert };
  }
  function renderAlertHistory() {
    const ol = $('#alert-history'); if (!ol) return; ol.textContent = '';
    const hist = store.get('alertlog', []) || [];
    if (!hist.length) { ol.append(h('li', { class: 'empty', text: t('alertHistoryEmpty') })); return; }
    hist.forEach((a) => ol.append(h('li', {}, [
      h('div', {}, [h('span', { class: 'pill ' + (RISK_CLASS[a.risk] || 'retry'), text: a.risk }), ' ',
        h('span', { class: 'meta', text: new Date(a.at).toLocaleString() + (a.sent ? '' : ' · ' + t('alertFailed')) })]),
      h('div', { text: R.SCAM_LABELS[a.scamType] || R.SCAM_LABELS.other }),
    ])));
  }

  // ---------- family pairing (Telegram, QR code) ----------
  // A family member's phone: the link in the Telegram family message shows that family here (names only).
  function takeFamilyView() {
    if (!location.hash.startsWith('#fam=')) return false;
    const raw = location.hash.slice(5);
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const bin = atob(raw.replace(/-/g, '+').replace(/_/g, '/'));
      const v = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0))));
      const m = (Array.isArray(v.m) ? v.m : []).map((x) => String(x).slice(0, 40)).filter(Boolean).slice(0, 4);
      const me = Number.isInteger(v.me) ? v.me : -1;
      if (!m.length) return false;
      // the protected person's own phone already has the full list
      if (!(me === 0 && state.family.length)) { state.familyView = { m, me, at: Date.now() }; store.set('familyView', state.familyView); }
      state.famLinkRaw = raw; // kept for this visit only, to hand the same list to Chrome
      return true;
    } catch (e) { return false; }
  }
  // Telegram opens links in its own browser, which keeps its own storage: offer to move the list to Chrome.
  const inTelegram = () => /Telegram/i.test(navigator.userAgent || '');
  const isAndroid = () => /Android/i.test(navigator.userAgent || '');
  function renderFamilyView() {
    const box = $('#fam-view'); if (!box) return;
    const v = state.familyView; box.textContent = '';
    if (!v || !v.m || !v.m.length) {
      // a family member's own phone, before they have opened the link: say how to get the list
      box.hidden = state.family.length > 0;
      if (!box.hidden) box.append(h('p', { class: 'help fam-hint', text: t('famViewEmpty') }));
      return;
    }
    box.hidden = false;
    box.append(h('h3', { text: t('famViewTitle', { elder: v.m[0] }) }));
    box.append(h('ul', { class: 'family-list' }, v.m.map((n, i) => h('li', { class: i === 0 ? 'is-elder' : '' }, [
      h('span', { class: 'fam-name' }, [h('b', { text: n }),
        h('small', { class: 'fam-tag', text: [i === 0 ? t('tagProtected') : t('tagFamily'), i === v.me ? t('tagYouToo') : ''].filter(Boolean).join(' · ') })]),
    ]))));
    box.append(h('p', { class: 'help', text: t('famViewHelp', { elder: v.m[0] }) }));
    if (state.famLinkRaw && inTelegram()) {
      if (isAndroid()) {
        // intent: keeps the '#fam=' part (Android reads the intent settings after the last '#')
        const href = 'intent://' + location.host + '/app/#fam=' + state.famLinkRaw + '#Intent;scheme=https;package=com.android.chrome;end';
        box.append(h('a', { class: 'btn btn-primary', href, text: t('famOpenChrome') }));
      }
      box.append(h('p', { class: 'help', text: t('famInAppHint') }));
    }
  }
  function renderFamily() {
    renderFamilyView();
    const ul = $('#family-list'); if (!ul) return; ul.textContent = '';
    state.family.forEach((f, i) => ul.append(h('li', { class: i === 0 ? 'is-elder' : '' }, [
      h('span', { class: 'fam-name' }, [h('b', { text: f.name }), h('small', { class: 'fam-tag', text: t(i === 0 ? 'tagElder' : 'tagFamily') })]),
      h('span', { class: 'fam-btns' }, [
        h('button', { type: 'button', class: 'btn btn-small', text: t('editName'), 'aria-label': t('editName') + ': ' + f.name, onclick: () => editName(i) }),
        h('button', { type: 'button', class: 'btn btn-small', text: t('remove'), 'aria-label': t('remove') + ': ' + f.name, onclick: () => {
          const [gone] = state.family.splice(i, 1); store.set('family', state.family); renderFamily();
          if (gone && gone.token) postJson('/api/pair/roster', { family: famPayload(), removed: gone.token }, 9000);
        } }),
      ]),
    ])));
    if (state.family.length > 1) ul.append(h('li', { class: 'fam-resend' }, [
      h('button', { type: 'button', class: 'btn btn-small', text: t('famResend'), onclick: async (e) => {
        const b = e.currentTarget; b.disabled = true;
        const r = await postJson('/api/pair/roster', { family: famPayload() }, 9000);
        b.textContent = t(r.ok && r.body && r.body.sent ? 'famResent' : 'testFailed');
        setTimeout(() => { b.disabled = false; b.textContent = t('famResend'); }, 4000);
      } }),
    ]));
    const btn = $('#pair-start');
    btn.textContent = t(state.family.length ? 'pairStart' : 'pairStartSelf');
    btn.disabled = !state.config.features.pairing || state.family.length >= FAMILY_MAX || Boolean(state.pair);
    if (!state.pair) $('#pair-status').textContent = !state.config.features.pairing ? t('pairOff') : state.family.length >= FAMILY_MAX ? t('pairFull') : '';
    $('#pair-box').hidden = !state.pair && !$('#pair-status').textContent;
    $('#pair-qr').toggleAttribute('hidden', !state.pair); $('#pair-open').hidden = !state.pair; $('#pair-share').hidden = !state.pair || !navigator.share; $('#pair-cancel').hidden = !state.pair;  // the QR is an SVG: it has no .hidden property, so set the attribute
  }
  // Anyone's name can be changed here (the protected person's too); everyone connected is told.
  function editName(i) {
    const li = $('#family-list').children[i], f = state.family[i]; if (!li || !f) return;
    const input = h('input', { type: 'text', maxlength: '40', value: f.name, 'aria-label': t('editName') });
    const save = () => {
      const v = input.value.replace(/\s+/g, ' ').trim().slice(0, 40);
      if (v && v !== f.name) {
        const from = f.name; f.name = v; store.set('family', state.family);
        if (state.family.length > 1) postJson('/api/pair/roster', { family: famPayload(), renamed: { from, to: v } }, 9000);
      }
      renderFamily();
    };
    li.textContent = '';
    li.append(h('form', { class: 'fam-edit', onsubmit: (e) => { e.preventDefault(); save(); } }, [
      input,
      h('button', { type: 'submit', class: 'btn btn-small btn-primary', text: t('saveName') }),
      h('button', { type: 'button', class: 'btn btn-small', text: t('pairCancel'), onclick: renderFamily }),
    ]));
    input.focus(); input.select();
  }
  function stopPairing(msg) {
    if (state.pair) clearTimeout(state.pair.timer);
    state.pair = null; store.set('pairPending', null); renderFamily();
    if (msg) { $('#pair-box').hidden = false; $('#pair-status').textContent = msg; }
  }
  async function startPairing() {
    if (state.pair || state.family.length >= FAMILY_MAX) return;
    const r = await postJson('/api/pair/start', {}, 8000);
    if (!r.ok || !r.body || !r.body.nonce) { stopPairing(t(r.status === 501 ? 'pairOff' : 'pairError')); return; }
    beginPairing({ nonce: r.body.nonce, link: r.body.link, until: Date.now() + 15 * 60000 });
  }
  // Pairing survives the elder's phone leaving the app (sharing the link on WhatsApp, the screen locking, a reload):
  // the code is kept on this phone for 15 minutes and checked again as soon as the app is back on screen.
  function beginPairing(saved) {
    if (state.pair || state.family.length >= FAMILY_MAX || !saved || Date.now() > saved.until) return;
    const pair = { nonce: saved.nonce, link: saved.link, until: saved.until, timer: 0 };
    state.pair = pair;
    store.set('pairPending', { nonce: pair.nonce, link: pair.link, until: pair.until });
    // draw the QR code as SVG squares: no image service, nothing leaves the phone
    const qr = PP_QR.encode(pair.link), m = 4, n = qr.size + m * 2;
    const svg = $('#pair-qr'); svg.textContent = ''; svg.setAttribute('viewBox', '0 0 ' + n + ' ' + n);
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); bg.setAttribute('width', n); bg.setAttribute('height', n); bg.setAttribute('fill', '#fff');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', PP_QR.toPath(qr, m)); path.setAttribute('fill', '#09343A');
    svg.append(bg, path);
    $('#pair-open').setAttribute('href', pair.link);
    renderFamily();
    $('#pair-status').textContent = t(state.family.length ? 'pairWaiting' : 'pairWaitingSelf');
    const poll = async () => {
      if (state.pair !== pair) return;
      if (Date.now() > pair.until) { stopPairing(t('pairExpired')); return; }
      const c = await postJson('/api/pair/check', { nonce: pair.nonce, elderName: person('elderName'), role: state.family.length ? 'family' : 'elder' }, 9000);
      if (state.pair !== pair) return;
      if (c.ok && c.body && c.body.paired && c.body.token) {
        // the same person pressing Start again keeps their place and name; a new person joins at the end
        const at = state.family.findIndex((f) => chatOf(f.token) === chatOf(c.body.token));
        if (at >= 0) state.family[at] = Object.assign({}, state.family[at], { token: c.body.token });
        else state.family = state.family.concat({ name: c.body.name, token: c.body.token, at: Date.now() }).slice(0, FAMILY_MAX);
        store.set('family', state.family);
        // everyone connected, the protected person included, gets the new family list
        // (someone connecting again also re-sends the list, so everyone gets a fresh link to see the family)
        if (state.family.length > 1) postJson('/api/pair/roster', { family: famPayload(), joined: at < 0 ? c.body.name : '' }, 9000);
        stopPairing(t('pairDone', { name: c.body.name }));
        cue('stop');
        return;
      }
      pair.timer = setTimeout(poll, 3000);
    };
    pair.poll = poll;
    pair.timer = setTimeout(poll, 1500);
  }
  function resumePairing() {
    if (state.pair) { if (!document.hidden) { clearTimeout(state.pair.timer); state.pair.poll(); } return; }
    const saved = store.get('pairPending', null);
    if (saved && saved.nonce && saved.until > Date.now() && state.config.features.pairing) beginPairing(saved);
    else if (saved) store.set('pairPending', null);
  }

  // ---------- the check ----------
  const wordCount = (s) => s.trim().split(/\s+/).filter(Boolean).length;

  async function handleTranscript(text, source, extra) {
    const mySession = ++state.session;
    text = text.trim().slice(0, 2000);
    const isMessage = source === 'message' || source === 'share';
    state.fromMessage = isMessage || (source === 'answer' && state.fromMessage);
    const entry = Object.assign({ time: new Date(), source, transcript: text, lang: state.lang, flags: [], alert: null }, extra || {});
    state.log.unshift(entry); renderLog();
    // Very short speech is usually noise, but a single alarming word such as "OTP" is still worth acting on.
    if (wordCount(text) < 3 && source !== 'test' && !isMessage && !(extra && extra.answer) && R.analyze(text).flags.length === 0) { noSpeech(entry); return; }
    state.retries = 0; state.alertedRetry = false;
    clearStage(); setHeard(text);
    const t0 = performance.now();
    const answer = (extra && extra.answer) || null; // the elder's answer to the one question; never added to the transcript
    const rules = R.analyze(text, answer);
    entry.rulesMs = Math.round(performance.now() - t0); entry.rulesRisk = rules.risk; entry.flags = rules.flags; entry.final = rules.risk;
    state.last = { text, rules, scamType: rules.scamType };
    const extras = (risk, type) => (risk === 'HIGH' || risk === 'UNSURE'
      ? { why: T.whyKey(type), codeWord: Boolean(state.prefs.codeWord) && T.RELATIVE_TYPES.includes(type),
        back: state.fromMessage ? null : T.backKey(type) } : {});
    const first = Object.assign({ checking: rules.risk !== 'HIGH' && state.config.features.llm,
      alert: rules.risk === 'HIGH' && alertsOn() ? t('alertSending') : '' }, extras(rules.risk, rules.scamType));
    // the card shows its full shape at once (reason, say-back), so nothing moves under a finger when the second look returns
    renderVerdict(rules.risk, first);
    // While the server takes a second look, say only the verdict; the reason follows once the type is final.
    let spoken = speakSeq(rules.risk === 'HIGH' ? sequence('HIGH', first) : [rules.risk]);

    if (rules.risk === 'HIGH') {
      renderLog();
      const a = await sendAlert(entry, 'HIGH', rules.scamType, 'Possible match: ' + R.SCAM_LABELS[rules.scamType] + '.');
      if (mySession === state.session) patchVerdictNote(a.sent ? t('alertSent') : a.reason === 'off' ? '' : t('alertFailed'));
      renderLog(); return;
    }
    // Rules were not conclusive: ask the server (it adds the AI check, which can only raise the risk).
    const r = state.config.features.llm ? await postJson('/api/check', { transcript: text, lang: state.lang, answer }, 7500) : { ok: false };
    if (mySession !== state.session) return;
    let risk = rules.risk, scamType = rules.scamType, summary = 'Possible match: ' + (R.SCAM_LABELS[rules.scamType] || '') + '.';
    if (r.ok && r.body) {
      entry.llm = r.body.llm; entry.llmRisk = r.body.llmRisk; entry.scamType = r.body.scamType; entry.spentUsd = r.body.spentUsd;
      risk = R.maxRisk(rules.risk, r.body.risk); scamType = r.body.scamType; summary = r.body.summary;
    }
    entry.final = risk; state.last.scamType = scamType;
    let note = '';
    // Alert the family on HIGH, or on UNSURE when there is more than a single weak sign (a lone money word, say).
    if (risk === 'HIGH' || (risk === 'UNSURE' && (rules.score >= 2 || entry.llmRisk === 'UNSURE' || entry.llmRisk === 'HIGH'))) {
      const a = await sendAlert(entry, risk, scamType, summary);
      if (mySession !== state.session) return;
      note = a.sent ? t('alertSent') : a.reason === 'off' ? '' : t('alertFailed');
    }
    const final = Object.assign({ alert: note }, extras(risk, scamType));
    if (risk !== rules.risk) spoken = speakSeq(sequence(risk, final));
    else if (final.why || final.codeWord || final.back) spoken = spoken.then((ok) => ok && speakSeq(sequence(risk, final).slice(1)));
    // same answer, same reason: only the alert line changes; anything else is a real change and is drawn again
    if (risk === rules.risk && JSON.stringify(extras(risk, scamType)) === JSON.stringify(extras(rules.risk, rules.scamType))) patchVerdictNote(note);
    else renderVerdict(risk, final);
    renderLog();
    // ASK, after a spoken question: ask it aloud, then listen for a one-word answer. The buttons stay as a fallback.
    if (risk === 'ASK' && source === 'voice' && !answer) {
      const said = await spoken;
      if (said && mySession === state.session && state.current && state.current.key === 'ASK') listenForAnswer();
    }
  }

  function answerAsk(answer) {
    if (state.followUp) { state.followUp = null; if (state.rec) state.rec.stop(); }
    if (state.last) handleTranscript(state.last.text, 'answer', { answer });
  }
  function noneOfThese() {
    if (state.followUp) { state.followUp = null; if (state.rec) state.rec.stop(); }
    renderVerdict('NONE_OF_THESE'); speak('NONE_OF_THESE');
  }

  // ---------- voice follow-up for the one question ----------
  async function listenForAnswer() {
    if (state.busy || state.recording) return;
    const fu = { at: Date.now() }; state.followUp = fu;
    const ok = await startRecording({ followUp: true });
    if (!ok && state.followUp === fu) state.followUp = null;
  }
  // text: what was heard (or '' for nothing). Unclear answers leave the question and its buttons on screen.
  function followUpHeard(fu, text, entryExtra) {
    if (state.followUp !== fu) return; // the elder tapped a button meanwhile
    state.followUp = null; setStatus('');
    const ans = R.parseAnswer(text);
    state.log.unshift(Object.assign({ time: new Date(), source: 'answer (voice)', transcript: text, lang: state.lang, flags: [], final: ans ? ans.toUpperCase() : 'UNCLEAR', alert: null }, entryExtra || {}));
    renderLog();
    if (ans === 'none') noneOfThese();
    else if (ans) answerAsk(ans);
    else if (state.current) renderVerdict(state.current.key, state.current.opts);
  }

  // ---------- "I already paid / shared the OTP" ----------
  async function openRecovery() {
    if (state.followUp) { state.followUp = null; if (state.rec) state.rec.stop(); }
    const entry = { time: new Date(), source: 'recovery', transcript: '', lang: state.lang, flags: [], final: 'RECOVERY', alert: null };
    state.log.unshift(entry);
    renderVerdict('RECOVERY', { alert: alertsOn() ? t('alertSending') : '' });
    speak('RECOVERY');
    const a = await sendAlert(entry, 'HIGH', (state.last && state.last.scamType) || 'other', I.en.recAlert);
    if (state.current && state.current.key === 'RECOVERY') patchVerdictNote(a.sent ? t('alertSent') : a.reason === 'off' ? '' : t('alertFailed'));
    renderLog();
  }

  async function noSpeech(entry) {
    state.retries += 1;
    clearStage();
    if (entry) { entry.final = 'RETRY'; renderLog(); }
    renderVerdict('RETRY', {});
    speak('RETRY');
    showTypeBox(null);
    if (state.retries >= 2 && !state.alertedRetry) {
      state.alertedRetry = true;
      const e = entry || { time: new Date(), source: 'system', transcript: '', flags: [] };
      const a = await sendAlert(e, 'UNSURE', 'other', 'The app could not hear what was said after two tries. Please call to check.');
      patchVerdictNote(a.sent ? t('alertSent') : '');
    }
  }
  function showTypeBox(msg) {
    setTypeMode('typed');
    const tb = $('#typebox'); tb.hidden = false;
    if (msg) setStatus(msg);
  }

  // ---------- microphone ----------
  let press = null;
  function pickMime() {
    const list = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    return window.MediaRecorder ? list.find((m) => MediaRecorder.isTypeSupported(m)) || '' : '';
  }

  // opts.followUp: a short answer to the one question; the question stays on screen and nothing is retried or alerted.
  async function startRecording(opts) {
    opts = opts || {};
    if (state.busy || state.recording) return false;
    if (!opts.followUp) { stopSpeaking(); clearStage(); }
    const canRecord = navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder;
    if (state.config.features.stt && canRecord) return recordForServer(opts);
    if (SR) return recordInBrowser(opts);
    if (!opts.followUp) showTypeBox(t('noMic'));
    return false;
  }

  async function recordForServer(opts) {
    const fu = opts.followUp ? state.followUp : null;
    const limits = fu ? { silence: 1500, never: 6000, max: 9000 } : { silence: 2300, never: 9000, max: 29000 };
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { if (!fu) showTypeBox(t(e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') ? 'micNotFound' : 'micDenied')); return false; }
    const mime = pickMime();
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    mr.onerror = () => { try { mr.state !== 'inactive' && mr.stop(); } catch (e) { /* ignore */ } };
    const chunks = []; mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const AC = window.AudioContext || window.webkitAudioContext;
    let ctx = null, raf = 0, spoke = false, lastVoice = performance.now(), loudFrames = 0;
    const started = performance.now();
    const rec = { stop() { if (mr.state !== 'inactive') mr.stop(); } };
    state.rec = rec;
    try {
      ctx = new AC(); const src = ctx.createMediaStreamSource(stream); const an = ctx.createAnalyser(); an.fftSize = 1024; src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      const loop = () => {
        an.getByteTimeDomainData(buf);
        let sum = 0; for (let i = 0; i < buf.length; i++) { const x = (buf[i] - 128) / 128; sum += x * x; }
        const rms = Math.sqrt(sum / buf.length);
        $('#mic').style.setProperty('--level', String(Math.min(1, rms * 6).toFixed(2)));
        const now = performance.now();
        if (rms > 0.03) { loudFrames++; if (loudFrames > 4) { spoke = true; lastVoice = now; } } else loudFrames = 0;
        if (spoke && now - lastVoice > limits.silence) return rec.stop(); // finished talking
        if (!spoke && now - started > limits.never) return rec.stop();    // never started
        if (now - started > limits.max) return rec.stop();                // service limit is 30 s
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    } catch (e) { /* no meter: the user stops it by pressing again, and the 29 s cap below still applies */ setTimeout(() => rec.stop(), 29000); }
    mr.onstop = async () => {
      cancelAnimationFrame(raf); stream.getTracks().forEach((tr) => tr.stop()); if (ctx) ctx.close().catch(() => {});
      setMic(false); state.rec = null;
      const blob = new Blob(chunks, { type: mr.mimeType || mime || 'audio/webm' });
      if (fu && state.followUp !== fu) return; // answered by a tap meanwhile
      if (!spoke && blob.size < 6000) { if (fu) followUpHeard(fu, ''); else noSpeech(null); return; }
      state.busy = true; $('#mic').disabled = true; $('#mic-label').textContent = t('working'); setStatus(t('working'));
      const t0 = performance.now();
      const r = await api('/api/transcribe?lang=' + state.lang, { method: 'POST', headers: { 'Content-Type': blob.type || 'audio/webm' }, body: blob }, 25000);
      state.busy = false; $('#mic').disabled = false; $('#mic-label').textContent = t('micIdle'); setStatus('');
      if (fu) { followUpHeard(fu, (r.ok && r.body && r.body.transcript) || '', { provider: r.body && r.body.provider, sttMs: Math.round(performance.now() - t0) }); return; }
      if (r.ok && r.body && r.body.transcript) handleTranscript(r.body.transcript, 'voice', { provider: r.body.provider, sttMs: Math.round(performance.now() - t0) });
      else { state.retries += 1; renderVerdict('RETRY', {}); setStatus(t('sttFailed')); showTypeBox(null); if (state.retries >= 2) noSpeechAlertOnly(); }
    };
    mr.start(); setMic(true); setStatus(t(fu ? 'listenAnswer' : 'listening'));
    return true;
  }
  async function noSpeechAlertOnly() {
    if (state.alertedRetry) return; state.alertedRetry = true;
    const e = { time: new Date(), source: 'system', transcript: '', flags: [] };
    await sendAlert(e, 'UNSURE', 'other', 'The app could not hear what was said after two tries. Please call to check.');
  }

  function recordInBrowser(opts) {
    const fu = opts && opts.followUp ? state.followUp : null;
    const rec = new SR(); rec.lang = SR_LANG[state.lang] || 'bn-IN'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    let finalText = '', interim = '';
    rec.onresult = (e) => {
      finalText = ''; interim = '';
      for (let i = 0; i < e.results.length; i++) (e.results[i].isFinal ? (finalText += e.results[i][0].transcript + ' ') : (interim += e.results[i][0].transcript));
      setStatus((finalText + interim).trim() || t(fu ? 'listenAnswer' : 'listening'));
    };
    rec.onerror = (e) => { if (!fu && (e.error === 'not-allowed' || e.error === 'service-not-allowed')) { showTypeBox(t('micDenied')); } };
    rec.onend = () => {
      setMic(false); state.rec = null; setStatus('');
      const text = (finalText || interim).trim();
      if (fu) { followUpHeard(fu, text, { provider: 'browser' }); return; }
      if (text) handleTranscript(text, 'voice', { provider: 'browser' }); else if ($('#typebox').hidden) noSpeech(null);
    };
    state.rec = { stop() { try { rec.stop(); } catch (e) { /* already stopped */ } } };
    try { rec.start(); } catch (e) { if (!fu) showTypeBox(t('noMic')); return false; }
    setMic(true); setStatus(t(fu ? 'listenAnswer' : 'listening')); return true;
  }

  function bindMic() {
    const mic = $('#mic');
    mic.addEventListener('pointerdown', async (e) => {
      if (e.button > 0) return;
      if (state.recording) { press = null; state.rec && state.rec.stop(); return; }
      const ok = await startRecording();
      press = ok ? { at: performance.now() } : null;
    });
    mic.addEventListener('pointerup', () => { // holding for more than a moment works like "hold to talk"
      if (press && state.recording && performance.now() - press.at > 900) state.rec && state.rec.stop();
      press = null;
    });
    mic.addEventListener('keydown', async (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault();
      if (state.recording) state.rec && state.rec.stop(); else await startRecording();
    });
    mic.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ---------- settings, test cases, log ----------
  function openSettings() {
    if (state.recording && state.rec) state.rec.stop();
    stopSpeaking(); $('#elder').hidden = true; $('#settings').hidden = false; renderChips(); renderLog(); renderFamily(); renderAlertHistory();
    refreshConfig().then(() => { renderChips(); renderFamily(); }); window.scrollTo(0, 0);
    const title = $('#settings-title'); title.tabIndex = -1; title.focus({ preventScroll: true });
  }
  function closeSettings() { stopPairing(''); $('#settings').hidden = true; $('#elder').hidden = false; window.scrollTo(0, 0); $('#open-settings').focus({ preventScroll: true }); }
  function selectTab(name) {
    ['family', 'test', 'log'].forEach((n) => {
      const on = n === name;
      $('#tab-' + n).setAttribute('aria-selected', String(on)); $('#tab-' + n).tabIndex = on ? 0 : -1; $('#panel-' + n).hidden = !on;
    });
  }
  function renderChips() {
    const f = state.config.features, ul = $('#chips'); ul.textContent = '';
    const b = state.config.budget || {};
    const chip = (on, text) => ul.append(h('li', { class: 'chip ' + (on ? 'on' : 'off'), text: t(on ? 'chipOn' : 'chipOff') + ': ' + text }));
    chip(f.stt, t('chipSpeech') + (f.stt ? ' (' + f.sttProviders.join(', ') + ')' : ''));
    chip(f.llm, t('chipAi') + (f.llm && (f.llmProviders || []).length ? ' (' + f.llmProviders.map((p) => p.split(':')[0]).filter((x, i, a) => a.indexOf(x) === i).join(' → ') + ')' : '') +
      (f.llm && b.spentUsd ? ' $' + b.spentUsd.toFixed(4) : ''));
    chip(alertsOn(), t('chipAlerts') + (state.family.length ? ' (' + state.family.map((x) => x.name).join(', ') + ')' : ''));
    chip(Boolean(SR), t('chipBrowserSr'));
    $('#version').textContent = state.config.version ? 'Pehle Poocho v' + state.config.version : 'Pehle Poocho';
  }
  async function loadCases() {
    const r = await api('/testcases.json'); const ul = $('#cases'); ul.textContent = '';
    if (!r.ok || !Array.isArray(r.body)) { ul.append(h('li', { class: 'empty', text: t('casesFailed') })); return; }
    r.body.forEach((c) => ul.append(h('li', {}, h('button', { type: 'button', class: 'case', onclick: () => { closeSettings(); handleTranscript(c.text, 'test'); } },
      [h('b', { text: c.id + ' (' + c.label + ')' }), h('span', { text: c.text })]))));
  }
  function renderLog() {
    const ol = $('#log'); ol.textContent = '';
    if (!state.log.length) { ol.append(h('li', { class: 'empty', text: t('logEmpty') })); return; }
    state.log.forEach((e) => {
      const k = e.final || e.rulesRisk || 'RETRY';
      const bits = [e.source + (e.provider ? ' via ' + e.provider : ''), e.sttMs != null ? 'speech ' + e.sttMs + ' ms' : null, e.rulesMs != null ? 'rules ' + e.rulesMs + ' ms' : null,
        e.llm ? (e.llm.used ? 'AI ' + (e.llm.provider ? e.llm.provider.split(/[:/]/).pop() + ' ' : '') + e.llm.ms + ' ms' + (e.llm.ok ? '' : ' (' + e.llm.reason + ')') : 'AI skipped (' + e.llm.reason + ')') : null,
        e.alert ? 'family alert: ' + e.alert : null].filter(Boolean).join(' · ');
      ol.append(h('li', {}, [
        h('div', {}, [h('span', { class: 'pill ' + (RISK_CLASS[k] || 'retry'), text: k }), ' ', h('span', { class: 'meta', text: e.time.toLocaleTimeString() })]),
        h('div', { text: e.transcript || '(no words heard)' }),
        h('div', { class: 'meta', text: 'Flags: ' + (e.flags.length ? e.flags.join(', ') : 'none') }),
        h('div', { class: 'meta', text: bits }),
      ]));
    });
  }
  function bindSettings() {
    $('#open-settings').addEventListener('click', openSettings);
    $('#close-settings').addEventListener('click', closeSettings);
    ['family', 'test', 'log'].forEach((n) => $('#tab-' + n).addEventListener('click', () => selectTab(n)));
    $('.tabs').addEventListener('keydown', (e) => {
      const order = ['family', 'test', 'log']; const cur = order.findIndex((n) => $('#tab-' + n).getAttribute('aria-selected') === 'true');
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const nx = order[(cur + (e.key === 'ArrowRight' ? 1 : 2)) % 3]; selectTab(nx); $('#tab-' + nx).focus(); }
    });
    $('#test-alert').addEventListener('click', async () => {
      const out = $('#alert-result'); out.textContent = t('sending');
      if (!alertsOn()) { out.textContent = t('testAlertsOff'); return; }
      const r = await postJson('/api/alert', { risk: 'UNSURE', scamType: 'other', summary: 'This is a test alert from Pehle Poocho.', elderName: person('elderName'), family: famPayload(guardians()) }, 10000);
      out.textContent = t(r.ok && r.body && r.body.sent ? 'testSent' : r.body && r.body.reason === 'duplicate' ? 'testDuplicate' : 'testFailed');
    });
    $('#show-consent').addEventListener('click', () => showConsent());
    $('#pair-start').addEventListener('click', startPairing);
    $('#pair-cancel').addEventListener('click', () => stopPairing(''));
    $('#pair-share').addEventListener('click', () => {
      if (!state.pair || !navigator.share) return;
      navigator.share({ text: t('shareText', { elder: person('elderName') || t('familyDefault') }), url: state.pair.link }).catch(() => {});
    });
    // text size and sound
    const applyPrefs = () => {
      document.documentElement.style.setProperty('--text-scale', String(state.prefs.textScale));
      $$('#size-seg .seg-btn').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.scale) === Number(state.prefs.textScale))));
      $('#sound-pref').checked = Boolean(state.prefs.sound);
      $('#codeword-pref').checked = Boolean(state.prefs.codeWord);
    };
    $$('#size-seg .seg-btn').forEach((b) => b.addEventListener('click', () => { state.prefs.textScale = Number(b.dataset.scale); store.set('prefs', state.prefs); applyPrefs(); }));
    $('#sound-pref').addEventListener('change', (e) => { state.prefs.sound = e.target.checked; store.set('prefs', state.prefs); });
    $('#codeword-pref').addEventListener('change', (e) => { state.prefs.codeWord = e.target.checked; store.set('prefs', state.prefs); });
    applyPrefs();
    // install to home screen
    let deferred = null;
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; $('#install-box').hidden = false; });
    $('#install').addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); try { await deferred.userChoice; } catch (e) { /* ignore */ } deferred = null; $('#install-box').hidden = true; });
    window.addEventListener('appinstalled', () => { $('#install-box').hidden = true; });
    if (/iphone|ipad|ipod/i.test(navigator.userAgent) && !window.navigator.standalone) $('#ios-help').hidden = false;
    $('#log-clear').addEventListener('click', () => { state.log = []; renderLog(); });
    $('#log-export').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state.log, null, 2)], { type: 'application/json' });
      const a = h('a', { href: URL.createObjectURL(blob), download: 'pehle-poocho-log.json' }); document.body.append(a); a.click(); a.remove();
    });
  }

  // ---------- consent ----------
  function showConsent() { $('#consent').hidden = false; $('#app').inert = true; $('#consent-ok').focus(); }
  function bindConsent() {
    $('#consent-ok').addEventListener('click', () => {
      $('#consent').hidden = true; $('#app').inert = false; store.set('consent', 1); $('#mic').focus();
      if (state.pendingShare) { const s = state.pendingShare; state.pendingShare = ''; handleTranscript(s, 'share'); }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!$('#consent').hidden) { if (store.get('consent', 0)) { $('#consent').hidden = true; $('#app').inert = false; } }
      else if (!$('#settings').hidden) closeSettings();
    });
  }

  async function refreshConfig() {
    const r = await api('/api/config', null, 5000);
    if (r.ok && r.body) state.config = r.body;
    resumePairing(); // a family member may have pressed Start while this phone was away
    return state.config;
  }

  // ---------- a message or link: pasted here, or shared from WhatsApp / Messages (Android share menu) ----------
  function setTypeMode(mode) {
    state.typeMode = mode;
    $('#typed-label').textContent = t(mode === 'message' ? 'msgLabel' : 'typeLabel');
    $('#typed-hint').hidden = mode !== 'message';
  }
  function openMessageBox() {
    stopSpeaking(); clearStage(); setTypeMode('message');
    $('#typebox').hidden = false; updateGuide(); $('#typed').focus();
  }
  // The service worker answers a share from the saved copy of the app, so the message never reaches the server's logs.
  // The text is read once and wiped from the address bar straight away.
  function takeShared() {
    const q = new URLSearchParams(location.search);
    const parts = ['title', 'text', 'url'].map((k) => (q.get(k) || '').trim()).filter(Boolean);
    if (q.has('title') || q.has('text') || q.has('url')) history.replaceState(null, '', location.pathname + location.hash);
    return parts.filter((p, i) => !parts.some((o, j) => j !== i && o.includes(p) && (o !== p || j < i))).join('\n').slice(0, 2000);
  }

  // ---------- start ----------
  async function init() {
    const shared = takeShared();
    const famLink = takeFamilyView();
    $$('.seg-btn[data-lang]').forEach((b) => b.addEventListener('click', () => { stopSpeaking(); state.lang = b.dataset.lang; store.set('lang', state.lang); applyLang(); loadClips(); }));
    $('#typebox').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#typed').value; if (v.trim()) { $('#typed').value = ''; handleTranscript(v, state.typeMode === 'message' ? 'message' : 'typed'); } });
    $('#msg-open').addEventListener('click', openMessageBox);
    bindMic(); bindSettings(); bindConsent();
    // release the microphone if the page is hidden mid-recording, and show a notice when offline
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && state.recording && state.rec) state.rec.stop();
      if (!document.hidden) resumePairing();
    });
    if (famLink) { openSettings(); selectTab('family'); }
    // the app may already be open in this tab: then the link only changes the '#' part and the page does not reload
    window.addEventListener('hashchange', () => { if (takeFamilyView()) { openSettings(); selectTab('family'); renderFamily(); } });
    const net = () => { $('#offline').hidden = navigator.onLine; if (navigator.onLine) refreshConfig(); };
    window.addEventListener('online', net); window.addEventListener('offline', net); $('#offline').hidden = navigator.onLine;
    applyLang(); renderLog();
    await refreshConfig();
    loadClips();
    if (!store.get('consent', 0)) { state.pendingShare = shared; showConsent(); }
    else if (shared) handleTranscript(shared, 'share');
    // links from the landing page: #try opens the typing box with an example; #family opens the family settings
    if (location.hash === '#try') { $('#typebox').hidden = false; $('#typed').value = t('example'); updateGuide(); }
    else if (location.hash === '#family') { openSettings(); selectTab('family'); }
    loadCases();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    if (window.speechSynthesis) speechSynthesis.getVoices();
  }
  init();
})();
