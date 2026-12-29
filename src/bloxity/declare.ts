import { BOARDS, VIDEO_ITEMS, YARD_FOODS } from "../game/data.js";

// Everything this game tells Bloxity it has. Keys are permanent: never rename or reuse one.

const look = { group: "look", visible: false };
export const KNOBS = [
  { key: "coinsMultiplier", kind: "multiplier", group: "reward", role: "coins", label: "Cookies", describe: "Multiplies every Cookie players earn by carrying food home, quests and Team Lifts.", min: 1, max: 3, step: 0.5, default: 1, tags: ["generous", "any", "weekend"], visible: true },
  { key: "xpMultiplier", kind: "multiplier", group: "reward", role: "xp", label: "Nest XP", describe: "Multiplies the nest experience from food, so nests grow faster.", min: 1, max: 3, step: 0.5, default: 1, tags: ["generous", "any", "weekend"], visible: true },
  { key: "goldenFood", kind: "number", group: "spawn", label: "Golden food", describe: "How often golden food worth five times as much appears in the garden.", min: 1, max: 6, step: 1, default: 1, tags: ["generous", "festive", "any"], visible: true },
  { key: "skyColor", kind: "color", role: "skyColor", label: "Sky", describe: "The colour of the sky over the garden.", default: "#1f8ff5", tags: ["any", "festive", "spooky"], ...look },
  { key: "fogColor", kind: "color", role: "fogColor", label: "Haze", describe: "The colour of the haze in the distance.", default: "#b9ecff", tags: ["any", "spooky", "cozy"], ...look },
  { key: "fogDensity", kind: "number", role: "fogDensity", label: "Haze strength", describe: "How thick the haze is; at the top the far fence is hard to see.", min: 0, max: 1, step: 0.1, default: 0, tags: ["spooky", "cozy", "winter"], ...look },
  { key: "lightTint", kind: "color", role: "lightTint", label: "Sunlight", describe: "The colour of the sunlight on the garden.", default: "#fff0cf", tags: ["any", "autumn", "halloween"], ...look },
  { key: "lightIntensity", kind: "number", role: "lightIntensity", label: "Brightness", describe: "How bright the garden is.", min: 0.4, max: 1.4, step: 0.1, default: 1, tags: ["any", "spooky", "summer"], ...look },
  { key: "weather", kind: "choice", role: "weather", label: "Weather", describe: "What falls from the sky over the garden.", choices: ["none", "snow", "rain", "leaves", "confetti", "petals", "embers"], default: "none", tags: ["winter", "autumn", "spring", "festive", "halloween"], ...look },
  { key: "timeOfDay", kind: "choice", role: "timeOfDay", label: "Time of day", describe: "Day, sunset or a starry night in the garden.", choices: ["day", "sunset", "night"], default: "day", tags: ["any", "cozy", "halloween"], ...look },
  { key: "moveSpeed", kind: "number", group: "rules", role: "moveSpeed", label: "Speed", describe: "How fast the ants run.", min: 0.8, max: 1.5, step: 0.1, default: 1, tags: ["chaotic", "easier", "any"], visible: true },
  { key: "gravity", kind: "number", group: "rules", role: "gravity", label: "Gravity", describe: "How strongly jumps are pulled down; lower feels floaty.", min: 0.5, max: 1, step: 0.1, default: 1, tags: ["chaotic", "summer"], visible: true },
];

export { BOARDS };

export const STATS = [
  { key: "nest_level", label: "Nest Level", type: "number", sortOrder: 1 },
  { key: "ants", label: "Ants", type: "number", sortOrder: 2 },
  { key: "cookies_earned", label: "Cookies Earned", type: "number", sortOrder: 3 },
  { key: "food_delivered", label: "Food Delivered", type: "number", sortOrder: 4 },
  { key: "heaviest_carry", label: "Heaviest Carry (kg)", type: "number", sortOrder: 5 },
];
export const statValues = (p: any): Record<string, number> => ({
  nest_level: p.level,
  ants: p.ants,
  // The platform refuses numbers above a billion.
  cookies_earned: Math.min(1e9, Math.floor(p.stats.earned)),
  food_delivered: Math.min(1e9, p.stats.delivered),
  heaviest_carry: Math.round(p.stats.heaviest * 10) / 10,
});

// Ribbons: `got` reads only the save.
export const BADGES = [
  { key: "first-crumb", name: "First Crumb", description: "Bring your first food home.", rarity: "common", got: (p: any) => p.stats.delivered >= 1 },
  { key: "first-hatch", name: "Hello, Little One", description: "Hatch your first ant.", rarity: "common", got: (p: any) => p.ants >= 1 },
  { key: "nest-10", name: "Proper Hill", description: "Grow your nest to level 10.", rarity: "uncommon", got: (p: any) => p.level >= 10 },
  { key: "team-lift", name: "Heave Together", description: "Lift a giant treat in a Team Lift.", rarity: "uncommon", got: (p: any) => p.stats.treats >= 1 },
  { key: "index-full", name: "Food Expert", description: "Discover every food in the garden.", rarity: "rare", got: (p: any) => YARD_FOODS.every((f: string) => p.index[f]) },
  { key: "cheese-boss", name: "Cheese Boss", description: "Carry a cheese slice home.", rarity: "epic", got: (p: any) => !!p.index.cheese },
  { key: "ants-100", name: "One Hundred Ants", description: "Own a full colony of 100 ants.", rarity: "legendary", got: (p: any) => p.ants >= 100 },
].map((b) => ({ ...b, icon: `/badges/${b.key}.png` }));

export const VIDEOS = VIDEO_ITEMS.map((v: any) => ({ id: v.id, name: v.name, description: v.description, videos: v.videos, kind: v.kind, best: !!v.best }));
