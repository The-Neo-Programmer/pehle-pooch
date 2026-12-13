# Submission checklist (Round 2)

The hackathon email says Round 2 **closes 30 Nov at 11:59 PM** and asks for: a working core flow, a public repository that starts with `docker compose up` from a fresh clone, environment variables listed in the README, a **public YouTube video** walkthrough, an **idea deck** (problem and solution, addressable market, downstream dependencies, go-to-market plan), and optionally a deployed prototype. If the repository, the video or the deck is missing, the submission is incomplete.

Do not wait for the last evening. Aim to **submit by early afternoon on 30 Nov**, then use the remaining hours only if something is wrong. The email does not say which time zone 11:59 PM means, so treat the deadline as earlier than it looks.

## Suggested order

| When | Do this | Time |
| --- | --- | --- |
| Tonight | Part A: put the code on GitHub and test a fresh clone | 20 min |
| Tonight | Part B: record the video using `docs/DEMO-VIDEO.md` | 60 to 90 min |
| Tomorrow morning | Part C: upload the video; Part D: check the deck | 30 min |
| Tomorrow before 2 PM | Part E: submit; Part F: final checks | 15 min |

---

## Part A: the repository

### A1. Check nothing private is inside

Open the project folder. Make sure there is **no file named `.env`** (a hidden file; `.env.example` is fine) and no `results.json`. `.gitignore` already blocks both, but look anyway.

### A2. Create an empty public repository on GitHub

1. Go to github.com → **New repository**.
2. Name it `pehle-poocho`. Choose **Public**.
3. Do **not** tick "Add a README", ".gitignore" or "licence". The repository must be empty.
4. Click **Create repository**. Copy the HTTPS address it shows (it looks like `https://github.com/YOUR-NAME/pehle-poocho.git`).

### A3. Push the code

If you downloaded `pehle-poocho-v1.2-repo.zip`, it already contains the project history. In a terminal, inside the unzipped `pehle-poocho` folder:

```bash
git remote add origin https://github.com/YOUR-NAME/pehle-poocho.git
git branch -M main
git push -u origin main
```

GitHub asks you to sign in the first time (a browser window or a personal access token). If you see "remote origin already exists", run `git remote set-url origin <the address>` instead.

No terminal? On the empty repository's page choose **uploading an existing file**, drag in the *contents* of the folder (not the zip), and **Commit changes**. Check that the `docs`, `src`, `public` and `data` folders all appear.

### A4. Test it like a judge would

This is the most important check. Do it in a **new empty folder**, not your working folder.

```bash
cd ~/Desktop            # or anywhere else
git clone https://github.com/YOUR-NAME/pehle-poocho.git fresh-test
cd fresh-test
docker compose up --build
```

Open `http://localhost:8787` and run the "What to try" steps in the README. Then press Ctrl+C. If Docker is not installed on your computer, run `node server.js` instead, and read the Dockerfile once to confirm nothing else is needed.

Also open the repository link in a **private window** while signed out. You must be able to see the code. If you see "404", the repository is still private: Settings → General → Danger Zone → Change visibility → Public.

### A5. Fill in the repository page

On the repository's main page, click the gear beside **About**: add the description "Voice scam shield for elders and their families, in Bengali, Hindi and English" and a few topics: `voice`, `scam-prevention`, `india`, `bengali`, `hackathon`. If you deploy it, add the link under Website.

---

## Part B: the video

Follow `docs/DEMO-VIDEO.md`. When you finish, watch it once from start to end and check for private details (keys, real phone numbers, other chats).

## Part C: upload to YouTube

1. Go to studio.youtube.com → **Create** → **Upload videos**.
2. Title and description: use the suggestions at the end of `docs/DEMO-VIDEO.md`, and paste your GitHub link in the description.
3. Audience: choose **No, it's not made for kids**.
4. Visibility: **Public** (the email asks for a public link).
5. Wait for "processing" to finish, then copy the link.
6. Open the link in a private window to confirm it plays.

## Part D: the idea deck

The deck has to match the code, because the email says it is checked against the code. Before you attach it:

- [ ] Every feature on the slides exists in this repository, or the slide clearly says "next".
- [ ] The slides say what the prototype covers: Bengali, Hindi and English (Hindi screens and Hindi voice replies are being added in v2).
- [ ] Numbers on the slides have a source on the same slide or in the notes.
- [ ] Export it (as PDF or PowerPoint, whichever the form asks for) and open the export to check it looks right.

## Part E: submit

Open the Round 2 page on the hackathon dashboard and fill in:

| Field | What to paste |
| --- | --- |
| Repository link | `https://github.com/YOUR-NAME/pehle-poocho` |
| Video link | Your public YouTube link |
| Deck | The exported file or link |
| Deployed prototype (optional) | Your public `https://` link, if you made one |

Submit, then take a screenshot of the confirmation.

## Part F: final checks after submitting

- [ ] The repository opens signed out, and the README renders with the Quick start at the top.
- [ ] The video plays signed out.
- [ ] If you deployed: open the link on your phone and test the microphone once. Free hosts can take a minute to wake.
- [ ] `git status` shows no `.env` and your keys are not in the repository. Search the repository on GitHub for the first few characters of each key. If a key was ever pushed, **delete the key in the provider's console and make a new one**; removing the file is not enough.
- [ ] Keep a copy of the confirmation and all links.

## If something goes wrong

| Problem | Fix |
| --- | --- |
| Docker fails on your computer | Use `node server.js` for your own checks. The Dockerfile and `docker-compose.yml` were checked for syntax, but start with `docker compose up --build` on your own machine so you see exactly what a judge sees. |
| The live speech or alert services fail while recording | Use Gear → Try it and say so in the video. Never hide a failure. |
| Out of time | Submit what you have, with the repository, the video and the deck. Fewer features and a complete submission beats the reverse. |
