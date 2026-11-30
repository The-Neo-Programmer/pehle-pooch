// node bakeoff/score.js results.json
// Scores each speech provider: how close the transcript is to what was said,
// and whether the rules layer reaches the right verdict on the transcript.
const fs = require('fs');
const path = require('path');
const { analyze, norm } = require('../src/rules');
const dev = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(__dirname, '../data/dev.json'), 'utf8')).map((r) => [r.id, r]));
const rows = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
function lev(a, b) {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
const groups = {};
for (const r of rows) {
  const ref = dev[r.id]; if (!ref) continue;
  const a = norm(ref.text), h = norm(r.transcript || '');
  const sim = r.error ? 0 : 1 - lev(a, h) / Math.max(a.length, 1);
  const risk = analyze(r.transcript || '').risk;
  const key = `${r.provider} | ${ref.lang} | ${r.noisy ? 'noisy' : 'clean'}`;
  const g = (groups[key] ||= { n: 0, sim: 0, sec: 0, scams: 0, caught: 0, ordinary: 0, falseAlarm: 0, errors: 0 });
  g.n++; g.sim += Math.max(sim, 0); g.sec += r.seconds; if (r.error) g.errors++;
  if (ref.label === 'scam') { g.scams++; if (risk === 'HIGH') g.caught++; }
  if (ref.label === 'ordinary') { g.ordinary++; if (risk === 'HIGH') g.falseAlarm++; }
}
console.log('provider | language | audio : clips, text similarity, seconds per clip, scams caught, false alarms, errors');
for (const [k, g] of Object.entries(groups).sort()) {
  console.log(`${k} : ${g.n} clips, sim ${(g.sim / g.n * 100).toFixed(0)}%, ${(g.sec / g.n).toFixed(1)}s, scams caught ${g.caught}/${g.scams}, false alarms ${g.falseAlarm}/${g.ordinary}, errors ${g.errors}`);
}
