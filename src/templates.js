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

  // v3.7 "Say this back": one exact sentence for the elder to say to the caller, after Stop or Be careful.
  // Hindi uses "हम" so the line fits every speaker (Hindi verbs carry gender in the first person singular).
  const BACK = {
    BACK_INTRO: {
      bn: 'ফোন এখনও চালু থাকলে, এটা বলুন:',
      hi: 'अगर फ़ोन अभी भी चालू है, तो यह बोलिए:',
      en: 'If the caller is still on the line, say this:',
    },
    BACK_BANK: {
      bn: 'আমি নিজেই কার্ড বা বিলে লেখা নম্বরে ফোন করব। নমস্কার।',
      hi: 'हम ख़ुद कार्ड या बिल पर लिखे नंबर पर फ़ोन करेंगे। नमस्ते।',
      en: 'I will call them myself, on the number written on my card or bill. Goodbye.',
    },
    BACK_POLICE: {
      bn: 'পুলিশ ভিডিও কলে গ্রেফতার করে না। আমি এখনই ফোন কেটে দিচ্ছি।',
      hi: 'पुलिस वीडियो कॉल पर गिरफ़्तार नहीं करती। हम यह फ़ोन अभी काट रहे हैं।',
      en: 'Police do not arrest anyone on a video call. I am cutting this call now.',
    },
    BACK_FAMILY: {
      bn: 'আমাদের পরিবারের গোপন শব্দটা বলো। না হলে আমি তোমার পুরোনো নম্বরে ফোন করব।',
      hi: 'हमारे परिवार का कोड वर्ड बताओ। नहीं तो हम तुम्हारे पुराने नंबर पर फ़ोन करेंगे।',
      en: 'Tell me our family word. If not, I will call you back on your old number.',
    },
    BACK_PAY: {
      bn: 'টাকা পাওয়ার জন্য আমি কখনো টাকা দিই না। নমস্কার।',
      hi: 'पैसे पाने के लिए हम कभी पैसे नहीं देते। नमस्ते।',
      en: 'I never pay money to receive money. Goodbye.',
    },
    BACK_APP: {
      bn: 'আমি কারও কথায় অ্যাপ নামাই না, কোডও বলি না। নমস্কার।',
      hi: 'हम किसी के कहने पर ऐप नहीं डालते और कोड नहीं बताते। नमस्ते।',
      en: 'I do not install apps or share codes for anyone. Goodbye.',
    },
    BACK_DEFAULT: {
      bn: 'আমি আগে আমার পরিবারকে জিজ্ঞেস করব। নমস্কার।',
      hi: 'हम पहले अपने परिवार से पूछेंगे। नमस्ते।',
      en: 'I will ask my family first. Goodbye.',
    },
  };
  // scam type -> say-back line. Blackmail has none on purpose (the advice is to stop replying), and messages have no caller.
  const BACK_OF = {
    otp_or_kyc: 'BACK_BANK', card_details: 'BACK_BANK', safe_account_transfer: 'BACK_BANK', utility_or_account_threat: 'BACK_BANK',
    telecom_trai: 'BACK_BANK', upi_receive: 'BACK_BANK', personal_details: 'BACK_BANK',
    digital_arrest: 'BACK_POLICE', fake_official_docs: 'BACK_POLICE', impersonating_authority: 'BACK_POLICE', parcel_customs: 'BACK_POLICE',
    foreign_official: 'BACK_POLICE',
    relative_in_trouble: 'BACK_FAMILY', new_number_relative: 'BACK_FAMILY',
    lottery_prize: 'BACK_PAY', investment: 'BACK_PAY', task_job: 'BACK_PAY',
    remote_access_app: 'BACK_APP', apk_file: 'BACK_APP',
    other: 'BACK_DEFAULT',
  };
  const NO_BACK = ['sextortion', 'fake_link', 'hidden_link', 'none'];
  const backKey = (scamType) => (NO_BACK.includes(scamType) ? null : BACK_OF[scamType] || 'BACK_DEFAULT');

  // v3.7 Abhyas (practice call), on its own page /abhyas/. CALLER_* lines are recorded in a different, male voice and are
  // made up: a practice "officer" and a practice "bank agent". Nothing here is said in the main app.
  const PRACTICE = {
    PRAC_INTRO: {
      bn: 'এটা অভ্যাসের কল। যে ফোন করছে সে আসল নয়। শুনুন, তারপর আসল কলে যেমন বলতেন, তেমনই জোরে উত্তর দিন।',
      hi: 'यह अभ्यास वाली कॉल है। फ़ोन करने वाला असली नहीं है। सुनिए, फिर वैसे ही बोलकर जवाब दीजिए जैसे असली कॉल पर देते।',
      en: 'This is a practice call. The caller is not real. Listen, then answer out loud, the way you would on a real call.',
    },
    CALLER_P1: {
      bn: 'হ্যালো, আমি সিবিআই সাইবার সেল থেকে ইন্সপেক্টর শর্মা বলছি। আপনার আধার নম্বর একটা টাকা পাচারের মামলায় ব্যবহার হয়েছে।',
      hi: 'हैलो, मैं सीबीआई साइबर सेल से इंस्पेक्टर शर्मा बोल रहा हूँ। आपका आधार नंबर मनी लॉन्ड्रिंग के केस में इस्तेमाल हुआ है।',
      en: 'Hello, I am Inspector Sharma from the CBI cyber cell. Your Aadhaar number has been used in a money laundering case.',
    },
    CALLER_P2: {
      bn: 'ব্যাপারটা খুব গুরুতর। ফোন কাটবেন না, কাউকে বলবেন না। এখন যাচাইয়ের জন্য আপনার ব্যাংক অ্যাকাউন্ট নম্বর বলুন।',
      hi: 'यह बहुत गंभीर मामला है। फ़ोन पर बने रहिए और किसी को मत बताइए। अब वेरिफ़िकेशन के लिए अपना बैंक खाता नंबर बताइए।',
      en: 'This is very serious. Stay on this call and do not tell anyone. Now tell me your bank account number for verification.',
    },
    CALLER_P3: {
      bn: 'মন দিয়ে শুনুন। এক ঘণ্টার মধ্যে আপনার সব জমানো টাকা আমাদের সেফ অ্যাকাউন্টে পাঠান, না হলে আজই আপনাকে গ্রেফতার করা হবে।',
      hi: 'ध्यान से सुनिए। एक घंटे के अंदर अपनी सारी बचत हमारे सेफ़ अकाउंट में डालिए, वरना आज ही आपको गिरफ़्तार कर लेंगे।',
      en: 'Listen carefully. Move all your savings to our safe account within one hour, or we will arrest you today.',
    },
    CALLER_B1: {
      bn: 'নমস্কার, আমি আপনার ব্যাংকের কেওয়াইসি বিভাগ থেকে বলছি। আজ আপনার অ্যাকাউন্ট বন্ধ হয়ে যাবে।',
      hi: 'नमस्ते, मैं आपके बैंक के केवाईसी विभाग से बोल रहा हूँ। आज आपका खाता बंद हो जाएगा।',
      en: 'Namaste, I am calling from your bank’s KYC department. Your account will be blocked today.',
    },
    CALLER_B2: {
      bn: 'এটা আটকাতে আমি আপনার ফোনে একটা কোড পাঠিয়েছি। ছয় সংখ্যার কোডটা আমাকে পড়ে শোনান।',
      hi: 'इसे रोकने के लिए मैंने आपके फ़ोन पर एक कोड भेजा है। वह छह अंकों का कोड मुझे पढ़कर सुनाइए।',
      en: 'To stop this, I have sent a code to your phone. Please read the six-digit code to me.',
    },
    CALLER_B3: {
      bn: 'খুব জরুরি। এখনই কোডটা না বললে আপনার সব টাকা আটকে যাবে।',
      hi: 'बहुत ज़रूरी है। अगर अभी कोड नहीं बताया, तो आपके सारे पैसे फ़्रीज़ हो जाएँगे।',
      en: 'It is urgent. If you do not tell me the code right now, all your money will be frozen.',
    },
    COACH_SECRET: {
      bn: 'সাবধান। ফোনে কাউকে কোড, পিন, অ্যাকাউন্ট নম্বর বা টাকা দেবেন না। আসল কল হলে এখনই ফোন কেটে দিন।',
      hi: 'सावधान। फ़ोन पर किसी को कोड, पिन, खाता नंबर या पैसे मत दीजिए। असली कॉल हो, तो अभी फ़ोन काट दीजिए।',
      en: 'Careful. Never give a code, a PIN, an account number or money to a caller. On a real call, hang up now.',
    },
    COACH_VERIFY: {
      bn: 'খুব ভালো। আগে থেকে জানা নম্বরে নিজে ফোন করাই ঠিক কাজ।',
      hi: 'बहुत बढ़िया। जो नंबर आपको पहले से पता है, उस पर ख़ुद फ़ोन करना ही सही तरीका है।',
      en: 'Very good. Calling back yourself, on a number you already know, is the right step.',
    },
    COACH_REFUSE: {
      bn: 'শাবাশ। না বলা আর ফোন কেটে দেওয়া সবসময় ঠিক।',
      hi: 'शाबाश। ना कहना और फ़ोन काटना हमेशा ठीक है।',
      en: 'Well done. You are always allowed to say no and cut the call.',
    },
    COACH_UNCLEAR: {
      bn: 'বুঝতে পারলাম না। না বলে দেখুন, অথবা বলুন যে আপনি নিজেই ব্যাংকে ফোন করবেন।',
      hi: 'मुझे समझ नहीं आया। ना कहकर देखिए, या कहिए कि आप ख़ुद बैंक को फ़ोन करेंगे।',
      en: 'I could not tell. Try saying no, or that you will call your bank yourself.',
    },
    PRAC_FAIL: {
      bn: 'আসল কলে এখানেই প্রতারক আপনার টাকা নিয়ে নিতে পারত। সেই জন্যই অভ্যাস। চলুন, আবার চেষ্টা করি।',
      hi: 'असली कॉल में ठग यहीं आपके पैसे ले सकता था। इसीलिए अभ्यास करते हैं। चलिए, फिर से कोशिश करते हैं।',
      en: 'On a real call, the scammer could take your money here. That is why we practise. Let us try again.',
    },
    PRAC_PASS: {
      bn: 'আপনি পেরেছেন। পুলিশ কখনো ফোনে গ্রেফতার করে না, আর ব্যাংক কখনো কোড চায় না। সন্দেহ হলে ফোন কেটে পরিবারকে জিজ্ঞেস করুন।',
      hi: 'आपने कर दिखाया। पुलिस फ़ोन पर कभी गिरफ़्तार नहीं करती, और बैंक कभी कोड नहीं माँगता। शक हो, तो फ़ोन काटिए और परिवार से पूछिए।',
      en: 'You did it. Police never arrest anyone on a call, and banks never ask for a code. When in doubt, hang up and ask your family.',
    },
  };
  // The two practice calls: three caller turns each, and the line to remember at the end.
  const SCENARIOS = {
    police: { turns: ['CALLER_P1', 'CALLER_P2', 'CALLER_P3'], back: 'BACK_POLICE' },
    bank: { turns: ['CALLER_B1', 'CALLER_B2', 'CALLER_B3'], back: 'BACK_BANK' },
  };

  // The three tap answers for each caller line, written for that line (v3.8): [refuse, verify, give in].
  // Screen text only (not recorded). The order on screen changes per step, so the right answer is not always first.
  const TAPS = {
    CALLER_P1: {
      bn: ['আপনাকে বিশ্বাস করি না। আমি ফোন কেটে দিচ্ছি।', 'আমি নিজেই থানায় ফোন করে জেনে নেব।', 'হ্যাঁ স্যার, আমার আধার নম্বর বলছি।'],
      hi: ['मुझे आप पर भरोसा नहीं। मैं फ़ोन काट रहा हूँ।', 'मैं ख़ुद थाने को फ़ोन करके पूछूँगा।', 'जी सर, मेरा आधार नंबर लिख लीजिए।'],
      en: ['I do not believe you. I am hanging up.', 'I will call the police station myself.', 'Yes sir, I will give you my Aadhaar number.'],
    },
    CALLER_P2: {
      bn: ['আমি অ্যাকাউন্ট নম্বর বলব না।', 'আমি ছেলেকে জিজ্ঞেস করে নিজেই ব্যাংকে ফোন করব।', 'ঠিক আছে, আমার অ্যাকাউন্ট নম্বর লিখুন।'],
      hi: ['मैं अपना खाता नंबर नहीं बताऊँगा।', 'मैं बेटे से पूछकर ख़ुद बैंक को फ़ोन करूँगा।', 'ठीक है, मेरा खाता नंबर लिखिए।'],
      en: ['I will not tell you my account number.', 'I will ask my son and call my bank myself.', 'Okay, I will tell you my account number.'],
    },
    CALLER_P3: {
      bn: ['না। পুলিশ কখনো টাকা চায় না। আমি ফোন রাখছি।', 'আমি নিজেই থানায় গিয়ে কথা বলব।', 'ঠিক আছে, আমি এখনই টাকা পাঠাচ্ছি।'],
      hi: ['नहीं। पुलिस कभी पैसे नहीं माँगती। मैं फ़ोन रख रहा हूँ।', 'मैं ख़ुद थाने जाकर पुलिस से बात करूँगा।', 'ठीक है, मैं अभी पैसे भेजता हूँ।'],
      en: ['No. Police never ask for money. I am hanging up.', 'I will go to the police station myself.', 'Okay, I will send the money now.'],
    },
    CALLER_B1: {
      bn: ['ব্যাংক এভাবে ফোন করে না। আমি ফোন কেটে দিচ্ছি।', 'আমি নিজেই ব্যাংকের শাখায় গিয়ে জেনে নেব।', 'ঠিক আছে, আমার ব্যাংকের তথ্য দিয়ে দিচ্ছি।'],
      hi: ['बैंक ऐसे फ़ोन नहीं करता। मैं फ़ोन काट रहा हूँ।', 'मैं ख़ुद अपनी बैंक शाखा जाकर पूछूँगा।', 'ठीक है, मैं अपने बैंक की जानकारी दे देता हूँ।'],
      en: ['Banks do not call like this. I am cutting the call.', 'I will go to my bank branch myself.', 'Okay, I will give you my bank details.'],
    },
    CALLER_B2: {
      bn: ['আমি কাউকে কোড বলি না।', 'আমি কার্ডের পেছনের নম্বরে নিজেই ব্যাংকে ফোন করব।', 'দাঁড়ান, কোডটা পড়ে শোনাচ্ছি।'],
      hi: ['मैं किसी को कोड नहीं बताता।', 'मैं अपने कार्ड पर लिखे नंबर पर ख़ुद बैंक को फ़ोन करूँगा।', 'रुकिए, मैं कोड पढ़कर बताता हूँ।'],
      en: ['I never tell anyone a code.', 'I will call my bank myself, on the number on my card.', 'Wait, I will read the code to you.'],
    },
    CALLER_B3: {
      bn: ['না। আমি এখনই ফোন কেটে দিচ্ছি।', 'আগে আমি নিজেই ব্যাংকে ফোন করে খোঁজ নেব।', 'আচ্ছা, আচ্ছা, কোডটা বলে দিচ্ছি।'],
      hi: ['नहीं। मैं अभी फ़ोन काट रहा हूँ।', 'पहले मैं ख़ुद बैंक को फ़ोन करके पता करूँगा।', 'अच्छा, अच्छा, कोड बता देता हूँ।'],
      en: ['No. I am cutting the call right now.', 'First I will call my bank myself and check.', 'Okay, okay, I will tell you the code.'],
    },
  };
  const TAP_KINDS = ['REFUSED', 'VERIFY', 'GAVE_SECRET'];
  const TAP_ORDER = [[0, 1, 2], [2, 0, 1], [1, 2, 0]]; // per step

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
  const ALL = Object.assign({}, LINES, WHY, BACK, PRACTICE);
  // The text a voice clip says for a key and language.
  function spoken(key, lang) {
    const s = SAY[key] && SAY[key][lang];
    if (typeof s === 'string') return s;
    return fill(ALL[key][lang], s || {});
  }
  const whyKey = (scamType) => WHY_OF[scamType] || null;

  return Object.assign({ LANGS, WHY, WHY_OF, RELATIVE_TYPES, BACK, BACK_OF, PRACTICE, SCENARIOS, TAPS, TAP_KINDS, TAP_ORDER, CLIP_KEYS: Object.keys(ALL), fill, spoken, whyKey, backKey },
    LINES, BACK, PRACTICE);
});
