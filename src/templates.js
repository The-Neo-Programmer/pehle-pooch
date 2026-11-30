// Fixed, human-reviewed replies. The LLM never writes what the elder hears.
// UMD: used by the server and by the browser.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PP_TEMPLATES = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  return {
    HIGH: {
      bn: 'এটা একটি পরিচিত প্রতারণার মতো মনে হচ্ছে। ফোন কেটে দিন। কোনো টাকা পাঠাবেন না।',
      en: 'This matches a known scam. Hang up. Do not send any money.',
    },
    UNSURE: {
      bn: 'আমি নিশ্চিত নই। টাকা পাঠাবেন না, কাউকে ওটিপি দেবেন না। আগে {family} ফোন করুন।',
      en: 'I am not sure. Do not send money or share any OTP. Call {family} first.',
    },
    ASK: {
      bn: 'কলার কি টাকা, ওটিপি, বা কোনো অ্যাপ ইনস্টল করতে বলছে?',
      en: 'Is the caller asking for money, an OTP or to install an app?',
    },
    RETRY: {
      bn: 'আমি ঠিক শুনতে পাইনি, আবার বলুন।',
      en: 'I could not hear you clearly. Please say it again.',
    },
    NONE_OF_THESE: {
      bn: 'ঠিক আছে। কেউ টাকা, ওটিপি বা অ্যাপ চাইলে আবার এখানে বলুন।',
      en: 'Okay. If anyone asks for money, an OTP or an app, say it here again.',
    },
    fill(text, vars) {
      return String(text).replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k]) || '');
    },
  };
});
