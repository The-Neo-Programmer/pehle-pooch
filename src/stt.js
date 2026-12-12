'use strict';
// The "Hear" step. Tries each configured speech service in order and returns the first transcript.
// Audio is held in memory only for the length of the request and is never written to disk.
const EXT = { 'audio/webm': 'webm', 'video/webm': 'webm', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/ogg': 'ogg',
  'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mpeg': 'mp3', 'audio/flac': 'flac' };

function baseMime(m) { return String(m || '').split(';')[0].trim().toLowerCase(); }
const isAudioMime = (m) => Boolean(EXT[baseMime(m)]);

// Sarvam reports e.g. 'hi-IN'; the app only needs bn, hi or en.
const detectedLang = (code) => { const m = /^(bn|hi|en)\b/.exec(String(code || '')); return m ? m[1] : null; };

function createStt(cfg, fetchFn = fetch) {
  function form(buf, mime, fields) {
    const fd = new FormData();
    const ext = EXT[baseMime(mime)] || 'webm';
    fd.append('file', new Blob([buf], { type: baseMime(mime) }), `clip.${ext}`);
    for (const [k, v] of Object.entries(fields)) if (v) fd.append(k, v);
    return fd;
  }

  const providers = {
    // Verified live with a real key (12 Dec): returns transcript and the detected language_code.
    async sarvam(buf, mime, lang, c = cfg.sarvam) {
      const res = await fetchFn(c.url, {
        method: 'POST',
        headers: { 'api-subscription-key': c.key },
        body: form(buf, mime, { model: c.model, mode: c.mode, language_code: c.languageCode || 'unknown' }),
        signal: AbortSignal.timeout(cfg.timeoutMs),
      });
      if (!res.ok) throw new Error(`sarvam_http_${res.status}`);
      const j = await res.json();
      return { text: String(j.transcript || '').trim(), language: j.language_code || null };
    },
    async groq(buf, mime, lang, c = cfg.groq) {
      const res = await fetchFn(c.url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${c.key}` },
        body: form(buf, mime, { model: c.model, language: ['en', 'hi', 'bn'].includes(lang) ? lang : 'bn', response_format: 'json', temperature: '0' }),
        signal: AbortSignal.timeout(cfg.timeoutMs),
      });
      if (!res.ok) throw new Error(`groq_http_${res.status}`);
      const j = await res.json();
      return { text: String(j.text || '').trim(), language: null };
    },
  };

  // second keys: same request, own key, own breaker
  providers.sarvam2 = (buf, mime, lang) => providers.sarvam(buf, mime, lang, cfg.sarvam2);
  providers.groq2 = (buf, mime, lang) => providers.groq(buf, mime, lang, cfg.groq2);

  const health = {}; // provider -> { fails, pausedUntil }
  const configured = () => cfg.order.filter((n) => providers[n] && cfg[n] && cfg[n].key);

  async function transcribe(buf, mime, lang) {
    const list = configured();
    if (!list.length) return { ok: false, reason: 'no_stt' };
    const errors = [];
    // A provider that keeps failing is skipped for a while, so the elder is not kept waiting on a dead service.
    const live = list.filter((n) => !(health[n] && Date.now() < health[n].pausedUntil));
    for (const name of live.length ? live : list) {
      const t0 = Date.now();
      const h = (health[name] ||= { fails: 0, pausedUntil: 0 });
      try {
        const out = await providers[name](buf, mime, lang);
        if (out.text) { h.fails = 0; return { ok: true, transcript: out.text, language: detectedLang(out.language), provider: name, ms: Date.now() - t0 }; }
        errors.push(`${name}:empty`);
      } catch (e) {
        h.fails++;
        if (h.fails >= (cfg.breakerAfter || 3)) { h.pausedUntil = Date.now() + (cfg.breakerSeconds || 60) * 1000; h.fails = 0; }
        errors.push(`${name}:${e.name === 'TimeoutError' ? 'timeout' : e.message}`);
      }
    }
    return { ok: false, reason: 'stt_failed', errors };
  }

  return { transcribe, configured };
}

module.exports = { createStt, isAudioMime, baseMime };
