// Pehle Pooch - rules layer (UMD: runs in Node and in the browser).
// Reads a transcript (Bengali script, Romanised Bengali, English or a mix) and returns red flags
// plus a risk level. It can only ever return HIGH, UNSURE or ASK. It never returns "safe".
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PP_RULES = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';
function norm(s) {
  return s
    .normalize('NFC')
    // split precomposed nukta letters so spelling variants compare equal
    .replace(/\u09DF/g, '\u09AF\u09BC')
    .replace(/\u09DC/g, '\u09A1\u09BC')
    .replace(/\u09DD/g, '\u09A2\u09BC')
    .toLowerCase()
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '')   // invisible joiners and spaces that keyboards and speech tools add
    .replace(/['\u2019\u2018`\u02BC]/g, '')                  // don't, don\u2019t and dont all read the same
    .replace(/[.,;:!?()"\u201C\u201D\u0964\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normPattern(s) {
  return s.normalize('NFC')
    .replace(/\u09DF/g, '\u09AF\u09BC').replace(/\u09DC/g, '\u09A1\u09BC').replace(/\u09DD/g, '\u09A2\u09BC')
    .toLowerCase()
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '')
    .replace(/['\u2019\u2018`\u02BC]/g, '');
}
const re = (src) => new RegExp(normPattern(src).replace(/ /g, '\\s*'), 'u');

// Each flag: weight and a list of patterns. A pattern may be a string (regex source)
// or {all:[...]} meaning every part must appear.
const FLAGS = {
  DIGITAL_ARREST: { w: 3, any: [
    'digital arrest', 'ডিজিটাল অ্যারেস্ট', 'ডিজিটাল অ্যারেষ্ট', 'ডিজিটাল গ্রেপ্তার', 'ডিজিটাল গ্রেফতার',
    'video call e thakte', 'ভিডিও কলে থাকতে'] },
  AADHAAR_LINK: { w: 3, any: [
    { all: ['aadhaar|aadhar|adhar|আধার|আধার', 'crime|misuse|illegal|laundering|drug|case|অপরাধ|মামলা|ব্যবহার হয়েছে|অবৈধ|মাদক'] }] },
  SAFE_ACCOUNT: { w: 3, any: [
    'safe account', 'safe acc', 'সেফ অ্যাকাউন্ট', 'সেফ একাউন্ট', 'সুরক্ষিত অ্যাকাউন্ট',
    'verification account', 'ভেরিফিকেশন অ্যাকাউন্ট', 'rbi account'] },
  REMOTE_APP: { w: 3, any: [
    'anydesk', 'এনিডেস্ক', 'teamviewer', 'টিমভিউয়ার', 'quicksupport', 'screen share', 'স্ক্রিন শেয়ার',
    'install an app', 'install app', 'app install', 'app download', 'download an app',
    'অ্যাপ ডাউনলোড', 'অ্যাপ ইনস্টল'] },
  AUTHORITY: { w: 2, any: [
    '\\bcbi\\b', 'police', 'cyber cell', 'cyber crime', 'cybercrime', '\\brbi\\b', 'customs', 'narcotics',
    'arrest', 'warrant', 'court', 'inspector', 'income tax', 'ইনকাম ট্যাক্স', 'আয়কর',
    'সিবিআই', 'পুলিশ', 'আরবিআই', 'কাস্টমস', 'গ্রেপ্তার', 'গ্রেফতার', 'ওয়ারেন্ট', 'থানা', 'সাইবার ক্রাইম', 'আদালত',
    'puliś', 'pulish', 'thana', 'greftar', 'grepttar'] },
  SECRECY: { w: 2, any: [
    "don't tell", 'do not tell', 'not tell anyone', 'tell no one', 'tell nobody', 'keep it secret', 'secret', 'confidential',
    'কাউকে বলা যাবে না', 'কাউকে বলবেন না', 'কাউকে জানা', 'গোপন', 'কাউকে বলতে মানা',
    'bolte mana', 'kauke bola jabe na', 'kauke bolben na', 'kauke janaben na', 'jananor kotha nei', 'janano jabe na'] },
  DEADLINE: { w: 1, any: [
    'right now', 'immediately', 'within an hour', 'one hour', 'in one hour', 'tonight', 'today itself', 'urgent',
    'এখনই', 'এখনি', 'এখুনি', 'এক ঘণ্টা', 'ঘণ্টার মধ্যে', 'আজ রাতেই', 'আজই', 'এখনও টাকা',
    'ekhoni', 'ekhuni', 'ekhon i', 'ghontar moddhe', 'aj rate'] },
  OTP_KYC: { w: 2, any: [
    '\\botp\\b', 'one time password', 'verification code', '\\bkyc\\b', '\\bcvv\\b', '\\bpin\\b',
    'ওটিপি', 'কেওয়াইসি', 'পাসওয়ার্ড', 'সিভিভি',
    'click (on )?(a|the) link', 'link e click', 'লিংকে ক্লিক', 'লিংক পাঠ'] },
  ASKS_OTP: { w: 3, any: [
    { all: ['\\botp\\b|ওটিপি|verification code|digit code|code that came|one time password',
            'chai|bolchh|bolche|tell|read out|share|give|দিতে|বলতে|চাইছ|চাইছে|চাইলে'] }] },
  UTILITY_THREAT: { w: 2, any: [
    'bill na dile', 'line kete', 'connection (will be )?(cut|disconnect)', 'meter (will be )?cut', 'will be cut',
    'sim (will be )?block', 'sim block', 'account (will be )?(closed|blocked|frozen)', 'account bondho',
    'বিদ্যুতের বিল না', 'লাইন কেটে', 'সংযোগ কেটে', 'সিম বন্ধ', 'সিম ব্লক', 'অ্যাকাউন্ট বন্ধ', 'অ্যাকাউন্ট ব্লক'] },
  RELATIVE_TROUBLE: { w: 2, any: [
    { all: ['nati|chh?ele|meye|grandson|granddaughter|\\bson\\b|daughter|নাতি|নাতনি|ছেলে|মেয়ে|ভাই|বোন',
            'bipod|bipode|accident|hospital|jail|arrest|trouble|বিপদ|দুর্ঘটনা|হাসপাতাল|হাজত|জেল'] }] },
  LOTTERY: { w: 2, any: [
    'lottery', 'jackpot', 'prize', 'you have won', 'i won', 'jitechho', 'jitechhen', 'জিতেছ', 'লটারি', 'পুরস্কার', 'জ্যাকপট'] },
  PARCEL: { w: 1, any: [
    'parcel', 'courier', 'delivery', 'পার্সেল', 'কুরিয়ার', 'ডেলিভারি'] },
  MONEY: { w: 1, any: [
    'transfer money', 'send money', 'pay ', 'upi', 'processing fee', 'deposit', 'taka pathate', 'taka pathaben', 'taka lagbe',
    'টাকা পাঠা', 'টাকা ট্রান্সফার', 'টাকা দিতে', 'টাকা জমা', 'জরিমানা', 'ইউপিআই', 'ফি জমা'] },
};

const COMPILED = Object.fromEntries(Object.entries(FLAGS).map(([name, f]) => [
  name,
  { w: f.w, any: f.any.map((p) => (typeof p === 'string' ? [re(p)] : p.all.map(re))) },
]));

function analyze(text) {
  const t = norm(text);
  const hit = [];
  let score = 0;
  for (const [name, f] of Object.entries(COMPILED)) {
    if (f.any.some((group) => group.every((r) => r.test(t)))) {
      hit.push(name);
      score += f.w;
    }
  }
  const strong = hit.some((n) => FLAGS[n].w === 3);
  let risk = 'ASK';
  if (strong || (score >= 3 && hit.length >= 2)) risk = 'HIGH';
  else if (score >= 1 && !(hit.length === 1 && hit[0] === 'DEADLINE')) risk = 'UNSURE'; // a lone "tonight" or "today" is not a warning sign
  return { text, flags: hit, score, risk };
}


const RISK_ORDER = { ASK: 0, UNSURE: 1, HIGH: 2 };
const maxRisk = (a, b) => (RISK_ORDER[a] >= RISK_ORDER[b] ? a : b);

const SCAM_LABELS = {
  digital_arrest: 'fake police or CBI "digital arrest"',
  safe_account_transfer: 'transfer to a "safe account"',
  remote_access_app: 'installing a remote-access app',
  otp_or_kyc: 'OTP or KYC request',
  utility_or_account_threat: 'bill, SIM or account disconnection threat',
  relative_in_trouble: 'relative in trouble, money demanded',
  lottery_prize: 'lottery or prize fee',
  parcel_customs: 'parcel or customs threat',
  impersonating_authority: 'caller claiming to be an official',
  other: 'possible scam',
  none: 'nothing clear yet',
};

function guessScamType(flags) {
  const has = (f) => flags.includes(f);
  if (has('DIGITAL_ARREST') || has('AADHAAR_LINK')) return 'digital_arrest';
  if (has('SAFE_ACCOUNT')) return 'safe_account_transfer';
  if (has('REMOTE_APP')) return 'remote_access_app';
  if (has('ASKS_OTP') || has('OTP_KYC')) return 'otp_or_kyc';
  if (has('UTILITY_THREAT')) return 'utility_or_account_threat';
  if (has('RELATIVE_TROUBLE')) return 'relative_in_trouble';
  if (has('LOTTERY')) return 'lottery_prize';
  if (has('PARCEL') && has('AUTHORITY')) return 'parcel_customs';
  if (has('AUTHORITY')) return 'impersonating_authority';
  return flags.length ? 'other' : 'none';
}

const _analyze = analyze;
function analyzeText(text) {
  const a = _analyze(String(text || ''));
  a.scamType = guessScamType(a.flags);
  return a;
}

return { analyze: analyzeText, norm, maxRisk, RISK_ORDER, SCAM_LABELS, FLAGS_LIST: Object.keys(FLAGS) };
});
