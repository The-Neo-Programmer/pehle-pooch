'use strict';
const http = require('http');
const { loadConfig } = require('./src/config');
const { createApp } = require('./src/app');

const config = loadConfig();
const quiet = process.env.QUIET === '1';
const app = createApp({ config, log: (o) => { if (!quiet && o.level === 'error') console.error(JSON.stringify(o)); else if (!quiet && process.env.ACCESS_LOG === '1') console.log(JSON.stringify(o)); } });

const server = http.createServer(app.handler);
server.requestTimeout = 30000;
server.headersTimeout = 10000;
server.listen(config.port, config.host, () => {
  const on = (b) => (b ? 'on' : 'off (placeholder or missing)');
  console.log(`Pehle Pooch listening on http://localhost:${config.port}`);
  console.log(`  Speech (server): ${on(app.stt.configured().length)}  [${app.stt.configured().join(', ') || 'browser fallback only'}]`);
  console.log(`  Claude check:    ${on(app.llm.enabled())}  [model ${config.anthropic.model}, budget $${config.anthropic.budgetUsd}]`);
  console.log(`  Family alerts:   ${on(app.alerts.enabled())}`);
  console.log('  The rules layer always runs, so the app still warns without any keys.');
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)));
