'use strict';
// Runs the real app with fake upstream services, so the whole screen can be tried with no keys and no spend.
const http = require('http');
const { loadConfig } = require('../src/config');
const { createApp } = require('../src/app');
const env = { SARVAM_API_KEY: 'x', ANTHROPIC_API_KEY: 'x', TELEGRAM_BOT_TOKEN: 'x', TELEGRAM_CHAT_ID: '1',
  FAMILY_NAME: process.env.QA_FAMILY || '', ELDER_NAME: 'Dida' };
const sent = [];
const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
const fake = async (url, opts) => {
  if (url.includes('sarvam')) return json({ transcript: process.env.QA_TRANSCRIPT || 'Ekjon bolchhe CBI theke, safe account e taka pathate hobe, kauke bolben na' });
  if (url.includes('anthropic')) {
    const user = JSON.parse(opts.body).messages[0].content;
    const risk = /ডেলিভারি/.test(user) ? 'HIGH' : 'NO_SIGN'; // pretend the model only raises the delivery-person case
    return json({ content: [{ type: 'text', text: JSON.stringify({ risk, scam_type: 'other', red_flags: ['unusual request'], summary: 'Caller wants personal details.' }) }], usage: { input_tokens: 1400, output_tokens: 90 } });
  }
  if (url.includes('telegram')) { sent.push(JSON.parse(opts.body).text); return json({ ok: true }); }
  throw new Error('unexpected ' + url);
};
const app = createApp({ config: loadConfig(env, null), fetch: fake });
const server = http.createServer((req, res) => (req.url === '/__sent' ? res.end(JSON.stringify(sent)) : app.handler(req, res)));
server.listen(Number(process.env.PORT || 8801), '127.0.0.1', () => console.log('qa server ready'));
