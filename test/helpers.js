'use strict';
const http = require('http');
const { loadConfig } = require('../src/config');
const { createApp } = require('../src/app');

async function start(env = {}, upstream = async () => { throw new Error('unexpected upstream call'); }) {
  const config = loadConfig(env, null);
  const calls = [];
  const app = createApp({ config, fetch: async (url, opts) => { calls.push({ url: String(url), opts }); return upstream(String(url), opts); } });
  const server = http.createServer(app.handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, calls, app, config, close: () => new Promise((r) => server.close(r)) };
}
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const post = (base, path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
module.exports = { start, json, post };
