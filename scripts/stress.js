'use strict';
// Stress and hostile-input checks. Run: node scripts/stress.js
const http = require('http');
const net = require('net');
const { performance } = require('perf_hooks');
const R = require('../src/rules');
const { loadConfig } = require('../src/config');
const { createApp } = require('../src/app');

const findings = [];
const note = (level, msg) => { findings.push(`${level}  ${msg}`); };

// ---------- 1. rules: fuzz and timing ----------
function rnd(n) { return Math.floor(Math.random() * n); }
const BN = 'অআইউএওকখগঘচছজঝটঠডঢণতথদধনপফবভমযরলশষসহািীুেো়্ংঁ‌‍';
const LAT = 'abcdefghijklmnopqrstuvwxyz ABCDEFGHIJKLMNOPQRSTUVWXYZ  ,.-\'"!?0123456789';
const WEIRD = '😀🙏\u0000\u0007‮﻿<>&;\\/(){}[]|*+?^$';
function rstr(alpha, len) { let s = ''; for (let i = 0; i < len; i++) s += alpha[rnd(alpha.length)]; return s; }
let worst = { ms: 0, input: '' };
let bad = 0;
for (let i = 0; i < 20000; i++) {
  const alpha = [BN, LAT, WEIRD, BN + LAT, LAT + WEIRD][rnd(5)];
  const s = rstr(alpha, rnd(1000));
  const t0 = performance.now();
  let a;
  try { a = R.analyze(s); } catch (e) { bad++; note('FAIL', 'rules threw: ' + e.message); break; }
  const ms = performance.now() - t0;
  if (ms > worst.ms) worst = { ms, input: s.slice(0, 40) };
  if (!['HIGH', 'UNSURE', 'ASK'].includes(a.risk)) { bad++; note('FAIL', 'bad risk ' + a.risk); }
}
console.log(`rules fuzz: 20000 random inputs, bad results ${bad}, slowest ${worst.ms.toFixed(2)} ms`);
if (worst.ms > 30) note('WARN', `slow rules call ${worst.ms.toFixed(1)} ms on random input`);

const adversarial = {
  'a x1000': 'a'.repeat(1000), 'spaces': ' '.repeat(1000), 'click x': 'click '.repeat(160), 'bolchhe x': 'bolchhe '.repeat(120),
  'otp x': 'otp '.repeat(250), 'bengali x': 'টাকা পাঠাতে '.repeat(80), 'nati x': 'nati '.repeat(200) + 'bipod',
  'long pass-through': ('CBI ' + 'x'.repeat(30) + ' ').repeat(40), 'mixed': ('aadhaar ' + 'case ').repeat(100),
  'aadhaar no 2nd': 'aadhaar '.repeat(120), 'huge 100k': 'otp bolchhe '.repeat(10000),
};
for (const [name, s] of Object.entries(adversarial)) {
  const t0 = performance.now(); R.analyze(s); const ms = performance.now() - t0;
  console.log(`  regex timing  ${name.padEnd(20)} ${ms.toFixed(2)} ms`);
  if (ms > 100) note('FAIL', `regex slowdown on "${name}" (${ms.toFixed(0)} ms)`);
}

// ---------- 2. rules: specific edge cases that real speech and keyboards produce ----------
const cases = [
  ['curly apostrophe secrecy', "He said don’t tell anyone and send money now", 'HIGH'],
  ['straight apostrophe secrecy', "He said don't tell anyone, I must pay now", 'HIGH'],
  ['zero-width joiner inside a Bengali word', 'ফোনে বলছে স‍েফ অ্যাকাউন্টে টাকা পাঠাতে হবে', 'HIGH'],
  ['zero-width non-joiner', 'একটা অ্যাপ ডাউন‌লোড করতে বলছে', 'HIGH'],
  ['all caps', 'CBI OFFICER SAYS SEND MONEY TO SAFE ACCOUNT NOW', 'HIGH'],
  ['no spaces after danda', 'পুলিশ বলছে।আমাকে টাকা পাঠাতে হবে।এখনই।', 'HIGH'],
  ['digital arrest, Romanised', 'digital arrest korbe bole video call e thakte bolchhe', 'HIGH'],
  ['OTP phrased as a question', 'Should I tell him the OTP he is asking for?', 'HIGH'],
  ['Bengali digits and numbers', 'একজন বলছে ১০০০০ টাকা পাঠাতে হবে ইউপিআই-তে', 'UNSURE'],
  ['lone "tonight"', 'My son will come tonight', 'ASK'],
  ['empty', '', 'ASK'],
  ['only punctuation', '?!?! ... ,,,', 'ASK'],
];
for (const [name, text, want] of cases) {
  const got = R.analyze(text).risk;
  const okay = want === 'UNSURE' ? got !== 'ASK' : got === want;
  console.log(`  ${okay ? 'ok  ' : 'MISS'} ${name}: wanted ${want}, got ${got}`);
  if (!okay) note('FAIL', `rules edge case "${name}" wanted ${want}, got ${got}`);
}

// ---------- 3. server: load, hostile HTTP ----------
function upstream(delay) {
  return async (url, opts) => {
    await new Promise((r) => setTimeout(r, delay));
    const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url.includes('anthropic')) return json({ content: [{ type: 'text', text: '{"risk":"UNSURE","scam_type":"other","red_flags":[],"summary":"x"}' }], usage: { input_tokens: 1500, output_tokens: 100 } });
    if (url.includes('telegram')) return json({ ok: true });
    return json({ transcript: 'x', text: 'x' });
  };
}
async function startServer(env, delay = 40) {
  const config = loadConfig({ QUIET: '1', ...env }, null);
  const app = createApp({ config, fetch: upstream(delay) });
  const server = http.createServer(app.handler);
  server.requestTimeout = 5000; server.headersTimeout = 3000;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, port: server.address().port, app };
}
const post = (port, path, body, headers = {}) => new Promise((resolve) => {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  const req = http.request({ port, host: '127.0.0.1', path, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), ...headers } }, (res) => {
    const chunks = []; res.on('data', (c) => chunks.push(c)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString() }));
  });
  req.on('error', (e) => resolve({ status: 0, error: e.code }));
  req.end(data);
});

(async () => {
  // 3a. load: 600 concurrent checks with a slow model
  const s = await startServer({ ANTHROPIC_API_KEY: 'k', RATE_CHECK_PER_MIN: '100000', BUDGET_USD: '100', DAILY_CHECK_CAP: '100000' });
  const texts = ['Ami ekta call peyechi', 'Ekjon bolchhe taka pathate hobe', 'The caller wants my OTP', 'ফোনে বলছে টাকা পাঠাতে'];
  const rss0 = process.memoryUsage().rss;
  const lat = []; let errors = 0;
  const t0 = performance.now();
  await Promise.all(Array.from({ length: 600 }, async (_, i) => {
    const a = performance.now();
    const r = await post(s.port, '/api/check', { transcript: texts[i % 4] + ' ' + i, lang: 'bn' });
    lat.push(performance.now() - a); if (r.status !== 200) errors++;
  }));
  lat.sort((a, b) => a - b);
  console.log(`load: 600 concurrent checks in ${(performance.now() - t0).toFixed(0)} ms, p50 ${lat[300].toFixed(0)} ms, p95 ${lat[570].toFixed(0)} ms, errors ${errors}, memory +${((process.memoryUsage().rss - rss0) / 1e6).toFixed(0)} MB`);
  if (errors) note('FAIL', `${errors} errors under load`);
  if (lat[570] > 1500) note('WARN', `p95 latency ${lat[570].toFixed(0)} ms under 600 concurrent checks`);
  s.server.close();

  // 3b. hostile HTTP
  const h = await startServer({ SARVAM_API_KEY: 'k', RATE_CHECK_PER_MIN: '100000', RATE_TRANSCRIBE_PER_MIN: '100000', RATE_ALERT_PER_MIN: '100000', TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '1' });
  const raw = (bytes, wait = 400) => new Promise((resolve) => {
    const sock = net.connect(h.port, '127.0.0.1'); let got = '';
    sock.on('data', (d) => { got += d.toString(); }); sock.on('error', () => {}); sock.on('close', () => resolve(got));
    sock.write(bytes);
    setTimeout(() => { sock.destroy(); resolve(got); }, wait);
  });
  // client announces a big audio body, sends a bit, then disconnects
  for (let i = 0; i < 40; i++) await raw('POST /api/transcribe?lang=bn HTTP/1.1\r\nHost: x\r\nContent-Type: audio/webm\r\nContent-Length: 500000\r\n\r\n' + 'a'.repeat(5000), 20);
  const stillUp = await post(h.port, '/api/check', { transcript: 'hello there friend' });
  console.log(`hostile: 40 aborted uploads, server still answers: ${stillUp.status === 200}`);
  if (stillUp.status !== 200) note('FAIL', 'server stopped answering after aborted uploads');

  const bigHeader = await raw('GET / HTTP/1.1\r\nHost: x\r\nX-A: ' + 'a'.repeat(100000) + '\r\n\r\n');
  console.log(`hostile: 100 KB header -> ${bigHeader.split('\r\n')[0] || 'connection closed'}`);
  const chunked = await raw('POST /api/check HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\n' + (20000).toString(16) + '\r\n' + 'a'.repeat(20000) + '\r\n0\r\n\r\n', 800);
  console.log(`hostile: oversized chunked body -> ${chunked.split('\r\n')[0] || 'connection closed'}`);
  if (!/413|400|closed|^$/.test(chunked.split('\r\n')[0] || '')) note('WARN', 'oversized chunked body not rejected: ' + chunked.split('\r\n')[0]);
  const bodies = [
    ['{"transcript": 12345}', 400], ['{"transcript": ["a","b"]}', 400], ['{"transcript": {"a":1}}', 400], ['null', 400], ['[]', 400],
    ['{"transcript":"ok fine words","lang":{"x":1}}', 200], ['{"__proto__":{"polluted":true},"transcript":"hello there friend"}', 200],
  ];
  for (const [b, want] of bodies) {
    const r = await post(h.port, '/api/check', b);
    console.log(`  body ${b.slice(0, 44).padEnd(46)} -> ${r.status} (want ${want})`);
    if (r.status !== want) note('FAIL', `/api/check body ${b} gave ${r.status}, wanted ${want}`);
  }
  if ({}.polluted) note('FAIL', 'prototype pollution');

  // alert flood from many different "visitors" (rate limit is per IP, so this tests the global guard)
  let sent = 0;
  for (let i = 0; i < 60; i++) {
    const r = await post(h.port, '/api/alert', { risk: 'HIGH', scamType: 'other', summary: 'flood ' + i, elderName: 'E' + i });
    if (JSON.parse(r.body || '{}').sent) sent++;
  }
  console.log(`alert flood: 60 different alerts requested, ${sent} actually sent to the family chat`);
  if (sent > 25) note('FAIL', `alert flood: ${sent} messages reached the family chat; needs a global hourly cap`);
  h.server.close();

  console.log('\n=== findings ===');
  console.log(findings.length ? findings.join('\n') : 'none');
  process.exit(findings.some((f) => f.startsWith('FAIL')) ? 1 : 0);
})();
