# Demo video: script for one person on camera

**Length:** about 3 minutes. **People:** just you. **Format:** you on camera at the start and end, your screen in the middle.
**Language:** you speak English. The Bengali lines are what you say *into the app*, as if you were the elder. They are fictional and safe to say on camera.

Mum and Dad are not needed. If you want a short bonus clip with a parent (Scene 5), it is optional and the video works without it.

---

## Before you record (15 minutes)

- [ ] The app is running with your keys, and the Family tab shows green "On:" chips for speech, AI and Telegram. (See `docs/SETUP.md`.)
- [ ] Family tab holds made-up details: elder **Dida**, family contact **Rina**, number **+91 90000 00000**. Never a real number.
- [ ] Telegram is open on your phone, in the alert chat, so you can show the message arriving. Hide other chats and notifications.
- [ ] Close every window that is not needed. Turn on Do Not Disturb. Hide bookmarks. No `.env`, no terminal with keys on screen, ever.
- [ ] Set the browser zoom so the app text is easy to read (Ctrl and + once or twice). A phone-width window looks best: drag the browser narrow, or use the phone.
- [ ] A quiet room. Sit near a window for soft light. Phone camera at eye level, landscape, on a stack of books.
- [ ] Do one full dry run. Say each Bengali line into the app once and see that it gives the verdict you expect. If a line is misheard, speak slower or use the typing box.
- [ ] Record the screen with OBS (free) or your operating system's screen recorder. Record yourself with the phone camera or webcam. You can lay the two together in any simple editor (CapCut, DaVinci Resolve, iMovie).

**Backup if a live service fails on the day:** use Gear → **Try it** to run the same sentences without a microphone. Say "here I'll play a recorded example" and carry on. Do not pretend a failure did not happen.

---

## The script

Times are targets. Read it aloud once and cut anything that does not sound like you. Keep sentences short.

### Scene 1: On camera (0:00 to 0:25)

**SHOW:** You, looking at the camera.

**SAY:**
> "Almost three hundred senior citizens in India filed a cyber fraud complaint *every day* last year. Together they reported losing about four thousand crore rupees. The most frightening version is the 'digital arrest' call: someone says they are from the CBI, says your Aadhaar is linked to a crime, tells you to keep it secret and move your money.
>
> My project is called Pehle Poocho. It means 'ask first'. Let me show you."

(Source for the numbers: Ministry of Home Affairs told the Rajya Sabha that seniors filed 103,488 cyber fraud complaints in 2025, with reported losses of ₹4,005 crore. 103,488 divided by 365 is about 283 a day.)

### Scene 2: A real scam call, in Bengali (0:25 to 1:20)

**SHOW:** The app on screen, Bengali selected, first-time guide visible. Say what you are doing as you do it.

**SAY:**
> "Imagine I am an older person, home alone. My phone rings. A man says he is from the CBI. I am scared. Instead of arguing, I open this app, press the big button, and tell it what he is saying."

**DO:** Press the mic. Say, in Bengali, slowly and clearly:

> **"CBI officer bolchhe amar Aadhaar misuse hoyeche, safe account e taka pathate hobe."**

(If your Bengali is better in script, say: *একজন বলছে সে সিবিআই থেকে ফোন করছে। বলছে আমার আধার কার্ড কোনো অপরাধে ব্যবহার হয়েছে, আর আমাকে এখনই ফোনে থাকতে হবে।*)

**SHOW:** The words appear. The red **Stop** card appears. Let it sit for three seconds. Press **Hear again**.

**SAY:**
> "It heard a mix of Bengali and English, which is how people really talk. The answer is not written by an AI. It is a fixed sentence, written and checked by a human, in the elder's language: this matches a known scam, hang up, do not send money. It is on screen in very large text, and it is spoken."

**SHOW:** Pick up your phone. Show the Telegram message from the bot arriving, with the name *Dida*, the level, what it looks like.

**SAY:**
> "At the same moment, the family gets this. It says who, how sure, and what it looks like. It does not include what was said, and no audio is saved anywhere."

**SHOW:** The **Call 1930** button.

**SAY:**
> "And there is a one-tap button for 1930, India's national cybercrime helpline."

### Scene 3: It never says "safe" (1:20 to 1:50)

**SHOW:** Switch to English (top right). Press the mic.

**DO:** Say in English:

> **"My son just called to say he will be late tonight."**

**SHOW:** The blue question card. (If the AI check is on and makes the app a little cautious, you may instead see the amber "Be careful" card. That is allowed: say "it can be cautious, but it never says safe" and move on. Either way, the word "safe" never appears.)

**SAY:**
> "This is an ordinary call, and look what it does. It does not say 'this is safe'. A wrong 'safe' is the one answer that could cost someone their savings, so the app has no such answer. It asks one question instead: is the caller asking for money, an OTP or an app install?"

### Scene 4: When listening fails, and Wispr Flow (1:50 to 2:20)

**SHOW:** A second browser window where the microphone is **blocked** (click the padlock beside the address, set Microphone to Block, reload), then press the big mic button. The app says the microphone is blocked and the large typing box appears.

**SAY:**
> "Phones in noisy kitchens, bad accents, broken microphones: voice fails sometimes. So the app never just gives up. If the speech service cannot hear, it falls back to the browser, and if that fails, to a large typing box. Here I'll use Wispr Flow to speak into it."

**DO:** Click into the box, hold your Wispr Flow key, and say:

> **"The caller asked me to install an app and read out the OTP."**

Submit. **SHOW:** the red **Stop** card.

**SAY:**
> "Same rules, same fixed reply."

### Scene 5 (optional bonus, 10 seconds): a parent

Only if Mum or Dad is willing, and only with their agreement to be filmed. They say a Bengali line from the Try-it list into the app, for example: *ফোনে বলছে বিদ্যুতের বিল না দিলে আজ রাতেই লাইন কেটে দেবে।* Show the card. No names or real numbers on screen. If you skip it, nothing else changes.

### Scene 6: Under the hood (2:20 to 2:45)

**SHOW:** Gear → **Try it**, then **Log**.

**SAY:**
> "Under the hood: the keyword rules run in milliseconds, in the browser, so a warning can appear before anything goes over the network. A small AI model then reads only the cases the rules are unsure about, and it can only make a warning stronger, never weaker. This log shows each step and how long it took. There are eighteen fictional test sentences here, in Bengali, English and mixed speech, and thirty-three automated tests behind them."

### Scene 7: On camera (2:45 to 3:10)

**SHOW:** You, looking at the camera.

**SAY:**
> "I want to be honest about where this is. It is a working prototype. The rules were tested on sentences I wrote, so the next step is real recordings from real families. The Bengali wording needs review by native speakers. It does not listen to phone calls, because that raises consent questions that need proper legal advice.
>
> But the core is a general one: speak, check, confirm out loud, then act. For India's elders, that can mean the difference between a call that ends in a bank transfer and a call that ends with someone asking their family first. Thank you."

---

## Tips for one person recording alone

- **Record in short pieces**, one scene at a time, and say your first line again after any mistake. It is easy to cut in an editor.
- **Say the app lines slowly.** Speech recognition prefers a steady voice, about two to three seconds long.
- **Wait for the app** before talking. The mic stops by itself after about 2 seconds of silence.
- **Look at the camera lens** in Scenes 1 and 7, not at the screen.
- **Do not speed up the screen recording.** Judges need to see real response times.
- Keep the video **under 3 minutes 30 seconds**. Shorter is better.

## After recording

1. Watch the whole video once with sound on. Check that no key, real number, real name or private chat is visible at any moment, including in the Telegram list.
2. Upload to YouTube with **Visibility: Public** (the hackathon email asks for a public link). Add the repository link in the description.
3. Open the link in a private (incognito) window to confirm it plays without signing in.
4. Details are in `docs/SUBMISSION-CHECKLIST.md`.

## Suggested YouTube title and description

**Title:** Pehle Poocho: a voice scam shield for India's elders (Bengali and English)

**Description:**
> Pehle Poocho ("Ask First") lets an older person press one button and say what a scam caller is demanding, in Bengali, English or both. It answers with a fixed, human-reviewed warning in seconds and alerts the family. It never says anything is "safe".
> Built for the Scaler × Wispr Flow "India Runs on Voice" hackathon.
> Code: <paste your GitHub link>
> A working prototype: the rules were tested on fictional sentences; live testing with real recordings is the next step.
