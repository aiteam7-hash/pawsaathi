/** Languages the app speaks. code: Sarvam BCP-47; tts: whether Sarvam can speak it. */
export const LANGUAGES = [
  { code: "en-IN", iso: "en", name: "English", native: "English", tts: true },
  { code: "hi-IN", iso: "hi", name: "Hindi", native: "हिन्दी", tts: true },
  { code: "kn-IN", iso: "kn", name: "Kannada", native: "ಕನ್ನಡ", tts: true },
  { code: "ta-IN", iso: "ta", name: "Tamil", native: "தமிழ்", tts: true },
  { code: "te-IN", iso: "te", name: "Telugu", native: "తెలుగు", tts: true },
  { code: "ml-IN", iso: "ml", name: "Malayalam", native: "മലയാളം", tts: true },
  { code: "mr-IN", iso: "mr", name: "Marathi", native: "मराठी", tts: true },
  { code: "bn-IN", iso: "bn", name: "Bengali", native: "বাংলা", tts: true },
  { code: "gu-IN", iso: "gu", name: "Gujarati", native: "ગુજરાતી", tts: true },
  { code: "pa-IN", iso: "pa", name: "Punjabi", native: "ਪੰਜਾਬੀ", tts: true },
  { code: "od-IN", iso: "or", name: "Odia", native: "ଓଡ଼ିଆ", tts: true },
] as const;


export const EQUIPMENT_WORDS: Record<string, string> = {
  stretcher: "a stretcher", muzzle: "a muzzle", blanket: "a blanket", gloves: "gloves", catch_pole: "a catch pole", net: "a net", carrier_box: "a carrier box",
  snake_hook: "a snake hook", snake_bag: "a snake bag", rope: "rope", ladder: "a ladder", crane_or_hoist: "a crane or hoist", scissors: "scissors", first_aid_kit: "a first aid kit", torch: "a torch",
};
