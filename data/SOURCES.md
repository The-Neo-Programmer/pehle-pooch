# Test data: where each file comes from

| File | Rows | Written by | Used for tuning the rules? |
| --- | --- | --- | --- |
| `dev.json` | 18 | Pehle Poocho builder (fictional) | Yes |
| `heldout.json` | 22 | Pehle Poocho builder (fictional) | Yes, after its first untuned run (see `results-heldout-first-run.txt`) |
| `offscript.json` | 132 | Pehle Poocho builder, 12 Dec 2026: 95 scams, 7 ambiguous, 30 hard ordinary lines in English, Hindi (Devanagari), Hinglish, Bengali and Romanised Bengali, including every new scam family (investment, task/job, video blackmail, QR "to receive", card details, APK, new-number relative, TRAI/SIM, fake FIR) | Yes. Written **before** the v2 rules, then used to build them |
| `messages.json` | 57 | Pehle Poocho builder, 12 Dec 2026 (v3.6): 35 scam messages and calls (fake e-challan, electricity, KYC, wedding/PM-Kisan APK, refund, lookalike bank sites, foreign callers claiming to be officials) and 22 ordinary messages (real bank OTP and debit SMS, deliveries, family links, official .gov.in/.nic.in links, relatives abroad) in English, Hindi, Hinglish, Bengali and Romanised Bengali. Patterns from PIB/I4C advisories and news reports 2025–2026; all numbers and links made up | Yes. Written **before** the v3.6 link rules, then used to build them |
| `external-dev.json` | 180 | Third party (below): 90 scam, 90 ordinary | Yes. Misses on this set were read and fixed |
| `external-blind.json` | 113 | Third party (below): 100 scam, 13 ordinary, no overlap with `external-dev.json` | **No.** Created after the rules were written, scored once, never read for tuning |

Third-party source: *Indian Cyber Scam PhoneCall Hinglish Dataset* by ysangam,
https://huggingface.co/datasets/ysangam/Indian_Cyber_Scam_PhoneCall_Hinglish_Dataset, licensed under the
Apache License 2.0 (https://www.apache.org/licenses/LICENSE-2.0). Rows were sampled at random (fixed seed), de-duplicated,
and reduced to the fields `text`, `label` (1 = scam → `scam`, 0 → `ordinary`) and `scam_category` (→ `family`). No other changes.
These lines are mostly the caller's own words (Hinglish), not an elder's description, and many are template-generated, so they
test phrase coverage rather than real speech. Real recordings remain the next step.
