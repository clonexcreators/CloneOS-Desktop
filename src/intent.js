export const phrases = {
  guest: ["try the guide", "try as guest", "guest"],
  login: ["connect wallet", "sign in"],
  portrait: ["portrait studio", "take a portrait"],
  front: ["front", "straight on"],
  wave: ["wave", "give me a wave"],
  capture: ["take the shot", "take photo", "capture"],
  save: ["save portrait", "save photo", "save"],
  retake: ["retake", "try again"],
  modules: ["modules", "explore modules"],
  wardrobe: ["wardrobe", "wardrobe and studio"],
  same: ["same shot again"],
  live: ["enter live stage", "live stage"],
  back: ["back", "go back"],
  next: ["next clone"],
  choose: ["choose clone"],
  previous: ["previous clone"],
  compare: ["compare portraits"],
};
export function matchIntent(text, available) {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^please /, "")
    .replace(/ please$/, "");
  return (
    Object.entries(phrases).find(
      ([key, options]) => available.includes(key) && options.includes(words),
    )?.[0] || null
  );
}
