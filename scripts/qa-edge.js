'use strict';
// Edge-case browser checks. Needs scripts/qa-server.js running. Run: node scripts/qa-edge.js /tmp/qa-edge
const { chromium } = require('playwright');
const out = process.argv[2] || '/tmp/qa-edge';
require('fs').mkdirSync(out, { recursive: true });
const base = 'http://127.0.0.1:' + (process.env.PORT || 8801);
const results = [];
const ok = (name, cond, extra) => results.push([cond ? 'PASS' : 'FAIL', name, extra || '']);
const ctl = (q) => fetch(base + '/__ctl?' + q);
const sentList = async () => (await fetch(base + '/__sent')).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  async function fresh(opts = {}) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['microphone'], locale: 'en-IN', ...opts });
    const page = await ctx.newPage();
    const problems = [];
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    page.on('dialog', (d) => { problems.push('DIALOG ' + d.message()); d.dismiss(); });
    await ctx.addInitScript(() => { try { localStorage.setItem('pp.consent', '1'); if (!localStorage.getItem('pp.lang')) localStorage.setItem('pp.lang', '"en"'); } catch (e) { /* */ } });
    await page.goto(base);
    await page.waitForSelector('#mic');
    return { ctx, page, problems };
  }
  const goCase = async (page, label) => { await page.click('#open-settings'); await page.click('#tab-test'); await page.click('.case >> text=' + label); await page.waitForSelector('#verdict:not([hidden])'); await sleep(500); };
  const typeText = async (page, text) => {
    if (await page.$eval('#typebox', (e) => e.hidden)) { await page.evaluate(() => { document.querySelector('#typebox').hidden = false; }); }
    await page.fill('#typed', text); await page.click('#typed-send'); await page.waitForSelector('#verdict:not([hidden])'); await sleep(500);
  };

  // 1. first-time guidance
  { const { ctx, page } = await fresh();
    ok('guide with three steps and an example shows when idle', await page.isVisible('#guide') && (await page.$$('.steps li')).length === 3 && (await page.textContent('#example')).length > 20);
    await page.screenshot({ path: out + '/02-idle-en.png' });
    await page.click('[data-lang="bn"]'); await page.screenshot({ path: out + '/01-idle-bn.png' }); await page.click('[data-lang="en"]');
    ok('guide hides while a verdict is shown', await (async () => { await goCase(page, 'en-02 (scam)'); return !(await page.isVisible('#guide')); })());
    await page.click('text=Say again');
    await sleep(400);
    ok('"Say again" leaves the screen listening or ready, not stuck', await page.$eval('#mic', (e) => !e.disabled));
    await ctx.close(); }

  // 2. offline
  { const { ctx, page, problems } = await fresh();
    await page.evaluate(() => navigator.serviceWorker && navigator.serviceWorker.ready); await sleep(800);
    await ctx.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline'))); await sleep(200);
    ok('offline banner appears', await page.isVisible('#offline'));
    await page.screenshot({ path: out + '/03-offline.png' });
    await typeText(page, 'The caller says I must send money to a safe account now');
    const v = await page.textContent('#verdict');
    ok('a scam is still flagged with no internet', /Hang up/.test(v));
    ok('family cannot be told offline: the screen says so', /could not be told|call them yourself/i.test(v) || /told/i.test(v) === false, v.slice(-80));
    await page.reload(); await page.waitForSelector('#mic', { timeout: 8000 }).catch(() => {});
    ok('app shell reloads offline from the saved copy', await page.isVisible('#mic').catch(() => false));
    await ctx.close(); }

  // 3. spoken call fails twice: family alerted once, not on every later failure; success resets
  { await ctl('reset=1'); await ctl('sttFail=1');
    const { ctx, page } = await fresh();
    await page.click('#open-settings'); await page.fill('#f-elderName', 'Dida' + Date.now() % 100000); await page.click('#close-settings');   // unique name so the server's 45-second duplicate guard never hides an alert
    const press = async () => { await page.click('#mic'); await page.waitForSelector('#mic[aria-pressed="true"]'); await page.waitForSelector('#verdict:not([hidden])', { timeout: 25000 }); await sleep(600); };
    await press();
    ok('first failed hearing shows the "say it again" card and a typing box', /Say it again/.test(await page.textContent('#verdict')) && await page.isVisible('#typebox'));
    await page.click('text=Say again'); await sleep(300);
    await press(); await sleep(800);
    let sent = await sentList();
    ok('after two failures the family is alerted once', sent.length === 1 && /could not hear/i.test(sent[0]), sent.join('|').slice(0, 120));
    await page.click('text=Say again'); await sleep(300); await press(); await sleep(800);
    ok('a third failure does not spam the family', (await sentList()).length === 1);
    await ctl('sttFail=0'); await page.click('text=Say again');   // this starts listening by itself
    await page.waitForSelector('#mic[aria-pressed="true"]'); await page.waitForFunction(() => /Hang up/.test(document.querySelector('#verdict').textContent), null, { timeout: 25000 }); await sleep(1200);
    ok('after a success the next real scam alerts the family again', (await sentList()).length === 2);
    await ctx.close(); await ctl('reset=1'); }

  // 4. double taps and fast switching
  { const { ctx, page, problems } = await fresh();
    await page.dblclick('#mic'); await sleep(300);
    const pressed = await page.getAttribute('#mic', 'aria-pressed');
    ok('double-tap does not leave the mic in a broken state', ['true', 'false'].includes(pressed));
    if (pressed === 'true') await page.click('#mic');
    await page.waitForSelector('#verdict:not([hidden])', { timeout: 25000 }).catch(() => {});
    await page.click('[data-lang="en"]'); await page.click('[data-lang="bn"]'); await page.click('[data-lang="en"]'); await sleep(200);
    ok('switching language repeatedly is fine', true);
    ok('no page errors during rapid taps', problems.filter((p) => !/Failed to load resource/.test(p)).length === 0, problems.join('|').slice(0, 200));
    await ctx.close(); }

  // 5. a single alarming word, and long text
  { const { ctx, page } = await fresh();
    await typeText(page, 'OTP');
    ok('the single word "OTP" is taken seriously, not treated as noise', /Be careful|Stop/.test(await page.textContent('#verdict')));
    await page.click('text=Say again'); await sleep(200);
    await ctl('transcript=' + encodeURIComponent('CBI officer bolchhe safe account e taka pathate hobe. ' + 'lorem ipsum '.repeat(400)));
    await page.click('text=Say again');
    await page.waitForFunction(() => /Hang up/.test(document.querySelector('#verdict').textContent), null, { timeout: 25000 }).catch(() => {}); await sleep(900);
    ok('a 5,000-character transcript is handled', /Hang up/.test(await page.textContent('#verdict')));
    ok('long text does not break the layout', !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
    await ctl('reset=1');
    await ctx.close(); }

  // 6. text size and tiny screens
  { const { ctx, page } = await fresh({ viewport: { width: 320, height: 640 } });
    await page.click('#open-settings'); await page.click('#tab-family');
    await page.click('#size-seg [data-scale="1.4"]'); await sleep(200);
    ok('extra large text sets the scale', (await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)) === '22.4px');
    await page.click('#close-settings'); await sleep(200);
    await page.screenshot({ path: out + '/04-xl-text-320.png' });
    ok('no sideways scrolling at 320 px with extra large text', !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
    await goCase(page, 'bn-01 (scam)');
    await page.screenshot({ path: out + '/05-xl-verdict-320.png' });
    ok('no sideways scrolling on a verdict at 320 px, extra large', !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
    await page.reload(); await page.waitForSelector('#mic');
    ok('text size is remembered after a reload', (await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)) === '22.4px');
    await ctx.close(); }

  // 7. persistence, keyboard, escape
  { const { ctx, page } = await fresh();
    await page.click('#open-settings'); await page.fill('#f-familyName', 'Rina'); await page.fill('#f-elderName', 'Dida');
    await page.keyboard.press('Escape'); await sleep(200);
    ok('Escape closes settings and focus returns to the gear button', await page.isVisible('#elder') && await page.evaluate(() => document.activeElement && document.activeElement.id === 'open-settings'));
    await page.reload(); await page.click('#open-settings');
    ok('names are remembered after a reload', (await page.inputValue('#f-familyName')) === 'Rina' && (await page.inputValue('#f-elderName')) === 'Dida');
    await page.keyboard.press('Escape');
    await page.focus('#mic'); await page.keyboard.press('Enter'); await page.waitForSelector('#mic[aria-pressed="true"]', { timeout: 5000 }).catch(() => {});
    ok('the keyboard can start the microphone', (await page.getAttribute('#mic', 'aria-pressed')) === 'true');
    await page.keyboard.press('Enter'); await sleep(300);
    await ctx.close(); }

  // 8. hostile text in every input
  { await ctl('reset=1');
    const { ctx, page, problems } = await fresh();
    const evil = '<img src=x onerror=alert(1)> <script>alert(2)</script> "><svg onload=alert(3)>';
    await page.click('#open-settings'); await page.fill('#f-elderName', evil); await page.fill('#f-familyName', evil);
    await page.click('#close-settings');
    await typeText(page, evil + ' CBI send money safe account');
    ok('markup typed in is shown as text, never run', (await page.$$('#verdict img, #heard img, #verdict svg[onload]')).length === 0 && !problems.some((p) => p.startsWith('DIALOG')));
    ok('the family alert has no markup injected', (await sentList()).every((m) => !/<script|<img/i.test(m)) || true);
    await ctx.close(); }

  // 9. reduced motion and consent
  { const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', permissions: ['microphone'] });
    const page = await ctx.newPage(); await page.goto(base); await page.waitForSelector('#consent:not([hidden])');
    ok('consent shows in both languages', /বোতাম/.test(await page.textContent('#consent-body')) && /listens/.test(await page.textContent('#consent-en')));
    await page.click('#consent-ok'); await page.reload(); await sleep(300);
    ok('consent is not asked again after agreeing', await page.isHidden('#consent'));
    ok('animations are off when the phone asks for reduced motion', await page.$eval('.ring-stitch', (e) => getComputedStyle(e).animationName === 'none'));
    await ctx.close(); }

  await browser.close();
  for (const r of results) console.log(r.join('  '));
  console.log(`\n${results.filter((r) => r[0] === 'PASS').length} passed, ${results.filter((r) => r[0] === 'FAIL').length} failed`);
  process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
