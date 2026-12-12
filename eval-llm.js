// Runs the full rules + LLM decision on every case the rules alone do not mark HIGH.
// Uses real API calls (Groq free tier). Usage: node eval-llm.js data/file.json [...]
const fs = require('fs');
const { loadConfig } = require('./src/config');
const rules = require('./src/rules');
const { createLlm, combine } = require('./src/llm');
const cfg = loadConfig(process.env, '.env');
cfg.llm.dailyCap = 100000;
const llm = createLlm(cfg.llm);
if (!llm.enabled()) { console.log('no LLM key set'); process.exit(1); }
(async () => {
  for (const file of process.argv.slice(2)) {
    const rows = JSON.parse(fs.readFileSync(file, 'utf8'));
    const tally = { scam: 0, scamHighRules: 0, scamHighFinal: 0, ord: 0, ordHighFinal: 0, llmCalls: 0, llmFail: 0, ms: [] , byProvider: {} };
    const misses = [];
    for (const r of rows) {
      const a = rules.analyze(r.text);
      let fin = a.risk;
      if (a.risk !== 'HIGH') {
        const l = await llm.check(r.text, a, r.lang === 'bn' || r.lang === 'banglish' ? 'bn' : r.lang === 'en' ? 'en' : 'hi');
        tally.llmCalls++;
        if (l.ok) { tally.ms.push(l.ms); tally.byProvider[l.provider] = (tally.byProvider[l.provider] || 0) + 1; } else tally.llmFail++;
        fin = combine(a, l).risk;
        await new Promise((res) => setTimeout(res, Number(process.env.EVAL_GAP_MS || 6000))); // stay under the free tier's 8K tokens/minute
      }
      if (r.label === 'scam') { tally.scam++; if (a.risk === 'HIGH') tally.scamHighRules++; if (fin === 'HIGH') tally.scamHighFinal++; else misses.push(`${r.id} ${fin} ${r.text.slice(0, 90)}`); }
      if (r.label === 'ordinary') { tally.ord++; if (fin === 'HIGH') { tally.ordHighFinal++; misses.push(`FA ${r.id} ${r.text.slice(0, 90)}`); } }
    }
    tally.ms.sort((x, y) => x - y);
    const p = (q) => tally.ms[Math.floor((tally.ms.length - 1) * q)] || 0;
    console.log(`\n== ${file}\nscams HIGH: rules ${tally.scamHighRules}/${tally.scam}, rules+LLM ${tally.scamHighFinal}/${tally.scam}` +
      ` | ordinary->HIGH ${tally.ordHighFinal}/${tally.ord} | LLM calls ${tally.llmCalls}, failed ${tally.llmFail}, p50 ${p(0.5)} ms, p90 ${p(0.9)} ms ${JSON.stringify(tally.byProvider)}`);
    misses.forEach((m) => console.log('  ' + m));
  }
})();
