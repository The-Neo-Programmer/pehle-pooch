# Setup guide

This guide takes you from a fresh download to a fully working app with real speech, real family alerts and a public link. Every step says what you should see when it works. You can stop after any step; the app still runs.

**Contents**

1. [Run it with no keys](#1-run-it-with-no-keys)
2. [Get the keys](#2-get-the-keys)
3. [Put the keys in `.env`](#3-put-the-keys-in-env)
4. [Check that each feature is really on](#4-check-that-each-feature-is-really-on)
5. [Deploy it so anyone can open a link](#deploy-it-so-anyone-can-open-a-link)
6. [Safe demo data](#6-safe-demo-data)
7. [Optional: test the speech services on recordings](#7-optional-test-the-speech-services-on-recordings)

---

## 1. Run it with no keys

Docker: `docker compose up --build`  
Node.js 20 or newer: `node server.js`

Open **http://localhost:8787** in Chrome.

You should see the terminal print four lines saying the speech, AI and family-alert features are `off`, and the line "The rules layer always runs". That is correct for now. The app already warns about scams.

## 2. Get the keys

None of the keys is required. Each one switches on one feature. Keep every key private: never paste one into a chat, a screenshot, a video or a public repository.

### 2a. AI model: understands cases the rules are unsure about (free, uses the Groq key from 2c)

Nothing extra to do: the same free `GROQ_API_KEY` from step 2c also switches on the AI check. It tries
`openai/gpt-oss-120b` first and `qwen/qwen3.8-27b` if the first is busy. Groq's free tier allows about 1,000
requests a day and 8,000 tokens a minute per model; one check uses about 700 tokens. The app stops itself at
`DAILY_CHECK_CAP` (default 800) and falls back to the rules alone, which still never say "safe".

Backups, all free and optional, tried in this order after the first key: `GROQ_API_KEY_2` (a second Groq key; it only adds
quota if it is from a different Groq account), then `GEMINI_API_KEY` (Google AI Studio → Get API key, free tier, no card).
After the last one fails, the rules decide alone. Speech works the same way: `SARVAM_API_KEY`, `SARVAM_API_KEY_2`, then
Groq Whisper with each Groq key, then the browser's own speech recognition.

Optional, paid: set `ANTHROPIC_API_KEY` to try Claude first (spend capped by `BUDGET_USD`).

### 2b. Sarvam: speech to text for Bengali, Hindi, English and mixed speech

1. Go to **dashboard.sarvam.ai** and create an account. New verified accounts get ₹100 of free credit.
2. Create an API key. It is sent in a header called `api-subscription-key`; the app does that for you.

Pay-as-you-go speech to text was listed at ₹0.49 per minute when this was written, so ₹100 is hundreds of minutes. Prices change; check the pricing page.

### 2c. Groq: the AI check and backup speech to text (free)

1. Go to **console.groq.com** and sign in.
2. Open **API Keys** and create one.

Groq has a free tier with request limits (no card needed). Speech to text only uses it if Sarvam fails or is not set.

### 2d. Telegram: family alerts

You need a bot (the sender). The easy way to choose who receives is **pairing by QR code** (step 5); a fixed chat id (steps 2 to 4) is optional and is used only when a phone has nobody paired.

1. In Telegram, search for **@BotFather** and send `/newbot`. Choose a name and a username ending in `bot`. BotFather replies with a **token** that looks like `123456789:AA...`. That is `TELEGRAM_BOT_TOKEN`.
2. Open your new bot and press **Start**, then send it any message such as "hi". (A bot cannot message you until you have written to it first.)
3. In a browser, open `https://api.telegram.org/bot<YOUR_TOKEN>/getUpdates`, replacing `<YOUR_TOKEN>` with the token. Find `"chat":{"id":` followed by a number. That number is `TELEGRAM_CHAT_ID`.
4. For a whole family, create a Telegram group, add the bot, send a message in the group, and run the same `getUpdates` link. A group's id starts with a minus sign. Keep the minus sign.
5. **Pairing by QR code (recommended).** Set `TELEGRAM_BOT_USERNAME` to the bot's username without the `@`. On the elder's phone open **Family and settings → Connect family on Telegram**. A QR code appears. The family member scans it with their own phone (or taps **Send the link**), and presses **Start** in Telegram. Within a few seconds the elder's phone says "Rina is connected". Up to three people. The server stores nothing: the elder's phone keeps a signed token per person, and alerts carry it. Do not open the `getUpdates` link in a browser while someone is pairing, and do not set a webhook on this bot: either one can hide the Start message from the app.

## 3. Put the keys in `.env`

1. Copy the example file: `cp .env.example .env` (Windows: `copy .env.example .env`).
2. Open `.env` in any text editor and replace each `__PLACEHOLDER__` with your value. No quotes, no spaces around `=`.

   ```
   SARVAM_API_KEY=...
   GROQ_API_KEY=...
   TELEGRAM_BOT_TOKEN=123456789:AA...
   TELEGRAM_CHAT_ID=987654321
   ELDER_NAME=Dida
   FAMILY_NAME=Rina
   FAMILY_PHONE=+91 90000 00000
   ```

3. Leave any line you do not have as it is. Blank and `__PLACEHOLDER__` both mean "off".
4. Restart: stop the app (Ctrl+C) and run `docker compose up --build` or `node server.js` again. Settings are read only at start.

`.env` is in `.gitignore`, so it will not be uploaded by accident. Check with `git status` before every commit: `.env` must never appear in the list.

## 4. Check that each feature is really on

Look at the terminal when the app starts. Each feature prints `on` or `off`.

Then, in the app, open the gear icon → **Family**. The **Status** chips at the bottom show `On:` for each working feature and the AI chip shows how much of the budget has been spent.

| To confirm | Do this | You should see |
| --- | --- | --- |
| Family alerts | Family tab → type a family name and number → **Send a test alert** | A message arrives in the Telegram chat within a few seconds |
| AI check | Gear → Try it → run an ambiguous case (marked "ambiguous") | The Log tab shows the model was used; the spend figure moves slightly |
| Server speech | Press the mic and say a sentence | The words appear under "I heard", and the Log shows the provider (`sarvam` or `groq`) |

If something is off, see [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## Deploy it so anyone can open a link

A public `https://` link matters for two reasons: judges can open it without installing anything, and phones only allow the microphone on `https://` pages.

### Fastest: a temporary public link from your own computer

Good for recording the video on a phone. The link works only while your computer and the app are running.

1. Start the app (`node server.js` or `docker compose up`).
2. Install Cloudflare's `cloudflared` tool and run: `cloudflared tunnel --url http://localhost:8787`
3. It prints a `https://….trycloudflare.com` link. Open it on your phone.

### Permanent: any host that runs Docker

The repository contains a `Dockerfile`. On a host such as Render or Fly.io (check their current free plans and limits):

1. Create a new **Web Service** from your GitHub repository and choose **Docker** as the runtime.
2. Add the variables from your `.env` in the host's **Environment** or **Secrets** page. Do not upload `.env`.
3. Add `TRUST_PROXY=1`. Leave the port as `8787`, or set `PORT` to what the host asks for.
4. Use `/healthz` as the health-check path.
5. Deploy. Open the URL and run the "What to try" steps from the README.

Free plans may put an app to sleep after inactivity, so the first open can take about a minute. Open it once before a judge or a video recording.

## 6. Safe demo data

- Use made-up names ("Dida", "Rina") and a made-up number such as `+91 90000 00000`, never a real person's or a relative's real number, in anything public.
- Never show a real OTP, Aadhaar number, bank detail or caller number on camera.
- Never show the `.env` file or the terminal while it prints keys.
- The 18 sentences under Gear → **Try it** are fictional and safe to show.

## 7. Optional: test the speech services on recordings

`bakeoff/bakeoff.py` sends your recorded clips to Sarvam (normal and mixed-language mode) and Groq, and `bakeoff/score.js` scores how many scam words each one caught.

1. Put recordings (`.wav`, `.mp3` or `.m4a`, under 30 seconds each) in `clips/`, named like the sentence ids in `data/dev.json` (for example `bn-01.m4a`; add `-noisy` for noisy takes).
2. Set the keys in your shell: `export SARVAM_API_KEY=...` and `export GROQ_API_KEY=...`
3. Install the Sarvam library for Python: `pip install sarvamai requests`
4. Run `python3 bakeoff/bakeoff.py` then `node bakeoff/score.js`.

This is optional for the hackathon. It matters before a real pilot.
