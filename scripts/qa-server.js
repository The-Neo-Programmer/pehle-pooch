'use strict';
// Runs the real app with fake upstream services, so the whole screen can be tried with no keys and no spend.
const http = require('http');
const { loadConfig } = require('../src/config');
const { createApp } = require('../src/app');
const env = { SARVAM_API_KEY: 'x', ANTHROPIC_API_KEY: 'x', TELEGRAM_BOT_TOKEN: 'x', TELEGRAM_CHAT_ID: '1',
  FAMILY_NAME: process.env.QA_FAMILY || '', ELDER_NAME: 'Dida', RATE_CHECK_PER_MIN: '10000', RATE_TRANSCRIBE_PER_MIN: '10000', RATE_ALERT_PER_MIN: '10000', ALERT_PER_HOUR: '10000' };
const sent = [];
const ctl = { sttFail: false, transcript: null, alertFail: false };
const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
const fake = async (url, opts) => {
  if (url.includes('sarvam') && ctl.sttFail) return new Response('{}', { status: 500 });
  if (url.includes('sarvam')) return json({ transcript: ctl.transcript || process.env.QA_TRANSCRIPT || 'Ekjon bolchhe CBI theke, safe account e taka pathate hobe, kauke bolben na' });
  if (url.includes('anthropic')) {
    const user = JSON.parse(opts.body).messages[0].content;
    const risk = /ডেলিভারি/.test(user) ? 'HIGH' : 'NO_SIGN'; // pretend the model only raises the delivery-person case
    return json({ content: [{ type: 'text', text: JSON.stringify({ risk, scam_type: 'other', red_flags: ['unusual request'], summary: 'Caller wants personal details.' }) }], usage: { input_tokens: 1400, output_tokens: 90 } });
  }
  if (url.includes('telegram') && ctl.alertFail) return new Response('{}', { status: 500 });
  if (url.includes('telegram')) { sent.push(JSON.parse(opts.body).text); return json({ ok: true }); }
  throw new Error('unexpected ' + url);
};
const app = createApp({ config: loadConfig(env, null), fetch: fake });
const server = http.createServer((req, res) => {
  if (req.url === '/__sent') return res.end(JSON.stringify(sent));
  if (req.url.startsWith('/__ctl')) {
    const q = new URL(req.url, 'http://x').searchParams;
    if (q.has('sttFail')) ctl.sttFail = q.get('sttFail') === '1';
    if (q.has('alertFail')) ctl.alertFail = q.get('alertFail') === '1';
    if (q.has('transcript')) ctl.transcript = q.get('transcript') || null;
    if (q.has('reset')) { sent.length = 0; ctl.sttFail = false; ctl.alertFail = false; ctl.transcript = null; }
    return res.end('ok');
  }
  return app.handler(req, res);
});
server.listen(Number(process.env.PORT || 8801), '127.0.0.1', () => console.log('qa server ready'));
