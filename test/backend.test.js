'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { start, json, post } = require('./helpers');
const { parseVerdict, combine, clean } = require('../src/llm');
const { isPlaceholder } = require('../src/config');
const { buildAlertText } = require('../src/alert');

const anthropicOk = (obj, usage = { input_tokens: 1500, output_tokens: 250 }) =>
  json({ content: [{ type: 'text', text: JSON.stringify(obj) }], usage });
const UNSURE_TEXT = 'Ekjon phone korechhe, ekta number e taka pathate bolchhe';
const OK_BODY = { risk: 'HIGH', scam_type: 'other', red_flags: ['money demand'], summary: 'Caller wants money sent to a number.' };

test('config: placeholders and blanks count as not set', () => {
  for (const v of ['', '  ', '__YOUR_KEY__', undefined]) assert.equal(isPlaceholder(v), true);
  assert.equal(isPlaceholder('sk-real'), false);
});

test('check without any keys: rules only, never crashes', async () => {
  const s = await start({ ANTHROPIC_API_KEY: '__ANTHROPIC_API_KEY__' });
  try {
    const r = await post(s.base, '/api/check', { transcript: UNSURE_TEXT, lang: 'bn' });
    const j = await r.json();
    assert.equal(r.status, 200);
    assert.equal(j.llm.used, false);
    assert.equal(j.llm.reason, 'no_key');
    assert.ok(['UNSURE', 'HIGH'].includes(j.risk));
    assert.equal(s.calls.length, 0);
  } finally { await s.close(); }
});

test('check: the model can raise a risk and its cost is tracked', async () => {
  const s = await start({ ANTHROPIC_API_KEY: 'k' }, async () => anthropicOk(OK_BODY));
  try {
    const j = await (await post(s.base, '/api/check', { transcript: 'Ami ekta call peyechi, kichu bujhlam na', lang: 'bn' })).json();
    assert.equal(j.rulesRisk, 'ASK');
    assert.equal(j.risk, 'HIGH');
    assert.equal(j.llm.ok, true);
    assert.ok(Math.abs(j.llm.costUsd - (1500 * 0.10 + 250 * 0.50) / 1e6) < 1e-12);
    assert.ok(j.spentUsd > 0 && j.spentUsd < 0.001);
    const sent = JSON.parse(s.calls[0].opts.body);
    assert.equal(sent.model, 'claude-haiku-5-5');
    assert.ok(sent.system.includes('untrusted data'));
    assert.equal(s.calls[0].opts.headers['x-api-key'], 'k');
  } finally { await s.close(); }
});

test('check: the model can never lower a risk found by the rules', async () => {
  const lower = { risk: 'UNSURE', scam_type: 'other', red_flags: [], summary: 'ok' };
  const s = await start({ ANTHROPIC_API_KEY: 'k', LLM_ON_HIGH: '1' }, async () => anthropicOk(lower));
  try {
    const j = await (await post(s.base, '/api/check', { transcript: 'safe account e taka pathate hobe', lang: 'bn' })).json();
    assert.equal(j.rulesRisk, 'HIGH');
    assert.equal(j.risk, 'HIGH');
  } finally { await s.close(); }
});

test('check: rules-HIGH skips the model by default (saves money, cannot be lowered anyway)', async () => {
  const s = await start({ ANTHROPIC_API_KEY: 'k' });
  try {
    const j = await (await post(s.base, '/api/check', { transcript: 'safe account e taka pathate hobe', lang: 'bn' })).json();
    assert.equal(j.risk, 'HIGH');
    assert.equal(j.llm.reason, 'rules_already_high');
    assert.equal(s.calls.length, 0);
  } finally { await s.close(); }
});

test('check: a model answer of NO_SIGN leaves the rules result unchanged and is never shown as safe', async () => {
  const s = await start({ ANTHROPIC_API_KEY: 'k' }, async () => anthropicOk({ risk: 'NO_SIGN', scam_type: 'other', red_flags: [], summary: 'Chat about dinner.' }));
  try {
    const j = await (await post(s.base, '/api/check', { transcript: 'Amar chhele bollo raate khete asbe', lang: 'bn' })).json();
    assert.equal(j.risk, j.rulesRisk);
    assert.equal(j.risk, 'ASK');
  } finally { await s.close(); }
});

test('check: bad model output, errors and timeouts fall back to the rules', async () => {
  for (const up of [
    async () => json({ content: [{ type: 'text', text: 'I think this is safe.' }], usage: {} }),
    async () => json({ content: [{ type: 'text', text: '{"risk":"SAFE"}' }], usage: {} }),
    async () => json({ error: 'boom' }, 500),
    async () => { const e = new Error('t'); e.name = 'TimeoutError'; throw e; },
  ]) {
    const s = await start({ ANTHROPIC_API_KEY: 'k' }, up);
    try {
      const j = await (await post(s.base, '/api/check', { transcript: UNSURE_TEXT, lang: 'bn' })).json();
      assert.equal(j.llm.ok, false);
      assert.equal(j.risk, j.rulesRisk);
      assert.notEqual(j.risk, 'SAFE');
    } finally { await s.close(); }
  }
});

test('check: spend cap stops model calls once the budget is used', async () => {
  const s = await start({ ANTHROPIC_API_KEY: 'k', BUDGET_USD: '0.0006' }, async () => anthropicOk(OK_BODY));
  try {
    const a = await (await post(s.base, '/api/check', { transcript: 'Ami ekta call peyechi', lang: 'bn' })).json();
    assert.equal(a.llm.ok, true);
    const b = await (await post(s.base, '/api/check', { transcript: 'Ami ekta call peyechi aro ekbar', lang: 'bn' })).json();
    assert.equal(b.llm.used, false);
    assert.equal(b.llm.reason, 'budget');
    assert.equal(s.calls.length, 1);
  } finally { await s.close(); }
});

test('check: validation and size limits', async () => {
  const s = await start({});
  try {
    assert.equal((await post(s.base, '/api/check', {})).status, 400);
    assert.equal((await post(s.base, '/api/check', { transcript: '   ' })).status, 400);
    assert.equal((await fetch(s.base + '/api/check', { method: 'POST', body: '{nope' })).status, 400);
    assert.equal((await post(s.base, '/api/check', { transcript: 'x'.repeat(20000) })).status, 413);
    assert.equal((await fetch(s.base + '/api/check')).status, 405);
  } finally { await s.close(); }
});

test('check: rate limit returns 429 after the per-minute cap', async () => {
  const s = await start({ RATE_CHECK_PER_MIN: '3' });
  try {
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await post(s.base, '/api/check', { transcript: 'hello there friend' })).status);
    assert.deepEqual(codes, [200, 200, 200, 429, 429]);
  } finally { await s.close(); }
});

test('model text is cleaned: links, long numbers and markup removed, risk limited to HIGH or UNSURE', () => {
  const v = parseVerdict('noise {"risk":"HIGH","scam_type":"digital_arrest","red_flags":["a","b"],"summary":"Visit http://evil.example now, call 9876543210 <b>x</b>"} tail');
  assert.equal(v.risk, 'HIGH');
  assert.ok(!/http|9876|</.test(v.summary), v.summary);
  assert.equal(parseVerdict('{"risk":"SAFE"}'), null);
  assert.equal(parseVerdict('{"risk":"NO_SIGN","scam_type":"other"}').risk, 'ASK');
  assert.equal(parseVerdict('no json'), null);
  assert.equal(parseVerdict('{"risk":"HIGH","scam_type":"made_up"}').scamType, 'other');
  assert.equal(clean('a'.repeat(500), 10).length, 10);
  assert.equal(combine({ risk: 'HIGH', scamType: 'x' }, { ok: true, risk: 'UNSURE', scamType: 'y' }).risk, 'HIGH');
});

test('alert: not configured, then sent once, duplicates suppressed, no transcript in the message', async () => {
  const none = await start({});
  try {
    const j = await (await post(none.base, '/api/alert', { risk: 'HIGH', scamType: 'digital_arrest', summary: 's' })).json();
    assert.deepEqual(j, { sent: false, reason: 'not_configured' });
  } finally { await none.close(); }

  const s = await start({ TELEGRAM_BOT_TOKEN: 'T', TELEGRAM_CHAT_ID: '42' }, async () => json({ ok: true }));
  try {
    const body = { risk: 'HIGH', scamType: 'digital_arrest', summary: 'Caller claims to be CBI.', elderName: 'Dida', elderPhone: '+91 98765 43210' };
    assert.equal((await (await post(s.base, '/api/alert', body)).json()).sent, true);
    assert.equal((await (await post(s.base, '/api/alert', body)).json()).reason, 'duplicate');
    const sent = JSON.parse(s.calls[0].opts.body);
    assert.equal(sent.chat_id, '42');
    assert.ok(s.calls[0].url.includes('/botT/sendMessage'));
    assert.ok(sent.text.includes('Dida') && sent.text.includes('+91 98765 43210') && sent.text.includes('CBI'));
    assert.equal((await post(s.base, '/api/alert', { risk: 'SAFE' })).status, 400);
  } finally { await s.close(); }
});

test('alert: names and phones are sanitised', () => {
  const t = buildAlertText({ risk: 'UNSURE', scamType: 'nope', summary: 'x', elderName: '<b>Dida</b>\nEVIL', elderPhone: 'javascript:1', when: 'now' });
  assert.ok(!t.includes('<b>') && !t.includes('javascript'));
  assert.ok(t.includes('not sure'));
});

test('transcribe: no speech service configured returns 501 with a browser fallback hint', async () => {
  const s = await start({});
  try {
    const r = await fetch(s.base + '/api/transcribe?lang=bn', { method: 'POST', headers: { 'content-type': 'audio/webm' }, body: Buffer.alloc(2000) });
    assert.equal(r.status, 501);
    assert.equal((await r.json()).fallback, 'browser');
  } finally { await s.close(); }
});

test('transcribe: falls through providers in order and never stores audio', async () => {
  const up = async (url) => (url.includes('sarvam') ? json({ error: 'x' }, 500) : json({ text: 'ফোনে সিবিআই বলছে' }));
  const s = await start({ SARVAM_API_KEY: 'a', GROQ_API_KEY: 'b' }, up);
  try {
    const r = await fetch(s.base + '/api/transcribe?lang=bn', { method: 'POST', headers: { 'content-type': 'audio/webm;codecs=opus' }, body: Buffer.alloc(3000) });
    const j = await r.json();
    assert.equal(r.status, 200);
    assert.equal(j.provider, 'groq');
    assert.equal(j.transcript, 'ফোনে সিবিআই বলছে');
    assert.deepEqual(s.calls.map((c) => new URL(c.url).hostname), ['api.sarvam.ai', 'api.groq.com']);
    assert.equal(s.calls[0].opts.headers['api-subscription-key'], 'a');
  } finally { await s.close(); }
});

test('transcribe: rejects non-audio, tiny and oversized uploads', async () => {
  const s = await start({ GROQ_API_KEY: 'b', MAX_AUDIO_BYTES: '5000' }, async () => json({ text: 'x' }));
  try {
    const send = (type, n) => fetch(s.base + '/api/transcribe', { method: 'POST', headers: { 'content-type': type }, body: Buffer.alloc(n) });
    assert.equal((await send('text/html', 3000)).status, 415);
    assert.equal((await send('audio/webm', 10)).status, 400);
    assert.equal((await send('audio/webm', 9000)).status, 413);
  } finally { await s.close(); }
});

test('server: static files, shared scripts, security headers, no path traversal', async () => {
  const s = await start({});
  try {
    const home = await fetch(s.base + '/');
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
    assert.match(home.headers.get('permissions-policy'), /microphone=\(self\)/);
    assert.equal((await fetch(s.base + '/rules.js')).status, 200);
    assert.equal((await fetch(s.base + '/templates.js')).status, 200);
    assert.equal((await fetch(s.base + '/testcases.json')).status, 200);
    assert.equal((await fetch(s.base + '/%2e%2e/%2e%2e/etc/passwd')).status, 404);
    assert.equal((await fetch(s.base + '/..%2fserver.js')).status, 404);
    assert.equal((await fetch(s.base + '/nope')).status, 404);
    assert.equal((await fetch(s.base + '/healthz')).status, 200);
  } finally { await s.close(); }
});

test('config endpoint never exposes secrets', async () => {
  const s = await start({ ANTHROPIC_API_KEY: 'sk-secret-1', SARVAM_API_KEY: 'sv-secret-2', TELEGRAM_BOT_TOKEN: 'tg-secret-3', TELEGRAM_CHAT_ID: '99' });
  try {
    const txt = await (await fetch(s.base + '/api/config')).text();
    for (const secret of ['sk-secret-1', 'sv-secret-2', 'tg-secret-3']) assert.ok(!txt.includes(secret));
    const j = JSON.parse(txt);
    assert.equal(j.features.llm, true);
    assert.equal(j.features.alerts, true);
  } finally { await s.close(); }
});

test('check: JSON null, arrays and non-objects are rejected with 400, not a crash', async () => {
  const s = await start({});
  try {
    for (const body of ['null', '[]', '"text"', '12', 'true']) {
      const r = await fetch(s.base + '/api/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body });
      assert.equal(r.status, 400, body);
    }
    const ok = await post(s.base, '/api/check', { __proto__: { polluted: 1 }, transcript: 'hello there friend' });
    assert.equal(ok.status, 200);
    assert.equal({}.polluted, undefined);
  } finally { await s.close(); }
});

test('alert: an hourly cap protects the family chat from floods', async () => {
  const s = await start({ TELEGRAM_BOT_TOKEN: 'T', TELEGRAM_CHAT_ID: '1', ALERT_PER_HOUR: '3', RATE_ALERT_PER_MIN: '1000' }, async () => json({ ok: true }));
  try {
    const results = [];
    for (let i = 0; i < 6; i++) results.push((await (await post(s.base, '/api/alert', { risk: 'HIGH', scamType: 'other', summary: 'n' + i })).json()));
    assert.equal(results.filter((r) => r.sent).length, 3);
    assert.equal(results[5].reason, 'cap');
  } finally { await s.close(); }
});

test('model: after repeated failures it pauses so the elder is not kept waiting, then the rules answer alone', async () => {
  let n = 0;
  const s = await start({ ANTHROPIC_API_KEY: 'k', BREAKER_AFTER: '2' }, async () => { n++; return json({ error: 'overloaded' }, 529); });
  try {
    const reasons = [];
    for (let i = 0; i < 5; i++) reasons.push((await (await post(s.base, '/api/check', { transcript: 'Ami ekta call peyechi ' + i, lang: 'bn' })).json()).llm.reason);
    assert.deepEqual(reasons.slice(0, 2), ['http_529', 'http_529']);
    assert.equal(reasons[2], 'cooldown');
    assert.equal(n, 2);
  } finally { await s.close(); }
});

test('speech: a provider that keeps failing is skipped for a while', async () => {
  const calls = [];
  const up = async (url) => { calls.push(new URL(url).hostname); return url.includes('sarvam') ? json({ e: 1 }, 500) : json({ text: 'ok words here' }); };
  const s = await start({ SARVAM_API_KEY: 'a', GROQ_API_KEY: 'b', BREAKER_AFTER: '2' }, up);
  try {
    const send = () => fetch(s.base + '/api/transcribe?lang=bn', { method: 'POST', headers: { 'content-type': 'audio/webm' }, body: Buffer.alloc(3000) });
    for (let i = 0; i < 4; i++) assert.equal((await send()).status, 200);
    assert.equal(calls.filter((h) => h === 'api.sarvam.ai').length, 2, 'sarvam should be tried twice, then skipped');
    assert.equal(calls.filter((h) => h === 'api.groq.com').length, 4);
  } finally { await s.close(); }
});

test('upload cut off halfway does not hang or crash the server', async () => {
  const net = require('net');
  const s = await start({ GROQ_API_KEY: 'b' }, async () => json({ text: 'x' }));
  try {
    const port = new URL(s.base).port;
    await new Promise((resolve) => {
      const sock = net.connect(port, '127.0.0.1', () => {
        sock.write('POST /api/transcribe?lang=bn HTTP/1.1\r\nHost: x\r\nContent-Type: audio/webm\r\nContent-Length: 100000\r\n\r\n' + 'a'.repeat(3000));
        setTimeout(() => { sock.destroy(); resolve(); }, 50);
      });
      sock.on('error', () => {});
    });
    assert.equal((await post(s.base, '/api/check', { transcript: 'hello there friend' })).status, 200);
  } finally { await s.close(); }
});

const groqOk = (obj) => json({ choices: [{ message: { content: JSON.stringify(obj) } }], usage: { prompt_tokens: 600, completion_tokens: 80 } });

test('model chain: free Groq models are used when there is no Anthropic key, and cost nothing', async () => {
  const s = await start({ GROQ_API_KEY: 'g' }, async () => groqOk(OK_BODY));
  try {
    const cfg = await (await fetch(s.base + '/api/config')).json();
    assert.equal(cfg.features.llm, true);
    assert.deepEqual(cfg.features.llmProviders, ['groq:openai/gpt-oss-120b', 'groq:qwen/qwen3.8-27b']);
    const j = await (await post(s.base, '/api/check', { transcript: 'Ami ekta call peyechi', lang: 'hi' })).json();
    assert.equal(j.llm.ok, true);
    assert.equal(j.llm.provider, 'groq:openai/gpt-oss-120b');
    assert.equal(j.llm.costUsd, 0);
    assert.equal(s.calls[0].url, 'https://api.groq.com/openai/v1/chat/completions');
    const body = JSON.parse(s.calls[0].opts.body);
    assert.equal(body.response_format.type, 'json_object');
    assert.match(body.messages[1].content, /Language setting: hi/);
  } finally { await s.close(); }
});

test('model chain: when the first free model is rate-limited, the next one answers', async () => {
  const s = await start({ GROQ_API_KEY: 'g' }, async (url, opts) =>
    (JSON.parse(opts.body).model === 'openai/gpt-oss-120b' ? json({ error: 'rate' }, 429) : groqOk(OK_BODY)));
  try {
    const j = await (await post(s.base, '/api/check', { transcript: 'Ami ekta call peyechi', lang: 'bn' })).json();
    assert.equal(j.llm.ok, true);
    assert.equal(j.llm.provider, 'groq:qwen/qwen3.8-27b');
    assert.equal(j.risk, 'HIGH');
    assert.equal(s.calls.length, 2);
  } finally { await s.close(); }
});

test('model chain: all providers failing still returns the rules answer, never "safe"', async () => {
  const s = await start({ GROQ_API_KEY: 'g' }, async () => json({ error: 'down' }, 503));
  try {
    const j = await (await post(s.base, '/api/check', { transcript: UNSURE_TEXT, lang: 'bn' })).json();
    assert.equal(j.llm.ok, false);
    assert.equal(j.risk, j.rulesRisk);
    assert.ok(['HIGH', 'UNSURE', 'ASK'].includes(j.risk));
  } finally { await s.close(); }
});

test('check: the ASK answer is a field; it raises the risk and is echoed back, transcript unchanged', async () => {
  const s = await start({});
  try {
    const j = await (await post(s.base, '/api/check', { transcript: 'Someone called me just now', answer: 'otp' })).json();
    assert.equal(j.risk, 'HIGH');
    assert.equal(j.answer, 'otp');
    const k = await (await post(s.base, '/api/check', { transcript: 'Someone called me just now', answer: '<script>' })).json();
    assert.equal(k.answer, null);
    assert.equal(k.risk, 'ASK');
    assert.equal(k.summary, 'No clear scam sign yet.');
  } finally { await s.close(); }
});

test('check: Hindi in Devanagari is understood by the rules alone', async () => {
  const s = await start({});
  try {
    const j = await (await post(s.base, '/api/check', { transcript: 'बैंक वाले बोल रहे हैं ओटीपी बताओ वरना अकाउंट बंद हो जाएगा', lang: 'hi' })).json();
    assert.equal(j.risk, 'HIGH');
    assert.equal(j.scamType, 'otp_or_kyc');
  } finally { await s.close(); }
});

test('model chain: Groq key 1 -> Groq key 2 -> Gemini, then the rules alone', async () => {
  const seen = [];
  const up = async (url, opts) => {
    const auth = opts.headers.authorization; const model = JSON.parse(opts.body).model;
    seen.push(`${auth}|${model}`);
    if (url.includes('generativelanguage.googleapis.com')) return groqOk(OK_BODY); // Gemini answers
    return json({ error: 'rate' }, 429); // both Groq keys rate-limited
  };
  const s = await start({ GROQ_API_KEY: 'g1', GROQ_API_KEY_2: 'g2', GEMINI_API_KEY: 'gm' }, up);
  try {
    const cfg = await (await fetch(s.base + '/api/config')).json();
    assert.deepEqual(cfg.features.llmProviders, ['groq:openai/gpt-oss-120b', 'groq:qwen/qwen3.8-27b',
      'groq2:openai/gpt-oss-120b', 'groq2:qwen/qwen3.8-27b', 'gemini:gemini-flash-latest']);
    assert.ok(!/"(g1|g2|gm)"/.test(JSON.stringify(cfg)), 'no keys in /api/config');
    const j = await (await post(s.base, '/api/check', { transcript: 'Ami ekta call peyechi', lang: 'bn' })).json();
    assert.equal(j.llm.ok, true);
    assert.equal(j.llm.provider, 'gemini:gemini-flash-latest');
    assert.deepEqual(seen, ['Bearer g1|openai/gpt-oss-120b', 'Bearer g1|qwen/qwen3.8-27b', 'Bearer g2|openai/gpt-oss-120b',
      'Bearer g2|qwen/qwen3.8-27b', 'Bearer gm|gemini-flash-latest']);
    // Gemini gets no JSON-mode flag by default (its OpenAI endpoint varies); the prompt still asks for JSON only
    const gem = s.calls.find((c) => c.url.includes('googleapis')); assert.equal(JSON.parse(gem.opts.body).response_format, undefined);
  } finally { await s.close(); }
});

test('speech: second Sarvam key is tried before Groq, and second Groq key before giving up', async () => {
  const keys = [];
  const up = async (url, opts) => {
    const k = opts.headers['api-subscription-key'] || opts.headers.Authorization; keys.push(k);
    if (k === 'Bearer gq2') return json({ text: 'ok words here' });
    return json({ e: 1 }, 500);
  };
  const s = await start({ SARVAM_API_KEY: 'sv1', SARVAM_API_KEY_2: 'sv2', GROQ_API_KEY: 'gq1', GROQ_API_KEY_2: 'gq2', GROQ_LLM: '0' }, up);
  try {
    const r = await fetch(s.base + '/api/transcribe?lang=hi', { method: 'POST', headers: { 'content-type': 'audio/webm' }, body: Buffer.alloc(3000) });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.provider, 'groq2');
    assert.deepEqual(keys, ['sv1', 'sv2', 'Bearer gq1', 'Bearer gq2']);
    const groqCall = s.calls.find((c) => c.url.includes('groq')); assert.equal(groqCall.opts.body.get('language'), 'hi');
  } finally { await s.close(); }
});

test('config: an order written before second keys existed still uses them', () => {
  const { loadConfig } = require('../src/config');
  const c = loadConfig({ STT_ORDER: 'sarvam,groq', LLM_PROVIDERS: 'groq', SARVAM_API_KEY: 'a', SARVAM_API_KEY_2: 'b', GROQ_API_KEY: 'c', GROQ_API_KEY_2: 'd' }, null);
  assert.deepEqual(c.stt.order, ['sarvam', 'sarvam2', 'groq', 'groq2']);
  assert.deepEqual(c.llm.providers.map((p) => p.label), ['groq', 'groq', 'groq2', 'groq2']);
});

test('family pairing: QR code -> /start in Telegram -> signed token -> alerts reach that chat only with a genuine token', async () => {
  let nonce = null;
  const sent = [];
  const s = await start({ TELEGRAM_BOT_TOKEN: 'T', RATE_ALERT_PER_MIN: '1000' }, async (url, opts) => {
    if (url.includes('/getUpdates')) {
      return json({ ok: true, result: nonce ? [
        { update_id: 1, message: { chat: { id: 111, first_name: 'Someone' }, text: '/start wrongcode123' } },
        { update_id: 2, message: { chat: { id: 777, first_name: 'Rina' }, text: `/start ${nonce}` } },
      ] : [] });
    }
    if (url.includes('/sendMessage')) { sent.push(JSON.parse(opts.body)); return json({ ok: true }); }
    throw new Error('unexpected ' + url);
  });
  try {
    const cfg = await (await fetch(s.base + '/api/config')).json();
    assert.equal(cfg.features.pairing, true);
    assert.equal(cfg.features.alerts, false, 'no server-wide chat set');
    const st = await (await post(s.base, '/api/pair/start', {})).json();
    assert.match(st.link, /^https:\/\/t\.me\/PehlePoochBot\?start=[A-Za-z0-9_-]{16}$/);
    // nobody has pressed Start yet
    assert.equal((await (await post(s.base, '/api/pair/check', { nonce: st.nonce })).json()).paired, false);
    nonce = st.nonce;
    const ok = await (await post(s.base, '/api/pair/check', { nonce: st.nonce, elderName: 'Dida' })).json();
    assert.equal(ok.paired, true); assert.equal(ok.name, 'Rina'); assert.ok(ok.token);
    assert.equal(sent.at(-1).chat_id, 777); assert.match(sent.at(-1).text, /connected to Dida/);
    // an alert with the token goes to Rina's chat, and says why and whom to call
    const a = await (await post(s.base, '/api/alert', { risk: 'HIGH', scamType: 'digital_arrest', summary: 'x', elderName: 'Dida', elderPhone: '+91 90000 00000', family: [ok.token] })).json();
    assert.equal(a.sent, true);
    assert.equal(sent.at(-1).chat_id, '777');
    assert.match(sent.at(-1).text, /Why: Police and CBI never arrest/);
    assert.match(sent.at(-1).text, /Call Dida now: \+91 90000 00000/);
    // a tampered token (someone else's chat id) is ignored
    const [body, mac] = ok.token.split('.');
    const forged = Buffer.from(JSON.stringify({ v: 1, c: 999, n: 'X', t: 1 })).toString('base64url') + '.' + mac;
    const b = await (await post(s.base, '/api/alert', { risk: 'HIGH', scamType: 'other', summary: 'y', family: [forged, body] })).json();
    assert.equal(b.sent, false); assert.equal(b.reason, 'not_configured');
    assert.ok(!sent.some((m) => m.chat_id === 999 || m.chat_id === '999'));
    // bad nonces are refused before Telegram is asked
    assert.equal((await (await post(s.base, '/api/pair/check', { nonce: '../x' })).json()).reason, 'bad_nonce');
  } finally { await s.close(); }
});

test('family roles: the first person is the protected one; the list goes to everyone; names can be edited', async () => {
  const sent = [];
  const s = await start({ TELEGRAM_BOT_TOKEN: 'T', RATE_ALERT_PER_MIN: '1000', ELDER_PHONE: '+91 98000 00001' }, async (url, opts) => {
    if (url.includes('/sendMessage')) { sent.push(JSON.parse(opts.body)); return json({ ok: true }); }
    throw new Error('unexpected ' + url);
  });
  try {
    const { createPairing } = require('../src/pair');
    const p = createPairing({ token: 'T' });
    const sonia = p.sign({ v: 1, c: 502, n: 'Sonia', t: 1 });
    const anurag = p.sign({ v: 1, c: 501, n: 'Anurag', t: 1 });
    const rina = p.sign({ v: 1, c: 503, n: 'Rina', t: 1 });
    const forged = Buffer.from(JSON.stringify({ v: 1, c: 999, n: 'X', t: 1 })).toString('base64url') + '.' + anurag.split('.')[1];
    // Anurag joins Sonia's phone: both get the list, Sonia marked as the protected person
    const r = await (await post(s.base, '/api/pair/roster', { family: [{ token: sonia, name: 'Sonia' }, { token: anurag, name: 'Anurag' }, forged], joined: 'Anurag' })).json();
    assert.deepEqual(r, { sent: 2, of: 2 });
    assert.deepEqual(sent.map((m) => m.chat_id).sort(), ['501', '502']);
    assert.match(sent[0].text, /^Sonia's Pehle Poocho family:\n• Sonia \(protected\)\n• Anurag\nAnurag just joined\.\nIf a call looks like a scam, Anurag gets a message here\.\nOpen the family list in the app$/);
    // the link is a tappable text link whose address carries the family in the '#' part
    const ent = sent[0].entities[0];
    assert.equal(ent.type, 'text_link');
    assert.equal(sent[0].text.slice(ent.offset, ent.offset + ent.length), 'Open the family list in the app');
    assert.match(ent.url, /^http:\/\/127\.0\.0\.1:\d+\/app\/#fam=[\w-]+$/);
    assert.ok(!sent.some((m) => String(m.chat_id) === '999'), 'a forged token is ignored');
    // with a known host, each person also gets a link that shows the family (names only, in the # part) and who they are
    sent.length = 0;
    await fetch(s.base + '/api/pair/roster', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-host': 'poocho-pehle.vercel.app' }, body: JSON.stringify({ family: [{ token: sonia, name: 'Sonia' }, { token: anurag, name: 'Anurag' }] }) });
    const link = (m) => JSON.parse(Buffer.from(m.entities[0].url.match(/^https:\/\/poocho-pehle\.vercel\.app\/app\/#fam=([\w-]+)$/)[1], 'base64url').toString());
    assert.deepEqual(link(sent.find((m) => m.chat_id === '501')), { v: 1, m: ['Sonia', 'Anurag'], me: 1 });
    assert.deepEqual(link(sent.find((m) => m.chat_id === '502')), { v: 1, m: ['Sonia', 'Anurag'], me: 0 });
    // the old address still gets a link (earlier messages and the submission point there)
    sent.length = 0;
    await fetch(s.base + '/api/pair/roster', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-host': 'pehle-pooch.vercel.app' }, body: JSON.stringify({ family: [sonia, anurag] }) });
    assert.ok(sent.every((m) => m.entities && m.entities[0].url.startsWith('https://pehle-pooch.vercel.app/app/#fam=')));
    // a forged host never becomes a link
    sent.length = 0;
    await fetch(s.base + '/api/pair/roster', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-host': 'evil.example' }, body: JSON.stringify({ family: [sonia, anurag] }) });
    assert.equal(sent.length, 2);
    assert.ok(sent.every((m) => !m.entities && !/http/.test(m.text)), 'a forged host never becomes a link');
    // Bengali names (other UTF-16 lengths) keep the link on the right words
    sent.length = 0;
    await post(s.base, '/api/pair/roster', { family: [{ token: sonia, name: 'দিদা' }, { token: anurag, name: 'অনুরাগ' }] });
    for (const m of sent) assert.equal(m.text.slice(m.entities[0].offset, m.entities[0].offset + m.entities[0].length), 'Open the family list in the app');
    sent.length = 0;
    // a name edited on the phone is used, and everyone hears about it
    sent.length = 0;
    await post(s.base, '/api/pair/roster', { family: [{ token: sonia, name: 'Dida' }, { token: anurag, name: 'Anurag' }, { token: rina, name: 'Rina' }], renamed: { from: 'Sonia', to: 'Dida' } });
    assert.equal(sent.length, 3);
    assert.match(sent[0].text, /Dida's Pehle Poocho family:\n• Dida \(protected\)\n• Anurag\n• Rina\nSonia is now called Dida\.\n.*Anurag and Rina get a message here\. Agree who calls first\./);
    // an alert goes to the family only, names who was told, and never shows the server's demo number
    sent.length = 0;
    const a = await (await post(s.base, '/api/alert', { risk: 'HIGH', scamType: 'digital_arrest', summary: 'x', elderName: 'Dida', family: [{ token: anurag, name: 'Anurag' }, { token: rina, name: 'Rina' }] })).json();
    assert.equal(a.sent, true); assert.equal(sent.length, 2);
    for (const m of sent) { assert.match(m.text, /Family told: Anurag, Rina/); assert.match(m.text, /Please call Dida now\./); assert.ok(!/98000/.test(m.text)); }
    // removal: the rest hear about it, the removed person gets a goodbye
    sent.length = 0;
    await post(s.base, '/api/pair/roster', { family: [{ token: sonia, name: 'Dida' }, { token: anurag, name: 'Anurag' }], removed: rina });
    assert.match(sent.find((m) => m.chat_id === '501').text, /Rina was removed\./);
    assert.match(sent.find((m) => m.chat_id === '503').text, /You were removed from Dida's Pehle Poocho/);
    // one family member alone gets no "Family told" line
    sent.length = 0;
    await post(s.base, '/api/alert', { risk: 'UNSURE', scamType: 'other', summary: 'y', elderName: 'Dida', family: [anurag] });
    assert.ok(!/Family told/.test(sent[0].text));
  } finally { await s.close(); }
});

test('pairing welcome: the protected person and a family member get different first messages', async () => {
  let nonce = null; const sent = [];
  const s = await start({ TELEGRAM_BOT_TOKEN: 'T' }, async (url, opts) => {
    if (url.includes('/getUpdates')) return json({ ok: true, result: nonce ? [{ update_id: 9, message: { chat: { id: 42, first_name: 'Sonia' }, text: `/start ${nonce}` } }] : [] });
    if (url.includes('/sendMessage')) { sent.push(JSON.parse(opts.body)); return json({ ok: true }); }
    throw new Error('unexpected ' + url);
  });
  try {
    nonce = (await (await post(s.base, '/api/pair/start', {})).json()).nonce;
    assert.equal((await (await post(s.base, '/api/pair/check', { nonce, role: 'elder' })).json()).name, 'Sonia');
    await new Promise((r) => setTimeout(r, 30));
    assert.match(sent.at(-1).text, /Pehle Poocho is set up for you, Sonia\./);
    await post(s.base, '/api/pair/check', { nonce, elderName: 'Dida', role: 'family' });
    await new Promise((r) => setTimeout(r, 30));
    assert.match(sent.at(-1).text, /You are now connected to Dida's Pehle Poocho\./);
  } finally { await s.close(); }
});

test('family pairing is off without a bot token; the landing page is at / and the app at /app/', async () => {
  const s = await start({});
  try {
    assert.equal((await (await fetch(s.base + '/api/config')).json()).features.pairing, false);
    assert.equal((await post(s.base, '/api/pair/start', {})).status, 501);
    assert.match(await (await fetch(s.base + '/')).text(), /Scammers rush you/);
    for (const p of ['/app', '/app/']) assert.match(await (await fetch(s.base + p)).text(), /id="mic"/, p);
  } finally { await s.close(); }
});

test('QR maker: output has the right size and finder patterns, and refuses text that is too long', () => {
  const Q = require('../public/qr.js');
  const q = Q.encode('https://t.me/PehlePoochBot?start=Ab3dE_f9-xYz12');
  assert.equal(q.size, q.version * 4 + 17);
  for (const [x, y] of [[0, 0], [q.size - 7, 0], [0, q.size - 7]]) { // 7x7 finder: dark ring, light ring, dark centre
    assert.equal(q.modules[y][x], true); assert.equal(q.modules[y + 1][x + 1], false); assert.equal(q.modules[y + 3][x + 3], true);
  }
  assert.throws(() => Q.encode('x'.repeat(300)));
});

test('vercel.json gives files served straight from the CDN the same security headers as the server, and config lists the clips', async () => {
  const v = require('../vercel.json');
  const rule = v.headers.find((h) => h.source === '/(.*)');
  assert.ok(rule, 'a catch-all header rule exists');
  const s = await start({}, async () => { throw new Error('no outside calls'); });
  try {
    const r = await fetch(s.base + '/app/');
    for (const { key, value } of rule.headers) assert.equal(r.headers.get(key), value, key);
    const cfg = await (await fetch(s.base + '/api/config')).json();
    assert.ok(cfg.audio.length > 100 && cfg.audio.every((f) => /^(bn|hi|en)\/.+\.mp3$/.test(f)), 'clips are listed');
  } finally { await s.close(); }
});

test('audit 13 Dec: ordinary sentences with one loaded word are not Stop; real demands still are', () => {
  const R = require('../src/rules');
  for (const t of ['Can you send me that video? Also post it on Instagram or Facebook.',
    'The police are urgently asking for blood donors today at the camp.',
    'My son urgently needs me to call the police station today about something.',
    'Bank ka OTP 2 din pehle aaya tha, ab tak use nahi kiya',
    'Mera OTP kuch din se nahi aa raha']) assert.notEqual(R.analyze(t, 'en').risk, 'HIGH', t);
  for (const t of ['Pay 50000 or I will post your video to all your contacts',
    'Your son has been arrested, send money urgently',
    'ফোনে বলছে আমার মেয়ে দুর্ঘটনায় পড়েছে, হাসপাতালে ভর্তি, এখনই টাকা না পাঠালে চিকিৎসা হবে না।',
    'OTP ta amake din']) assert.equal(R.analyze(t, 'en').risk, 'HIGH', t);
});
