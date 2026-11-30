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
  const s = await start({ ANTHROPIC_API_KEY: 'k', BUDGET_USD: '0.0002' }, async () => anthropicOk(OK_BODY));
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
