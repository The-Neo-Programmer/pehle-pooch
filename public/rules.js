// Pehle Poocho - rules layer (UMD: runs in Node and in the browser).
// Reads a transcript (Bengali, Hindi, English, Romanised Bengali/Hindi, or a mix) and returns red flags
// plus a risk level. It can only ever return HIGH, UNSURE or ASK. It never returns "safe".
// public/rules.js is a generated copy of this file: run `npm run build:shared` after editing.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PP_RULES = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

// Shared folding for text and patterns: spelling variants that speech tools and keyboards
// produce interchangeably must compare equal.
function fold(s) {
  return String(s).normalize('NFC')
    // Bengali: split precomposed nukta letters
    .replace(/য়/g, 'য়').replace(/ড়/g, 'ড়').replace(/ঢ়/g, 'ঢ়')
    // Devanagari: drop nukta (ज़ = ज), chandrabindu = anusvara (माँग = मांग), ऑ/ॉ = ओ/ो (ऑफिसर = ओफिसर)
    .replace(/़/g, '').replace(/ँ/g, 'ं').replace(/ऑ/g, 'ओ').replace(/ॉ/g, 'ो')
    .toLowerCase()
    .replace(/[​-‍⁠﻿­]/g, '')   // invisible joiners and spaces
    .replace(/['’‘`ʼ]/g, '');                 // don't, don’t and dont all read the same
}

function norm(s) {
  return fold(s)
    .replace(/[.,;:!?()"“”।॥\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const re = (src) => new RegExp(fold(src).replace(/ /g, '\\s*'), 'u');

// Reusable word lists (regex alternations). Keep them broad but specific to demands.
const V = {
  // someone is asking/telling the elder to give, tell or do something
  ask: 'ask|want|wants|demand|need|tell|told|share|give|read out|bata|बता|maang|मांग|chah|चाहि|pooch|पूछ|de do|दे दो|dedo|' +
       'chai|চাই|জানতে|দিতে|বলতে|dite|bolte|bolo|बोलो',
  video: 'video|vid|वीडियो|ভিডিও|photo|फोटो|ছবি',
  // narrower: someone actively asking for it now (no told/need, which ordinary news uses)
  demand: 'ask|asked|asking|wants?|demand|share|give|read out|tell (him|her|them|me)|bata(o|iye|na)|बताओ|बताइए|बताने|maang|मांग|' +
          'de do|दे दो|dedo|chai|চাই|জানতে|দিতে|বলতে|dite|bolte',
};

// Each flag: weight and a list of patterns. A pattern is a regex source string,
// or {all:[...]} meaning every part must appear somewhere in the text.
const FLAGS = {
  // ---- strong (w3): any one of these alone means HIGH ----
  DIGITAL_ARREST: { w: 3, any: [
    'digital arrest', 'ডিজিটাল অ্যারেস্ট', 'ডিজিটাল অ্যারেষ্ট', 'ডিজিটাল গ্রেপ্তার', 'ডিজিটাল গ্রেফতার', 'डिजिटल अरेस्ट', 'डिजिटल गिरफ्तार',
    'video call e thakte', 'ভিডিও কলে থাকতে', 'video call (pe|par) (hi )?raho', 'वीडियो कॉल पर (ही )?रहो', 'वीडियो कॉल पर रहना',
    'stay on (the )?video call', '(cannot|cant|not) (leave|cut|end|disconnect) the (video )?call', 'under (investigation|surveillance)'] },
  AADHAAR_LINK: { w: 3, any: [
    { all: ['aadhaa?r|adhar|আধার|आधार', 'crime|misuse|illegal|laundering|drug|case|অপরাধ|মামলা|ব্যবহার হয়েছে|অবৈধ|মাদক|' +
      'लॉन्ड्रिंग|अपराध|गैरकानूनी|ड्रग|केस|गलत काम|galat kaam|deactivat|suspend|block|cancel|बंद|ब्लॉक|বন্ধ'] }] },
  SAFE_ACCOUNT: { w: 3, any: [
    'safe account', 'safe acc', 'সেফ অ্যাকাউন্ট', 'সেফ একাউন্ট', 'সুরক্ষিত অ্যাকাউন্ট', 'सेफ अकाउंट', 'सुरक्षित खात', 'सुरक्षित अकाउंट',
    'safe khat', 'verification account', 'ভেরিফিকেশন অ্যাকাউন্ট', 'rbi account', 'deposit (my |all |your )?savings', 'सारे पैसे .*(खाते|अकाउंट)'] },
  REMOTE_APP: { w: 3, any: [
    'anydesk', 'any desk', 'এনিডেস্ক', 'অ্যানিডেস্ক', 'एनीडेस्क', 'teamviewer', 'team viewer', 'টিমভিউয়ার', 'टीमव्यूअर',
    'rustdesk', 'rust desk', 'রাস্টডেস্ক', 'रस्टडेस्क', 'airdroid', 'air droid', 'quicksupport', 'quick support', 'remote desktop',
    'screen share', 'screen sharing', 'স্ক্রিন শেয়ার', 'स्क्रीन शेयर',
    'install an app', 'install (this |the |a )?app', 'app install', 'app download', 'download (this |the |an |a )?app',
    'অ্যাপ ডাউনলোড', 'অ্যাপ ইনস্টল', 'অ্যাপ নামা', 'app namate', 'app namao', 'ऐप डाउनलोड', 'ऐप इंस्टॉल', 'ऐप इंस्टाल',
    'app download kar', 'app install kar'] },
  ASKS_OTP: { w: 3, any: [
    { all: ['\\botp\\b|ওটিপি|ओटीपी|verification code|digit code|code (that |which )?(came|i got|i received|received)|' +
            'the code|कोड|কোড|one time password',
            'chai|bolchh|bolche|tell|read out|share|give|দিতে|বলতে|চাইছ|চাইছে|চাইলে|batao|bata|बता|बोलो|bolo|' +
            'dedo|de do|दे दो|maang|मांग|দিন|' +
            // romanised Bengali "din" (give), but not the Hindi "din" (days): "2 din pehle", "kuch din se"
            'din\\b(?! ?(pehle|se\\b|baad|tak|me\\b|mein|bhar|ho|hue|hua|ka\\b|ki\\b|ke\\b|purana|purani))'] }] },
  CARD_DETAILS: { w: 3, any: [
    '\\bcvv\\b', 'সিভিভি', 'सीवीवी', 'expiry date', 'card (ka |er )?number', 'कार्ड (का )?नंबर', 'কার্ডের নম্বর', 'কার্ড নম্বর',
    { all: ['card|कार्ड|কার্ড', '\\bpin\\b|पिन|পিন|expiry|एक्सपायरी', V.demand] }] },
  APK: { w: 3, any: [
    '\\bapk\\b', 'एपीके', 'এপিকে', '\\.apk', 'wedding (card|invitation) (file|app)', 'शादी का कार्ड .*(फाइल|ऐप)'] },
  SEXTORTION: { w: 3, any: [
    { all: [V.video, 'viral|वायरल|ভাইরাল|post (it|the|my)|contacts|leak|upload|send it to', 'money|pay|paise|पैसे|taka|টাকা|unless|warna|वरना|agar|अगर|na dile|না দিলে|\\bor (else|i will|we will|they will|it will)\\b'] },
    { all: ['video call|ভিডিও কল|वीडियो कॉल', 'record|রেকর্ড|रिकॉर्ड|रिकोर्ड', 'money|pay|paise|पैसे|taka|টাকা|मांग|চাই'] },
    'nude|obscene|अश्लील|অশ্লীল|private video|गंदी वीडियो'] },
  QR_RECEIVE: { w: 3, any: [
    { all: ['\\bqr\\b|क्यूआर|কিউআর|scan|स्कैन|স্ক্যান', 'receive|get (the )?money|lene|लेने|पाने|paane|pabar|পাবার|পেতে|pete|milenge|मिलेंगे|credit'] },
    { all: ['upi pin|\\bpin\\b|पिन|পিন', 'receive|cashback|refund|lene|लेने|पाने|pete|পেতে|credit'] },
    'approve (the |a |his |their )?(payment |collect |upi )?request', 'collect request',
    { all: ['by mistake|galti se|गलती से|ভুল করে|vul kore', 'return|wapas|वापस|ferot|ফেরত|send it back'] }] },
  INVESTMENT: { w: 3, any: [
    { all: ['stock|shares?\\b|share market|share bazar|शेयर|শেয়ার|\\bipo\\b|आईपीओ|trading|ट्रेडिंग|crypto|क्रिप्टो|bitcoin|forex|' +
            'mutual fund (tips|group)|investment (group|app|plan)',
            'invest|double|दोगुना|डबल|দ্বিগুণ|returns?\\b|profit|munafa|मुनाफा|লাভ|guarantee|गारंटी|pakka|पक्का|percent|प्रतिशत|শতাংশ|%|' +
            'लगाओ|lagao|taka dile|টাকা দিলে|টাকা লাগালে'] },
    'double (my |your )?money', 'paisa double', 'paise double', 'पैसा डबल', 'पैसे डबल', 'पैसे दोगुने', 'টাকা দ্বিগুণ', 'taka double'] },
  TASK_JOB: { w: 3, any: [
    { all: ['\\btasks?\\b|टास्क|liking|like (youtube |insta|instagram )?videos?|videos? like|वीडियो लाइक|লাইক|\\brating|\\breviews?\\b|' +
            'part time|पार्ट टाइम|ghar baithe|घर बैठे|work from home|online (job|kaj|kaam)|অনলাইনে কাজ|অনলাইন কাজ|' +
            'earn money|पैसे कमाओ|paise kamao|kamai',
            'deposit|jama|जमा|জমা|unlock|pay (to|first)|pehle paise|पहले|pehle|আগে|first|fee|recharge'] }] },
  DRUGS_PARCEL: { w: 3, any: [
    { all: ['parcel|courier|package|fedex|\\bdhl\\b|पार्सल|कूरियर|কুরিয়ার|পার্সেল|কুরিয়ার',
            'drug|ड्रग|narcotic|মাদক|নেশা|illegal|passports?|অবৈধ|गैरकानूनी'] }] },
  // a stranger accusing the elder of a crime is the opening move of every "digital arrest"
  ACCUSATION: { w: 3, any: [
    { all: ['criminal complaint|legal action|\\bsuspect\\b|illegal activit|fraud (investigation|case)|suspicious (activity|activities|transactions?)|' +
            'objectionable content|pornographic|asleel|अश्लील|অশ্লীল|morphed|fake sim|misuse|money laundering|case register|' +
            'investigation (officer|team|ke liye|mein)|investigation ke dauran|cooperate|शिकायत दर्ज|कानूनी कार्रवाई|संदिग्ध|জাল সিম|অভিযোগ',
            'aap|आप|your|\\byou\\b|\\bmy\\b|\\bme\\b|mera|mere|meri|मेरा|मेरे|मेरी|मुझ|amar|আমার|apnar|আপনার|naam par|नाम पर|নামে'] }] },
  KYC_LINK: { w: 3, any: [
    { all: ['\\bkyc\\b|केवाईसी|কেওয়াইসি|pan card|pan update', 'link|लिंक|লিংক|click|क्लिक|ক্লিক|update|अपडेट|আপডেট'] },
    { all: ['\\bkyc\\b|केवाईसी|কেওয়াইসি', 'block|band|बंद|বন্ধ|suspend|closed|cut|stopped|kaat|काट'] }] },

  // ---- medium (w2): context and pressure ----
  AUTHORITY: { w: 2, any: [
    '\\bcbi\\b', 'police', 'cyber cell', 'cyber crime', 'cybercrime', '\\brbi\\b', 'customs?\\b', 'narcotics', '\\bncb\\b',
    'arrest', 'warrant', '\\bcourts?\\b', '\\bjudge\\b', 'inspector', 'income tax', 'enforcement directorate', '\\bed officer',
    'ইনকাম ট্যাক্স', 'আয়কর', 'সিবিআই', 'পুলিশ', 'আরবিআই', 'কাস্টমস', 'গ্রেপ্তার', 'গ্রেফতার', 'ওয়ারেন্ট', 'থানা', 'সাইবার ক্রাইম', 'আদালত',
    'puliś', 'pulish', 'thana', 'greftar', 'grepttar', 'giraftar',
    'सीबीआई', 'पुलिस', 'आरबीआई', 'कस्टम', 'गिरफ्तार', 'वारंट', 'थाना', 'थाने', 'साइबर क्राइम', 'साइबर सेल', 'कोर्ट', 'अदालत', 'इंस्पेक्टर',
    'इनकम टैक्स', 'आयकर', 'ओफिसर', 'अधिकारी', 'सुप्रीम कोर्ट'] },
  SECRECY: { w: 2, any: [
    'dont tell', 'do not tell', 'not tell anyone', 'tell no one', 'tell nobody', 'keep it secret', '\\bsecret\\b', 'confidential',
    '(or|not|cannot|cant) tell (my|your|the) family', 'dont tell (my|your) family',
    'কাউকে বলা যাবে না', 'কাউকে বলবেন না', 'কাউকে জানা', 'গোপন', 'কাউকে বলতে মানা',
    'bolte mana', 'kauke bola jabe na', 'kauke bolben na', 'kauke janaben na', 'jananor kotha nei', 'janano jabe na',
    'किसी को (मत|न|ना|भी मत) (बताना|बताओ|बताएं|बताइए|बोलना)', 'किसी को कुछ मत', 'गुप्त', 'गोपनीय',
    'kisi ko (mat|na|bhi mat) (batana|batao|bolna)', 'kisi ko kuch mat'] },
  OTP_KYC: { w: 2, any: [
    '\\botp\\b', 'one time password', 'verification code', '\\bkyc\\b', '\\bpin\\b',
    'ওটিপি', 'কেওয়াইসি', 'পাসওয়ার্ড', 'ओटीपी', 'केवाईसी', 'पासवर्ड', 'password',
    'click (on )?(a |the |this )?link', '(this|the) link', 'link e click', 'link pe click', 'link par click', 'लिंक पर क्लिक', 'लिंक',
    'লিংকে ক্লিক', 'লিংক পাঠ', 'লিংকে'] },
  UTILITY_THREAT: { w: 2, any: [
    'bill na dile', 'line kete', 'connection (will be )?(cut|disconnected|stopped)', 'meter (will be )?cut', 'will be (cut|stopped|disconnected|blocked|closed)',
    'disconnect', 'sim (will be )?block', 'sim block', 'sim band', 'account (will be )?(closed|blocked|frozen|suspended)', 'account bondho',
    'বিদ্যুতের বিল না', 'লাইন কেটে', 'সংযোগ কেটে', 'সংযোগ বন্ধ', 'সিম বন্ধ', 'সিম ব্লক', 'অ্যাকাউন্ট বন্ধ', 'অ্যাকাউন্ট ব্লক', 'বন্ধ হয়ে যাবে', 'বন্ধ হবে',
    'बिजली काट', 'बिजली कट', 'कनेक्शन काट', 'काट देंगे', 'kaat denge', 'kaat dege', 'light kaat', 'bijli kaat',
    'बंद हो जाएगा', 'बंद हो जाएगी', 'band ho jayega', 'band ho jaega', 'band ho jayegi', 'khata band', 'pension band', 'पेंशन बंद',
    'खाता बंद', 'अकाउंट बंद', 'सिम बंद', 'सिम ब्लॉक', 'ब्लॉक हो जाएगा'] },
  RELATIVE_TROUBLE: { w: 2, any: [
    { all: ['nati|chh?ele|meye|grandson|granddaughter|\\bson\\b|daughter|nephew|niece|নাতি|নাতনি|ছেলে|মেয়ে|ভাই|বোন|ভাইপো|ভাগ্নে|' +
            'pota|poti|beta|beti|bhatija|bhanja|पोता|पोती|बेटा|बेटी|नाती|भतीजा|भांजा|भाई|' +
            'father|mother|papa|mummy|husband|wife|pati|patni|पिता|पापा|माँ|मां|मम्मी|पति|पत्नी|বাবা|স্বামী|স্ত্রী|baba',
            'bipod|bipode|accident|hospital|jail|arrest|trouble|\\bbail\\b|operation|বিপদ|দুর্ঘটনা|হাসপাতাল|হাজত|জেল|অ্যাক্সিডেন্ট|' +
            'जेल|अस्पताल|हॉस्पिटल|होस्पिटल|एक्सीडेंट|गिरफ्तार|पकड़ा|पकडा|मुसीबत|giraftar|pakda|musibat|' +
            // held by the police (police alone is not trouble: "my son is a police officer")
            'pakad|पकड़|থানা|থানায়|থানাতে|thana|थाने|थाना|हवालात|custody|police station|পুলিশ.{0,20}(আটক|ধরে)|police.{0,20}(atk|dhore|caught|took|picked|detain)'] }] },
  NEW_NUMBER_RELATIVE: { w: 2, any: [
    'new number', 'number (has )?changed', 'changed (his|her|my) number', 'naya number', 'नया नंबर', 'नए नंबर', 'নতুন নম্বর', 'notun number',
    'phone (is |was )?lost', 'lost (his|her|my) phone', 'phone kho', 'फोन खो', 'ফোন হারিয়ে'] },
  TELECOM_TRAI: { w: 2, any: [
    '\\btrai\\b', 'ट्राई', 'ট্রাই', 'telecom department', 'press (9|nine|1|one)\\b', '(9|nau|नौ) dabao', 'नौ दबा', '9 दबा', 'dabaiye',
    'number (will be )?(cut|blocked|disconnected|band)', 'mobile number .*illegal', 'illegal (ads|advertisements?)'] },
  FAKE_OFFICIAL_DOCS: { w: 2, any: [
    '\\bfir\\b', 'एफआईआर', 'এফআইআর', 'arrest warrant', 'court (order|notice)', 'summons', 'legal notice',
    'case (registered|filed|darj)', 'केस दर्ज', 'মামলা হয়েছে', 'मुकदमा'] },
  LOTTERY: { w: 2, any: [
    'lottery', 'jackpot', 'prize', 'lucky draw', '\\bkbc\\b', 'you have won', 'i (have )?won', 'won a (car|phone|iphone|bike|lottery)', 'free iphone',
    'jitechho', 'jitechhen', 'জিতেছ', 'লটারি', 'পুরস্কার', 'জ্যাকপট', 'लॉटरी', 'लोटरी', 'इनाम', 'lottery lagi', 'jeeta', 'जीता', 'जीते'] },
  ADVANCE_FEE: { w: 2, any: [
    'processing fee', 'registration fee', 'delivery charges?', 'clearance (charge|fee)', 'release (my |the )?(parcel|money|prize)',
    'pay (the )?gst', 'gst first', 'tax first', 'पहले टैक्स', 'टैक्स के पैसे', 'pehle tax', 'unlock (my )?earnings', 'bail money', '\\bbail\\b',
    'प्रोसेसिंग फीस', 'processing fees?', 'फीस भरो', 'fee bharo', 'ফি জমা', 'জরিমানা', 'jorimana', 'जुर्माना', 'jurmana', 'fine (to|now)'] },
  PERSONAL_INFO: { w: 2, any: [
    { all: ['date of birth|address|aadhaa?r number|pan number|account details|bank details|pension details|' +
            'जन्मतिथि|जन्म तिथि|घर का पता|पता (बताओ|बताइए|पूछ|मांग)|आधार नंबर|खाते की जानकारी|details|জন্মতারিখ|ঠিকানা|আধার নম্বর|অ্যাকাউন্টের তথ্য',
            V.ask + '|verify|asking|पूछ'] }] },

  // ---- weak (w1): pressure or money words that are common in ordinary life too ----
  DEADLINE: { w: 1, any: [
    'right now', 'immediately', 'within an hour', 'one hour', 'in one hour', '\\d+ hours?', 'two hours', 'tonight', 'today itself',
    'urgent', 'at once', 'expire', 'lapse',
    'এখনই', 'এখনি', 'এখুনি', 'এক্ষুনি', 'এক ঘণ্টা', 'ঘণ্টার মধ্যে', 'আজ রাতেই', 'আজ রাতে', 'আজই', 'এখনও টাকা',
    'ekhoni', 'ekhuni', 'ekhon i', 'ghontar moddhe', 'aj rate',
    'अभी', 'तुरंत', 'जल्दी', 'आज रात', 'आज ही', 'घंटे में', 'घंटे के अंदर', 'जरूरी', 'abhi', 'turant', 'jaldi', 'aaj raat', 'ghante mein', 'zaruri', 'jaruri'] },
  PARCEL: { w: 1, any: [
    'parcel', 'courier', 'delivery', 'fedex', 'পার্সেল', 'কুরিয়ার', 'ডেলিভারি', 'पार्सल', 'कूरियर', 'डिलीवरी'] },
  MONEY: { w: 1, any: [
    'transfer money', 'send money', 'pay ', 'payment', 'upi', 'deposit', 'needs? money', 'money (for|urgently|now)',
    'taka pathate', 'taka pathaben', 'taka pathao', 'taka lagbe', 'taka dite', 'taka din',
    // 'if the money is not sent…' is still a demand for money
    'টাকা না পাঠা', 'taka na patha', 'पैसे नहीं भेज', 'paise nahi bhej', 'paise na bhej',
    'টাকা পাঠা', 'টাকা ট্রান্সফার', 'টাকা দিতে', 'টাকা দিন', 'টাকা জমা', 'টাকা লাগবে', 'ইউপিআই',
    'पैसे (भेज|भर|डाल|जमा|दे|मांग|ट्रांसफर|लगा)', 'पैसा (भेज|भर|डाल|जमा|दे|लगा)', 'पैसे चाहिए', 'भरो', 'जमा करो', 'भुगतान', 'पेमेंट', 'यूपीआई',
    'paise (bhej|bhar|daal|dal|jama|de|maang|transfer|chahiye)', 'paisa (bhej|bhar|daal|jama|de)', 'bharo', 'jama karo', 'payment karo', 'pay karo',
    'transfer kar', 'bhej (do|dijiye|dijie|dena)', 'भेज (दो|दीजिए|दीजिये|देना|दें)', 'পাঠিয়ে দিন', 'pathiye din', '\\d[\\d,]{2,} .*(bhej|भेज|pay|send|পাঠা)'] },
};

// Phrases that turn a warning word into advice ("never share your OTP") or a report about
// someone else ("I saw a news story about digital arrest"). They only soften, never hide, a demand.
const ADVICE = [re('(never|dont|do not|not)( to)? (share|tell|give) (my |your |the |any |an )?(otp|code|pin|password)'), re('(ओटीपी|otp|कोड|code) (कभी )?(मत|ना|न) (बताना|बताओ|बताएं|देना|दो)'),
  re('কখনো .*(দেবেন না|বলবেন না)'), re('(ওটিপি|otp) (কাউকে )?(দেবেন|বলবেন) না'), re('kabhi .*mat (batana|dena)'),
  re('(otp|ओटीपी|code|कोड).{0,24}(mat|मत) (do|dena|batana|batao|दो|देना|बताना|बताओ)')];
// A real bank SMS carries the code itself: "Your OTP is 482913. Do not share it with anyone." Only then does
// "do not share it" count as advice (a caller saying "tell me the OTP, don't share it" is still a demand).
const SMS_CODE = /(otp|code|ओटीपी|ওটিপি)\D{0,30}\d{4,8}/i;
const ASKING = re('\\b(asked|asking|asks|wants?|wanted|demand\\w*)\\b|tell me|give me|read (it |the )?out|bata(o|iye|na)\\b|बताओ|बताइए|बताने|maang|मांग|bolo\\b|बोलो|chaich|চাইছ|চাইল|দিতে বল|বলতে বল|dite bol|bolte bol');
const SMS_ADVICE = [re('(never|dont|do not|not) (share|tell|give) (it|this)'), re('(किसी को|किसी के साथ) (शेयर )?(न|ना|मत) (करें|करे|बताएं)'),
  re('কাউকে (জানাবেন|দেবেন|বলবেন|শেয়ার করবেন) না')];
const NEWS = re('\\bnews\\b|\\btv\\b|khabar|खबर|সংবাদ|খবর|heard about|read about|\\bstory\\b|article|awareness');
// signs that only set the scene; on their own (without a demand, secrecy or a strong sign) they never mean Stop
const CONTEXT_ONLY = ['AUTHORITY', 'RELATIVE_TROUBLE', 'DEADLINE', 'PARCEL'];
const DEMANDS = ['MONEY', 'ADVANCE_FEE', 'REMOTE_APP', 'APK', 'CARD_DETAILS', 'QR_RECEIVE', 'SAFE_ACCOUNT', 'PERSONAL_INFO', 'INVESTMENT', 'TASK_JOB'];

const COMPILED = Object.fromEntries(Object.entries(FLAGS).map(([name, f]) => [
  name,
  { w: f.w, any: f.any.map((p) => (typeof p === 'string' ? [re(p)] : p.all.map(re))) },
]));

// ---- Links and phone numbers (v3.6): for messages the elder shares or pastes, and numbers said aloud ----
// Works on the raw text (norm() removes the dots and plus signs these checks need). Offline, no lookups.
const LINK_FLAGS = {
  LOOKALIKE_LINK: 3,   // a bank/government/company name inside a web address that is not theirs
  FOREIGN_OFFICIAL: 3, // a foreign number (or "international call") claiming to be police, a bank, TRAI, customs...
  GOV_CLAIM_LINK: 2,   // a government-type message (challan, pension, electricity...) with a link that is not an official site
  SHORT_LINK: 2,       // bit.ly and friends hide where a link goes
  ODD_LINK: 2,         // punycode, a bare IP address, or a cheap web ending (.icu, .top, .xyz ...)
};
const WEIGHT = Object.assign(Object.fromEntries(Object.entries(FLAGS).map(([k, f]) => [k, f.w])), LINK_FLAGS);

// Official web addresses (the site itself or any part of it). Anything ending in .gov.in, .nic.in or .bank.in counts too.
const OFFICIAL = {
  parivahan: ['parivahan.gov.in'], echallan: ['parivahan.gov.in'], uidai: ['uidai.gov.in'], aadhaar: ['uidai.gov.in'],
  incometax: ['incometax.gov.in'], epfo: ['epfindia.gov.in'], indiapost: ['indiapost.gov.in'], jeevanpramaan: ['jeevanpramaan.gov.in'],
  pmkisan: ['pmkisan.gov.in'], trai: ['trai.gov.in'], npci: ['npci.org.in'], irctc: ['irctc.co.in'], lic: ['licindia.in'],
  sbi: ['sbi.co.in', 'onlinesbi.sbi', 'onlinesbi.com', 'sbicard.com', 'sbilife.co.in', 'sbimf.com'], yono: ['sbi.co.in', 'onlinesbi.sbi'],
  hdfc: ['hdfcbank.com', 'hdfc.com', 'hdfclife.com'], icici: ['icicibank.com', 'icicidirect.com', 'iciciprulife.com'],
  axis: ['axisbank.com'], pnb: ['pnbindia.in'], kotak: ['kotak.com'], canara: ['canarabank.com'],
  indane: ['indane.co.in', 'indianoil.in', 'iocl.com'], bharatgas: ['ebharatgas.com', 'bharatpetroleum.in'], hpgas: ['myhpgas.in', 'hindustanpetroleum.com'],
  wbsedcl: ['wbsedcl.in'], cesc: ['cesc.co.in'], bses: ['bsesdelhi.com'], tatapower: ['tatapower.com', 'tatapower-ddl.com'], mahadiscom: ['mahadiscom.in'],
  paytm: ['paytm.com', 'paytm.in'], phonepe: ['phonepe.com'], amazon: ['amazon.in', 'amazon.com', 'amzn.to', 'amzn.in', 'amazon.co.uk', 'amazon.ae', 'amazon.ca', 'amazon.com.au', 'amazon.de', 'amazon.sg'], flipkart: ['flipkart.com', 'fkrt.it'],
};
const OFFICIAL_HOSTS = [].concat(...Object.values(OFFICIAL));
// Short brand names only count as a whole part of the address, and only when the message is about money or an account.
const SHORT_BRANDS = ['sbi', 'yono', 'hdfc', 'icici', 'axis', 'pnb', 'lic', 'trai', 'npci', 'epfo', 'cesc', 'bses', 'irctc', 'kotak'];
const MONEY_CONTEXT = re('bank|account|\\bkyc\\b|card|reward|points|upi|refund|pay|bill|बैंक|खाता|अकाउंट|केवाईसी|ব্যাংক|অ্যাকাউন্ট|কেওয়াইসি|পয়েন্ট|টাকা|पैसे');
const SHORTENERS = ['bit.ly', 'tinyurl.com', 'cutt.ly', 'is.gd', 't.ly', 'rb.gy', 'shorturl.at', 'tiny.cc', 'ow.ly', 'rebrand.ly', 's.id', 'v.gd',
  'goo.gl', 'surl.li', 'bitly.ws', 'u.to', 'shorturl.asia', 'tny.im', 'qr.ae', 'clck.ru', 'urlz.fr', 'bl.ink', 'short.gy'];
// Links people share every day: not flagged as hidden or odd.
const EVERYDAY = ['youtu.be', 'youtube.com', 'wa.me', 'whatsapp.com', 'photos.app.goo.gl', 'maps.app.goo.gl', 'forms.gle', 'google.com', 'facebook.com', 'instagram.com',
  'amazonaws.com', 'cloudfront.net', 'googleapis.com', 'googleusercontent.com', 'sharepoint.com', '1drv.ms', 'dropbox.com'];
const CHEAP_TLD = /\.(icu|top|xyz|buzz|click|cyou|sbs|rest|cfd|lol|bond|tk|ml|ga|cf|gq|pw|vip|online|site|live|shop|store|work|link|win|loan|support|cam|monster|quest|beauty|hair|skin|today)$/;
const KNOWN_TLD = /\.(com|in|net|org|co|info|biz|gov|nic|edu|io|me|ly|gy|gd|at|to|be|id|ws|ru|fr|im|ae|cc|app|ink|asia|sbi|bank|us|uk)$/;
// Government business only: electricity, gas and most bill payments are private companies with their own sites.
const SHORT_END = /\.(to|me|at|be|id|im|in|co|ly|gy|gd|ws|cc|ae|us|uk|io|fr|ru)$/;
const GOV_TOPIC = re('challan|चालान|চালান|traffic fine|police|पुलिस|পুলিশ|aadhaa?r|आधार|আধার|\\bpan\\b|income tax|आयकर|tax refund|pension|पेंशन|পেনশন|' +
  'subsidy|सब्सिडी|pm kisan|pmkisan|पीएम किसान|किसान सम्मान|\\bration card|राशन कार्ड|\\bepf|court|कोर्ट|government|सरकार|সরকার|' +
  'india post|parivahan|\\brto\\b|fastag|life certificate|jeevan pramaa?n|jeevanpramaan|जीवन प्रमाण');
const CLAIMS_TO_BE = re('(from|of) (the |my |your )?(bank|police|cbi|trai|customs|courier|fedex|dhl|rbi|income tax|telecom|cyber ?cell|government|kyc)\\b|' +
  '(says|said|saying|claims?|claiming) (he|she|they|it|that he|that she) (is|are|was|were) (from |an? )?(the |my |your )?(bank|police|cbi|trai|customs|courier|officer|government|rbi)|' +
  '(bank|police|trai|customs|courier|सरकार|बैंक|पुलिस|ट्राई|ব্যাংক|পুলিশ|ট্রাই).{0,15}(se|से|থেকে|theke) (hai|हूं|हूँ|हैं|बोल|bol|বলছি|বলছে|bolchi|bolchhe)|' +
  'officer|अधिकारी|अफसर|অফিসার');
const INTL_WORDS = re('international (call|number)|foreign number|videshi number|विदेशी नंबर|बाहर (का|के) नंबर|বিদেশি নম্বর|বিদেশের নম্বর|isd (call|number)');

function asciiDigits(s) {
  return String(s).replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09E6)).replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
}
function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
const under = (host, d) => host === d || host.endsWith('.' + d);
const isOfficialHost = (host) => /\.(gov|nic|bank)\.in$/.test(host) || OFFICIAL_HOSTS.some((d) => under(host, d));

// The web addresses in a text, as lowercase host names. "echallan dot pasvahan dot icu" (said aloud) counts too.
function findHosts(raw) {
  // Token by token (linear time even on hostile input); a web address is never longer than 253 characters.
  const s = asciiDigits(fold(String(raw).slice(0, 4000))).replace(/\s+(?:dot|डोट|डॉट|ডট)\s+/g, '.');
  const hosts = [];
  for (let tok of s.split(/[\s,;|<>"'()[\]{}]+/)) {
    const h = tok.indexOf('http');
    if (h > 0) tok = tok.slice(h);
    tok = tok.replace(/[.!?।:]+$/, '');
    if (tok.length < 4 || tok.length > 253 || tok.indexOf('.') < 0) continue;
    const m = /^(https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z0-9-]{2,})(?:[:/?#].*)?$/.exec(tok);
    if (!m) continue;
    const host = m[2].replace(/^www\./, '');
    const ip = /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
    if (!ip && /^\d|\.\d+$/.test(host)) continue;                          // 9.30, 5.20 pm
    const bare = !ip && !m[1] && !tok.startsWith('www.') && !CHEAP_TLD.test(host) && !host.startsWith('xn--') && !/[/?#]/.test(tok);
    const labels = host.split('.');
    if (bare && labels.length === 2 && (labels[0].length < 3 || (labels[0].length < 5 && SHORT_END.test(host)))) continue; // the.in, kaam.to
    if (ip || m[1] || tok.startsWith('www.') || KNOWN_TLD.test(host) || CHEAP_TLD.test(host) || host.startsWith('xn--')) hosts.push(host);
  }
  return hosts;
}

function brandOf(host) {
  // the parts of the address before its ending: "echallan.pasvahan.icu" -> ["echallan", "pasvahan"]
  const labels = host.split('.').slice(0, -1);
  const parts = [].concat(...labels.map((l) => l.split(/[-_0-9]+/))).filter(Boolean);
  for (const brand of Object.keys(OFFICIAL)) {
    if (SHORT_BRANDS.includes(brand)) { if (parts.includes(brand)) return { brand, short: true }; continue; }
    if (labels.some((l) => l.replace(/-/g, '').includes(brand))) return { brand };
    const tol = brand.length >= 8 ? 2 : brand.length >= 5 ? 1 : 0;
    if (tol && parts.some((p) => p.length >= 4 && editDistance(p.replace(/^xn/, ''), brand) <= tol)) return { brand };
  }
  return null;
}

function scanLinks(raw, t, hit) {
  const out = [];
  const add = (f) => { if (!out.includes(f)) out.push(f); };
  for (const host of findHosts(raw)) {
    if (isOfficialHost(host)) continue;
    if (EVERYDAY.some((d) => under(host, d))) continue;
    const b = brandOf(host);
    if (b && (!b.short || MONEY_CONTEXT.test(t))) add('LOOKALIKE_LINK');
    if (SHORTENERS.some((d) => under(host, d))) add('SHORT_LINK');
    else if (host.includes('xn--') || /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || CHEAP_TLD.test(host)) add('ODD_LINK');
    if (GOV_TOPIC.test(t)) add('GOV_CLAIM_LINK');
  }
  // A caller from abroad who says they are police, a bank, TRAI, customs...: real ones never call from a foreign number.
  const digits = asciiDigits(fold(raw));
  // "+92 300…", "plus 880 number", "+84 से": a country code followed by a phone number or the word "number"
  const cc = [...digits.matchAll(/(?:\+\s*|\bplus\s*|प्लस\s*|প্লাস\s*)(\d{1,3})(?=[\s-]*\d[\d\s-]{5,}|\s*(?:number|no\b|wal[ae]|नंबर|से|নম্বর|থেকে))/g)].map((m) => m[1]);
  const foreign = cc.some((c) => !c.startsWith('91')) || INTL_WORDS.test(t);
  if (foreign && (CLAIMS_TO_BE.test(t) || ['AUTHORITY', 'TELECOM_TRAI', 'ACCUSATION', 'DIGITAL_ARREST'].some((f) => hit.includes(f)))) add('FOREIGN_OFFICIAL');
  return out;
}

function analyze(text) {
  const t = norm(text);
  let hit = [];
  for (const [name, f] of Object.entries(COMPILED)) {
    if (f.any.some((group) => group.every((r) => r.test(t)))) hit.push(name);
  }
  hit = hit.concat(scanLinks(text, t, hit));
  const notes = [];
  // "never share your OTP" is advice, not a demand
  if (hit.includes('ASKS_OTP') && (ADVICE.some((r) => r.test(t)) || (SMS_CODE.test(asciiDigits(text)) && !ASKING.test(t) && SMS_ADVICE.some((r) => r.test(t))))) { hit = hit.filter((n) => n !== 'ASKS_OTP'); notes.push('advice'); }
  let score = hit.reduce((s, n) => s + WEIGHT[n], 0);
  const strong = hit.some((n) => WEIGHT[n] === 3);
  const medium = hit.some((n) => WEIGHT[n] === 2);
  let risk = 'ASK';
  // Without a strong sign, "who is calling" plus "hurry" is not enough for Stop ("the police need blood donors today"):
  // at least one sign must be something beyond the caller's role, a relative, a deadline or a parcel.
  const beyondContext = hit.some((n) => !CONTEXT_ONLY.includes(n));
  if (strong || (score >= 3 && hit.length >= 2 && medium && beyondContext)) risk = 'HIGH';
  else if (score >= 1 && !(hit.length === 1 && hit[0] === 'DEADLINE')) risk = 'UNSURE'; // a lone "tonight" is not a warning sign
  // talking about a scam seen on the news, with nothing being demanded: warn, but do not shout
  if (risk === 'HIGH' && NEWS.test(t) && !hit.some((n) => DEMANDS.includes(n))) { risk = 'UNSURE'; notes.push('news'); }
  return { text, flags: hit, score, risk, notes };
}

const RISK_ORDER = { ASK: 0, UNSURE: 1, HIGH: 2 };
const maxRisk = (a, b) => (RISK_ORDER[a] >= RISK_ORDER[b] ? a : b);

const SCAM_LABELS = {
  digital_arrest: 'fake police or CBI "digital arrest"',
  safe_account_transfer: 'transfer to a "safe account"',
  remote_access_app: 'installing a remote-access app',
  otp_or_kyc: 'OTP or KYC request',
  card_details: 'card number, CVV or PIN request',
  utility_or_account_threat: 'bill, SIM or account disconnection threat',
  telecom_trai: 'fake TRAI or SIM-block call',
  relative_in_trouble: 'relative in trouble, money demanded',
  new_number_relative: 'relative on a "new number" asking for money',
  lottery_prize: 'lottery or prize fee',
  parcel_customs: 'parcel or customs threat',
  investment: 'investment or stock-tip scheme',
  task_job: 'online task or job that needs a deposit',
  sextortion: 'video blackmail',
  upi_receive: 'QR, PIN or request "to receive money"',
  apk_file: 'APK file to install',
  fake_official_docs: 'fake FIR, warrant or court notice',
  impersonating_authority: 'caller claiming to be an official',
  personal_details: 'request for personal details',
  fake_link: 'link to a fake copy of an official website',
  hidden_link: 'short or strange link that hides where it goes',
  foreign_official: 'foreign number claiming to be an official',
  other: 'possible scam',
  none: 'nothing clear yet',
};

function guessScamType(flags) {
  const has = (f) => flags.includes(f);
  if (has('DIGITAL_ARREST') || has('AADHAAR_LINK') || has('ACCUSATION')) return 'digital_arrest';
  if (has('SEXTORTION')) return 'sextortion';
  if (has('FOREIGN_OFFICIAL')) return 'foreign_official';
  if (has('SAFE_ACCOUNT')) return 'safe_account_transfer';
  if (has('APK')) return 'apk_file';
  if (has('REMOTE_APP')) return 'remote_access_app';
  if (has('INVESTMENT')) return 'investment';
  if (has('TASK_JOB')) return 'task_job';
  if (has('QR_RECEIVE')) return 'upi_receive';
  if (has('CARD_DETAILS')) return 'card_details';
  if (has('DRUGS_PARCEL') || (has('PARCEL') && has('AUTHORITY'))) return 'parcel_customs';
  if (has('TELECOM_TRAI')) return 'telecom_trai';
  if (has('LOOKALIKE_LINK') || has('GOV_CLAIM_LINK')) return 'fake_link';
  if (has('ASKS_OTP') || has('KYC_LINK') || has('OTP_KYC')) return 'otp_or_kyc';
  if (has('UTILITY_THREAT')) return 'utility_or_account_threat';
  if (has('NEW_NUMBER_RELATIVE')) return 'new_number_relative';
  if (has('RELATIVE_TROUBLE')) return 'relative_in_trouble';
  if (has('LOTTERY')) return 'lottery_prize';
  if (has('FAKE_OFFICIAL_DOCS')) return 'fake_official_docs';
  if (has('AUTHORITY')) return 'impersonating_authority';
  if (has('PERSONAL_INFO')) return 'personal_details';
  if (has('SHORT_LINK') || has('ODD_LINK')) return 'hidden_link';
  return flags.length ? 'other' : 'none';
}

// A structured answer to the ASK question ("is the caller asking for money, an OTP or an app?").
// A stranger asking for any of these is the core scam signal, so the answer raises the risk.
const ANSWER_FLAG = { money: 'MONEY_ASKED', otp: 'OTP_ASKED', app: 'APP_ASKED' };

function analyzeText(text, answer) {
  const a = analyze(String(text || ''));
  if (ANSWER_FLAG[answer]) {
    a.flags = a.flags.concat(ANSWER_FLAG[answer]);
    a.risk = 'HIGH';
  }
  a.scamType = guessScamType(a.flags);
  if (a.scamType === 'other' || a.scamType === 'none') {
    if (answer === 'otp') a.scamType = 'otp_or_kyc';
    else if (answer === 'app') a.scamType = 'remote_access_app';
  }
  return a;
}

// A spoken answer to the ASK question, in bn/hi/en. Returns money | otp | app | none, or null when unclear
// (a bare "yes" is unclear: the buttons stay on screen). A demand word wins over "no" ("no, he wants money").
const ANSWER_WORDS = {
  otp: re('otp|o t p|ওটিপি|ওটিপ|ओटीपी|\\bcode\\b|কোড|कोड|\\bpin\\b|পিন|पिन|password|पासवर्ड'),
  app: re('\\bapp\\b|apps|application|অ্যাপ|এপ|ऐप|एप|install|ইনস্টল|इंस्टॉल|इनस्टॉल|download|ডাউনলোড|डाउनलोड|anydesk|teamviewer|apk|link|লিংক|লিঙ্ক|लिंक'),
  money: re('money|taka|টাকা|paisa|paise|पैसा|पैसे|rupee|rupay|रुपये|रुपए|টাকা|transfer|ট্রান্সফার|ट्रांसफर|send|পাঠা|भेज|upi|payment|पेमेंट|পেমেন্ট|fee|ফি|फीस'),
  none: re('^(no|nope|nothing|none|na|nah|না|নাহ|নাই|নেই|কিছু না|কিছুই না|nahi|nahin|नहीं|नही|ना|कुछ नहीं|kuch nahi|kichu na|kichhu na)(?=$|[\\s,.!?।])|none of these|kuch nahi|কিছুই না|कुछ भी नहीं|nothing like that'),
};
function parseAnswer(text) {
  const t = norm(String(text || ''));
  if (!t) return null;
  for (const k of ['otp', 'app', 'money']) if (ANSWER_WORDS[k].test(t)) return k;
  return ANSWER_WORDS.none.test(t) ? 'none' : null;
}

return { analyze: analyzeText, parseAnswer, norm, maxRisk, RISK_ORDER, SCAM_LABELS, FLAGS_LIST: Object.keys(WEIGHT), findHosts, ANSWERS: Object.keys(ANSWER_FLAG).concat('none') };
});
