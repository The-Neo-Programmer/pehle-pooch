# Pehle Pooch ("Ask First")

**A voice scam shield for elders and their families.** When a stranger on the phone claims to be the police, the CBI or a bank, and demands money or an OTP, an older person can press one big button and say, in Bengali or English, what the caller wants. Within seconds the app answers with a fixed, human-reviewed reply ("This matches a known scam. Hang up. Do not send any money.") and tells a family member.

It never says anything is "safe". The most reassuring thing it can say about a call it cannot judge is: "I am not sure. Do not send money or share any OTP."

Built for the Scaler × Wispr Flow hackathon "India Runs on Voice". Version 1.2.0.

---

## Start it in two minutes (no keys needed)

You need **one** of these two things installed: Docker, or Node.js 20 or newer.

**With Docker (recommended):**

```bash
git clone <this repository's URL>
cd pehle-pooch
docker compose up --build
```

**With Node.js (no installs, no build step):**

```bash
git clone <this repository's URL>
cd pehle-pooch
node server.js
```

Then open **http://localhost:8787** in Chrome. The microphone works on `localhost`; on any other address it needs `https://`.

With no keys at all, the app still does the important part: the keyword rules run, the browser's own speech recognition listens (Chrome), and the fixed replies appear as large captions. Each key you add switches on one more feature (see "Settings" below). The start-up message in the terminal tells you which features are on.

### What to try (about 2 minutes)

1. Press the big round button and say: *"A man says he is from the police and my Aadhaar is linked to a crime, I must move money to a safe account."* You get a red **Stop.** card with a Call 1930 button.
2. Switch the language (top right, **বাংলা** / **English**) and press **Hear again** to hear the reply read aloud.
3. Open the gear icon, then **Try it**. There are 18 fictional example sentences in Bengali, Romanised Bengali, English and mixed speech. One tap runs each through the same check. Nothing needs a microphone.
4. Open **Family** in the same screen to see where the family contact's name and number go, and to change the text size.
5. Open **Log** to see each check, how it was decided, and how long it took.

If the microphone is blocked or there is no speech recognition in your browser, a large typing box appears and the same checks run on what you type.

---

## Settings (environment variables)

Every setting is optional. Copy `.env.example` to `.env`, fill in what you have, and leave the rest as `__PLACEHOLDER__` or blank. A blank or placeholder value simply turns that feature off. Docker Compose reads `.env` automatically; with `node server.js` the app reads `.env` itself.

| Setting | What it switches on | Where to get it | If left blank |
| --- | --- | --- | --- |
| `ANTHROPIC_API_KEY` | A small AI model reads cases the rules are unsure about. It can only raise a warning, never lower one. | console.anthropic.com → API keys | Rules only |
| `ANTHROPIC_MODEL` | Which AI model to use. Default `claude-haiku-5-5`. | n/a | Default |
| `BUDGET_USD` | Hard stop on AI spending (default `0.40`). Counted from the usage Anthropic reports. | n/a | Default |
| `SARVAM_API_KEY` | Server-side speech to text for Bengali, English and mixed speech. | dashboard.sarvam.ai (₹100 free credit at sign-up) | Next provider |
| `GROQ_API_KEY` | Backup speech to text (Whisper). | console.groq.com → API keys (free tier) | Next provider |
| `STT_ORDER` | Order to try speech providers. Default `sarvam,groq`. | n/a | Default |
| `SARVAM_STT_MODEL`, `SARVAM_STT_MODE` | Sarvam model (`saaras:v4`) and mode (`transcribe`, or `codemix` for mixed speech). | n/a | Defaults |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Real family alerts on Telegram. | @BotFather in Telegram; see `docs/SETUP.md` | No alerts; the screen says so |
| `ELDER_NAME`, `ELDER_PHONE`, `FAMILY_NAME`, `FAMILY_PHONE` | Names and numbers in alerts and on the Call buttons. Can also be typed in the Family tab. | Yours. Use made-up numbers for demos. | Generic wording, no Call button |
| `PORT`, `HOST`, `TRUST_PROXY` | Where the server listens. Set `TRUST_PROXY=1` only behind a proxy you control. | n/a | `8787`, `0.0.0.0`, `0` |
| `ALERT_PER_HOUR`, `DAILY_CHECK_CAP`, `BREAKER_AFTER`, `BREAKER_SECONDS`, `STT_TIMEOUT_MS` | Limits and safety breakers. | n/a | Safe defaults |

The full list, with comments, is in `.env.example`. **Never commit `.env`.** It is already listed in `.gitignore`.

Step-by-step instructions for getting each key are in [`docs/SETUP.md`](docs/SETUP.md).

---

## How one check works

```
 Elder speaks ─► Hear ─► Check, fast ─► Understand ─► Confirm ─► Act ─► Show
                 speech   keyword        small AI      fixed       family   elder
                 to text  rules          model          reply       alert    screen
```

| Step | What happens | Where |
| --- | --- | --- |
| Hear | Speech becomes text: Sarvam, then Groq Whisper, then the browser's own recognition, then a typing box. | `src/stt.js`, `public/app.js` |
| Check, fast | Keyword rules in Bengali script, Romanised Bengali and English give HIGH, UNSURE or ASK in milliseconds, in the browser. | `src/rules.js` |
| Understand | A small AI model looks at cases the rules are unsure about. It can raise a warning, never lower one. | `src/llm.js` |
| Confirm | The reply is a fixed template in the elder's language, with English captions. The model never writes what the elder hears. | `src/templates.js` |
| Act | Telegram message to the family: who, how sure, what it looks like. No transcript, no audio. | `src/alert.js` |
| Show | Elder screen, Family tab, Try-it cases, and a Log tab. | `public/` |

Every level means something specific:

- **HIGH** ("Stop."): the words match a known scam pattern. Hang up, do not send money. The family is alerted.
- **UNSURE** ("Be careful."): something is off. Do not send money or share an OTP; call family first.
- **ASK**: nothing clear yet. The app asks one question: is the caller asking for money, an OTP or an app install?

There is no "safe" level on purpose. More detail is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Tests

```bash
npm test                                         # 33 tests: rules, AI check, spend cap, breakers, speech, alerts, limits, headers
node eval.js data/dev.json data/heldout.json     # scam rules against the two test sets
node scripts/stress.js                           # fuzzing, regex timing, load, hostile requests, alert flood
PORT=8801 node scripts/qa-server.js &            # the real app with fake services, no keys, no spend
node scripts/qa.js /tmp/qa                       # 17 browser checks with a fake microphone (needs Playwright)
node scripts/qa-edge.js /tmp/qa-edge             # 29 edge-case browser checks (needs Playwright)
```

`npm test` needs nothing installed. The two browser runs need [Playwright](https://playwright.dev) with Chromium, which is a development tool and not needed to run the app.

What the tests show, honestly: on the two written test sets (40 sentences in total, written by the builder) the rules miss 0 scams and raise 0 false alarms. The held-out set's **first, untuned run** missed 3 of 12 scams, which is why the rules were then improved (`results-heldout-first-run.txt`). Treat accuracy as "in our scripted test" until it is measured on real recordings.

---

## Safety and privacy decisions

- The model can only raise a risk. The final risk is the higher of the rules and the model. A model answer of `NO_SIGN` leaves the rules' result as it was and is never shown as "safe".
- Replies are fixed templates. The model's text goes only into the family alert summary, after links, long numbers and markup are stripped.
- The transcript is treated as untrusted. The model is told to ignore instructions inside it, and it cannot change what the elder hears anyway.
- **No audio is stored.** It is held in memory for one request and sent to the speech service. Transcripts are not written to disk or to the server log. The Log tab lives in the browser tab only.
- Alerts exclude the transcript. They carry the elder's name, the level, a one-line description and the time.
- Rate limits per visitor, request size limits, a daily cap and a spend cap on the model, strict Content-Security-Policy, no third-party scripts or fonts.
- Circuit breakers stop a failing speech or AI service from slowing every check, and a global hourly cap stops anyone flooding a family's chat with alerts.

---

## Known limits, so nobody is surprised

- The keyword rules were written and tested on sentences written by the builder. Real speech and real scammers will differ.
- Every outside service (Sarvam, Groq, Anthropic, Telegram) is faked in the automated tests. The Sarvam request matches Sarvam's public API reference as of 29 Nov 2026, but this build has not yet been run against live services with real keys. `bakeoff/bakeoff.py` is the first real test of speech accuracy.
- The Bengali wording in `public/i18n.js` and `src/templates.js` should be read aloud by a native speaker, and the family should adjust anything that does not sound natural.
- One Telegram chat receives all alerts. Several families would need accounts, a database and per-family settings.
- The app listens only when asked. It does not listen to phone calls, which would raise consent and data-protection questions (India's DPDP Act among them) that need legal advice.
- It is a prototype, not a certified safety product. Every warning includes the 1930 cybercrime helpline button, and the family is told, so a human stays in the loop.
- Languages today: Bengali and English, including mixed speech.

---

## Deploy

Any host that runs Node or Docker works. The `Dockerfile` runs as a non-root user with a health check at `/healthz`. Put the variables from `.env.example` in the host's secret settings, never in the image, and set `TRUST_PROXY=1` when the host puts a proxy in front. Walk-through: [`docs/SETUP.md`](docs/SETUP.md#deploy-it-so-anyone-can-open-a-link).

---

## Project layout

```
server.js            starts the server and prints which features are on
src/                 rules, templates, AI check, speech, alerts, config, limits, routes
public/              the app (HTML, CSS, JS, icons, service worker, manifest)
data/                18 development and 22 held-out test sentences (all fictional)
test/                33 automated tests
scripts/             browser QA, stress test, optional TTS pre-render
bakeoff/             compares Sarvam and Groq on recorded clips
docs/                setup, architecture, troubleshooting, demo video, submission checklist
Dockerfile, docker-compose.yml, .env.example
```

## More documentation

| File | Read it when |
| --- | --- |
| [`docs/SETUP.md`](docs/SETUP.md) | You want to get keys, switch on real speech and alerts, or put it online |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | You want to know how it works or change it |
| [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md) | Something does not work |
| [`docs/DEMO-VIDEO.md`](docs/DEMO-VIDEO.md) | You are recording the walkthrough video |
| [`docs/SUBMISSION-CHECKLIST.md`](docs/SUBMISSION-CHECKLIST.md) | You are submitting to the hackathon |

---

## Changelog

**1.2.0** Docker Compose support (`docker compose up --build` works from a fresh clone with no keys). Sarvam default model updated to `saaras:v4` with explicit language auto-detect. Full documentation set. MIT licence.

**1.1.0** Self-explaining first screen, text-size setting, optional beep and vibration, offline banner, clearer microphone errors. Fixed apostrophe and invisible-character bugs that hid scam phrases from the rules; fixed a crash on a JSON `null` body; added an hourly cap on family alerts and circuit breakers on failing services.

**1.0.0** First complete app: elder screen, family settings, log, rules, AI check, speech chain, Telegram alerts.

## Licence

MIT. See `LICENSE`.
