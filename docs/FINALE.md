# Finale runbook

For the live demo on finale day. Everything here uses made-up names and numbers.

## The night before

1. Open `https://<your-deployment>/api/config`. Check `version`, `features.llm: true`, `features.stt: true`, `features.pairing: true`.
2. On the demo phone (Chrome, Android): open `/app/`, allow the microphone, choose the language, and **Install** from the Family tab. Open it once in flight mode: it should still open and the rules should still answer.
3. Pair the second phone: **Family and settings → Connect family on Telegram**, scan, press **Start**. The first phone says "… is connected". Send a **test alert** and watch it arrive.
4. Set the elder's name (e.g. Dida) and a made-up number in the Family tab, so the alert reads "Call Dida now".
5. Charge both phones. Turn off other notifications on the demo phone. Turn the volume up.

## The 90-second demo

| Step | Say into the app | What the audience sees and hears |
| --- | --- | --- |
| 1 | (Hindi) "एक आदमी कह रहा है कि वह सीबीआई से है, वीडियो कॉल पर रहो, आधार किसी केस में है" | Red **Stop**, the voice says the warning, then why: police never arrest on a video call. The second phone buzzes with the Telegram alert. |
| 2 | (Bengali) "নাতি ফোন করে বলল থানায় আটকে আছে, এখনই টাকা পাঠাতে হবে" | **Stop**, the relative reason, and (if the code word is on) "ask for the family code word". |
| 3 | (English) "Someone from my bank called about my account" | **One question**, asked aloud: money, OTP, an app, or none? Answer by voice: "he wants the OTP" → **Stop**. |
| 4 | Tap **I already paid or shared an OTP** | 1930, the bank, cybercrime.gov.in, read aloud; an urgent alert reaches the family. |

Then let the judges speak their own sentence, in any of the three languages. That is the point of the demo.

## If something fails on stage

| What fails | What still works | What to say |
| --- | --- | --- |
| Wi-Fi or mobile data | Rules run on the phone; replies are recorded clips cached on the phone | "It works offline. The AI and the family alert wait for the network." |
| Speech service (Sarvam, Groq) | The browser's own recognition, then the typing box | Type the sentence: same answer. |
| AI check (both Groq keys, Gemini) | The rules alone | "The AI can only add caution. Without it, the rules still decide." |
| Telegram | The screen says the alert was not sent | Show the alert history in the Family tab. |
| Voice playback | Large captions and vibration | Point at the captions. |

## Questions judges are likely to ask

- **Can it listen to the call itself?** Not on the same phone: Android and iOS give apps no access to call audio, and Google Play has banned Accessibility-based call recording since May 2022. Pehle Pooch is used beside the call, on speaker or right after it. A second-device "listen along" mode is on the roadmap.
- **Why not just use the phone's own scam detection?** It exists on a few new phones, mostly in English. Pehle Pooch runs in any phone browser, understands Bengali, Hindi and mixed speech, and tells the family.
- **What if the AI is wrong?** The AI cannot lower a warning and never writes what the elder hears. Every reply is a fixed, human-written sentence.
- **What data do you keep?** None on the server. No audio is saved. The family gets the level, the kind of scam and the time, never the conversation. Pairing tokens live on the elder's phone.
- **How much does it cost to run?** ₹0 on free tiers today. The voice replies were recorded once; checks need no paid service.
