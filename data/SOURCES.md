# Test data: where each file comes from

| File | Rows | Written by | Used for tuning the rules? |
| --- | --- | --- | --- |
| `dev.json` | 18 | Pehle Pooch builder (fictional) | Yes |
| `heldout.json` | 22 | Pehle Pooch builder (fictional) | Yes, after its first untuned run (see `results-heldout-first-run.txt`) |
| `offscript.json` | 132 | Pehle Pooch builder, 12 Dec 2026: 95 scams, 7 ambiguous, 30 hard ordinary lines in English, Hindi (Devanagari), Hinglish, Bengali and Romanised Bengali, including every new scam family (investment, task/job, video blackmail, QR "to receive", card details, APK, new-number relative, TRAI/SIM, fake FIR) | Yes. Written **before** the v2 rules, then used to build them |
| `external-dev.json` | 180 | Third party (below): 90 scam, 90 ordinary | Yes. Misses on this set were read and fixed |
| `external-blind.json` | 113 | Third party (below): 100 scam, 13 ordinary, no overlap with `external-dev.json` | **No.** Created after the rules were written, scored once, never read for tuning |

Third-party source: *Indian Cyber Scam PhoneCall Hinglish Dataset* by ysangam,
https://huggingface.co/datasets/ysangam/Indian_Cyber_Scam_PhoneCall_Hinglish_Dataset, licensed under the
Apache License 2.0 (https://www.apache.org/licenses/LICENSE-2.0). Rows were sampled at random (fixed seed), de-duplicated,
and reduced to the fields `text`, `label` (1 = scam → `scam`, 0 → `ordinary`) and `scam_category` (→ `family`). No other changes.
These lines are mostly the caller's own words (Hinglish), not an elder's description, and many are template-generated, so they
test phrase coverage rather than real speech. Real recordings remain the next step.
