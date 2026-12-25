/** The languages she can speak in, and the Bulbul voice that asks her questions. */
export const LANGS = {
  hi: { code: 'hi-IN', name: 'Hindi', voice: 'ritu_hi_customer_warm', script: /[\u0900-\u097F]/ },
  bn: { code: 'bn-IN', name: 'Bengali', voice: 'roopa_bn_conversational', script: /[\u0980-\u09FF]/ },
  ta: { code: 'ta-IN', name: 'Tamil', voice: 'meenakshi_ta_narration', script: /[\u0B80-\u0BFF]/ },
  te: { code: 'te-IN', name: 'Telugu', voice: 'kavitha_te_conversation', script: /[\u0C00-\u0C7F]/ },
  mr: { code: 'mr-IN', name: 'Marathi', voice: 'ishita_mr_conversational', script: /[\u0900-\u097F]/ },
  gu: { code: 'gu-IN', name: 'Gujarati', voice: 'pooja_gu_conversational', script: /[\u0A80-\u0AFF]/ },
  kn: { code: 'kn-IN', name: 'Kannada', voice: 'chaitra_kn_conversation', script: /[\u0C80-\u0CFF]/ },
  ml: { code: 'ml-IN', name: 'Malayalam', voice: 'anagha_ml_companion', script: /[\u0D00-\u0D7F]/ },
  pa: { code: 'pa-IN', name: 'Punjabi', voice: 'harpreet_pa_narration', script: /[\u0A00-\u0A7F]/ },
  or: { code: 'od-IN', name: 'Odia', voice: 'snigdha_or_customer', script: /[\u0B00-\u0B7F]/ },
  en: { code: 'en-IN', name: 'English', voice: 'aparna_en_companion', script: /[a-z]/i },
};
/** The voice that guides you in the kitchen. */
export const GUIDE = { code: 'en-IN', voice: 'aparna_en_companion' };
