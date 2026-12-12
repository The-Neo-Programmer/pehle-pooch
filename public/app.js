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
    lang: ['bn', 'en'].includes(store.get('lang', 'bn')) ? store.get('lang', 'bn') : 'bn',
    config: { features: {}, people: {}, budget: {}, audio: [] },
    settings: Object.assign({ elderName: '', elderPhone: '', familyName: '', familyPhone: '' }, store.get('settings', {})),
    prefs: Object.assign({ textScale: 1, sound: true }, store.get('prefs', {})),
    recording: false, busy: false, retries: 0, alertedRetry: false,
    log: [], last: null, current: null, session: 0,
  };
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const RISK_CLASS = { HIGH: 'high', UNSURE: 'unsure', ASK: 'ask', RETRY: 'retry', NONE_OF_THESE: 'retry' };

  function person(key) { return (state.settings[key] || state.config.people[key] || '').trim(); }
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
  const reply = (key, lang) => T.fill(T[key][lang], { family: familyWord(lang) });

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
    $('#typed-label').textContent = t('typeLabel');
    $('#typed-send').textContent = t('typeSend');
    $('#consent-title').textContent = t('consentTitle');
    $('#consent-body').textContent = I.bn.consentBody;
    $('#consent-en').textContent = I.en.consentBody;
    $('#consent-ok').textContent = I.bn.consentOk + ' / ' + I.en.consentOk;
    if (state.current) renderVerdict(state.current.key, state.current.opts);
  }
  function updateGuide() {
    const idle = !state.recording && !state.busy && $('#status').hidden && $('#heard').hidden && $('#verdict').hidden && $('#typebox').hidden;
    $('#guide').hidden = !idle;
  }
  function setStatus(text) { const s = $('#status'); s.hidden = !text; s.textContent = text || ''; $('#stage').setAttribute('aria-busy', String(state.busy)); updateGuide(); }
  function setHeard(text) {
    const q = $('#heard'); q.hidden = !text; q.textContent = '';
    if (text) q.append(h('span', { class: 'heard-label', text: t('heard') }), document.createTextNode(text));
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
    v.className = 'verdict ' + (RISK_CLASS[key] || 'retry') + (fresh ? '' : ' settled');
    v.textContent = '';
    const iconId = key === 'HIGH' ? 'i-stop' : 'i-care';
    const headKey = { HIGH: 'headHIGH', UNSURE: 'headUNSURE', ASK: 'headASK', RETRY: 'headRETRY', NONE_OF_THESE: 'headRETRY' }[key];
    v.append(h('div', { class: 'verdict-head' }, [icon(iconId, 'verdict-ico'), h('h2', { text: t(headKey) })]));
    v.append(h('p', { class: 'reply', text: reply(key, state.lang), lang: state.lang }));
    if (state.lang === 'bn') v.append(h('p', { class: 'caption', lang: 'en', text: reply(key, 'en') }));
    if (opts.checking) v.append(h('p', { class: 'checking', text: t('checking') }));
    const actions = h('div', { class: 'actions' });
    if (key === 'ASK') {
      [['ansMoney', 'money'], ['ansOtp', 'otp'], ['ansApp', 'app']].forEach(([k, ans]) =>
        actions.append(h('button', { type: 'button', class: 'btn', text: t(k), onclick: () => answerAsk(ans) })));
      actions.append(h('button', { type: 'button', class: 'btn', text: t('ansNone'), onclick: () => { renderVerdict('NONE_OF_THESE'); speak('NONE_OF_THESE'); } }));
    }
    if (key === 'HIGH' || key === 'UNSURE') {
      const fam = person('familyPhone');
      if (fam) actions.append(h('a', { class: 'btn btn-primary', href: 'tel:' + fam.replace(/[^+\d]/g, '') }, [icon('i-phone'), t('callFamily', { family: familyWord(state.lang) })]));
      actions.append(h('a', { class: 'btn', href: 'tel:1930' }, [icon('i-phone'), t('call1930')]));
      actions.append(h('p', { class: 'note', text: t('note1930') }));
    }
    if (opts.alert) actions.append(h('p', { class: 'note', text: opts.alert }));
    actions.append(h('button', { type: 'button', class: 'btn', onclick: () => speak(key, true) }, [icon('i-speaker'), t('hearAgain')]));
    actions.append(h('button', { type: 'button', class: 'btn', onclick: () => { clearStage(); startRecording(); } }, [icon('i-mic'), t('sayAgain')]));
    v.append(actions);
    v.hidden = false;
    updateGuide();
    $('#elder').classList.add('has-verdict'); // the mic hides while a verdict is up; "Say again" brings it back
    v.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function patchVerdictNote(text) {
    if (!state.current) return;
    state.current.opts.alert = text;
    state.current.opts.checking = false;
    renderVerdict(state.current.key, state.current.opts);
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
  let currentAudio = null;
  function speak(key, force) {
    try { if (currentAudio) currentAudio.pause(); if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    // Recorded voice files (public/audio/HIGH-bn.mp3 or .wav) win when present. The "unsure" line names the
    // family contact, so a recording is used for it only when no name is set.
    const files = state.config.audio || [];
    const recorded = ['.mp3', '.wav'].map((e) => key + '-' + state.lang + e).find((f) => files.includes(f));
    if (recorded && !(key === 'UNSURE' && person('familyName'))) {
      currentAudio = new Audio('/audio/' + recorded);
      currentAudio.play().catch(() => {});
      return;
    }
    if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
      const want = state.lang === 'bn' ? 'bn' : 'en';
      const voice = speechSynthesis.getVoices().find((v) => v.lang && v.lang.toLowerCase().startsWith(want));
      if (voice || state.lang === 'en') {
        const u = new SpeechSynthesisUtterance(reply(key, state.lang));
        u.lang = voice ? voice.lang : 'en-IN'; if (voice) u.voice = voice; u.rate = 0.85;
        speechSynthesis.speak(u);
        return;
      }
    }
    // No Bengali voice on this device: the large captions carry the message; also buzz the phone.
    try { if (navigator.vibrate && !force) navigator.vibrate(key === 'HIGH' ? [250, 120, 250, 120, 250] : [200]); } catch (e) { /* ignore */ }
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

  async function sendAlert(entry, risk, scamType, summary) {
    if (!state.config.features.alerts) { entry.alert = 'off'; return { sent: false, reason: 'off' }; }
    const r = await postJson('/api/alert', { risk, scamType, summary, elderName: person('elderName'), elderPhone: person('elderPhone') }, 10000);
    const sent = Boolean(r.ok && r.body && r.body.sent);
    entry.alert = sent ? 'sent' : (r.body && r.body.reason) || 'failed';
    return { sent, reason: entry.alert };
  }

  // ---------- the check ----------
  const wordCount = (s) => s.trim().split(/\s+/).filter(Boolean).length;

  async function handleTranscript(text, source, extra) {
    const mySession = ++state.session;
    text = text.trim().slice(0, 1000);
    const entry = Object.assign({ time: new Date(), source, transcript: text, lang: state.lang, flags: [], alert: null }, extra || {});
    state.log.unshift(entry); renderLog();
    // Very short speech is usually noise, but a single alarming word such as "OTP" is still worth acting on.
    if (wordCount(text) < 3 && source !== 'test' && !(extra && extra.answer) && R.analyze(text).flags.length === 0) { noSpeech(entry); return; }
    state.retries = 0; state.alertedRetry = false;
    clearStage(); setHeard(text);
    const t0 = performance.now();
    const answer = (extra && extra.answer) || null; // the elder's answer to the one question; never added to the transcript
    const rules = R.analyze(text, answer);
    entry.rulesMs = Math.round(performance.now() - t0); entry.rulesRisk = rules.risk; entry.flags = rules.flags; entry.final = rules.risk;
    state.last = { text, rules };
    renderVerdict(rules.risk, { checking: rules.risk !== 'HIGH' && state.config.features.llm,
      alert: rules.risk === 'HIGH' && state.config.features.alerts ? t('alertSending') : '' });
    speak(rules.risk);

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
    entry.final = risk;
    let note = '';
    // Alert the family on HIGH, or on UNSURE when there is more than a single weak sign (a lone money word, say).
    if (risk === 'HIGH' || (risk === 'UNSURE' && (rules.score >= 2 || entry.llmRisk === 'UNSURE' || entry.llmRisk === 'HIGH'))) {
      const a = await sendAlert(entry, risk, scamType, summary);
      if (mySession !== state.session) return;
      note = a.sent ? t('alertSent') : a.reason === 'off' ? '' : t('alertFailed');
    }
    if (risk !== rules.risk) speak(risk);
    renderVerdict(risk, { alert: note });
    renderLog();
  }

  function answerAsk(answer) { if (state.last) handleTranscript(state.last.text, 'answer', { answer }); }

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
    const tb = $('#typebox'); tb.hidden = false;
    if (msg) setStatus(msg);
  }

  // ---------- microphone ----------
  let press = null;
  function pickMime() {
    const list = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    return window.MediaRecorder ? list.find((m) => MediaRecorder.isTypeSupported(m)) || '' : '';
  }

  async function startRecording() {
    if (state.busy || state.recording) return false;
    clearStage();
    const canRecord = navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder;
    if (state.config.features.stt && canRecord) return recordForServer();
    if (SR) return recordInBrowser();
    showTypeBox(t('noMic')); return false;
  }

  async function recordForServer() {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { showTypeBox(t(e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') ? 'micNotFound' : 'micDenied')); return false; }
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
        if (spoke && now - lastVoice > 2300) return rec.stop();       // finished talking
        if (!spoke && now - started > 9000) return rec.stop();          // never started
        if (now - started > 29000) return rec.stop();                  // service limit is 30 s
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    } catch (e) { /* no meter: the user stops it by pressing again, and the 29 s cap below still applies */ setTimeout(() => rec.stop(), 29000); }
    mr.onstop = async () => {
      cancelAnimationFrame(raf); stream.getTracks().forEach((tr) => tr.stop()); if (ctx) ctx.close().catch(() => {});
      setMic(false); state.rec = null;
      const blob = new Blob(chunks, { type: mr.mimeType || mime || 'audio/webm' });
      if (!spoke && blob.size < 6000) { noSpeech(null); return; }
      state.busy = true; $('#mic').disabled = true; $('#mic-label').textContent = t('working'); setStatus(t('working'));
      const t0 = performance.now();
      const r = await api('/api/transcribe?lang=' + state.lang, { method: 'POST', headers: { 'Content-Type': blob.type || 'audio/webm' }, body: blob }, 25000);
      state.busy = false; $('#mic').disabled = false; $('#mic-label').textContent = t('micIdle'); setStatus('');
      if (r.ok && r.body && r.body.transcript) handleTranscript(r.body.transcript, 'voice', { provider: r.body.provider, sttMs: Math.round(performance.now() - t0) });
      else { state.retries += 1; renderVerdict('RETRY', {}); setStatus(t('sttFailed')); showTypeBox(null); if (state.retries >= 2) noSpeechAlertOnly(); }
    };
    mr.start(); setMic(true); setStatus(t('listening'));
    return true;
  }
  async function noSpeechAlertOnly() {
    if (state.alertedRetry) return; state.alertedRetry = true;
    const e = { time: new Date(), source: 'system', transcript: '', flags: [] };
    await sendAlert(e, 'UNSURE', 'other', 'The app could not hear what was said after two tries. Please call to check.');
  }

  function recordInBrowser() {
    const rec = new SR(); rec.lang = state.lang === 'bn' ? 'bn-IN' : 'en-IN'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    let finalText = '', interim = '';
    rec.onresult = (e) => {
      finalText = ''; interim = '';
      for (let i = 0; i < e.results.length; i++) (e.results[i].isFinal ? (finalText += e.results[i][0].transcript + ' ') : (interim += e.results[i][0].transcript));
      setStatus((finalText + interim).trim() || t('listening'));
    };
    rec.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { showTypeBox(t('micDenied')); } };
    rec.onend = () => {
      setMic(false); state.rec = null; setStatus('');
      const text = (finalText || interim).trim();
      if (text) handleTranscript(text, 'voice', { provider: 'browser' }); else if ($('#typebox').hidden) noSpeech(null);
    };
    state.rec = { stop() { try { rec.stop(); } catch (e) { /* already stopped */ } } };
    try { rec.start(); } catch (e) { showTypeBox(t('noMic')); return false; }
    setMic(true); setStatus(t('listening')); return true;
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
    $('#elder').hidden = true; $('#settings').hidden = false; renderChips(); refreshConfig().then(renderChips); window.scrollTo(0, 0);
    const title = $('#settings-title'); title.tabIndex = -1; title.focus({ preventScroll: true });
  }
  function closeSettings() { $('#settings').hidden = true; $('#elder').hidden = false; window.scrollTo(0, 0); $('#open-settings').focus({ preventScroll: true }); }
  function selectTab(name) {
    ['family', 'test', 'log'].forEach((n) => {
      const on = n === name;
      $('#tab-' + n).setAttribute('aria-selected', String(on)); $('#tab-' + n).tabIndex = on ? 0 : -1; $('#panel-' + n).hidden = !on;
    });
  }
  function renderChips() {
    const f = state.config.features, ul = $('#chips'); ul.textContent = '';
    const b = state.config.budget || {};
    const chip = (on, text) => ul.append(h('li', { class: 'chip ' + (on ? 'on' : 'off'), text }));
    chip(f.stt, f.stt ? 'Speech: ' + f.sttProviders.join(', ') : 'Speech on the server (browser speech is used instead)');
    chip(f.llm, 'AI check' + (f.llm ? ' (spent $' + (b.spentUsd || 0).toFixed(4) + ' of $' + (b.budgetUsd || 0).toFixed(2) + ')' : ''));
    chip(f.alerts, 'Family alerts by Telegram');
    chip(Boolean(SR), 'Browser speech recognition');
    $('#version').textContent = 'Pehle Pooch v' + (state.config.version || '1.2');
  }
  async function loadCases() {
    const r = await api('/testcases.json'); const ul = $('#cases'); ul.textContent = '';
    if (!r.ok || !Array.isArray(r.body)) { ul.append(h('li', { class: 'empty', text: 'Test sentences could not be loaded.' })); return; }
    r.body.forEach((c) => ul.append(h('li', {}, h('button', { type: 'button', class: 'case', onclick: () => { closeSettings(); handleTranscript(c.text, 'test'); } },
      [h('b', { text: c.id + ' (' + c.label + ')' }), h('span', { text: c.text })]))));
  }
  function renderLog() {
    const ol = $('#log'); ol.textContent = '';
    if (!state.log.length) { ol.append(h('li', { class: 'empty', text: 'Nothing yet. Try a sentence from the "Try it" tab.' })); return; }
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
    ['elderName', 'elderPhone', 'familyName', 'familyPhone'].forEach((k) => {
      const el = $('#f-' + k); el.value = state.settings[k] || '';
      el.addEventListener('input', () => { state.settings[k] = el.value.trim(); store.set('settings', state.settings); });
    });
    $('#test-alert').addEventListener('click', async () => {
      const out = $('#alert-result'); out.textContent = 'Sending…';
      if (!state.config.features.alerts) { out.textContent = 'Family alerts are not set up on the server yet. Add the Telegram settings and restart.'; return; }
      const r = await postJson('/api/alert', { risk: 'UNSURE', scamType: 'other', summary: 'This is a test alert from Pehle Pooch.', elderName: person('elderName'), elderPhone: person('elderPhone') }, 10000);
      out.textContent = r.ok && r.body && r.body.sent ? 'Sent. Check the family chat.' : r.body && r.body.reason === 'duplicate' ? 'Already sent a moment ago.' : 'Could not send. Check the Telegram token and chat id.';
    });
    $('#show-consent').addEventListener('click', () => showConsent());
    // text size and sound
    const applyPrefs = () => {
      document.documentElement.style.setProperty('--text-scale', String(state.prefs.textScale));
      $$('#size-seg .seg-btn').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.scale) === Number(state.prefs.textScale))));
      $('#sound-pref').checked = Boolean(state.prefs.sound);
    };
    $$('#size-seg .seg-btn').forEach((b) => b.addEventListener('click', () => { state.prefs.textScale = Number(b.dataset.scale); store.set('prefs', state.prefs); applyPrefs(); }));
    $('#sound-pref').addEventListener('change', (e) => { state.prefs.sound = e.target.checked; store.set('prefs', state.prefs); });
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
      const a = h('a', { href: URL.createObjectURL(blob), download: 'pehle-pooch-log.json' }); document.body.append(a); a.click(); a.remove();
    });
  }

  // ---------- consent ----------
  function showConsent() { $('#consent').hidden = false; $('#consent-ok').focus(); }
  function bindConsent() {
    $('#consent-ok').addEventListener('click', () => { $('#consent').hidden = true; store.set('consent', 1); $('#mic').focus(); });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!$('#consent').hidden) { if (store.get('consent', 0)) $('#consent').hidden = true; }
      else if (!$('#settings').hidden) closeSettings();
    });
  }

  async function refreshConfig() {
    const r = await api('/api/config', null, 5000);
    if (r.ok && r.body) state.config = r.body;
    return state.config;
  }

  // ---------- start ----------
  async function init() {
    $$('.seg-btn[data-lang]').forEach((b) => b.addEventListener('click', () => { state.lang = b.dataset.lang; store.set('lang', state.lang); applyLang(); }));
    $('#typebox').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#typed').value; if (v.trim()) { $('#typed').value = ''; handleTranscript(v, 'typed'); } });
    bindMic(); bindSettings(); bindConsent();
    // release the microphone if the page is hidden mid-recording, and show a notice when offline
    document.addEventListener('visibilitychange', () => { if (document.hidden && state.recording && state.rec) state.rec.stop(); });
    const net = () => { $('#offline').hidden = navigator.onLine; if (navigator.onLine) refreshConfig(); };
    window.addEventListener('online', net); window.addEventListener('offline', net); $('#offline').hidden = navigator.onLine;
    applyLang(); renderLog();
    await refreshConfig();
    if (!store.get('consent', 0)) showConsent();
    loadCases();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    if (window.speechSynthesis) speechSynthesis.getVoices();
  }
  init();
})();
