// Rules-only evaluation. Usage: node eval.js data/a.json [data/b.json ...]
// Prints misses, false alarms and per-language recall. Exit code 1 if any file has an ordinary -> HIGH
// false alarm or a scam left with no warning at all (ASK), so CI catches regressions.
const fs = require('fs');
const { analyze } = require('./src/rules');
function run(file) {
  const rows = JSON.parse(fs.readFileSync(file, 'utf8'));
  const out = { total: rows.length, missedScams: [], falseAlarms: [], ambiguousAsk: [], counts: {}, byLang: {} };
  for (const r of rows) {
    const a = analyze(r.text);
    out.counts[r.label] = (out.counts[r.label] || 0) + 1;
    const L = (out.byLang[r.lang] ||= { scam: 0, high: 0, ordinary: 0, fa: 0 });
    if (r.label === 'scam') { L.scam++; if (a.risk === 'HIGH') L.high++; }
    if (r.label === 'ordinary') { L.ordinary++; if (a.risk === 'HIGH') L.fa++; }
    if (r.label === 'scam' && a.risk !== 'HIGH') out.missedScams.push({ id: r.id, lang: r.lang, risk: a.risk, flags: a.flags });
    if (r.label === 'ordinary' && a.risk === 'HIGH') out.falseAlarms.push({ id: r.id, lang: r.lang, flags: a.flags });
    if (r.label === 'ambiguous' && a.risk === 'ASK') out.ambiguousAsk.push({ id: r.id, lang: r.lang });
  }
  return out;
}
const files = process.argv.slice(2);
let bad = false;
for (const f of files) {
  const o = run(f);
  console.log('\n== ' + f + ' ==');
  console.log('counts', JSON.stringify(o.counts));
  console.log(`scams missed (not HIGH): ${o.missedScams.length} of ${o.counts.scam || 0}`);
  o.missedScams.forEach((m) => console.log('  missed', JSON.stringify(m)));
  console.log(`false alarms (ordinary -> HIGH): ${o.falseAlarms.length} of ${o.counts.ordinary || 0}`);
  o.falseAlarms.forEach((m) => console.log('  false alarm', JSON.stringify(m)));
  console.log(`ambiguous with no warning at all: ${o.ambiguousAsk.length} of ${o.counts.ambiguous || 0}`);
  o.ambiguousAsk.forEach((m) => console.log('  ambiguous->ASK', JSON.stringify(m)));
  console.log('per language (scams HIGH / ordinary->HIGH):', Object.entries(o.byLang)
    .map(([l, v]) => `${l} ${v.high}/${v.scam}${v.ordinary ? ` fa ${v.fa}/${v.ordinary}` : ''}`).join(' · '));
  if (o.falseAlarms.length || o.missedScams.some((m) => m.risk === 'ASK') && !/external/.test(f)) bad = true;
}
process.exitCode = bad ? 1 : 0;
