'use strict';
// Copies the files that both the server and the browser run (src/ is the single source of truth)
// into public/, so static hosting (Vercel) serves the same code the server tests.
// `npm test` fails if the copies drift: run `npm run build:shared` after editing src/rules.js, src/templates.js or src/practice.js.
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const SHARED = [['src/rules.js', 'public/rules.js'], ['src/templates.js', 'public/templates.js'], ['src/practice.js', 'public/practice.js'], ['data/dev.json', 'public/testcases.json']];
if (require.main === module) {
  for (const [from, to] of SHARED) {
    fs.copyFileSync(path.join(ROOT, from), path.join(ROOT, to));
    console.log(`${from} -> ${to}`);
  }
}
module.exports = { SHARED };
