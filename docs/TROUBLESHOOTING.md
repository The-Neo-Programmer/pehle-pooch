# Troubleshooting

Find your problem in the left column.

| What you see | Why | What to do |
| --- | --- | --- |
| `docker compose up` says "Cannot connect to the Docker daemon" | Docker is installed but not running | Start Docker Desktop (or `sudo systemctl start docker` on Linux), wait for it to say "running", try again |
| `docker compose` is "not a docker command" | Old Docker | Use `docker-compose up --build`, or use `node server.js` instead |
| "Port is already allocated" or `EADDRINUSE` | Something else uses port 8787 | Run `PORT=8790 docker compose up` or `PORT=8790 node server.js`, then open `http://localhost:8790` |
| The page loads, but the mic button does nothing or says "blocked" | The browser has no microphone permission | Click the padlock in the address bar → allow Microphone → reload |
| "No microphone found" | No input device | Plug one in, or use the typing box that appears |
| Mic works on your laptop but not on your phone | Phones only allow the mic on `https://` or `localhost` | Use the public link from [SETUP.md](SETUP.md#deploy-it-so-anyone-can-open-a-link) |
| I speak but "I heard" shows nothing, or "Say it again" appears | Too quiet, noisy room, or the speech service did not answer | Speak closer for 2–3 seconds; after two failures the app uses the typing box (and alerts the family if alerts are on) |
| The terminal says `Speech (server): off` | No Sarvam or Groq key | Normal. Chrome's built-in speech recognition is used instead. Add a key in `.env` if you want server speech |
| Browser speech recognition does not work (Firefox, some Linux builds) | Not every browser has it | Use Chrome, or use the typing box, or add a Sarvam or Groq key |
| Telegram test alert does not arrive | Wrong token or chat id, or you never pressed **Start** on the bot | Redo [step 2d](SETUP.md#2d-telegram-family-alerts); check the token has no spaces; for groups keep the `-` in the chat id; restart the app |
| Status chip says alerts are off even after editing `.env` | Settings are read only at start | Stop and start the app. With Docker use `docker compose up --build` |
| "Family cannot be told" shown in the card | Alerts are off, you are offline, or the hourly cap was reached | Check the terminal line `Family alerts: on`; check the internet; the cap is 20 per hour (`ALERT_PER_HOUR`) |
| The Log says "AI skipped (daily_cap)" or "(cooldown)" | The day's check cap was reached, or every model in the chain failed recently (for example Groq's free limit of about 10 checks a minute per model) | The rules still work and never say "safe". Wait a minute, or add `GROQ_API_KEY_2` (from a different Groq account) or `GEMINI_API_KEY` as backups |
| The Log shows the AI answered via a backup model | The first model was busy or over its free limit | Normal: the chain moved on. Nothing to do |
| AI chip shows the spend is at the budget | Only with the optional paid model: `BUDGET_USD` reached | The free models and the rules still work. Raise `BUDGET_USD` in `.env` and restart |
| A key line in `.env` seems ignored | Quotes, spaces or a leftover `__PLACEHOLDER__` | Format is `NAME=value`, one per line, no spaces around `=` |
| The screen looks old after an update | The phone or browser cached the app | Reload twice, or clear site data. The service worker fetches the new version first when online |
| `npm test` fails | Node is older than 20 | Run `node -v`. Install Node 20 or newer |
| Browser QA scripts fail to start | Playwright is not installed (it is not needed to run the app) | `npm i -D playwright && npx playwright install chromium`, or skip these scripts |
| Everything fails after you moved the folder | A hidden `.env` was left behind or lost | Copy `.env.example` to `.env` again |

## Still stuck?

1. Look at the terminal where the app runs. Errors are printed there, one per line, without any caller speech.
2. Open `http://localhost:8787/healthz`. If it shows `{"ok":true}`, the server is up and the problem is in the browser.
3. Open `http://localhost:8787/api/config`. It shows which features are on, with no secrets.
