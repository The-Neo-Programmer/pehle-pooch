// Fixed, human-reviewed replies. The LLM never writes what the elder hears.
// UMD: used by the server, the browser and scripts/make_tts.js (which records each line once as a voice clip).
// Spoken lines never contain a name, so one recording serves every family. {family} is filled on screen only.
// Bengali and Hindi lines must be read aloud by a native speaker before real use.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PP_TEMPLATES = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const LANGS = ['bn', 'hi', 'en'];

  // The verdicts.
  const LINES = {
    HIGH: {
      bn: 'এটা একটি পরিচিত প্রতারণার মতো মনে হচ্ছে। ফোন কেটে দিন। কোনো টাকা পাঠাবেন না।',
      hi: 'यह एक जानी-पहचानी ठगी जैसा लग रहा है। फ़ोन काट दीजिए। कोई पैसा मत भेजिए।',
      en: 'This matches a known scam. Hang up. Do not send any money.',
    },
    UNSURE: {
      bn: 'আমি নিশ্চিত নই। টাকা পাঠাবেন না, কাউকে ওটিপি দেবেন না। আগে {family} ফোন করুন।',
      hi: 'मुझे पक्का नहीं पता। पैसे मत भेजिए, किसी को ओटीपी मत बताइए। पहले {family} फ़ोन कीजिए।',
      en: 'I am not sure. Do not send money or share any OTP. Call {family} first.',
    },
    ASK: {
      bn: 'কলার কি টাকা, ওটিপি, বা কোনো অ্যাপ ইনস্টল করতে বলছে?',
      hi: 'क्या फ़ोन करने वाला पैसे, ओटीपी, या कोई ऐप डाउनलोड करने को कह रहा है?',
      en: 'Is the caller asking for money, an OTP or to install an app?',
    },
    RETRY: {
      bn: 'আমি ঠিক শুনতে পাইনি, আবার বলুন।',
      hi: 'मुझे ठीक से सुनाई नहीं दिया। फिर से बोलिए।',
      en: 'I could not hear you clearly. Please say it again.',
    },
    NONE_OF_THESE: {
      bn: 'ঠিক আছে। কেউ টাকা, ওটিপি বা অ্যাপ চাইলে আবার এখানে বলুন।',
      hi: 'ठीक है। अगर कोई पैसे, ओटीपी या ऐप माँगे, तो फिर से यहाँ बताइए।',
      en: 'Okay. If anyone asks for money, an OTP or an app, say it here again.',
    },
    // Said after a family-member scam, only when the family has set up a code word.
    CODE_WORD: {
      bn: 'কলারকে আপনাদের পরিবারের গোপন শব্দটা বলতে বলুন। বলতে না পারলে ফোন কেটে দিন।',
      hi: 'फ़ोन करने वाले से अपने परिवार का कोड वर्ड पूछिए। अगर वह न बता पाए, तो फ़ोन काट दीजिए।',
      en: 'Ask the caller to say your family code word. If they cannot, hang up.',
    },
    // "I already paid / shared the OTP": what to do in the next few minutes.
    RECOVERY: {
      bn: 'এখনই ১৯৩০ নম্বরে ফোন করুন। তারপর ব্যাংকে ফোন করে অ্যাকাউন্ট আর কার্ড বন্ধ করতে বলুন। যত তাড়াতাড়ি ফোন করবেন, টাকা আটকানোর সম্ভাবনা তত বেশি।',
      hi: 'अभी 1930 पर फ़ोन कीजिए। फिर अपने बैंक को फ़ोन करके खाता और कार्ड बंद करवाइए। जितनी जल्दी फ़ोन करेंगे, पैसे रुकने की उम्मीद उतनी ज़्यादा।',
      en: 'Call 1930 now. Then call your bank and ask them to block your account and cards. The sooner you call, the better the chance to stop the money.',
    },
  };

  // One short reason, said after a HIGH or UNSURE verdict, picked by scam type. Facts only, no names, no numbers to dial.
  const WHY = {
    WHY_POLICE: {
      bn: 'পুলিশ বা সিবিআই কখনো ফোন বা ভিডিও কলে কাউকে গ্রেফতার করে না, আর কেস মেটাতে টাকা চায় না।',
      hi: 'पुलिस या सीबीआई कभी फ़ोन या वीडियो कॉल पर गिरफ़्तार नहीं करती, और केस बंद करने के लिए पैसे नहीं माँगती।',
      en: 'Police and CBI never arrest anyone over a phone or video call, and never ask for money to close a case.',
    },
    WHY_SAFE_ACCOUNT: {
      bn: 'কোনো ব্যাংক বা অফিসার কখনো টাকা "সেফ অ্যাকাউন্টে" সরাতে বলে না।',
      hi: 'कोई बैंक या अफ़सर कभी पैसे "सेफ़ अकाउंट" में डालने को नहीं कहता।',
      en: 'No bank or officer ever asks you to move your money to a "safe account".',
    },
    WHY_APP: {
      bn: 'অচেনা কেউ অ্যাপ বা ফাইল নামাতে বললে, সে আপনার ফোন আর ব্যাংক অ্যাকাউন্ট দখল করতে চায়।',
      hi: 'कोई अनजान व्यक्ति ऐप या फ़ाइल डाउनलोड करने को कहे, तो वह आपके फ़ोन और बैंक खाते पर कब्ज़ा करना चाहता है।',
      en: 'A stranger who asks you to install an app or a file wants to control your phone and your bank account.',
    },
    WHY_OTP: {
      bn: 'ব্যাংক কখনো ফোনে ওটিপি, পিন বা কার্ড নম্বর চায় না। যে চায়, সে আপনার টাকা নিতে চায়।',
      hi: 'बैंक कभी फ़ोन पर ओटीपी, पिन या कार्ड नंबर नहीं माँगता। जो माँगे, वह आपके पैसे लेना चाहता है।',
      en: 'Banks never ask for your OTP, PIN or card number on a call. Anyone who asks wants to take your money.',
    },
    WHY_DISCONNECT: {
      bn: 'ফোন করে বিদ্যুৎ, সিম বা ব্যাংকের পরিষেবা বন্ধ করা হয় না। বিল বা কার্ডে লেখা নম্বরে নিজে ফোন করে দেখে নিন।',
      hi: 'फ़ोन करके बिजली, सिम या बैंक सेवा बंद नहीं की जाती। बिल या कार्ड पर लिखे नंबर पर ख़ुद फ़ोन करके पता कीजिए।',
      en: 'Electricity, SIM and bank services are not cut off by a phone call. Check by calling the number on your bill or card.',
    },
    WHY_RELATIVE: {
      bn: 'প্রতারকরা পরিবারের লোক সেজে ফোন করে। ফোন কেটে, আপনার কাছে থাকা পুরোনো নম্বরে নিজে ফোন করুন।',
      hi: 'ठग परिवार वाले बनकर फ़ोन करते हैं। फ़ोन काटिए, और आपके पास जो पुराना नंबर है उस पर ख़ुद फ़ोन कीजिए।',
      en: 'Scammers pretend to be family. Hang up and call them back on the number you already have.',
    },
    WHY_PRIZE: {
      bn: 'সত্যিকারের পুরস্কারের জন্য কখনো আগে টাকা দিতে হয় না।',
      hi: 'असली इनाम के लिए कभी पहले पैसे नहीं देने पड़ते।',
      en: 'A real prize never asks you to pay a fee first.',
    },
    WHY_PARCEL: {
      bn: 'কুরিয়ার বা কাস্টমসের লোক পার্সেলের ব্যাপারে ফোনে কখনো টাকা বা পরিচয়পত্র চায় না।',
      hi: 'कूरियर या कस्टम वाले पार्सल के बारे में फ़ोन पर कभी पैसे या पहचान-पत्र नहीं माँगते।',
      en: 'Courier and customs staff never ask for money or your ID over a call about a parcel.',
    },
    WHY_INVEST: {
      bn: 'নিশ্চিত আর দ্রুত লাভের প্রতিশ্রুতি একটা ফাঁদ। আসল উপদেষ্টা ফোন বা চ্যাট গ্রুপে আপনাকে খোঁজে না।',
      hi: 'पक्के और जल्दी मुनाफ़े का वादा एक जाल है। असली सलाहकार फ़ोन या चैट ग्रुप से आपको नहीं ढूँढते।',
      en: 'Promises of sure, fast profit are a trap. Real advisers do not find you through calls or chat groups.',
    },
    WHY_JOB: {
      bn: 'আসল চাকরিতে কখনো আগে টাকা দিতে হয় না।',
      hi: 'असली नौकरी में कभी पहले पैसे नहीं देने पड़ते।',
      en: 'Real jobs never ask you to pay first.',
    },
    WHY_BLACKMAIL: {
      bn: 'টাকা দেবেন না। টাকা দিলে ব্ল্যাকমেল থামে না। উত্তর দেওয়া বন্ধ করুন, মেসেজগুলো রেখে দিন, পরিবারকে জানান। আপনার কোনো দোষ নেই।',
      hi: 'पैसे मत दीजिए। पैसे देने से ब्लैकमेल नहीं रुकता। जवाब देना बंद कीजिए, मैसेज संभाल कर रखिए और परिवार को बताइए। आपकी कोई ग़लती नहीं है।',
      en: 'Do not pay. Paying never stops blackmail. Stop replying, keep the messages and tell your family. You are not in trouble.',
    },
    WHY_UPI: {
      bn: 'টাকা পেতে কখনো কিউআর কোড স্ক্যান বা পিন দিতে হয় না। পিন দিলে টাকা চলে যায়।',
      hi: 'पैसे पाने के लिए कभी क्यूआर कोड स्कैन या पिन डालना नहीं पड़ता। पिन डालने से पैसे जाते हैं।',
      en: 'You never need to scan a QR code or enter your PIN to receive money. The PIN only sends money out.',
    },
    WHY_DETAILS: {
      bn: 'অচেনা কাউকে ফোনে আধার, প্যান বা ব্যাংকের তথ্য দেবেন না।',
      hi: 'अनजान कॉल करने वाले को आधार, पैन या बैंक की जानकारी मत दीजिए।',
      en: 'Do not give your Aadhaar, PAN or bank details to a caller you do not know.',
    },
    WHY_LINK: {
      bn: 'এই লিংকটা আসল ওয়েবসাইটের নয়। খুলবেন না, ওখানে টাকা দেবেন না বা কিছু লিখবেন না। সরকারি ওয়েবসাইটের শেষে থাকে .gov.in',
      hi: 'यह लिंक असली वेबसाइट का नहीं है। इसे मत खोलिए, वहाँ पैसे मत भरिए और कुछ मत लिखिए। सरकारी वेबसाइट के आख़िर में .gov.in होता है।',
      en: 'This link is not the real website. Do not open it, pay or type anything there. Government websites end in .gov.in',
    },
    WHY_HIDDEN_LINK: {
      bn: 'ছোট বা অদ্ভুত লিংক আসল ঠিকানা লুকিয়ে রাখে। মেসেজের লিংক দিয়ে টাকা দেবেন না বা কিছু লিখবেন না।',
      hi: 'छोटे या अजीब लिंक असली पता छिपाते हैं। मैसेज में आए लिंक से पैसे मत भरिए और कुछ मत लिखिए।',
      en: 'Short or strange links hide where they really go. Do not pay or type anything through a link in a message.',
    },
    WHY_FOREIGN: {
      bn: 'এই কলটা ভারতের বাইরের নম্বর থেকে। পুলিশ, সিবিআই, ব্যাংক বা ট্রাই কখনো বিদেশি নম্বর থেকে ফোন করে না।',
      hi: 'यह कॉल भारत के बाहर के नंबर से है। पुलिस, सीबीआई, बैंक या ट्राई कभी विदेशी नंबर से फ़ोन नहीं करते।',
      en: 'This call is from a number outside India. Police, CBI, banks and TRAI never call from a foreign number.',
    },
  };

  // scam type (from rules.SCAM_LABELS) -> reason line. "other" and "none" have no reason line on purpose.
  const WHY_OF = {
    digital_arrest: 'WHY_POLICE', fake_official_docs: 'WHY_POLICE', impersonating_authority: 'WHY_POLICE',
    safe_account_transfer: 'WHY_SAFE_ACCOUNT',
    remote_access_app: 'WHY_APP', apk_file: 'WHY_APP',
    otp_or_kyc: 'WHY_OTP', card_details: 'WHY_OTP',
    utility_or_account_threat: 'WHY_DISCONNECT', telecom_trai: 'WHY_DISCONNECT',
    relative_in_trouble: 'WHY_RELATIVE', new_number_relative: 'WHY_RELATIVE',
    lottery_prize: 'WHY_PRIZE', parcel_customs: 'WHY_PARCEL', investment: 'WHY_INVEST', task_job: 'WHY_JOB',
    sextortion: 'WHY_BLACKMAIL', upi_receive: 'WHY_UPI', personal_details: 'WHY_DETAILS',
    fake_link: 'WHY_LINK', hidden_link: 'WHY_HIDDEN_LINK', foreign_official: 'WHY_FOREIGN',
  };
  const RELATIVE_TYPES = ['relative_in_trouble', 'new_number_relative'];

  // What the recording says when it must differ from the screen (names left generic, numbers as words).
  const SAY = {
    UNSURE: { bn: { family: 'পরিবারের কাউকে' }, hi: { family: 'परिवार में किसी को' }, en: { family: 'your family' } },
    RECOVERY: {
      bn: 'এখনই এক নয় তিন শূন্য নম্বরে ফোন করুন। তারপর ব্যাংকে ফোন করে অ্যাকাউন্ট আর কার্ড বন্ধ করতে বলুন। যত তাড়াতাড়ি ফোন করবেন, টাকা আটকানোর সম্ভাবনা তত বেশি।',
      hi: 'अभी एक नौ तीन शून्य पर फ़ोन कीजिए। फिर अपने बैंक को फ़ोन करके खाता और कार्ड बंद करवाइए। जितनी जल्दी फ़ोन करेंगे, पैसे रुकने की उम्मीद उतनी ज़्यादा।',
      en: 'Call one nine three zero now. Then call your bank and ask them to block your account and cards. The sooner you call, the better the chance to stop the money.',
    },
  };

  // Web endings said as words, so a recording never reads ".gov.in" as one blur.
  SAY.WHY_LINK = {
    bn: 'এই লিংকটা আসল ওয়েবসাইটের নয়। খুলবেন না, ওখানে টাকা দেবেন না বা কিছু লিখবেন না। সরকারি ওয়েবসাইটের শেষে থাকে ডট গভ ডট ইন।',
    hi: 'यह लिंक असली वेबसाइट का नहीं है। इसे मत खोलिए, वहाँ पैसे मत भरिए और कुछ मत लिखिए। सरकारी वेबसाइट के आख़िर में डॉट गव डॉट इन होता है।',
    en: 'This link is not the real website. Do not open it, pay or type anything there. Government websites end in dot gov dot in.',
  };

  function fill(text, vars) {
    return String(text).replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k]) || '');
  }
  const ALL = Object.assign({}, LINES, WHY);
  // The text a voice clip says for a key and language.
  function spoken(key, lang) {
    const s = SAY[key] && SAY[key][lang];
    if (typeof s === 'string') return s;
    return fill(ALL[key][lang], s || {});
  }
  const whyKey = (scamType) => WHY_OF[scamType] || null;

  return Object.assign({ LANGS, WHY, WHY_OF, RELATIVE_TYPES, CLIP_KEYS: Object.keys(ALL), fill, spoken, whyKey }, LINES);
});
