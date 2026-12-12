// Pehle Pooch - rules layer (UMD: runs in Node and in the browser).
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
            'dedo|de do|दे दो|maang|मांग|দিন|din\\b'] }] },
  CARD_DETAILS: { w: 3, any: [
    '\\bcvv\\b', 'সিভিভি', 'सीवीवी', 'expiry date', 'card (ka |er )?number', 'कार्ड (का )?नंबर', 'কার্ডের নম্বর', 'কার্ড নম্বর',
    { all: ['card|कार्ड|কার্ড', '\\bpin\\b|पिन|পিন|expiry|एक्सपायरी', V.demand] }] },
  APK: { w: 3, any: [
    '\\bapk\\b', 'एपीके', 'এপিকে', '\\.apk', 'wedding (card|invitation) (file|app)', 'शादी का कार्ड .*(फाइल|ऐप)'] },
  SEXTORTION: { w: 3, any: [
    { all: [V.video, 'viral|वायरल|ভাইরাল|post (it|the|my)|contacts|leak|upload|send it to', 'money|pay|paise|पैसे|taka|টাকা|unless|warna|वरना|agar|अगर|na dile|না দিলে|\\bor\\b'] },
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
const NEWS = re('\\bnews\\b|\\btv\\b|khabar|खबर|সংবাদ|খবর|heard about|read about|\\bstory\\b|article|awareness');
const DEMANDS = ['MONEY', 'ADVANCE_FEE', 'REMOTE_APP', 'APK', 'CARD_DETAILS', 'QR_RECEIVE', 'SAFE_ACCOUNT', 'PERSONAL_INFO', 'INVESTMENT', 'TASK_JOB'];

const COMPILED = Object.fromEntries(Object.entries(FLAGS).map(([name, f]) => [
  name,
  { w: f.w, any: f.any.map((p) => (typeof p === 'string' ? [re(p)] : p.all.map(re))) },
]));

function analyze(text) {
  const t = norm(text);
  let hit = [];
  for (const [name, f] of Object.entries(COMPILED)) {
    if (f.any.some((group) => group.every((r) => r.test(t)))) hit.push(name);
  }
  const notes = [];
  // "never share your OTP" is advice, not a demand
  if (hit.includes('ASKS_OTP') && ADVICE.some((r) => r.test(t))) { hit = hit.filter((n) => n !== 'ASKS_OTP'); notes.push('advice'); }
  let score = hit.reduce((s, n) => s + FLAGS[n].w, 0);
  const strong = hit.some((n) => FLAGS[n].w === 3);
  const medium = hit.some((n) => FLAGS[n].w === 2);
  let risk = 'ASK';
  if (strong || (score >= 3 && hit.length >= 2 && medium)) risk = 'HIGH';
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
  other: 'possible scam',
  none: 'nothing clear yet',
};

function guessScamType(flags) {
  const has = (f) => flags.includes(f);
  if (has('DIGITAL_ARREST') || has('AADHAAR_LINK') || has('ACCUSATION')) return 'digital_arrest';
  if (has('SEXTORTION')) return 'sextortion';
  if (has('SAFE_ACCOUNT')) return 'safe_account_transfer';
  if (has('APK')) return 'apk_file';
  if (has('REMOTE_APP')) return 'remote_access_app';
  if (has('INVESTMENT')) return 'investment';
  if (has('TASK_JOB')) return 'task_job';
  if (has('QR_RECEIVE')) return 'upi_receive';
  if (has('CARD_DETAILS')) return 'card_details';
  if (has('DRUGS_PARCEL') || (has('PARCEL') && has('AUTHORITY'))) return 'parcel_customs';
  if (has('TELECOM_TRAI')) return 'telecom_trai';
  if (has('ASKS_OTP') || has('KYC_LINK') || has('OTP_KYC')) return 'otp_or_kyc';
  if (has('UTILITY_THREAT')) return 'utility_or_account_threat';
  if (has('NEW_NUMBER_RELATIVE')) return 'new_number_relative';
  if (has('RELATIVE_TROUBLE')) return 'relative_in_trouble';
  if (has('LOTTERY')) return 'lottery_prize';
  if (has('FAKE_OFFICIAL_DOCS')) return 'fake_official_docs';
  if (has('AUTHORITY')) return 'impersonating_authority';
  if (has('PERSONAL_INFO')) return 'personal_details';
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

return { analyze: analyzeText, parseAnswer, norm, maxRisk, RISK_ORDER, SCAM_LABELS, FLAGS_LIST: Object.keys(FLAGS), ANSWERS: Object.keys(ANSWER_FLAG).concat('none') };
});
