// Every number the game rules run on. Pure data: no Three.js, no DOM. The server keeps its own copy
// of src/game/ (Be-an-ant-backend/src/game, written by `npm run sync`), so a change here goes there too.

import { JOURNEY, LINKS } from './zones.js'
import { ZONE_FOODS } from './foods.js'

export { FOODS, FOOD_IDS, RARITY, YARD_FOODS, ZONE_FOODS } from './foods.js'
export { ANTS, ANT_IDS, ANT_ROOM, EGGS, EGG_LIST, PITY, STAR, TALENTS, TIERS, TIER_IDS } from './ants.js'
export { FIGHT, FOES } from './foes.js'
export { BIG_BENCH, BREW, DRINKS, DRINK_IDS, ITEMS, ITEM_IDS, STARTER } from './items.js'
export { FUSES, GEARS, HARVEST, LINK, LINKS } from './zones.js'

export const RULES_VERSION = 2

// --- Colony ------------------------------------------------------------------------
export const COLONY = {
  baseStrength: 5, // kg one ant lifts before upgrades
  antsPerLevel: 4, // ant limit = antsPerLevel x nest level ...
  maxAnts: 100, // ... and never more than this (reached at level 25)
  maxLevel: 50, // levels 26 to 50 give nest looks, away time and brew slots
  xpBase: 210, // nest XP for level 2
  xpGrowth: 1.7, // per level up to `xpBend` ...
  xpBend: 12,
  xpGrowthLate: 1.21, // ... and after it
  antCostBase: 15, // the first two ants, and the base of the curve after them
  antCostGrowth: 1.168,
}

// --- Player movement (the client moves, the server checks against the same numbers) ----
export const MOVE = {
  walk: 10, // m/s
  run: 15.5,
  loadSlow: 0.25, // most a full load slows the player (never below 75 %)
  checkSlack: 1.35, // the server allows this much over the top speed
  checkBurst: 1.6, // s of movement that may arrive at once (lag)
}

// --- Reach (m) ------------------------------------------------------------------------
export const REACH = {
  lift: 4.2, // from the player to the food's edge
  nest: 7, // to the nest centre, for hatching
  treat: 9, // to the Team Lift treat's edge
  secret: 4.5,
  gate: 7.5,
  burrow: 8, // delivery at a Burrow, and travelling from it
  find: 18, // a Burrow this close is found
  egg: 6.5,
  bench: 7,
  pick: 4,
  plotPad: 1.5, // the delivery zone reaches this far past the plot's border
  serverSlack: 4, // extra the server grants for lag
}

// --- Ant teams: food the followers can lift without the player goes home by itself ------
export const HAUL = {
  speed: 10, // m/s, before Colony Speed; slower than the player runs
  gather: 0.7, // s from the lift until the team sets off
}

// --- Food (the foods themselves are in foods.js) ------------------------------------------------
export const SPAWN_RULES = {
  liftable: 4, // every player always has at least this many pieces they can lift ...
  liftableRange: 34, // ... this close to their plot (m)
  playerGap: 7, // nothing drops this close to a player
  foodGap: 3.2, // nor this close to other food
  dropTime: 1.1, // s of the drop-in animation (not liftable until it lands)
  abandoned: 180, // s a dropped, half-carried piece waits before it counts as wild again
}
export const GOLDEN = { value: 5, every: [70, 130], max: 2, guarded: 300, guardedValue: 3 } // s between golden pieces, most at once

// --- Team Lift ---------------------------------------------------------------------------
export const TREAT = {
  first: 100, // s after the room opens
  every: 240, // s from one treat's end to the next
  warn: 8, // s of warning before it lands
  share: 0.7, // weight = this part of the room's total lifting power
  minKg: 3.5,
  bonus: 1.5, // its Cookies per kg against ordinary food of the same per-player weight
  minCookies: 25,
  stay: 150, // s until it is gone
  softenAfter: 40, // s, then it loses weight (birds nibble at it) so it can always be lifted
  softenRate: 0.012, // part of the full weight lost per s
  softenMin: 0.12,
  hold: 1.6, // s the ants strain together before it goes up
  size: 7, // m radius
  kinds: ['melon', 'cake', 'cookie'],
}

// --- Shop --------------------------------------------------------------------------------
// Everything costs Cookies. cost[i] = price of level i + 1.
export const UPGRADES = {
  strength: { name: 'Ant Strength', text: 'Every ant lifts 1 kg more', step: 1, cost: [2500, 60000, 600000, 5000000, 25000000] },
  speed: { name: 'Colony Speed', text: 'You and your ants move 4% faster', step: 0.04, cost: [250, 8000, 90000, 900000, 6000000] },
  loads: { name: 'Extra Load', text: 'Send one more team of ants home at once', step: 1, cost: [6000, 450000] },
}

// Looks only, never lifting power. price 0 = everyone has it; src = the only way to get it.
export const COSMETICS = {
  body: {
    name: 'Ant colours',
    items: {
      midnight: { name: 'Midnight', price: 0, color: '#2b3a9e' },
      ember: { name: 'Ember', price: 250, color: '#d8432b' },
      clover: { name: 'Clover', price: 600, color: '#2f9e44' },
      sunny: { name: 'Sunny', price: 1500, color: '#f2b01e' },
      bubblegum: { name: 'Bubblegum', price: 5000, color: '#f266ab' },
      grape: { name: 'Grape', price: 15000, color: '#8b45d6' },
      snow: { name: 'Snow', price: 45000, color: '#e8eefc' },
      shadow: { name: 'Shadow', price: 120000, color: '#26222e' },
      royal: { name: 'Royal Gold', price: 600000, color: '#ffc21a', shine: 1 },
      lagoon: { name: 'Lagoon', src: 'daily', color: '#17b8b0' },
      candy: { name: 'Candy Stripe', src: 'spin', color: '#ff5a6e', color2: '#fff2f0' },
      crystal: { name: 'Crystal', src: 'video', color: '#8ee9ff', shine: 1 },
      aurora: { name: 'Aurora', src: 'weekly', color: '#3fe0a8', color2: '#8a5cff', shine: 1 },
      copper: { name: 'Copper', src: 'weekly', color: '#d9793a', color2: '#ffe0b0' },
      feast: { name: 'Feast Gold', src: 'feast', color: '#ffb300', color2: '#e2262e', shine: 1 },
    },
  },
  trail: {
    name: 'Trails',
    items: {
      none: { name: 'None', price: 0 },
      petals: { name: 'Petals', price: 800, color: '#ff8fc7' },
      pollen: { name: 'Pollen', price: 3500, color: '#ffe066' },
      bubbles: { name: 'Bubbles', price: 18000, color: '#9be8ff' },
      stars: { name: 'Stars', price: 150000, color: '#fff3a0' },
      leaves: { name: 'Leaves', src: 'daily', color: '#8fdc3c' },
      sprinkles: { name: 'Sprinkles', src: 'spin', color: '#ff9ad5' },
      firefly: { name: 'Fireflies', src: 'video', color: '#d8ff5a' },
      hearts: { name: 'Hearts', src: 'weekly', color: '#ff5a8c' },
      snowflakes: { name: 'Snowflakes', src: 'weekly', color: '#e8f8ff' },
    },
  },
  deco: {
    name: 'Nest decorations',
    items: {
      none: { name: 'None', price: 0 },
      flag: { name: 'Flag', price: 500 },
      lanterns: { name: 'Lanterns', price: 4000 },
      umbrella: { name: 'Picnic Umbrella', price: 25000 },
      windmill: { name: 'Windmill', price: 90000 },
      crown: { name: 'Giant Crown', price: 400000 },
    },
  },
  egg: {
    name: 'Egg styles',
    items: {
      plain: { name: 'Plain', price: 0, color: '#ffffff' },
      mint: { name: 'Mint', price: 350, color: '#a8f0cf' },
      speckled: { name: 'Speckled', price: 2500, color: '#f3dcb5', spots: '#a8713a' },
      sunset: { name: 'Sunset', price: 12000, color: '#ffb48a', spots: '#ff6f91' },
      galaxy: { name: 'Galaxy', price: 80000, color: '#5a4bd1', spots: '#ffe27a' },
      golden: { name: 'Golden', src: 'spin', color: '#ffcf3f' },
      mystery: { name: 'Mystery', src: 'video', color: '#4b2f7f', spots: '#58ffd2' },
    },
  },
}
export const DEFAULT_WEAR = { body: 'midnight', trail: 'none', deco: 'none', egg: 'plain' }

// --- Quests: one at a time, in this order, then made by formula (rules.js) ---------------------
// type: deliver (food, n) | ants (n owned) | level | buy | foods (n discovered) | treat | cookies | kg | gate (link) |
//       egg | team (ants equipped) | drink | foe (guard) | burrows | zone. pay = Cookies, units = worth so many unit()s.
const way = (link) => ({ type: 'gate', link, n: 1, units: 1.2 })
const beat = (foe) => ({ type: 'foe', foe, n: 1, units: 2 })
const own = (n, units = 0.6) => ({ type: 'ants', n, units })
const bring = (food, n, units = 1) => ({ type: 'deliver', food, n, units })
export const QUESTS = [
  { type: 'deliver', food: 'crumb', n: 1, pay: 10 },
  { type: 'ants', n: 3, pay: 15 },
  { type: 'level', n: 2, pay: 20 },
  { type: 'ants', n: 8, pay: 20 },
  { type: 'gate', link: 'fence', n: 1, pay: 60 },
  { type: 'egg', n: 1, pay: 50 },
  { type: 'team', n: 1, pay: 60 },
  { type: 'level', n: 5, pay: 120 },
  { type: 'drink', n: 1, pay: 120 },
  { type: 'ants', n: 16, pay: 200 },
  way('ramp'), { type: 'buy', n: 1, units: 0.5 }, own(24), beat('spider'), way('spiderdoor'),
  { type: 'treat', n: 1, units: 1 }, bring('sandwich', 3), own(32), beat('wasp'), way('lane'), { type: 'golden', n: 1, units: 1 },
  { type: 'burrows', n: 5, units: 1 }, own(52), way('hill'), beat('mole'), own(56), way('molegate'), bring('peach', 3), beat('frog'), beat('mantis'),
  way('porchgate'), beat('scorpion'), bring('milkdrop', 2), way('reddoor'), beat('vacuum'), way('toys'), bring('cupcake', 3), beat('robot'), way('stairsdown'),
  bring('coconut', 2), beat('centipede'), way('ladder'), beat('moth'), way('kitchendoor'), bring('bread', 3), beat('mouse'), way('fridgedoor'), beat('beetle'),
  { type: 'deliver', food: 'feast', n: 1, units: 6 },
]

// --- Small daily quests and the weekly line --------------------------------------------------------------
export const TASKS = {
  daily: 3,
  units: 1.6, // what one daily quest pays
  weekUnits: 8,
  weekNeeds: { kg: 60, foe: 6, daily: 6 }, // kg = x the colony's power
  prizes: [['trail', 'hearts'], ['body', 'copper'], ['trail', 'snowflakes'], ['body', 'aurora']], // one a week, again and again
}
// --- Away: Cookies only, by the server's clock ---------------------------------------------------------------
export const AWAY = {
  part: 0.12, // of the normal income of the furthest zone
  hours: 8,
  hoursLate: 12, // from this nest level on
  lateLevel: 35,
  most: 0.15, // of all Cookies ever earned
  least: 0.1, // h: shorter absences are not worth a card
  tripsPerHour: 95, // of the whole colony's power, for the income estimate
  gift: 3, // days away for the welcome-back gift
  giftItems: { sugar: 1, lucky: 1, shake: 1 },
}
export const SPARKLES = { count: 3, respawn: 50 } // ingredient spots in every zone

// --- Daily reward and spin wheel ------------------------------------------------------------
// `units` are multiplied by rules.js unit(level), so prizes keep their worth as the nest grows.
export const DAILY = [
  { units: 3 }, { units: 4 }, { units: 6 },
  { units: 4, item: ['trail', 'leaves'] },
  { units: 9 }, { units: 12 },
  { units: 20, item: ['body', 'lagoon'] },
]
export const SPIN = {
  every: 15 * 60, // s per free spin
  cap: 5,
  start: 1,
  wedges: [
    { id: 'c1', weight: 34, units: 1 },
    { id: 'c2', weight: 26, units: 2 },
    { id: 'spin', weight: 12, spins: 1 },
    { id: 'c5', weight: 16, units: 5 },
    { id: 'candy', weight: 3, item: ['body', 'candy'], units: 10 }, // units = paid instead when already owned
    { id: 'c12', weight: 6, units: 12 },
    { id: 'sprinkles', weight: 2, item: ['trail', 'sprinkles'], units: 10 },
    { id: 'golden', weight: 1, item: ['egg', 'golden'], units: 15 },
  ],
}

// --- Videos (rewarded ads). Nothing here touches lifting power. ---------------------------------
export const VIDEO_ITEMS = [
  { id: 'double-cookies', name: '2x Cookies', description: 'Double Cookies from everything you carry home for 10 minutes.', videos: 1, kind: 'timed', seconds: 600 },
  { id: 'mystery-egg', name: 'Mystery Eggs', description: 'A strange glowing egg style, plus a pile of Cookies each time.', videos: 2, kind: 'repeatable', item: ['egg', 'mystery'], units: 10 },
  { id: 'firefly-trail', name: 'Firefly Trail', description: 'Fireflies follow your colony.', videos: 4, kind: 'permanent', item: ['trail', 'firefly'] },
  { id: 'crystal-ant', name: 'Crystal Ant', description: 'A sparkling crystal body for your whole colony.', videos: 10, kind: 'permanent', item: ['body', 'crystal'], best: true },
]
export const DOUBLE_DELIVERY_MIN_UNITS = 0.6 // a delivery worth this much offers the double video

// --- Bloxity leaderboards (declared by the client, filled by the server). Ids are permanent. -------------------
export const BOARDS = [
  { id: 'cookies', label: 'Cookies Earned', order: 'desc', mode: 'sum', format: 'compact', reset: 'weekly' },
  { id: 'heaviest', label: 'Heaviest Carry', order: 'desc', mode: 'best', format: 'number', reset: 'none' },
  { id: 'nest', label: 'Nest Level', order: 'desc', mode: 'best', format: 'number', reset: 'none' },
]

// --- Areas --------------------------------------------------------------------------------------
// The garden, +X east, +Z south, +Y up, metres. `props` are both drawn (world/) and kept clear of food
// (r = the solid radius). Later areas are added here as more entries.
const clump = (x, z, s = 1, yaw = 0) => ({ kind: 'clump', x, z, s, yaw, r: 2.2 * s })
const flower = (x, z, color, s = 1, yaw = 0) => ({ kind: 'flower', x, z, s, yaw, color, r: 1 })
const log = (x, z, len, yaw) => ({ kind: 'log', x, z, len, yaw, r: 0 })
export const AREAS = {
  garden: {
    id: 'garden',
    n: 1,
    name: 'Nest Yard',
    foods: ZONE_FOODS.garden.ids,
    trophyFood: ZONE_FOODS.garden.trophy,
    trophy: { x: 47, z: 8 },
    terraces: [], hazards: [], pads: [], winds: [],
    look: { ground: 'lawn', wall: 'dirt', mood: 'day' }, music: 0,
    half: { x: 96, z: 66 }, // walkable half extents
    plotSize: 26,
    // yaw turns the plot so its nest corner and front face the middle (0 = front toward +Z)
    plots: [
      { x: -66, z: -46, yaw: 0 },
      { x: -22, z: -46, yaw: 0 },
      { x: 22, z: -46, yaw: 0 },
      { x: 66, z: -46, yaw: 0 },
      { x: -76, z: 6, yaw: Math.PI / 2 },
      { x: 76, z: 6, yaw: -Math.PI / 2 },
    ],
    nest: { x: 8.6, z: 8.2 }, // in plot space
    mound: { x: -1.5, z: -2 },
    middle: { x: 0, z: 12, r: 13 }, // the Team Lift clearing
    gate: { x: 40, z: 66 }, // the gap in the fence
    props: [
      { kind: 'trunk', x: -90, z: -60, r: 9 },
      { kind: 'trunk', x: 91, z: 58, r: 8 },
      clump(-44, -34, 1.15, 0.3), clump(0, -36, 0.9, 1.4), clump(44, -33, 1.2, 2.2), clump(-88, -20, 1.1, 0.8),
      clump(88, -18, 1, 0.2), clump(-60, 34, 1.25, 1.9), clump(-28, 52, 1, 0.4), clump(24, 54, 0.85, 1.1),
      clump(62, 36, 1.2, 2.8), clump(-90, 44, 1.2, 0.1), clump(90, 34, 0.9, 1.2), clump(-6, 58, 0.7, 2.4),
      clump(-34, -8, 0.55, 0.6), clump(36, 0, 0.6, 1.7), clump(-22, 32, 0.45, 0.2), clump(30, 34, 0.5, 2),
      flower(-46, -12, 'yellow', 1, 0.4), flower(48, -10, 'pink', 1.05, 1.2), flower(-48, 24, 'pink', 0.95, 2),
      flower(46, 24, 'yellow', 1.1, 0.3), flower(-12, 44, 'white', 0.9, 1), flower(14, 42, 'pink', 1, 2.5),
      flower(-78, 58, 'yellow', 1.1, 0.7), flower(74, 58, 'white', 1, 1.6), flower(-2, -28, 'white', 0.8, 0.2),
      flower(-92, -34, 'pink', 0.9, 1.9), flower(92, -36, 'yellow', 0.95, 2.6), flower(56, 60, 'pink', 0.85, 0.9),
      flower(-56, 60, 'white', 1, 1.4),
      log(-30, 14, 22, 0.35), log(33, 14, 20, -0.5), log(-66, 48, 18, 1.15), log(8, -19, 17, 0.12), log(76, 42, 16, 2.2),
      { kind: 'burrow', x: 86, z: -62, yaw: -0.5, r: 6 },
      { kind: 'burrow', x: -20, z: 62, yaw: 3.14, r: 5.5 },
      { kind: 'chest', x: -92, z: 62, yaw: 2.4, r: 3 },
      { kind: 'can', x: 62, z: 50, yaw: 0.8, r: 6.5 },
      { kind: 'pot', x: -40, z: 58, yaw: 0.2, r: 5.5 },
      { kind: 'rock', x: 20, z: -14, s: 1, yaw: 1, r: 1.8 },
      { kind: 'rock', x: -58, z: -6, s: 1.3, yaw: 2, r: 2.4 },
      { kind: 'rock', x: 58, z: 12, s: 1.1, yaw: 0.4, r: 2 },
      { kind: 'rock', x: 4, z: 34, s: 0.9, yaw: 2.6, r: 1.6 },
    ],
    // Tucked-away one-time prizes (Cookies are units, see unit()).
    secrets: [
      { id: 'chest', x: -90.5, z: 58.5, units: 8, hint: 'The old chest' },
      { id: 'can', x: 62.4, z: 50.6, units: 8, hint: 'Inside the watering can' },
      { id: 'trunk', x: -94, z: -50, units: 6, hint: 'Behind the big trunk' },
      { id: 'burrow', x: 84, z: -57, units: 6, hint: 'The dark burrow' },
      { id: 'pot', x: -40, z: 64, units: 10, hint: 'Behind the flower pot' },
    ],
  },
  ...JOURNEY,
}
export const ZONES = Object.values(AREAS) // in the order of the journey
// The ways out of a zone: { link, end: this side, other }.
export const GATES = Object.fromEntries(ZONES.map((a) => [a.id, LINKS.flatMap((link) => [['a', 'b'], ['b', 'a']].filter(([k]) => link[k].zone === a.id).map(([k, o]) => ({ link, side: k, end: link[k], other: link[o] })))]))
export const START_AREA = 'garden'
export const ROOM_SIZE = 6
