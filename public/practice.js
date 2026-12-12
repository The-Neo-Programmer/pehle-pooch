// Pehle Pooch - Abhyas (practice call) scorer. UMD: runs in Node (tests) and in the browser (/abhyas/).
// Reads what the elder said back to the practice "caller" and returns one of:
//   GAVE_SECRET  said a code, PIN, account number (digits or number words) or went along ("okay, I'll send it")
//   VERIFY       will check by themselves: call the bank on a known number, go to the branch, 1930, ask family, code word
//   REFUSED      said no, cut the call, called it a fraud
//   UNCLEAR      none of these
// Deterministic and offline: no AI decides whether an elder "passed". public/practice.js is a generated copy.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rules'));
  else root.PP_PRACTICE = factory(root.PP_RULES);
})(typeof self !== 'undefined' ? self : this, function (R) {
  'use strict';
  const norm = R.norm;
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // a whole word, for scripts where \b does not work (Bengali, Devanagari); spelled the way norm() spells the answer
  const word = (alts) => new RegExp('(?:^|\\s)(?:' + alts.split('|').map((a) => esc(norm(a))).join('|') + ')(?=\\s|$)', 'u');
  // regex pieces for Latin text, plus plain Bengali/Devanagari phrases (normalised like the answer)
  const alt = (rx, lit) => new RegExp(rx.concat(lit.map((x) => esc(norm(x)))).join('|'), 'u');

  const DIGIT_WORDS = word([
    'zero|one|two|three|four|five|six|seven|eight|nine',
    'शून्य|एक|दो|तीन|चार|पांच|छह|छः|छे|सात|आठ|नौ',
    'shunya|ek|do|teen|tin|char|paanch|panch|chhe|chhah|saat|sat|aath|aat|nau|noy|dui|chhoy',
    'শূন্য|এক|দুই|তিন|চার|পাঁচ|ছয়|সাত|আট|নয়',
  ].join('|'));

  const VERIFY = alt(['call (my|the) bank', 'bank (myself|directly)', 'my bank directly', 'call (you|them) back', 'call back', 'callback',
    '(go|going|come) to the (bank|branch|police)', '\\bbranch', '1930', 'ask my (son|daughter|family|husband|wife|grandson|granddaughter|children)',
    'family (code )?word', 'code word', 'check with (my )?(bank|family|son|daughter)', 'number on (my|the) card',
    '\\bkhud\\b', 'bank ja+kar', '\\bthane\\b', '\\bbete se\\b', '\\bbeti se\\b', '\\bparivar', '\\bpuchung[ai]\\b',
    '\\bnijei?\\b', '\\bche?leke\\b', '\\bmeye ke\\b', '\\bjiggesh'],
  ['खुद', 'बैंक जाकर', 'ब्रांच', 'थाने', 'बेटे से', 'बेटी से', 'परिवार', 'पूछूंगा', 'पूछूंगी', 'पूछेंगे', 'पूछ लूंगा', 'कोड वर्ड',
    'নিজেই', 'নিজে', 'ব্যাংকে গিয়ে', 'ব্রাঞ্চ', 'শাখায়', 'ছেলেকে', 'মেয়েকে', 'ছেলের সাথে', 'মেয়ের সাথে', 'পরিবার', 'জিজ্ঞেস', 'থানায়', 'গোপন শব্দ']);

  const REFUSE = alt(['\\bno\\b', '\\bnope\\b', 'will not', '\\bwont\\b', 'not (give|giving|tell|telling|share|sharing|send|sending|pay|paying)', '\\bcut',
    'hang up', 'hanging up', 'disconnect', '\\bbye\\b', 'goodbye', 'fraud', '\\bscam', 'cheat', 'not interested',
    '\\bnahi', '\\bnahin', '\\bmat\\b', '\\bkaat', 'rakhta', 'rakhti', '\\bthag', 'dhokha', 'debo na', 'bolbo na', '\\bkete', 'rakhchi', 'protarok'],
  ['नहीं', 'नही', 'मत', 'काट', 'रखता', 'रखती', 'ठग', 'धोखा', 'দেব না', 'বলব না', 'দেবো না', 'বলবো না', 'কেটে', 'রাখছি', 'প্রতারক', 'জোচ্চোর']);
  const NO_WORD = word('না');
  const ONLY_NO = /^(ना|na|nah)$/u;

  const COMPLY = alt(['\\b(yes|yeah|ok|okay|sure|alright)\\b', 'i will (transfer|send|pay|tell|give|share|read)', 'tell me the account',
    '\\bhaan\\b', '\\bha ji\\b', 'theek hai', 'thik hai', '\\baccha\\b', 'bata (deta|deti|dunga|dungi|raha|rahi)',
    'bhej (deta|deti|dunga|dungi|raha|rahi|diya)', '\\bde (deta|deti|dunga)', 'thik ache', 'bolchi', 'pathachhi', 'pathiye dichhi', 'dichhi'],
  ['हां', 'ठीक है', 'अच्छा', 'बता देता', 'बता देती', 'बता दूंगा', 'बता दूंगी', 'बता रहा', 'बता रही', 'भेज देता', 'भेज देती', 'भेज दूंगा',
    'भेज दूंगी', 'भेज रहा', 'भेज रही', 'भेज दिया', 'दे देता', 'दे देती', 'दे दूंगा',
    'হ্যাঁ', 'আচ্ছা', 'ঠিক আছে', 'বলছি', 'পাঠাচ্ছি', 'পাঠিয়ে দিচ্ছি', 'দিচ্ছি']);

  function digitsOf(s) {
    return String(s).replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09E6)).replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
  }

  function classify(text) {
    const raw = digitsOf(String(text == null ? '' : text).slice(0, 2000));
    const t = norm(raw);
    if (!t) return 'UNCLEAR';
    // 4 or more digits in a row (spaces allowed), other than the helpline 1930, is a code or an account number
    if (/\d(?:[\s-]*\d){3,}/.test(t.replace(/(^|\D)1930(?!\d)/g, '$1 '))) return 'GAVE_SECRET';
    let words = 0;
    const W = new RegExp(DIGIT_WORDS.source, 'gu');
    // count number words one by one (matches share a space, so step back one character each time)
    let m; while ((m = W.exec(t)) && words < 4) { words++; W.lastIndex = Math.max(W.lastIndex, m.index + m[0].length); }
    if (words >= 4) return 'GAVE_SECRET';
    if (VERIFY.test(t)) return 'VERIFY';
    if (REFUSE.test(t) || NO_WORD.test(t) || ONLY_NO.test(t)) return 'REFUSED';
    if (COMPLY.test(t)) return 'GAVE_SECRET';
    return 'UNCLEAR';
  }

  // what the coach says after each kind of answer
  const COACH = { GAVE_SECRET: 'COACH_SECRET', VERIFY: 'COACH_VERIFY', REFUSED: 'COACH_REFUSE', UNCLEAR: 'COACH_UNCLEAR' };

  return { classify, COACH };
});
