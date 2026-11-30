# Pehle Pooch

A voice scam shield for elders and their families. The elder presses one big button and says, in Bengali or English, what a caller is demanding. The app answers in seconds with a fixed, human-reviewed reply ("This matches a known scam. Hang up. Do not send any money."), and a family member gets a short alert.

It never says anything is "safe". The worst it can say about a call it cannot judge is "I am not sure. Do not send money or share any OTP."

## What changed in v1.1

**Feel and clarity**
- The first screen now says what to do in three short steps, with an example sentence, so a first-time elder does not need anyone to explain it.
- Shorter verdict headings ("Stop.", "Be careful."), the mic hides while a verdict is on screen, and the verdict card settles in with one gentle motion (off if the phone asks for reduced motion).
- Text size setting (Normal, Large, Extra large) on the phone, optional beep and vibration when listening starts and stops, screen stays awake while listening.
- Clear "No internet" banner: warnings still work, family cannot be told. A separate message when no microphone is found vs. permission denied.
- The mic is locked with a "Checking..." label while a check runs, so a double tap cannot send twice.
- The service worker is now network-first, so a new version shows up on the next open instead of being stuck behind a cache.

**Bugs found by stress testing, now fixed**
- "Don't tell anyone" never matched, because apostrophes were turned into spaces. Fixed.
- Invisible joiner characters inside Bengali words hid scam phrases from the rules. Fixed, and the Bengali nukta forms (য়, ড়, ঢ়) are now normalised.
- A JSON body of `null` or `[]` crashed a route with HTTP 500. Now a clean 400.
- A flood of distinct alerts could spam the family chat. New global cap (ALERT_PER_HOUR, default 20).
- A cut-off upload could leave a request hanging. Fixed.
- A model answer of "no sign" made every ordinary call look unsure. It now maps to the neutral question, never to "safe".
- A single word like "tonight" caused a warning and a family alert. A lone deadline no longer does.
- The text-size buttons crashed the language toggle (found by the new browser edge test). Fixed.
- A failing speech or Claude service now trips a circuit breaker (BREAKER_AFTER, BREAKER_SECONDS) instead of making every check slow.

**Still not verified:** every outside service (Sarvam, Groq, Anthropic, Telegram) was faked in tests. Run the bake-off and one real end-to-end check before relying on any of them.

## Run it (no installs needed, Node 20 or newer)

```
cp .env.example .env      # fill in what you have; leave the rest as __PLACEHOLDER__
node server.js            # then open http://localhost:8787
```

With no keys at all it still works: the keyword rules run, the browser's own speech recognition listens (Chrome), and the fixed replies appear as large captions. Each key you add switches on one more feature, and the start-up message tells you which are on.

The microphone only works on `https://` pages or `localhost`, so a real deployment needs HTTPS.

## How one check works

| Step | What happens | Where |
| --- | --- | --- |
| Hear | Speech becomes text: Sarvam, then Groq Whisper, then the browser's own recognition, then a typing box | `src/stt.js`, `public/app.js` |
| Check, fast | Keyword rules in Bengali script, Romanised Bengali and English give HIGH, UNSURE or ASK in milliseconds, in the browser | `src/rules.js` |
| Understand | A small Claude model looks at cases the rules are unsure about. It can raise a warning, never lower one | `src/llm.js` |
| Confirm | The reply is a fixed template in the elder's language, with English captions. The model never writes what the elder hears | `src/templates.js` |
| Act | Telegram message to the family: who, how sure, what it looks like. No transcript, no audio | `src/alert.js` |
| Show | Elder screen, Family tab (details, test alert, status), Try-it cases, and a Log tab | `public/` |

## Fill in before real use

Everything marked `__PLACEHOLDER__` in `.env.example` is yours to fill in. Nothing is hard-coded.

| Setting | What it does | If left blank |
| --- | --- | --- |
| `ANTHROPIC_API_KEY`, `BUDGET_USD` | Claude check, with a hard spend cap counted from the usage Anthropic reports | Rules only |
| `SARVAM_API_KEY`, `GROQ_API_KEY` | Speech to text on the server | Browser speech recognition, then typing |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Family alerts | No alerts; the elder screen says so |
| `ELDER_NAME`, `ELDER_PHONE`, `FAMILY_NAME`, `FAMILY_PHONE` | Names and numbers on alerts and the "Call" buttons (also editable in the Family tab) | Generic wording, no call button |

## Check it

```
npm test              # 33 tests: rules, Claude check, spend cap, circuit breakers, speech, alerts, limits, headers
node eval.js data/dev.json data/heldout.json    # scam rules against the two test sets
PORT=8801 node scripts/qa-server.js &            # the real app with fake services, no keys, no spend
node scripts/qa.js /tmp/qa                       # 17 browser checks with a fake microphone, screenshots
node scripts/qa-edge.js /tmp/qa-edge             # 29 edge-case browser checks (offline, denied mic, big text, 320px, failures)
node scripts/stress.js                           # fuzzing, regex timing, load, hostile requests, alert flood
```

## Safety and privacy decisions

- The model can only raise a risk. The final risk is the higher of the rules and the model. A model answer of `NO_SIGN` leaves the rules' result as it was and is never shown as "safe".
- Replies are fixed templates. The model's text goes only into the family alert summary, after links, long numbers and markup are stripped.
- The transcript is treated as untrusted. The model is told to ignore instructions inside it, and it cannot change what the elder hears anyway.
- No audio is stored. It is held in memory for the length of one request and sent to the speech service. Transcripts are not written to disk or to the server log. The Log tab lives in the browser tab only.
- Alerts exclude the transcript. They carry the elder's name, the level, a one-line description and the time.
- Rate limits per visitor, request size limits, a daily cap and a spend cap on the model, strict Content-Security-Policy, no third-party scripts or fonts.

## Known limits, so nobody is surprised

- The keyword rules were written and tested on sentences written by the builder. Real speech and real scammers will differ. Measure with the recorded clips before claiming any accuracy, and always say "in our scripted test".
- The Sarvam request (endpoint, header, field names) follows Sarvam's public documentation and SDK but has not been run against the live service. The bake-off script `bakeoff/bakeoff.py` is the first real test. Likewise `scripts/make_tts.js`, which is optional.
- Bengali wording in `public/i18n.js` and `src/templates.js` must be read aloud by a native speaker, and the family should adjust anything that does not sound natural.
- One Telegram chat receives all alerts. Multiple families would need accounts, a database and per-family settings.
- The app listens only when asked. It does not listen to phone calls, which would raise consent and data-protection questions that need legal advice (India's DPDP Act among them).
- It is a prototype for a hackathon, not a certified safety product. The reply always includes the 1930 helpline button, and the family is told, so a human stays in the loop.

## Deploy

Any host that runs Node or Docker works. `Dockerfile` is included and runs as a non-root user with a health check at `/healthz`. Set the variables from `.env.example` in the host's secret settings, not in the image, and set `TRUST_PROXY=1` behind a proxy you control.
