'use strict';
const fs = require('fs');
const path = require('path');
const rules = require('./rules');
const { createLlm, combine } = require('./llm');
const { createStt, isAudioMime } = require('./stt');
const { createAlerts, safePhone, safeName } = require('./alert');
const { createLimiter } = require('./ratelimit');
const { createPairing } = require('./pair');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const SHARED = {
  '/rules.js': fs.existsSync(path.join(PUBLIC, 'rules.js')) ? path.join(PUBLIC, 'rules.js') : path.join(ROOT, 'src/rules.js'),
  '/templates.js': fs.existsSync(path.join(PUBLIC, 'templates.js')) ? path.join(PUBLIC, 'templates.js') : path.join(ROOT, 'src/templates.js'),
  '/practice.js': fs.existsSync(path.join(PUBLIC, 'practice.js')) ? path.join(PUBLIC, 'practice.js') : path.join(ROOT, 'src/practice.js'),
  '/testcases.json': fs.existsSync(path.join(PUBLIC, 'testcases.json')) ? path.join(PUBLIC, 'testcases.json') : path.join(ROOT, 'data/dev.json'),
};

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'microphone=(self), camera=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

const LANG = (v) => (v === 'en' || v === 'hi' ? v : 'bn');

class HttpError extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > limit) return reject(new HttpError(413, 'too_large'));
    const chunks = []; let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'too_large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', () => reject(new HttpError(400, 'bad_request')));
    req.on('aborted', () => reject(new HttpError(400, 'aborted')));
    req.on('close', () => { if (!req.complete) reject(new HttpError(400, 'aborted')); });
  });
}

async function readJson(req, limit = 16 * 1024) {
  const buf = await readBody(req, limit);
  let v;
  try { v = JSON.parse(buf.toString('utf8') || '{}'); } catch { throw new HttpError(400, 'bad_json'); }
  if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'bad_json');
  return v;
}

function createApp({ config, fetch: fetchFn = fetch, now = Date.now, log = () => {} }) {
  const llm = createLlm(config.llm, fetchFn, now);
  const stt = createStt(config.stt, fetchFn);
  const alerts = createAlerts(config.telegram, fetchFn, now);
  const pairing = createPairing(config.telegram, fetchFn, now);
  const L = config.limits;
  const limit = {
    check: createLimiter({ max: L.checkPerMin, now }),
    transcribe: createLimiter({ max: L.transcribePerMin, now }),
    alert: createLimiter({ max: L.alertPerMin, now }),
    pair: createLimiter({ max: L.pairPerMin || 40, now }),
  };

  const clientIp = (req) => (config.trustProxy && req.headers['x-forwarded-for']
    ? String(req.headers['x-forwarded-for']).split(',')[0].trim() : req.socket.remoteAddress) || 'unknown';

  function send(res, status, body, headers = {}) {
    const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
    res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store', ...headers });
    res.end(isObj ? JSON.stringify(body) : body);
  }

  function audioFiles() {
    // clips live in bn/, hi/, en/ folders; the manifest lists them (it is bundled with the function on Vercel)
    try { return JSON.parse(fs.readFileSync(path.join(PUBLIC, 'audio', 'manifest.json'), 'utf8')).files.filter((f) => /\.(mp3|wav)$/.test(f)); } catch { return []; }
  }

  const routes = {
    'GET /healthz': async (req, res) => send(res, 200, { ok: true }),

    'GET /api/config': async (req, res) => send(res, 200, {
      version: require('../package.json').version,
      features: { stt: stt.configured().length > 0, sttProviders: stt.configured(), llm: llm.enabled(), llmProviders: llm.providers(), alerts: alerts.enabled(), pairing: pairing.enabled() },
      people: config.people,
      budget: llm.status(),
      audio: audioFiles(),
    }),

    'POST /api/transcribe': async (req, res) => {
      if (!limit.transcribe(clientIp(req))) throw new HttpError(429, 'rate_limited');
      const mime = req.headers['content-type'] || '';
      if (!isAudioMime(mime)) throw new HttpError(415, 'unsupported_media');
      const url = new URL(req.url, 'http://x');
      const lang = LANG(url.searchParams.get('lang'));
      const buf = await readBody(req, L.maxAudioBytes);
      if (buf.length < 800) throw new HttpError(400, 'audio_too_short');
      const r = await stt.transcribe(buf, mime, lang);
      if (r.reason === 'no_stt') return send(res, 501, { error: 'no_stt', fallback: 'browser' });
      if (!r.ok) return send(res, 502, { error: 'stt_failed' });
      return send(res, 200, { transcript: r.transcript, language: r.language || null, provider: r.provider, ms: r.ms });
    },

    'POST /api/check': async (req, res) => {
      if (!limit.check(clientIp(req))) throw new HttpError(429, 'rate_limited');
      const body = await readJson(req);
      const transcript = typeof body.transcript === 'string' ? body.transcript.trim().slice(0, 2000) : '';
      if (!transcript) throw new HttpError(400, 'empty_transcript');
      const lang = LANG(body.lang);
      // the elder's answer to "is the caller asking for money, an OTP or an app?" arrives as a field, never as text
      const answer = rules.ANSWERS.includes(body.answer) ? body.answer : null;
      const t0 = now();
      const r = rules.analyze(transcript, answer);
      const rulesMs = now() - t0;
      const skip = r.risk === 'HIGH' && !config.llm.runOnHigh;
      const l = skip ? { used: false, reason: 'rules_already_high' } : await llm.check(transcript.slice(0, 900), r, lang);
      const f = combine(r, l);
      const summary = l && l.ok && l.summary ? l.summary
        : f.scamType === 'none' ? 'No clear scam sign yet.' : `Possible match: ${rules.SCAM_LABELS[f.scamType] || rules.SCAM_LABELS.other}.`;
      return send(res, 200, {
        risk: f.risk, rulesRisk: r.risk, llmRisk: f.llmRisk, flags: r.flags, scamType: f.scamType, summary, answer, rulesMs,
        llm: { used: Boolean(l.used), ok: Boolean(l.ok), reason: l.reason || null, provider: l.provider || null, ms: l.ms || 0, costUsd: l.costUsd || 0 },
        spentUsd: llm.status().spentUsd,
      });
    },

    'POST /api/alert': async (req, res) => {
      if (!limit.alert(clientIp(req))) throw new HttpError(429, 'rate_limited');
      const b = await readJson(req);
      const risk = b.risk === 'HIGH' ? 'HIGH' : b.risk === 'UNSURE' ? 'UNSURE' : null;
      if (!risk) throw new HttpError(400, 'bad_risk');
      const scamType = Object.prototype.hasOwnProperty.call(rules.SCAM_LABELS, b.scamType) ? b.scamType : 'other';
      // family members paired from this phone: only tokens with a valid signature count
      // family members paired from this phone (the protected person is not in this list: they already see the warning)
      const members = pairing.members(b.family, 3);
      const paired = members.length > 0;
      const r = await alerts.send({
        risk, scamType, summary: b.summary, family: members.map((p) => p.name),
        elderName: safeName(b.elderName || config.people.elderName, ''),
        // in paired mode the server's demo number is never used: only a number the phone itself sends
        elderPhone: safePhone(b.elderPhone) || (paired ? '' : safePhone(config.people.elderPhone)),
      }, members.map((p) => p.chatId));
      return send(res, 200, r);
    },

    'POST /api/pair/start': async (req, res) => {
      if (!limit.pair(clientIp(req))) throw new HttpError(429, 'rate_limited');
      if (!pairing.enabled()) return send(res, 501, { error: 'pairing_off' });
      return send(res, 200, pairing.start());
    },

    // Tells every paired guardian who else is in the family, when someone joins or is removed. Nothing is stored.
    'POST /api/pair/roster': async (req, res) => {
      if (!limit.pair(clientIp(req))) throw new HttpError(429, 'rate_limited');
      if (!pairing.enabled()) return send(res, 501, { error: 'pairing_off' });
      const b = await readJson(req);
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
      // only our own hosts go into a link sent to the family (a forged host header never becomes a link);
      // matches the live poocho-pehle.vercel.app and the old pehle-pooch.vercel.app (and their preview deployments)
      const origin = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? 'http://' + host
        : /^(poocho-pehle|pehle-pooch)[a-z0-9-]*\.vercel\.app$/i.test(host) ? 'https://' + host : '';
      return send(res, 200, await pairing.roster(b.family, { joined: b.joined, removed: b.removed, renamed: b.renamed, origin }));
    },

    'POST /api/pair/check': async (req, res) => {
      if (!limit.pair(clientIp(req))) throw new HttpError(429, 'rate_limited');
      const b = await readJson(req);
      return send(res, 200, await pairing.check(b.nonce, safeName(b.elderName, ''), b.role === 'elder' ? 'elder' : 'family'));
    },
  };

  function serveFile(res, file, headers = {}) {
    fs.readFile(file, (err, data) => {
      if (err) return send(res, 404, { error: 'not_found' });
      const ext = path.extname(file).toLowerCase();
      const cache = ['.png', '.svg', '.mp3', '.wav', '.ico', '.woff2'].includes(ext) ? 'public, max-age=86400' : 'no-cache';
      res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache, ...headers });
      res.end(data);
    });
  }

  async function handler(req, res) {
    const t0 = now();
    const url = new URL(req.url, 'http://x');
    const key = `${req.method} ${url.pathname}`;
    try {
      if (routes[key]) { await routes[key](req, res); }
      else if (url.pathname.startsWith('/api/')) {
        const known = Object.keys(routes).some((k) => k.endsWith(' ' + url.pathname));
        throw new HttpError(known ? 405 : 404, known ? 'method_not_allowed' : 'not_found');
      } else if (req.method === 'GET' || req.method === 'HEAD') {
        if (SHARED[url.pathname]) serveFile(res, SHARED[url.pathname]);
        else {
          let rel;
          try { rel = decodeURIComponent(url.pathname); } catch { throw new HttpError(400, 'bad_path'); }
          if (rel.includes('\0')) throw new HttpError(400, 'bad_path');
          let file = path.resolve(PUBLIC, '.' + rel);
          if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) throw new HttpError(404, 'not_found');
          // "/" is the landing page, "/app" (or "/app/") the elder app: a path with no extension serves its index.html
          if (!path.extname(file)) file = path.join(file, 'index.html');
          serveFile(res, file, rel === '/sw.js' ? { 'Service-Worker-Allowed': '/' } : {});
        }
      } else throw new HttpError(404, 'not_found');
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (!res.headersSent) send(res, status, { error: e instanceof HttpError ? e.code : 'server_error' });
      else res.end();
      if (status === 500) log({ level: 'error', msg: e.message });
    } finally {
      log({ level: 'info', route: key, status: res.statusCode, ms: now() - t0 });
    }
  }

  return { handler, llm, stt, alerts };
}

module.exports = { createApp, HttpError };
