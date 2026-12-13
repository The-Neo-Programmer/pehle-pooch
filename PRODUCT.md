<!-- impeccable:product-schema 1 -->
# Product

Pehle Poocho ("ask first"). A free, voice-first scam check for Indian elders. During or right after a suspicious phone call, the elder presses one button and says what the caller wants, in Bengali, Hindi, English or a mix. The app answers aloud with a fixed, human-written reply (Stop / Be careful / one question), says why, and tells the family on Telegram. It never says "safe".

(Facts below come from the code, README and the owner's brief of 12 Dec 2026; no interview round was held because the owner was away. Inferred items are marked *inferred*.)

## Platform
web

## Stack
Node 20+ plain `http` server, zero runtime dependencies; vanilla HTML/CSS/JS PWA; strict CSP (`default-src 'self'`), so fonts and assets are self-hosted. Deployed on Vercel (Mumbai region).

## Users
- **The elder** (60+), often alone at home, in daylight, phone on speaker or just after the call; low confidence with apps, fear of pressing the wrong thing; reads Bengali or Hindi first.
- **The family member** (adult child, often in another city or abroad) who sets the app up and receives alerts.
- **Judges and mentors** at the "India Runs on Voice" finale (13 Dec 2026) who open the landing page on a laptop or projector and try the app off-script.

## Product Purpose
Put a pause between a stranger's demand and an elder's money: break the scammer's isolation of the elder, bring a family member in fast, and make the first hour after a loss count.

## Positioning
Works on any phone browser, in Bengali, Hindi and English, judging what the caller asks for rather than the number; the family is told in seconds. Others: caller-ID lists (the number only), phone-maker scam detection (few phones, mostly English, no family), 1930 and cybercrime.gov.in (after the loss).

## Operating Context
Elder screen must work one-handed, with large type, spoken output, offline (rules and recorded clips run on the phone), no login.

## Capabilities and Constraints
Rules decide first on the phone; a free AI model can only raise a warning; replies are fixed sentences recorded once (60 clips, bn/hi/en). No audio or transcript stored; alerts carry level, kind and time only. $0 running cost. Family pairing by QR code (Telegram), up to three people.

## Brand Commitments
Name: Pehle Poocho (पहले पूछो / আগে জিজ্ঞেস করুন). Never say "safe". Calm, plain, short copy. No fear-mongering imagery. *Inferred from the owner's brief:* the previous navy-and-dashed-stitch look and anything resembling a government site or generic AI styling are rejected.

## Evidence on Hand
Seniors' cyber-fraud complaints 2025: 103,488 (~283/day), ₹4,005 crore lost (MHA via Newsreel Asia). Off-script test: 95/95 scam lines caught, 0/30 ordinary flagged. Public Hinglish blind set: rules 89/100, rules + AI 97/100, 0 false "Stop". Real recorded voice clips in three languages.

## Product Principles
One button. Fixed words for the elder. Caution only goes up. Family in the loop. Nothing kept.

## Accessibility & Inclusion
Body text ≥18px in the app, contrast ≥4.5:1, targets ≥48px, visible focus, reduced motion respected, every spoken reply also shown as text, works without a microphone (typing box), three scripts (Latin, Devanagari, Bengali) at equal quality.
