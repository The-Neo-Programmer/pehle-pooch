// Pehle Pooch - Abhyas: a practice scam call (v3.7). Reached only from the landing page, never from the app.
// A made-up caller (recorded voice) says three lines; the elder answers out loud or taps an answer; a fixed, offline
// scorer (practice.js) decides, and a coach line is spoken. Nothing is stored, nothing goes to the family,
// and the recording is sent only to the same speech-to-text service the app uses, then dropped.
(function () {
  'use strict';
  const T = window.PP_TEMPLATES, P = window.PP_PRACTICE;
  const $ = (s) => document.querySelector(s), $$ = (s) => Array.from(document.querySelectorAll(s));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('pp.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('pp.' + k, JSON.stringify(v)); } catch (e) { /* storage blocked: fine */ } },
  };
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const SR_LANG = { bn: 'bn-IN', hi: 'hi-IN', en: 'en-IN' };
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // page words (the spoken lines live in templates.js, recorded once into /audio)
  const I = {
    bn: {
      banner: 'অভ্যাস। এটা আসল কল নয়।', title: 'একটা অভ্যাসের কল করে দেখুন', intro: 'একজন নকল কলার তিনবার কিছু চাইবে। আসল কলে যেমন বলতেন, তেমনই উত্তর দিন।',
      police: '“পুলিশ” ফোন করছে', policeSub: 'গ্রেফতারের ভয় দেখায়, টাকা চায়', bank: '“ব্যাংক” ফোন করছে', bankSub: 'অ্যাকাউন্ট বন্ধের কথা বলে, কোড চায়',
      privacy: 'কিছু রাখা হয় না, পরিবারকেও কিছু পাঠানো হয় না।', callerPolice: 'নকল “ইন্সপেক্টর শর্মা”', callerBank: 'নকল “ব্যাংক”',
      ringing: 'ফোন বাজছে…', speaking: 'কথা বলছে…', yourTurn: 'এবার আপনার উত্তর', listening: 'শুনছি… বলা শেষ হলে চুপ করুন', working: 'বুঝে নিচ্ছি…',
      speak: 'বলে উত্তর দিন', orTap: 'অথবা একটা বেছে নিন:',
      stop: 'অভ্যাস বন্ধ করুন', again: 'আবার চেষ্টা করুন', other: 'অন্য কলটা অভ্যাস করুন', home: 'মূল পাতায় ফিরুন', you: 'আপনি বললেন:',
      score: '3-এর মধ্যে {n} ধাপ ঠিক', remember: 'মনে রাখার কথা:', slow: 'ধীরে শুনুন', turn: 'ধাপ {n} / 3', answerCall: '{n} ফোন করছে · ফোন ধরুন', micFail: 'মাইক চালু হল না। নিচের একটা উত্তর বেছে নিন।', sttFail: 'শুনতে পেলাম না। আবার বলুন, বা একটা বেছে নিন।',
    },
    hi: {
      banner: 'अभ्यास। यह असली कॉल नहीं है।', title: 'एक अभ्यास कॉल करके देखिए', intro: 'एक नकली कॉलर तीन बार कुछ माँगेगा। जैसे असली कॉल पर जवाब देते, वैसे ही दीजिए।',
      police: '“पुलिस” का फ़ोन', policeSub: 'गिरफ़्तारी का डर, पैसे की माँग', bank: '“बैंक” का फ़ोन', bankSub: 'खाता बंद होने की बात, कोड की माँग',
      privacy: 'कुछ भी सेव नहीं होता, परिवार को भी कुछ नहीं भेजा जाता।', callerPolice: 'नकली “इंस्पेक्टर शर्मा”', callerBank: 'नकली “बैंक”',
      ringing: 'फ़ोन बज रहा है…', speaking: 'बोल रहा है…', yourTurn: 'अब आपका जवाब', listening: 'सुन रहे हैं… बोलकर रुक जाइए', working: 'समझ रहे हैं…',
      speak: 'बोलकर जवाब दीजिए', orTap: 'या एक चुनिए:',
      stop: 'अभ्यास बंद कीजिए', again: 'फिर से कोशिश कीजिए', other: 'दूसरी कॉल का अभ्यास कीजिए', home: 'मुख्य पेज पर जाइए', you: 'आपने कहा:',
      score: '3 में से {n} क़दम सही', remember: 'याद रखने की बात:', slow: 'धीरे सुनिए', turn: 'क़दम {n} / 3', answerCall: '{n} का फ़ोन आ रहा है · फ़ोन उठाइए', micFail: 'माइक चालू नहीं हुआ। नीचे से एक जवाब चुनिए।', sttFail: 'सुनाई नहीं दिया। फिर से बोलिए, या एक चुनिए।',
    },
    en: {
      banner: 'Practice. This is not a real call.', title: 'Try a practice call', intro: 'A pretend caller will ask for something three times. Answer the way you would on a real call.',
      police: 'A “police officer” calls', policeSub: 'Threatens arrest, asks for money', bank: 'Your “bank” calls', bankSub: 'Says your account will close, asks for a code',
      privacy: 'Nothing is saved, and nothing is sent to your family.', callerPolice: 'Pretend “Inspector Sharma”', callerBank: 'Pretend “bank”',
      ringing: 'Ringing…', speaking: 'Speaking…', yourTurn: 'Your answer', listening: 'Listening… stop talking when you are done', working: 'Understanding…',
      speak: 'Answer by speaking', orTap: 'Or pick one:',
      stop: 'Stop practice', again: 'Try again', other: 'Practise the other call', home: 'Back to the main page', you: 'You said:',
      score: '{n} of 3 steps right', remember: 'Remember:', slow: 'Hear it slowly', turn: 'Step {n} of 3', answerCall: '{n} is calling · Answer', micFail: 'The microphone did not start. Pick an answer below.', sttFail: 'I did not hear that. Say it again, or pick one.',
    },
  };

  const state = {
    lang: ['bn', 'hi', 'en'].includes(store.get('lang', 'bn')) ? store.get('lang', 'bn') : 'bn',
    stt: false, run: 0, scenario: null, turn: 0, passed: 0, recording: null, introDone: false,
  };
  const t = (k, n) => I[state.lang][k].replace('{n}', n == null ? '' : n);
  const line = (key) => (T[key] || T.BACK[key])[state.lang];

  function applyLang() {
    document.documentElement.lang = state.lang;
    $$('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); el.lang = state.lang; });
    $$('.seg-btn[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === state.lang)));
    $('#answer-mic-label').textContent = t('speak');
    setTaps();
  }

  // ---------- sound: ring tone, recorded lines (device voice as a fallback) ----------
  let audioCtx = null, current = null, token = 0, ringing = [];
  function ctx() {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    audioCtx = audioCtx || new AC(); if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }
  function ring(times) { // a soft two-tone phone ring, about 1.6 s per ring
    return new Promise((resolve) => {
      const c = ctx(); if (!c) return resolve();
      const t0 = c.currentTime + 0.05;
      for (let r = 0; r < times; r++) for (let b = 0; b < 2; b++) {
        const start = t0 + r * 1.6 + b * 0.5;
        [440, 480].forEach((f) => {
          const o = c.createOscillator(), g = c.createGain();
          o.frequency.value = f; g.gain.setValueAtTime(0.0001, start); g.gain.exponentialRampToValueAtTime(0.05, start + 0.03);
          g.gain.setValueAtTime(0.05, start + 0.36); g.gain.exponentialRampToValueAtTime(0.0001, start + 0.4);
          o.connect(g).connect(c.destination); o.start(start); o.stop(start + 0.42); ringing.push(o);
        });
      }
      setTimeout(() => { ringing = []; resolve(); }, times * 1600);
    });
  }
  function stopSound() {
    token++;
    ringing.forEach((o) => { try { o.stop(); } catch (e) { /* already stopped */ } }); ringing = [];
    try { if (current) { current.pause(); current = null; } if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) { /* ignore */ }
  }
  function playClip(src, my, rate) {
    return new Promise((resolve) => {
      const a = new Audio(src); current = a;
      if (rate) { a.playbackRate = rate; a.preservesPitch = true; }
      let done = false; const finish = (ok) => { if (done) return; done = true; clearTimeout(cap); resolve(ok); };
      const cap = setTimeout(() => finish(true), 25000);
      a.addEventListener('ended', () => finish(true));
      a.addEventListener('error', () => finish(false));
      a.play().catch(() => finish(false));
      if (my !== token) finish(true);
    });
  }
  function sayWithDevice(text, rate) {
    return new Promise((resolve) => {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return resolve(false);
      const voice = speechSynthesis.getVoices().find((v) => v.lang && v.lang.toLowerCase().startsWith(state.lang));
      if (!voice && state.lang !== 'en') return resolve(false);
      const u = new SpeechSynthesisUtterance(text); u.lang = voice ? voice.lang : 'en-IN'; if (voice) u.voice = voice; u.rate = rate || 0.85;
      const cap = setTimeout(() => resolve(true), 25000);
      u.onend = () => { clearTimeout(cap); resolve(true); }; u.onerror = () => { clearTimeout(cap); resolve(false); };
      speechSynthesis.speak(u);
    });
  }
  // Say the lines in order; resolves false if something newer (a tap, "stop") took over.
  async function say(keys, rate) {
    stopSound(); const my = token;
    for (const key of keys) {
      if (my !== token) return false;
      const ok = await playClip('/audio/' + state.lang + '/' + key + '.mp3', my, rate);
      if (!ok && my === token) await sayWithDevice(line(key), rate);
    }
    return my === token;
  }

  // ---------- the call ----------
  const show = (id, on) => { $(id).hidden = !on; };
  function setCaller(stateKey) { $('#caller-state').textContent = stateKey ? t(stateKey) : ''; $('.caller').dataset.state = stateKey || ''; }
  function setTurns() { $('#turns').textContent = t('turn', state.turn + 1); }
  // three answers written for this caller line, in a different order at each step
  function setTaps() {
    if (!state.scenario) return;
    const key = T.SCENARIOS[state.scenario].turns[Math.min(state.turn, 2)];
    const texts = T.TAPS[key][state.lang], order = T.TAP_ORDER[Math.min(state.turn, 2)], box = $('.answer-taps');
    order.forEach((i) => { const b = box.querySelector('[data-answer="' + T.TAP_KINDS[i] + '"]'); b.textContent = texts[i]; b.lang = state.lang; box.append(b); });
  }
  function h(tag, attrs, kids) {
    const el = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => { if (k === 'text') el.textContent = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v); });
    (kids || []).forEach((c) => c && el.append(typeof c === 'string' ? document.createTextNode(c) : c));
    return el;
  }
  const speakerIcon = () => document.createRange().createContextualFragment('<svg class="ico" aria-hidden="true"><use href="#i-speaker"/></svg>');

  async function start(name) {
    const run = ++state.run;
    const an = $('.answer-now'); if (an) an.remove();
    state.scenario = name; state.turn = 0; state.passed = 0;
    show('#pick', false); show('#call', true); show('#coach', false); show('#answer', false); show('#end-actions', false); show('#heard', false);
    $('#call').classList.remove('done');
    $('#caller-name').textContent = t(name === 'police' ? 'callerPolice' : 'callerBank');
    $('#said').textContent = ''; $('#turns').textContent = ''; // the step count appears when the caller first speaks
    window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
    // first time only: the coach explains that this is practice, then the phone rings
    if (!state.introDone) {
      setCaller(null); $('#said').textContent = line('PRAC_INTRO'); $('#said').className = 'said coach-said';
      if (!(await say(['PRAC_INTRO'])) || run !== state.run) return;
      state.introDone = true;
    }
    setCaller('ringing'); $('#said').textContent = '';
    await ring(2);
    if (run !== state.run) return;
    callerTurn(run);
  }

  async function callerTurn(run) {
    const key = T.SCENARIOS[state.scenario].turns[state.turn];
    setTurns(); setCaller('speaking');
    show('#answer', false); show('#heard', false);
    const said = $('#said'); said.className = 'said'; said.lang = state.lang; said.textContent = line(key);
    void said.offsetWidth; said.classList.add('swap'); // replay the entrance for each new line
    const ok = await say([key]);
    if (!ok || run !== state.run) return;
    setCaller('yourTurn'); setTaps(); show('#answer', true);
    $('#answer-mic').focus({ preventScroll: true });
  }

  async function answered(kind, heardText) {
    const run = state.run;
    stopRecording(true);
    show('#answer', false);
    if (heardText) { $('#heard').hidden = false; $('#heard').textContent = ''; $('#heard').append(h('span', { class: 'heard-label', text: t('you') }), document.createTextNode(heardText)); }
    const coachKey = P.COACH[kind];
    const coach = $('#coach'); coach.hidden = true; void coach.offsetWidth; // each new coach line gets its own sweep
    coach.hidden = false; coach.className = 'coach ' + kind.toLowerCase(); coach.textContent = line(coachKey); coach.lang = state.lang;
    coach.focus({ preventScroll: true }); // the tapped answer is gone: focus goes to what the coach says, not to <body>
    if (kind === 'GAVE_SECRET') {
      coach.append(h('p', { class: 'coach-fail', text: line('PRAC_FAIL') }));
      const ok = await say([coachKey, 'PRAC_FAIL']); if (!ok || run !== state.run) return;
      return finish(false);
    }
    if (kind === 'UNCLEAR') { // the same caller line again, after the hint
      const ok = await say([coachKey]); if (!ok || run !== state.run) return;
      setCaller('yourTurn'); setTaps(); show('#answer', true); return;
    }
    state.passed++;
    const ok = await say([coachKey]); if (!ok || run !== state.run) return;
    state.turn++;
    if (state.turn >= 3) return finish(true);
    coach.hidden = true;
    callerTurn(run);
  }

  async function finish(passed) {
    $('#call').classList.add('done'); setCaller(null); $('#turns').textContent = '';
    const sc = T.SCENARIOS[state.scenario];
    const box = $('#end-actions'); box.textContent = ''; box.hidden = false;
    box.append(h('p', { class: 'score', text: t('score', state.passed) }));
    if (passed) {
      $('#coach').hidden = true; void $('#coach').offsetWidth;
      $('#coach').hidden = false; $('#coach').className = 'coach passed'; $('#coach').textContent = line('PRAC_PASS');
      box.append(h('div', { class: 'sayback' }, [
        h('p', { class: 'sayback-label', text: t('remember') }),
        h('p', { class: 'sayback-line', text: line(sc.back) }),
        h('button', { type: 'button', class: 'btn btn-quiet sayback-slow', onclick: () => say([sc.back], 0.8) }, [speakerIcon(), t('slow')]),
      ]));
    }
    box.append(h('button', { type: 'button', class: 'btn btn-primary', text: t('again'), onclick: () => start(state.scenario) }));
    box.append(h('button', { type: 'button', class: 'btn', text: t('other'), onclick: () => start(state.scenario === 'police' ? 'bank' : 'police') }));
    box.append(h('a', { class: 'btn btn-quiet', href: '/', text: t('home') }));
    const score = box.querySelector('.score'); score.tabIndex = -1; score.focus({ preventScroll: true });
    if (passed) await say(['PRAC_PASS', 'BACK_INTRO', sc.back]);
  }

  function stopAll() {
    state.run++; stopSound(); stopRecording(true);
    show('#call', false); show('#pick', true); setCaller(null);
    $('.scenario[data-scenario="' + (state.scenario || 'police') + '"]').focus({ preventScroll: true });
  }

  // ---------- answering by voice ----------
  function pickMime() {
    const list = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    return window.MediaRecorder ? list.find((m) => MediaRecorder.isTypeSupported(m)) || '' : '';
  }
  function setListening(on) {
    const b = $('#answer-mic'); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('listening', on);
    $('#answer-mic-label').textContent = on ? t('listening') : t('speak');
  }
  function stopRecording(discard) {
    const r = state.recording; if (!r) return;
    state.recording = null; r.discard = Boolean(discard); try { r.stop(); } catch (e) { /* already stopped */ }
    setListening(false);
  }
  async function listen() {
    if (state.recording) { stopRecording(false); return; }
    if (state.opening) return;
    stopSound();
    await configReady;
    const canRecord = navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder;
    if (state.stt && canRecord) return recordForServer();
    if (SR) return recordInBrowser();
    setCaller('yourTurn'); $('#caller-state').textContent = t('micFail');
  }
  async function recordForServer() {
    const run = state.run;
    let stream;
    state.opening = true;
    try {
      stream = await Promise.race([navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }),
        new Promise((_, no) => setTimeout(() => no(new Error('mic timeout')), 10000))]); // an ignored permission prompt must not lock the mic button
    }
    catch (e) { state.opening = false; if (run === state.run && !$('#answer').hidden) $('#caller-state').textContent = t('micFail'); return; }
    state.opening = false;
    if (run !== state.run || $('#answer').hidden) { stream.getTracks().forEach((tr) => tr.stop()); return; } // answered by a tap meanwhile
    const mime = pickMime();
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks = []; mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const handle = { discard: false, stop() { if (mr.state !== 'inactive') mr.stop(); } };
    state.recording = handle;
    let ac = null, raf = 0, spoke = false, lastVoice = performance.now(), loud = 0; const started = performance.now();
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ac = new AC(); const an = ac.createAnalyser(); an.fftSize = 1024; ac.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      const loop = () => {
        an.getByteTimeDomainData(buf);
        let sum = 0; for (let i = 0; i < buf.length; i++) { const x = (buf[i] - 128) / 128; sum += x * x; }
        const rms = Math.sqrt(sum / buf.length), now = performance.now();
        $('#answer-mic').style.setProperty('--level', Math.min(1, rms * 6).toFixed(2));
        if (rms > 0.03) { if (++loud > 4) { spoke = true; lastVoice = now; } } else loud = 0;
        if ((spoke && now - lastVoice > 1600) || (!spoke && now - started > 8000) || now - started > 15000) return handle.stop();
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    } catch (e) { setTimeout(() => handle.stop(), 12000); }
    mr.onstop = async () => {
      cancelAnimationFrame(raf); stream.getTracks().forEach((tr) => tr.stop()); if (ac) ac.close().catch(() => {});
      if (state.recording === handle) state.recording = null;
      setListening(false);
      if (handle.discard || run !== state.run) return;
      const blob = new Blob(chunks, { type: mr.mimeType || mime || 'audio/webm' });
      if (!spoke && blob.size < 6000) { $('#caller-state').textContent = t('sttFail'); return; }
      $('#caller-state').textContent = t('working');
      let text = '';
      try {
        const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 20000);
        const res = await fetch('/api/transcribe?lang=' + state.lang, { method: 'POST', headers: { 'Content-Type': blob.type || 'audio/webm' }, body: blob, signal: ctl.signal });
        const body = await res.json().catch(() => null);
        clearTimeout(timer);
        text = (res.ok && body && body.transcript) || '';
      } catch (e) { text = ''; }
      if (run !== state.run || $('#answer').hidden) return; // a tap answered meanwhile
      if (!text.trim()) { $('#caller-state').textContent = t('sttFail'); return; }
      answered(P.classify(text), text.trim().slice(0, 300));
    };
    mr.start(); setListening(true);
  }
  function recordInBrowser() {
    const run = state.run;
    const rec = new SR(); rec.lang = SR_LANG[state.lang]; rec.interimResults = false; rec.continuous = false; rec.maxAlternatives = 1;
    let text = '';
    const handle = { discard: false, stop() { try { rec.stop(); } catch (e) { /* stopped */ } } };
    state.recording = handle;
    rec.onresult = (e) => { text = Array.from(e.results).map((r) => r[0].transcript).join(' '); };
    rec.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') $('#caller-state').textContent = t('micFail'); };
    rec.onend = () => {
      if (state.recording === handle) state.recording = null;
      setListening(false);
      if (handle.discard || run !== state.run || $('#answer').hidden) return;
      if (!text.trim()) { $('#caller-state').textContent = t('sttFail'); return; }
      answered(P.classify(text), text.trim().slice(0, 300));
    };
    try { rec.start(); setListening(true); } catch (e) { state.recording = null; $('#caller-state').textContent = t('micFail'); }
  }

  // ---------- answered from the landing page's mock phone ----------
  // /abhyas/?call=police starts the call at once. If the browser still wants a tap before it plays sound,
  // the call rings on screen and one tap on "Answer" starts it.
  function autoStart() {
    const q = new URLSearchParams(location.search), name = q.get('call'), lang = q.get('lang');
    if (name !== 'police' && name !== 'bank') return;
    // the landing page is in English: start in English unless a language was already chosen here
    if (I[lang] && store.get('lang', null) == null) { state.lang = lang; applyLang(); }
    history.replaceState(null, '', location.pathname);
    const c = ctx();
    const go = () => { const b = $('.answer-now'); if (b) b.remove(); start(name); };
    const ask = () => {
      const b = h('button', { type: 'button', class: 'btn btn-primary answer-now', onclick: go }, [h('span', { class: 'answer-now-ring', 'aria-hidden': 'true' }), t('answerCall', t(name === 'police' ? 'callerPolice' : 'callerBank'))]);
      $('#pick').prepend(b); b.focus({ preventScroll: true });
    };
    if (!c) return go();
    Promise.race([c.resume().then(() => c.state === 'running'), new Promise((r) => setTimeout(() => r(false), 500))])
      .then((ok) => (ok ? go() : ask()), ask);
  }

  // ---------- start ----------
  let configReady = Promise.resolve();
  function init() {
    applyLang();
    $$('.seg-btn[data-lang]').forEach((b) => b.addEventListener('click', () => {
      if (state.lang === b.dataset.lang) return;
      state.lang = b.dataset.lang; store.set('lang', state.lang); applyLang();
      const an = $('.answer-now'); if (an) an.remove();
      if (!$('#call').hidden) stopAll(); // a call in another language starts over
    }));
    $$('.scenario').forEach((b) => b.addEventListener('click', () => start(b.dataset.scenario)));
    $$('[data-answer]').forEach((b) => b.addEventListener('click', () => answered(b.dataset.answer, '')));
    $('#answer-mic').addEventListener('click', listen);
    $('#hangup').addEventListener('click', stopAll);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#call').hidden) stopAll(); });
    autoStart();
    configReady = Promise.race([
      fetch('/api/config').then((r) => r.json()).then((c) => { state.stt = Boolean(c && c.features && c.features.stt); }).catch(() => {}),
      new Promise((r) => setTimeout(r, 4000)),
    ]);
  }
  init();
})();
