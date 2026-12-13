# Pehle Poocho ("Ask First")

**A voice scam shield for elders and their families.** When a stranger on the phone claims to be the police, the CBI or a bank, and demands money or an OTP, an older person can press one big button and say, in Bengali, Hindi or English (or a mix), what the caller wants. Within seconds the app answers out loud with a fixed, human-reviewed reply ("This matches a known scam. Hang up. Do not send any money."), says why, and tells the family on Telegram.

It never says anything is "safe". The most reassuring thing it can say about a call it cannot judge is: "I am not sure. Do not send money or share any OTP."

Built for the Scaler × Wispr Flow hackathon "India Runs on Voice". Version 2.0.0-beta.8 (v3.8.1). Live at https://pehle-poocho.vercel.app (landing page), https://pehle-poocho.vercel.app/app/ (the app) and https://pehle-poocho.vercel.app/abhyas/ (a practice call, linked from the landing page).

---

## Start it in two minutes (no keys needed)

You need **one** of these two things installed: Docker, or Node.js 20 or newer.

**With Docker (recommended):**

```bash
git clone <this repository's URL>
cd pehle-poocho
docker compose up --build
```

**With Node.js (no installs, no build step):**

```bash
git clone <this repository's URL>
cd pehle-poocho
node server.js
```

Then open **http://localhost:8787/app/** in Chrome (the address without `/app/` is the landing page). The microphone works on `localhost`; on any other address it needs `https://`.

With no keys at all, the app still does the important part: the keyword rules run, the browser's own speech recognition listens (Chrome), and the fixed replies appear as large captions. Each key you add switches on one more feature (see "Settings" below). The start-up message in the terminal tells you which features are on.

### What to try (about 2 minutes)

1. Press the big round button and say: *"A man says he is from the police and my Aadhaar is linked to a crime, I must move money to a safe account."* You get a red **Stop.** card with a Call 1930 button.
2. Switch the language (top right, **বাংলা** / **English**) and press **Hear again** to hear the reply read aloud.
3. Open the gear icon, then **Try it**. There are 18 fictional example sentences in Bengali, Romanised Bengali, English and mixed speech. One tap runs each through the same check. Nothing needs a microphone.
4. Open **Family** in the same screen to connect family members on Telegram by QR code (needs a bot token), see where names and numbers go, and change the text size.
5. Open **Log** to see each check, how it was decided, and how long it took.

If the microphone is blocked or there is no speech recognition in your browser, a large typing box appears and the same checks run on what you type.

---

## Settings (environment variables)

Every setting is optional. Copy `.env.example` to `.env`, fill in what you have, and leave the rest as `__PLACEHOLDER__` or blank. A blank or placeholder value simply turns that feature off. Docker Compose reads `.env` automatically; with `node server.js` the app reads `.env` itself.

| Setting | What it switches on | Where to get it | If left blank |
| --- | --- | --- | --- |
| `GROQ_API_KEY` | **Free.** The AI check (reads cases the rules are unsure about; it can only raise a warning, never lower one) **and** backup speech to text (Whisper). | console.groq.com → API keys (free tier) | Rules only; next speech provider |
| `GROQ_LLM_MODELS` | AI models tried in order. Default `openai/gpt-oss-120b,qwen/qwen3.8-27b` (each has its own free 1,000 requests a day). | n/a | Default |
| `GROQ_API_KEY_2`, `SARVAM_API_KEY_2` | Optional second keys, tried only after the first key fails or hits its limit (AI check and speech). Only add quota if they belong to a different account. | Same consoles | Not used |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | **Free.** Third AI fallback from a different company, tried after both Groq keys. Default model `gemini-flash-latest`. | aistudio.google.com → Get API key | Rules alone after Groq |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Optional, paid. If set, Claude is tried first and Groq becomes the fallback. Set `LLM_PROVIDERS=groq` to skip it. | console.anthropic.com | Not used |
| `BUDGET_USD` | Hard stop on spending for paid providers only (default `0.40`). | n/a | Default |
| `SARVAM_API_KEY` | Server-side speech to text for Bengali, Hindi, English and mixed speech. | dashboard.sarvam.ai (free credit at sign-up) | Next provider |
| `STT_ORDER` | Order to try speech providers. Default `sarvam,groq`. | n/a | Default |
| `SARVAM_STT_MODEL`, `SARVAM_STT_MODE` | Sarvam model (`saaras:v4`) and mode (`transcribe`, or `codemix` for mixed speech). | n/a | Defaults |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` | Real family alerts on Telegram, and **pairing by QR code** from the Family tab (up to 3 people per phone). | @BotFather in Telegram; see `docs/SETUP.md` | No alerts; the screen says so |
| `TELEGRAM_CHAT_ID` | Optional fixed chat that gets alerts from phones with nobody paired. | `getUpdates`; see `docs/SETUP.md` | Only paired family get alerts |
| `PAIR_SECRET` | Optional secret that signs pairing tokens. Blank: derived from the bot token. | Any long random text | Derived |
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
| Check, fast | Keyword rules in Bengali, Hindi, Romanised Bengali, Hinglish and English give HIGH, UNSURE or ASK in milliseconds, in the browser. | `src/rules.js` |
| Understand | A free AI model (Groq, then Gemini) looks at cases the rules are unsure about. It can raise a warning, never lower one. | `src/llm.js` |
| Confirm | A fixed reply in the elder's language (Bengali, Hindi or English), then one short reason ("Police never arrest anyone on a video call"). Spoken from voice clips recorded once, so it works on phones with no Bengali or Hindi voice and needs no speech service at run time. The model never writes what the elder hears. | `src/templates.js`, `public/audio/` |
| Act | Telegram message to the family: who, how sure, what it looks like. No transcript, no audio. | `src/alert.js` |
| Show | Elder screen, Family tab, Try-it cases, and a Log tab. | `public/` |

Every level means something specific:

- **HIGH** ("Stop."): the words match a known scam pattern. Hang up, do not send money. The family is alerted.
- **UNSURE** ("Be careful."): something is off. Do not send money or share an OTP; call family first.
- **ASK**: nothing clear yet. The app asks one question aloud (is the caller asking for money, an OTP or an app install?) and listens for a one-word answer; buttons stay as a fallback.
- **Already paid?** Every warning has an "I already paid / shared the OTP" button: 1930 first, then the bank, then cybercrime.gov.in, and an urgent message to the family.
- **Family code word** (optional, Family tab): on a "relative in trouble" call the app tells the elder to ask for it. The word itself is never stored.

There is no "safe" level on purpose. More detail is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Tests

```bash
npm test                                         # 68 tests: rules (5 languages), practice scorer, AI chain, spend cap, breakers, speech, alerts, limits, headers
npm run eval        # rules against all test sets: our 2 original sets, 132 off-script lines in 5 languages,
                    # and 293 Hinglish lines from a public dataset we did not write (one set never used for tuning)
npm run eval:llm    # rules + the free AI check, with real Groq calls (paced for the free tier)
node scripts/stress.js                           # fuzzing, regex timing, load, hostile requests, alert flood
PORT=8801 node scripts/qa-server.js &            # the real app with fake services, no keys, no spend
node scripts/qa.js /tmp/qa                       # 17 browser checks with a fake microphone (needs Playwright)
node scripts/qa-edge.js /tmp/qa-edge             # 29 edge-case browser checks (needs Playwright)
```

`npm test` needs nothing installed. The two browser runs need [Playwright](https://playwright.dev) with Chromium, which is a development tool and not needed to run the app.

What the tests show, honestly (details and sources in [`data/SOURCES.md`](data/SOURCES.md)):

| Test set | Written by | Scams marked HIGH (rules alone) | Ordinary lines wrongly marked HIGH |
| --- | --- | --- | --- |
| dev + held-out (v1) | builder | 25 / 25 | 0 / 11 |
| off-script v2 (en, hi, Hinglish, bn, Romanised bn) | builder, before v2 rules | 95 / 95 | 0 / 30 |
| public Hinglish dataset, dev half | third party (Apache-2.0) | 85 / 90 | 0 / 90 |
| public Hinglish dataset, **blind** half (never used for tuning) | third party | **89 / 100** | **0 / 13** |
| shared messages and numbers (SMS/WhatsApp text, links, foreign callers; 5 languages) | builder, written before the v3.6 link rules | 35 / 35 | 0 / 22 |

The free AI check then reads every case the rules do not mark HIGH. With it (`npm run eval:llm`, real Groq calls, 12 Dec): off-script 95/95 and 0/30; **blind half 97/100 and 0/13**, AI answer in 0.9 s typical (1.6 s at the 90th percentile). Of the 3 blind misses, 2 still got a "be careful" warning and 1 got the follow-up question. The v1 rules caught 4 of 20 off-script scams; v2 rules catch all of them. Treat these as phrase-coverage numbers until they are measured on real recordings.

---

## Safety and privacy decisions

- The model can only raise a risk. The final risk is the higher of the rules and the model. A model answer of `NO_SIGN` leaves the rules' result as it was and is never shown as "safe".
- Replies are fixed templates. The model's text goes only into the family alert summary, after links, long numbers and markup are stripped.
- The transcript is treated as untrusted. The model is told to ignore instructions inside it, and it cannot change what the elder hears anyway.
- **No audio is stored.** It is held in memory for one request and sent to the speech service. Transcripts are not written to disk or to the server log. The Log tab lives in the browser tab only.
- Alerts exclude the transcript. They carry the elder's name, the level, a one-line description and the time.
- Rate limits per visitor, request size limits, a daily cap and a spend cap on the model, strict Content-Security-Policy, nothing loaded from other sites (the typeface is served from this site).
- Circuit breakers stop a failing speech or AI service from slowing every check, and a global hourly cap stops anyone flooding a family's chat with alerts.

---

## Known limits, so nobody is surprised

- The keyword rules were written and tested on sentences written by the builder. Real speech and real scammers will differ.
- Every outside service (Sarvam, Groq, Anthropic, Telegram) is faked in the automated tests. Sarvam speech to text and the Groq AI check were also run live with real keys on 12 Dec 2026. `bakeoff/bakeoff.py` measures speech accuracy on recorded clips.
- The Bengali and Hindi wording in `public/i18n.js` and `src/templates.js`, and the recorded clips in `public/audio/`, should be checked by native speakers. After changing a line, run `node scripts/make_tts.js` to re-record only the changed clips (Sarvam credits, about ₹3 per 1,000 characters).
- One Telegram chat receives all alerts. Several families would need accounts, a database and per-family settings.
- The app listens only when asked. It does not listen to phone calls, which would raise consent and data-protection questions (India's DPDP Act among them) that need legal advice.
- It is a prototype, not a certified safety product. Every warning includes the 1930 cybercrime helpline button, and the family is told, so a human stays in the loop.
- Languages today: Bengali, Hindi and English, including Romanised and mixed speech, on screen and spoken.
- The service worker does not register in some embedded browsers; it is verified on Chrome for Android in stage 3.

---

## Deploy

Any host that runs Node or Docker works. The `Dockerfile` runs as a non-root user with a health check at `/healthz`. Put the variables from `.env.example` in the host's secret settings, never in the image, and set `TRUST_PROXY=1` when the host puts a proxy in front. Walk-through: [`docs/SETUP.md`](docs/SETUP.md#deploy-it-so-anyone-can-open-a-link).

---

## Project layout

```
server.js            starts the server and prints which features are on
src/                 rules, templates, AI check, speech, alerts, config, limits, routes
public/              landing page (index.html, landing.css/js), the app in public/app/ (served at /app/), brand.css (colours, type),
                     fonts/ (Anek, self-hosted), icons/ (logo and app icons), QR maker, service worker, manifest
data/                test sets: builder-written (dev, held-out, off-script) and a public Hinglish dataset (see data/SOURCES.md)
test/                54 automated tests
public/audio/        60 voice clips (20 lines x bn/hi/en, Sarvam Bulbul, recorded once) + manifest.json
scripts/             browser QA, stress test, make_tts (records the clips), build-shared (copies src/rules.js and templates.js to public/)
eval.js, eval-llm.js  rules-only and rules + AI evaluation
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
| [`docs/FINALE.md`](docs/FINALE.md) | You are running the live finale demo |

---

## Changelog

**2.0.0-beta.8 (v3.8.1)** Final polish before v4. The landing page's two pretend incoming calls now work: green answers and starts a practice call on /abhyas/ straight away (one "Answer" tap if the browser blocks sound), red hangs up with an angry buzz and the screen says "Use Pehle Poocho". In practice calls every caller line has its own three tap answers, in a different order at each step (the scorer learned the new phrasings; a test checks all 54). "The gap it fills" draws as you scroll and each moment lights up as the line reaches it; every section now has its own entrance. Fixes from one design critique and one accessibility/performance audit: focus is kept when answers change, hidden phone screens can't be tabbed into, dimmed text stays readable, small phones see the whole first screen, the "How it works" phone shrinks to fit short laptop screens, scroll work only writes values that changed, the service worker caches the practice page and only pages fall back offline.

**2.0.0-beta.7 (v3.8)** A new landing page and one motion language. A floating rounded bar with section tabs (a haldi pill slides to the section in view) and the app. The first screen holds still while you scroll: the caller's rushing waveform is stopped by the two haldi bars of the logo (the pause), turns into a calm line, and the answer and the family ping appear. "What happens on a scam call" keeps a phone on screen while four steps scroll past; each screen change, each heading, each answer in the live check, the app's verdict and the practice coach arrive behind the same two-bar sweep (300 ms in the app; it never waits for the voice, and the answer card is no longer rebuilt when the family-alert result comes back, so buttons don't move under a finger). "Where it fits" is now one timeline of four moments. Reduced motion: nothing pinned or travelling; the hero steps through its three states with fades. Two outside critique rounds (design and motion) before release.

**2.0.0-beta.6 (v3.7)** Say it back, and practise. After a *Stop* or *Be careful* from a call (not a shared message), the card adds one calm sentence to say to the caller before hanging up ("Police do not arrest anyone on a video call. I am cutting this call now."), matched to the scam type, spoken after the reason and playable again at 0.8× with *Hear it slowly*; none for blackmail calls or links. **Abhyas** (`/abhyas/`), a practice call reached only from the landing page, never from the app: a pretend "Inspector Sharma" or "bank KYC" caller (a second recorded voice) makes three demands; the elder answers out loud or taps one of three answers; a fixed, offline scorer (`src/practice.js`, no AI) hears whether they gave a code or money, said they would check themselves, or refused, and a coach line is spoken. Giving a secret ends the call with a gentle "that is why we practise" and a retry; passing ends with the line to say back. Nothing is stored and no family alert is sent. 60 new Sarvam Bulbul v3 clips (bn/hi/en). Subtle motion on the landing page, app and practice page (press feedback, panels and sheets that come in instead of jumping, step lists that set in once), all off or reduced to a short fade with *reduce motion*.

**2.0.0-beta.5 (v3.6)** Messages and links. A "Got a message or link? Check it" box under the button, and on Android the installed app appears in WhatsApp's and Messages' **Share** menu: the shared text is answered from the copy of the app saved on the phone (it never crosses the network or reaches a server log) and wiped from the address bar at once. New offline checks in the rules: a bank, government or company name inside a web address that is not theirs (including near-misses such as `pasvahan` for `parivahan` and punycode); a government-type message (challan, pension, electricity, refund…) whose link is not an official site; short links (bit.ly…) and odd links (bare IP, cheap endings like .icu/.top/.xyz); a foreign number, or "international call", claiming to be police, a bank, TRAI or customs. Web addresses said aloud ("dot", डॉट, ডট) and Bengali/Devanagari digits are understood. Three new spoken reasons in bn/hi/en (fake copy of an official site; short or strange link; foreign caller). A real bank OTP SMS ("Your OTP is 482913. Do not share it") no longer reads as a demand, while a caller saying "tell me the OTP, don't share it" still does. Landing copy now says "right after the call, or with the caller on hold" (a web page cannot hear a live call on the same Android phone). New test set `data/messages.json` (35 scam, 22 ordinary).

**2.0.0-beta.4 (stage 3.5)** New look and brand. Turmeric yellow (the pause), deep peacock ink (the voice), vermilion only for Stop; the Anek typeface by Ek Type for Latin, Devanagari and Bengali, self-hosted. New logo: a speech bubble holding a double danda (॥), the Indic full stop. The landing page is rebuilt around a live "Try a made-up call" box that runs the app's own rules and plays the recorded voice. The app keeps every behaviour but gets a bigger, calmer main button and clearer verdict bands. Fixes after an outside design review: Bengali "Stop" now reads থামুন! (it read "Careful!"); the landing page states test results honestly (which set was used for tuning, rules alone vs rules + AI); the verdict word is now the biggest thing on screen, "Be careful" has its own striped band and warning icon, and "I already paid" moved away from the main button; input borders meet 3:1 contrast; the Bengali and Hindi fonts are cached for offline use; the empty QR square no longer shows when family pairing is off.

**2.0.0-beta.3 (v2 stage 3)** Landing page at `/`; the app moves to `/app/` (installed apps from before are sent there). Family pairing by QR code: the family member scans, presses Start in Telegram, and is connected, with no database (signed tokens kept on the elder's phone). Alerts go to up to three paired family members, say why it looks like a scam, and end with "Call Dida now". The Family tab lists who is connected and the last 20 alerts sent from this phone. QR codes are drawn in the page (no outside service). Vercel region set to Mumbai (`bom1`).

**2.0.0-beta.2 (v2 stage 2)** The app talks back in Bengali, Hindi and English from 60 pre-recorded voice clips (no speech service at run time), then gives a reason per scam type. Full Hindi screens, including settings. The one question is asked aloud and answered by voice. "I already paid / shared the OTP" recovery steps with an urgent family alert. Optional family code word. Microphone moved above the fold; the how-to steps fold away after first use; "You did the right thing by asking".

**2.0.0-beta.1 (v2 stage 1)** Detection engine v2: Hindi (Devanagari) and Hinglish everywhere; new scam families (investment and stock tips, task/job deposits, video blackmail, QR/PIN "to receive", card/CVV/PIN, APK files, new-number relative, TRAI/SIM, fake FIR/warrant, crime accusations, KYC links, advance fees, personal-details requests); advice and news guards. Free AI check: Groq `gpt-oss-120b` then `qwen3.8-27b` (Anthropic optional). The "one question" answer is now a field (`answer: money|otp|app|none`) and no longer edits the transcript; any of money, OTP or app raises to HIGH. Hindi accepted by `/api/check` and `/api/transcribe` (Sarvam's detected language is returned). `npm run build:shared` keeps `public/` copies identical to `src/`, enforced by a test. New off-script and third-party test sets.

**1.2.0** Docker Compose support (`docker compose up --build` works from a fresh clone with no keys). Sarvam default model updated to `saaras:v4` with explicit language auto-detect. Full documentation set. MIT licence.

**1.1.0** Self-explaining first screen, text-size setting, optional beep and vibration, offline banner, clearer microphone errors. Fixed apostrophe and invisible-character bugs that hid scam phrases from the rules; fixed a crash on a JSON `null` body; added an hourly cap on family alerts and circuit breakers on failing services.

**1.0.0** First complete app: elder screen, family settings, log, rules, AI check, speech chain, Telegram alerts.

## Licence

MIT. See `LICENSE`.
