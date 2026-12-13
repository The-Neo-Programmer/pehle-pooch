# How Pehle Poocho works

This is the plain-language tour. It matches the code in `src/` and `public/`.

## The idea in one paragraph

A scared person on a phone call cannot read a settings page, so the whole product is one big button and a voice. The elder says what the caller is demanding. The app checks it against known Indian scam patterns, answers in a calm fixed sentence in the elder's language, and tells a family member. The app never says "safe", because a wrong "safe" is the one outcome that can cost someone their savings.

## The six steps

| # | Step | What it does | Code |
| --- | --- | --- | --- |
| 1 | **Hear** | Records up to 29 seconds. Stops by itself about 2.3 seconds after speech ends. Sends the audio to a speech service. | `public/app.js`, `src/stt.js` |
| 2 | **Check, fast** | Keyword rules run in the browser in milliseconds, so a warning can show before any network call returns. | `src/rules.js` |
| 3 | **Understand** | If the rules are not already certain, a free AI model reads the words and may raise the risk. It can never lower it. Tried in order: Groq key 1 → Groq key 2 → Google Gemini → rules alone. | `src/llm.js` |
| 4 | **Confirm** | The elder sees and hears a fixed, human-reviewed reply in Bengali, Hindi or English, then a short reason for the scam type and, for a "relative in trouble" call, a reminder to ask for the family code word. The model never writes this text. | `src/templates.js` |
| 5 | **Act** | For serious cases, a Telegram message goes to the family: who, how sure, what it looks like, the time. It never includes what was said. | `src/alert.js` |
| 6 | **Show** | Elder screen, a Family tab for names and settings, a Try-it tab, a Log tab. | `public/` |

## Risk levels

| Level | Elder sees | Meaning | Family alerted? |
| --- | --- | --- | --- |
| HIGH | "Stop. This matches a known scam. Hang up. Do not send any money." | A strong pattern, or several weaker ones, matched. | Yes |
| UNSURE | "Be careful. I am not sure. Do not send money or share any OTP." | Something is off but not conclusive. | Only if the evidence is moderate or the model raised it |
| ASK | One question: is the caller asking for money, an OTP or to install an app? The tapped answer is sent as a separate field (`answer`), never added to what was heard; money, OTP or app makes it HIGH. | Nothing clear yet. | No |
| RETRY | "I could not hear you. Please say it again." | Too little speech heard. | After two failed tries in a row |

**There is no "safe" level.** The model's answer "no sign of a scam" is mapped to ASK, with the rules' result unchanged.

**The final risk is the higher of the rules and the model.**

## How the app speaks

Every fixed line (5 verdicts, 13 reasons, the code-word reminder and the recovery steps) was recorded once per language with Sarvam Bulbul by `scripts/make_tts.js` and committed as `public/audio/<lang>/<KEY>.mp3` (60 clips, about 2 MB, listed in `public/audio/manifest.json`). Spoken lines never contain a name, so one recording serves every family. For each line the app plays the clip; if that fails it uses the device's own voice; if there is none, the large text carries the message and the phone buzzes. There is no speech service call at run time, so voice output costs nothing and works offline once the clips are stored.

After an ASK spoken by voice, the app asks its question aloud and opens the microphone for a short answer (money, OTP, app, or no, in three languages; `rules.parseAnswer`). An unclear answer leaves the buttons on screen; nothing is retried or alerted.

## The rules in detail

Each text is normalised (Bengali and Devanagari spelling variants such as nukta and chandrabindu, invisible joiner characters, apostrophes, case) and matched against flag patterns in Bengali script, Hindi (Devanagari), Romanised Bengali, Hinglish and English.

| Weight | Flags |
| --- | --- |
| 3 (strong) | digital arrest, Aadhaar linked to a crime or about to be blocked, safe-account transfer, remote-access app install (AnyDesk, TeamViewer, RustDesk, AirDroid), asking for an OTP, asking for card number/CVV/PIN, APK file, video blackmail, scan a QR or enter a PIN "to receive" money, stock-tip or crypto investment, online task or job that needs a deposit, parcel with drugs, accusing the person of a crime, KYC update by link |
| 2 | claimed authority (police, CBI, RBI, TRAI, bank), secrecy, OTP/KYC talk, utility threat, "a relative is in trouble", "new number" relative, telecom/TRAI disconnection, fake official documents, lottery or prize, fee to release money, asking for personal details |
| 1 | deadline, parcel, money |

- **HIGH**: any weight-3 flag, or a score of 3 or more with at least two different flags, one of them weight 2.
- Two guards keep ordinary talk calm: someone repeating safety advice ("never share your OTP") does not count as an OTP demand, and a news story with no demand stays below HIGH.
- **UNSURE**: a score of at least 1. A lone deadline word ("tonight") is ignored on purpose, so ordinary talk does not raise a warning.
- **ASK**: nothing matched.

## Why the model can only raise risk

A language model can be talked into things. A scammer's words arrive as the transcript, so the transcript is treated as untrusted. The model is told to ignore instructions inside it, it returns only a small structured answer (`HIGH`, `UNSURE` or `NO_SIGN`), and its words never reach the elder. Even a perfectly tricked model could only make a warning stronger.

## The server

A single small Node.js program with no runtime dependencies (`server.js` plus `src/`). Routes:

| Route | Purpose |
| --- | --- |
| `GET /healthz` | Health check for hosts: `{"ok":true}` |
| `GET /api/config` | Which features are on and the current spend. Never includes secrets. |
| `POST /api/transcribe?lang=bn\|hi\|en` | Audio in (up to 4 MB), text and detected language out. Tries Sarvam key 1, Sarvam key 2, Groq Whisper key 1, key 2. |
| `POST /api/check` | `{transcript, lang, answer?}` in. Rules plus the AI check chain. Returns risk, flags, summary and which model answered. |
| `POST /api/alert` | Sends the Telegram message, with duplicate and hourly caps. |

Built-in protection:

- Rate limits per visitor; request size limits (16 KB JSON, 4 MB audio).
- The AI check: 3 seconds per model, 6 seconds for the whole chain, a daily check cap, and a circuit breaker per model and key that pauses a failing one for 60 seconds. A paid model (optional, off by default) also has a spend cap that reserves the cost of requests in flight.
- The same breaker for each speech provider, with an 8-second timeout.
- Alert de-duplication (45 seconds) and a global cap of 20 alerts per hour.
- Strict Content-Security-Policy, path-traversal protection, nothing loaded from other sites (scripts, fonts, trackers).

## The app (browser)

- One page, plain JavaScript, no framework and no build step.
- All text from the server is placed on screen as text, never as HTML.
- Works offline for the rules and the fixed replies; says clearly that the family cannot be told when offline.
- Text-size setting, optional beep and vibration, screen stays awake while listening, reduced-motion respected.
- An installable web app (manifest and service worker). The service worker fetches fresh files first and falls back to the cache.

## Look and brand

- `public/brand.css` holds the shared tokens used by the landing page and the app: haldi `#F5B800` (brand field and "be careful"), mor `#09343A` (all text and "one question"), sindoor `#C9341C` (Stop only, never for recording or decoration). Body text meets 7:1 on white and on haldi.
- Type: Anek by Ek Type (SIL OFL 1.1, `public/fonts/OFL.txt`), self-hosted as WOFF2 and split by script with `unicode-range`: a variable Latin file, and 500/700 Devanagari and Bengali files (about 50-95 KB each, loaded only when that script appears). System Noto fonts are the fallback.
- Logo: `public/icons/mark.svg` (two colours) and `mark-mono.svg` (one colour), a speech bubble holding a double danda ॥. App icons and favicons are PNGs drawn from the same shape.
- The landing page's "Try a made-up call" box loads `rules.js` and `templates.js` and runs the same check as the app in the browser; if the rules are not sure it asks `/api/check`, which can only raise the level. Its "Hear it" button plays the same recorded clips.

## Privacy

- Audio is held in memory for one request and sent to the speech provider. It is never written to disk.
- Transcripts are never written to disk or to the server log. The Log tab lives in the browser tab and disappears when closed.
- Alerts carry the elder's name, the level, a one-line description and the time. No transcript.
- India's DPDP Act applies to any real deployment. This prototype is not legal advice and has had no legal review.

## Reusing the core for other voice tasks

Hear → Check → Understand → Confirm → Act → Show is a general pattern for any workflow where a person speaks and an action must be confirmed before it happens (for example, filling a government form by voice and reading every field back before submitting). To adapt: replace the flag patterns in `src/rules.js`, the replies in `src/templates.js` and the model prompt in `src/llm.js`; the speech chain, limits, alerts, log and tests stay.

## Where each test lives

| Test | File |
| --- | --- |
| Rules: unit tests, plus `npm run eval` on 5 sets — dev, held-out, 132 off-script lines in 5 languages, and a public Apache-2.0 Hinglish dataset (dev 180, blind 113; see `data/SOURCES.md`) | `test/rules.test.js`, `eval.js` |
| Rules + live AI check on the same sets, paced for the free tier | `eval-llm.js` (`npm run eval:llm`) |
| Server routes, the AI and speech fallback chains, breakers, alerts, limits, headers | `test/backend.test.js` |
| Browser with a fake microphone (17 checks) | `scripts/qa.js` |
| Browser edge cases: offline, denied mic, big text, 320 px screens, failing services (29 checks) | `scripts/qa-edge.js` |
| Fuzzing, regex timing, load, hostile requests, alert flood | `scripts/stress.js` |
