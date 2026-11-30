'use strict';
// Browser check with Playwright: loads the app, runs a fake microphone through it, checks for console and CSP errors, takes screenshots.
const { chromium } = require('playwright');
const out = process.argv[2] || '/tmp/qa';
require('fs').mkdirSync(out, { recursive: true });
const base = 'http://127.0.0.1:' + (process.env.PORT || 8801);
const results = [];
const ok = (name, cond, extra) => { results.push([cond ? 'PASS' : 'FAIL', name, extra || '']); };

(async () => {
  await fetch(base + '/__ctl?reset=1');
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['microphone'], locale: 'en-IN' });
  const page = await ctx.newPage();
  const problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));

  await page.goto(base);
  await page.waitForSelector('#consent:not([hidden])');
  ok('consent notice shows on first visit', true);
  await page.screenshot({ path: out + '/01-consent-bn.png' });
  await page.click('#consent-ok');
  await page.click('[data-lang="en"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: out + '/02-elder-idle-en.png' });

  // fake microphone -> server speech -> check -> alert
  await page.click('#mic');
  await page.waitForSelector('#mic[aria-pressed="true"]');
  ok('mic starts listening', true);
  await page.screenshot({ path: out + '/03-listening-en.png' });
  await page.waitForSelector('#verdict:not([hidden])', { timeout: 20000 });
  await page.waitForFunction(() => /told/i.test(document.querySelector('#verdict').textContent), null, { timeout: 8000 }).catch(() => {});
  const verdict = await page.textContent('#verdict');
  ok('spoken call reaches a HIGH verdict', /Hang up/.test(verdict) && /Stop/.test(verdict), verdict.slice(0, 90));
  ok('family alert reported as sent', /family has been told/i.test(verdict));
  ok('verdict card is red (high)', await page.$eval('#verdict', (e) => e.classList.contains('high')));
  ok('1930 button present', (await page.$$('a[href="tel:1930"]')).length === 1);
  await page.screenshot({ path: out + '/04-verdict-high-en.png' });
  const sent = await (await fetch(base + '/__sent')).json();
  ok('telegram message built without the transcript', sent.length === 1 && !/bolben|kauke/i.test(sent[0]) && /Dida/.test(sent[0]), JSON.stringify(sent[0]).slice(0, 160));

  // settings, try-it case that needs the model (ambiguous -> raised)
  await page.click('#open-settings');
  await page.click('#tab-family'); await page.fill('#f-familyName', 'Rina'); await page.fill('#f-familyPhone', '+91 98765 43210');
  await page.screenshot({ path: out + '/05-settings-family.png', fullPage: true });
  await page.click('#tab-test');
  await page.waitForSelector('.case');
  ok('test cases loaded', (await page.$$('.case')).length === 18);
  await page.screenshot({ path: out + '/06-settings-test.png' });
  await page.click('.case >> text=bn-10 (ambiguous)');
  await page.waitForSelector('#verdict:not([hidden])');
  await page.waitForFunction(() => document.querySelector('#verdict .checking') === null, null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(600);
  ok('a case the rules are unsure about is raised by the model', await page.$eval('#verdict', (e) => e.classList.contains('high')), (await page.textContent('#verdict')).slice(0, 60));
  ok('call-family button uses the saved number', (await page.$$('a[href="tel:+919876543210"]')).length === 1);

  // ordinary case never gets "safe"
  await page.click('#open-settings'); await page.click('#tab-test');
  await page.click('.case >> text=en-04 (ordinary)');
  await page.waitForSelector('#verdict:not([hidden])'); await page.waitForTimeout(800);
  const ordinary = await page.textContent('#verdict');
  ok('ordinary call is not shown as a scam and never as "safe"', !/scam/i.test(ordinary) && !/\bsafe\b/i.test(ordinary), ordinary.slice(0, 80));
  ok('no family alert for an ordinary call', (await (await fetch(base + '/__sent')).json()).length === 2);
  await page.screenshot({ path: out + '/07-ordinary-or-ask-en.png' });

  // log
  await page.click('#open-settings'); await page.click('#tab-log');
  ok('log lists the checks', (await page.$$('#log li')).length >= 3);
  await page.screenshot({ path: out + '/08-log.png', fullPage: true });
  await page.click('#close-settings');

  // Bengali layout
  await page.click('[data-lang="bn"]');
  await page.click('#open-settings'); await page.click('#tab-test'); await page.click('.case >> text=bn-01 (scam)');
  await page.waitForSelector('#verdict:not([hidden])'); await page.waitForTimeout(800);
  await page.screenshot({ path: out + '/09-verdict-bn.png' });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  ok('no sideways scrolling at 390px wide', !overflow);

  // small phone
  await page.setViewportSize({ width: 320, height: 640 });
  await page.waitForTimeout(200);
  ok('no sideways scrolling at 320px wide', !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
  await page.screenshot({ path: out + '/10-small-320.png' });

  // manifest + service worker
  ok('manifest served', (await page.evaluate(() => fetch('/manifest.webmanifest').then((r) => r.ok))));
  const noisy = problems.filter((p) => !/favicon|Failed to load resource.*(404|501)|speechSynthesis|AudioContext/i.test(p));
  ok('no console errors or CSP violations', noisy.length === 0, noisy.join(' | ').slice(0, 300));
  await browser.close();
  for (const r of results) console.log(r.join('  '));
  process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
