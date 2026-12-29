// The rules of the game as pure functions over plain objects. No Three.js, no DOM, no clock of its own
// (callers pass `now` in ms and `rng`). sim.js runs a room with these; the server runs the same files.
import {
  ANTS, ANT_ROOM, AREAS, BREW, COLONY, COSMETICS, DAILY, DEFAULT_WEAR, DOUBLE_DELIVERY_MIN_UNITS, DRINKS, EGGS, FOES, FOOD_IDS, FOODS, GOLDEN, HARVEST, HAUL, ITEMS, LINK, MOVE, QUESTS, SPIN,
  STAR, START_AREA, TALENTS, TREAT, UPGRADES, VIDEO_ITEMS, YARD_FOODS, ZONES,
} from './data.js'

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const int = (v, lo, hi, def = lo) => (Number.isFinite(v) ? clamp(Math.floor(v), lo, hi) : def)
export const DAY_MS = 86_400_000
export const COOKIES_MAX = 1e12

// --- Numbers -----------------------------------------------------------------------------
const xpCurve = (level) => Math.round(COLONY.xpBase * COLONY.xpGrowth ** (Math.min(level, COLONY.xpBend) - 1) * COLONY.xpGrowthLate ** Math.max(0, level - COLONY.xpBend))
export const xpNeed = (level) => (level >= COLONY.maxLevel ? Infinity : xpCurve(level))
export const antLimit = (level) => Math.min(COLONY.maxAnts, COLONY.antsPerLevel * level)
// `ants` = hatched so far (the player's own ant is not counted).
export const antCost = (ants) => (ants < 2 ? COLONY.antCostBase : Math.round(COLONY.antCostBase * COLONY.antCostGrowth ** (ants - 1)))
export const strength = (p) => COLONY.baseStrength + p.up.strength * UPGRADES.strength.step

// --- Special ants in the colony. sp = [{ u, k: kind, s: stars, l: locked }], team = the equipped ones' u -------------
export const antLift = (a) => Math.round(ANTS[a.k].lift * (1 + STAR.bonus * a.s) * 1e4) / 1e4 // in plain ants
export const teamOf = (p) => (p.team.length ? p.team.map((u) => p.sp.find((a) => a.u === u)).filter(Boolean) : [])
export const antsUsed = (p) => teamOf(p).reduce((n, a) => n + ANTS[a.k].takes, 0)
export const plainAnts = (p) => p.ants - antsUsed(p)
export function talent(p, id) {
  let v = 0
  if (p.team.length) for (const a of teamOf(p)) if (ANTS[a.k].talent === id) v += TALENTS[id].step
  return Math.min(TALENTS[id].max, v)
}
export const drinkOn = (p, id) => (p.fx[id] ?? 0) > 0
const liftBonus = (p) => 1 + (drinkOn(p, 'shake') ? DRINKS.shake.lift : 0)
// kg one plain ant (or the player) lifts right now, and the whole colony's kg.
export const antKg = (p) => strength(p) * liftBonus(p)
export const power = (p) => Math.round((1 + plainAnts(p) + teamOf(p).reduce((n, a) => n + antLift(a), 0)) * antKg(p) * 100) / 100
export const attackBonus = (p) => 1 + talent(p, 'fierce') + (drinkOn(p, 'chili') ? DRINKS.chili.attack : 0) + (p.pages.includes('foes') ? 0.05 : 0)
export const heartsOf = (p) => 5 + (drinkOn(p, 'tea') ? DRINKS.tea.hearts : 0)
export const goldenBonus = (p) => 1 + talent(p, 'lucky') + (drinkOn(p, 'lucky') ? DRINKS.lucky.golden : 0)
// Teams of followers that may be on their way home at once. The player can carry one piece on top of that.
export const maxTeams = (p) => 1 + p.up.loads + (drinkOn(p, 'dewtonic') ? DRINKS.dewtonic.teams : 0)
// m/s of a team carrying food home, fixed when it sets off.
export const haulSpeed = (p, knobs) => HAUL.speed * speedBonus(p) * (knobs?.moveSpeed ?? 1)
// Radius of the mound on the plot, which is where teams arrive.
export const moundRadius = (level) => 2.3 + 6.3 * ((clamp(level, 1, 25) - 1) / 24) ** 0.62

// The smallest group that can lift `kg`: plain ants first, special ones only when it needs them.
// crew = who has nothing to do: { self: 0 | 1, plain, sp: [{ u, lift }] }. Returns { plain, sp: [u], force } or null.
export function pickCrew(kg, each, crew) {
  let left = Math.max(0, kg / each - crew.self - 1e-6)
  const pool = [...crew.sp].sort((a, b) => a.lift - b.lift)
  const sp = []
  let lift = 0
  while (left - lift > crew.plain) {
    if (!pool.length) return null
    // The lightest one that settles it, else the strongest and on.
    let i = pool.findIndex((a) => left - lift - a.lift <= crew.plain)
    if (i < 0) i = pool.length - 1
    const [a] = pool.splice(i, 1)
    sp.push(a.u)
    lift += a.lift
  }
  const plain = Math.max(0, Math.ceil(left - lift - 1e-9))
  if (!crew.self && !plain && !sp.length) return crew.plain ? { plain: 1, sp, force: each } : pool.length ? { plain: 0, sp: [pool[0].u], force: pool[0].lift * each } : null
  return { plain, sp, force: (crew.self + plain + lift) * each }
}
// Who takes a piece of `kg`: { how: 'team', crew } = followers alone, { how: 'self', crew } = the player with the
// followers' help, or { why, need: kg missing, ants: plain ants missing } = nobody. crew = as above (self = 1 when the player's
// hands are free); carrying = the player has a load; teams = teams out; home = there is somewhere to send a team.
export function liftPlan(p, { kg, crew, carrying, teams, home = true, homeOnly = false }) {
  const each = antKg(p)
  const team = home && !homeOnly && teams < maxTeams(p) ? pickCrew(kg, each, { ...crew, self: 0 }) : null
  if (team) return { how: 'team', crew: team }
  const all = power(p)
  if (kg > all + 1e-6) return { why: 'heavy', need: Math.round((kg - all) * 10) / 10, ants: Math.ceil((kg - all) / each - 1e-6) }
  if (carrying) return { why: 'hands' }
  const self = crew.self ? pickCrew(kg, each, crew) : null
  return self ? { how: 'self', crew: self } : { why: 'busy' }
}
export const bodies = (load) => (load.how === 'self' ? 1 : 0) + load.ants + load.sp.length
export const speedBonus = (p) => Math.round((1 + p.up.speed * UPGRADES.speed.step + talent(p, 'haste') + (drinkOn(p, 'sugar') ? DRINKS.sugar.speed : 0) + 0.01 * p.pages.filter((x) => x.startsWith('ants:')).length + (p.pages.includes('zones') ? 0.03 : 0)) * 1000) / 1000
// 1 .. 0.75: how much a load slows the colony.
export const loadSpeed = (used, total) => 1 - MOVE.loadSlow * clamp(total > 0 ? used / total : 0, 0, 1)
export const foodValue = (type, kg, golden = false) => Math.max(1, Math.round(kg * FOODS[type].rate * (golden === 2 ? GOLDEN.guardedValue : golden ? GOLDEN.value : 1)))
// The size a piece is drawn at: grows with its weight (cube root, a little exaggerated).
export const foodSize = (type, kg) => {
  const f = FOODS[type]
  return f.size * (kg / ((f.kg[0] + f.kg[1]) / 2)) ** 0.45
}
export function rollKg(type, rng) {
  const [a, b] = FOODS[type].kg
  const kg = a + (b - a) * rng()
  return kg < 10 ? Math.round(kg * 10) / 10 : Math.round(kg)
}
// About 5 % of the current level's XP: what prizes are measured in.
export const unit = (level) => Math.max(10, Math.round(xpCurve(Math.min(level, COLONY.maxLevel)) * 0.05))
export const unitsToCookies = (units, level) => Math.round(units * unit(level))

// --- The player's save --------------------------------------------------------------------
export function newProfile(now = 0) {
  return {
    v: 2, cookies: 0, level: 1, xp: 0, ants: 0,
    up: { strength: 0, speed: 0, loads: 0 },
    own: [], // cosmetics as 'slot:id'; free ones are never listed
    wear: { ...DEFAULT_WEAR },
    index: {}, // food -> { n, max, c } (carried, heaviest, reward claimed)
    quest: { i: 0, n: 0 }, // which one, progress
    side: { i: 0, n: 0 }, // the small one next to it
    stats: { earned: 0, delivered: 0, kg: 0, heaviest: 0, treats: 0, golden: 0, hatched: 0, eggs: 0, fused: 0, foes: 0, crafted: 0, picked: 0, away: 0, tasks: 0 },
    daily: { day: 0, last: -1, claimed: [] },
    spin: { spins: SPIN.start, nextAt: now + SPIN.every * 1000 },
    secrets: [],
    boost: 0, // 2x Cookies until (ms)
    video: {}, // video item -> videos watched so far
    guide: 0, // first-minute hints done
    // --- The journey (version 2) ---
    zone: START_AREA, // where the player was last
    zones: [START_AREA], // seen
    gates: [], // opened ways
    burrows: [], // found, by zone
    foes: {}, // guard or attacker -> times beaten (a beaten guard's key is for good)
    sp: [], team: [], nu: 1, // special ants, the equipped ones, the next number
    seen_ants: [], // kinds ever hatched
    pity: {}, // egg -> [hatches since Epic or better, since Legendary or better]
    items: {}, drinks: {}, fx: {}, // ingredients, bottles, ms left of what was drunk
    brews: [], slots: 1, // { d, n, at, end }
    starter: 0,
    seen: now, // ms, last time here
    away: null, // { c, h, days } waiting to be collected
    tasks: { day: -1, list: [], week: -1, line: [], got: 0 },
    pages: [], // finished Index pages that were claimed
    feast: 0,
  }
}

// Any stored or foreign object -> a valid profile. Never throws.
export function readProfile(raw, now = 0) {
  const p = newProfile(now)
  if (!raw || typeof raw !== 'object') return p
  const num = (v, max, def = 0) => (Number.isFinite(v) ? clamp(v, 0, max) : def)
  p.cookies = Math.floor(num(raw.cookies, COOKIES_MAX))
  p.level = int(raw.level, 1, COLONY.maxLevel, 1)
  p.xp = p.level >= COLONY.maxLevel ? 0 : Math.floor(num(raw.xp, xpNeed(p.level) - 1))
  p.ants = int(raw.ants, 0, antLimit(p.level), 0)
  for (const k of Object.keys(UPGRADES)) p.up[k] = int(raw.up?.[k], 0, UPGRADES[k].cost.length, 0)
  if (Array.isArray(raw.own)) p.own = [...new Set(raw.own.filter((id) => typeof id === 'string' && findCosmetic(id)))]
  for (const slot of Object.keys(COSMETICS)) if (ownsCosmetic(p, slot, raw.wear?.[slot])) p.wear[slot] = raw.wear[slot]
  for (const f of FOOD_IDS) {
    const e = raw.index?.[f]
    if (e && e.n > 0) p.index[f] = { n: int(e.n, 1, 1e9, 1), max: num(e.max, 1e6), c: e.c ? 1 : 0 }
  }
  p.quest = { i: int(raw.quest?.i, 0, 1e6, 0), n: num(raw.quest?.n, 1e12) }
  p.side = { i: int(raw.side?.i, 0, 1e6, 0), n: num(raw.side?.n, 1e12) }
  // A formula quest keeps its size over a visit's end.
  for (const q of ['quest', 'side']) if (raw[q]?.t && typeof raw[q].t.type === 'string' && raw[q].t.n > 0 && (!raw[q].t.food || FOODS[raw[q].t.food])) p[q].t = { ...raw[q].t, pay: num(raw[q].t.pay, unitsToCookies(4, p.level)) }
  for (const k of Object.keys(p.stats)) p.stats[k] = num(raw.stats?.[k], 1e15)
  const day = int(raw.daily?.day, 0, DAILY.length, 0)
  p.daily = {
    day,
    last: Number.isInteger(raw.daily?.last) ? raw.daily.last : -1,
    claimed: Array.isArray(raw.daily?.claimed) ? [...new Set(raw.daily.claimed.filter((i) => Number.isInteger(i) && i >= 0 && i < day))].sort((a, b) => a - b) : [],
  }
  if (Number.isFinite(raw.spin?.spins) && Number.isFinite(raw.spin?.nextAt)) {
    p.spin = { spins: int(raw.spin.spins, 0, 1000, 0), nextAt: Math.min(raw.spin.nextAt, now + SPIN.every * 1000) }
  }
  if (Array.isArray(raw.secrets)) p.secrets = [...new Set(raw.secrets.filter((s) => typeof s === 'string' && s.length < 40))].slice(0, 100)
  p.boost = Number.isFinite(raw.boost) ? clamp(raw.boost, 0, now + 24 * 3600 * 1000) : 0
  for (const v of VIDEO_ITEMS) if (raw.video?.[v.id] > 0) p.video[v.id] = int(raw.video[v.id], 0, 100, 0)
  p.guide = int(raw.guide, 0, 100, 0)
  if (!(raw.v >= 2)) {
    // A save from before the journey: the first four quests are the same, the fifth now is the fence.
    p.quest = { i: Math.min(4, p.quest.i), n: p.quest.i < 4 ? p.quest.n : 0 }
    return p
  }
  const ids = (list, ok, max = 200) => (Array.isArray(list) ? [...new Set(list.filter((x) => typeof x === 'string' && ok(x)))].slice(0, max) : [])
  const has = (o, k) => Object.hasOwn(o, k)
  p.zones = [START_AREA, ...ids(raw.zones, (z) => has(AREAS, z) && z !== START_AREA)]
  p.gates = ids(raw.gates, (g) => has(LINK, g))
  p.burrows = ids(raw.burrows, (z) => has(AREAS, z) && AREAS[z].burrow)
  p.zone = p.zones.includes(raw.zone) ? raw.zone : START_AREA
  for (const k of Object.keys(FOES)) if (raw.foes?.[k] > 0) p.foes[k] = int(raw.foes[k], 1, 1e9, 1)
  p.nu = int(raw.nu, 1, 1e9, 1)
  if (Array.isArray(raw.sp)) {
    const used = new Set()
    for (const a of raw.sp) {
      if (!a || !has(ANTS, a.k) || !Number.isInteger(a.u) || used.has(a.u) || p.sp.length >= ANT_ROOM) continue
      used.add(a.u)
      p.sp.push({ u: a.u, k: a.k, s: int(a.s, 0, STAR.max, 0), l: a.l ? 1 : 0 })
      p.nu = Math.max(p.nu, a.u + 1)
    }
  }
  let room = p.ants
  for (const u of Array.isArray(raw.team) ? raw.team : []) {
    const a = p.sp.find((x) => x.u === u)
    if (!a || p.team.includes(u) || ANTS[a.k].takes > room) continue
    room -= ANTS[a.k].takes
    p.team.push(u)
  }
  p.seen_ants = ids([...(Array.isArray(raw.seen_ants) ? raw.seen_ants : []), ...p.sp.map((a) => a.k)], (k) => has(ANTS, k))
  for (const e of Object.keys(EGGS)) if (Array.isArray(raw.pity?.[e])) p.pity[e] = [int(raw.pity[e][0], 0, 1e6, 0), int(raw.pity[e][1], 0, 1e6, 0)]
  for (const i of Object.keys(ITEMS)) if (raw.items?.[i] > 0) p.items[i] = int(raw.items[i], 0, 1e6, 0)
  for (const d of Object.keys(DRINKS)) {
    if (raw.drinks?.[d] > 0) p.drinks[d] = int(raw.drinks[d], 0, 1e5, 0)
    if (raw.fx?.[d] > 0) p.fx[d] = num(raw.fx[d], BREW.stackMin * 60000)
  }
  p.slots = int(raw.slots, 1, 1 + BREW.slotPrice.length, 1)
  if (Array.isArray(raw.brews)) p.brews = raw.brews.filter((b) => b && has(DRINKS, b.d) && Number.isFinite(b.at) && Number.isFinite(b.end)).slice(0, p.slots).map((b) => ({ d: b.d, n: int(b.n, 1, 10, 1), at: b.at, end: Math.min(b.end, now + 8 * 3600_000) }))
  p.starter = raw.starter ? 1 : 0
  p.seen = Number.isFinite(raw.seen) ? Math.min(raw.seen, now) : now
  if (raw.away && raw.away.c > 0) p.away = { c: Math.floor(num(raw.away.c, COOKIES_MAX)), h: num(raw.away.h, 24), days: int(raw.away.days, 0, 1e5, 0) }
  const task = (t) => t && typeof t.type === 'string' && Number.isFinite(t.n) && Number.isFinite(t.have)
  if (raw.tasks && Array.isArray(raw.tasks.list)) p.tasks = { day: int(raw.tasks.day, -1, 1e6, -1), list: raw.tasks.list.filter(task).slice(0, 5), week: int(raw.tasks.week, -1, 1e6, -1), line: (raw.tasks.line ?? []).filter?.(task).slice(0, 5) ?? [], got: raw.tasks.got ? 1 : 0 }
  p.pages = ids(raw.pages, (x) => x.length < 40)
  p.feast = int(raw.feast, 0, 1e6, 0)
  return p
}
// Nothing worth keeping yet (used by the guest -> account copy).
export const isFresh = (p) => p.level === 1 && p.ants === 0 && p.stats.delivered === 0 && p.own.length === 0

// --- Cosmetics --------------------------------------------------------------------------
export function findCosmetic(key) {
  const [slot, id] = String(key).split(':')
  return COSMETICS[slot]?.items[id] && Object.hasOwn(COSMETICS[slot].items, id) ? COSMETICS[slot].items[id] : null
}
export function ownsCosmetic(p, slot, id) {
  if (typeof id !== 'string' || !Object.hasOwn(COSMETICS, slot) || !Object.hasOwn(COSMETICS[slot].items, id)) return false
  return COSMETICS[slot].items[id].price === 0 || p.own.includes(`${slot}:${id}`)
}
function give(p, slot, id) {
  if (ownsCosmetic(p, slot, id)) return false
  p.own.push(`${slot}:${id}`)
  return true
}

// --- Earning (the only two ways Cookies and XP go up) ----------------------------------------
// knobs = live event values { coinsMultiplier, xpMultiplier }.
export function earnCookies(p, base, now, knobs) {
  const got = Math.max(0, Math.round(base * (knobs?.coinsMultiplier ?? 1) * (p.boost > now ? 2 : 1)))
  p.cookies = Math.min(COOKIES_MAX, p.cookies + got)
  p.stats.earned += got
  return got
}
// Returns the levels gained.
export function earnXp(p, base, knobs) {
  if (p.level >= COLONY.maxLevel) return 0
  const from = p.level
  p.xp += Math.max(0, Math.round(base * (knobs?.xpMultiplier ?? 1)))
  while (p.level < COLONY.maxLevel && p.xp >= xpNeed(p.level)) {
    p.xp -= xpNeed(p.level)
    p.level++
  }
  if (p.level >= COLONY.maxLevel) p.xp = 0
  return p.level - from
}

// --- Actions: each checks, changes the profile and says what happened: { ok, ... } | { ok: false, why } --
export function hatch(p) {
  if (p.ants >= antLimit(p.level)) return { ok: false, why: p.level >= COLONY.maxLevel ? 'max' : 'limit' }
  const cost = antCost(p.ants)
  if (p.cookies < cost) return { ok: false, why: 'cookies', need: cost - p.cookies }
  p.cookies -= cost
  p.ants++
  p.stats.hatched++
  return { ok: true, cost, ants: p.ants }
}

// `level` = the upgrade level the buyer expects to reach, so the same request twice charges once.
export function buyUpgrade(p, id, level) {
  if (!Object.hasOwn(UPGRADES, id)) return { ok: false, why: 'unknown' }
  const have = p.up[id]
  if (have >= UPGRADES[id].cost.length) return { ok: false, why: 'max' }
  if (level !== have + 1) return { ok: false, why: 'stale' }
  const cost = UPGRADES[id].cost[have]
  if (p.cookies < cost) return { ok: false, why: 'cookies', need: cost - p.cookies }
  p.cookies -= cost
  p.up[id]++
  return { ok: true, cost, id, level: p.up[id] }
}
export function buyCosmetic(p, slot, id) {
  if (!Object.hasOwn(COSMETICS, slot) || !Object.hasOwn(COSMETICS[slot].items, id)) return { ok: false, why: 'unknown' }
  if (ownsCosmetic(p, slot, id)) return { ok: false, why: 'owned' }
  const item = COSMETICS[slot].items[id]
  if (!(item.price > 0)) return { ok: false, why: 'locked' }
  if (p.cookies < item.price) return { ok: false, why: 'cookies', need: item.price - p.cookies }
  p.cookies -= item.price
  give(p, slot, id)
  p.wear[slot] = id
  return { ok: true, cost: item.price, slot, id }
}
export function wear(p, slot, id) {
  if (!ownsCosmetic(p, slot, id)) return { ok: false, why: 'locked' }
  p.wear[slot] = id
  return { ok: true, slot, id }
}

// One delivered piece: Cookies, XP, Index, stats.
export function deliver(p, load, now, knobs) {
  const cookies = earnCookies(p, load.value * (load.zone && load.zone === harvestZone(p, now) ? HARVEST.value : 1), now, knobs)
  const levels = earnXp(p, load.value, knobs)
  const e = (p.index[load.type] ??= { n: 0, max: 0, c: 0 })
  const discovered = e.n === 0
  e.n++
  e.max = Math.max(e.max, load.kg)
  p.stats.delivered++
  p.stats.kg += load.kg
  p.stats.heaviest = Math.max(p.stats.heaviest, load.kg)
  if (load.golden) p.stats.golden++
  if (load.type === 'feast') p.feast++
  return { cookies, levels, discovered }
}

// Fresh Harvest: every four hours another zone pays double. The order comes from the UTC clock and is the same for
// everybody; a zone somebody has not opened yet is passed over for the next one in it.
export function harvestZone(p, now) {
  if (p.zones.length < 3) return null
  const slot = Math.floor(now / (HARVEST.hours * 3600_000))
  const n = ZONES.length - 1
  for (let i = 0; i < n; i++) {
    const id = ZONES[1 + ((slot * 5 + i * 4) % n)].id
    if (p.zones.includes(id)) return id
  }
  return null
}
export const harvestEnds = (now) => (Math.floor(now / (HARVEST.hours * 3600_000)) + 1) * HARVEST.hours * 3600_000

export function claimIndex(p, food, now, knobs) {
  const e = Object.hasOwn(p.index, food) ? p.index[food] : null
  if (!e || !(e.n > 0)) return { ok: false, why: 'locked' }
  if (e.c) return { ok: false, why: 'claimed' }
  e.c = 1
  return { ok: true, food, cookies: earnCookies(p, FOODS[food].reward, now, knobs) }
}

// --- Quests ------------------------------------------------------------------------------
// The i-th quest: the fixed list, then an endless formula that fits the player's strength.
export function questAt(i, p) {
  if (i < QUESTS.length) return QUESTS[i]
  return sideQuest(i - QUESTS.length, p, 2)
}
// Made by formula, sized to the colony: the side quest that always runs next to the main one, and (twice as big) what
// follows when the main ones are done.
export function sideQuest(k, p, size = 1) {
  const level = p.level
  if (level < 10) size *= 0.5 // the first hour goes quickly
  const pay = Math.round(unitsToCookies(0.5 + 0.15 * (k % 4), level) * size)
  switch (k % 5) {
    case 0:
      return { type: 'kg', n: Math.round((power(p) * 14 * size) / 10) * 10 || 10, pay }
    case 1:
      return { type: 'pieces', n: Math.ceil(12 * size), pay }
    case 2: {
      // The heaviest kind this colony can surely lift.
      let food = 'crumb'
      for (const f of FOOD_IDS) if (!FOODS[f].trophy && p.zones.includes(FOODS[f].zone) && FOODS[f].kg[1] <= power(p) && FOODS[f].kg[1] > FOODS[food].kg[1]) food = f
      return { type: 'deliver', food, n: Math.ceil(3 * size), pay }
    }
    case 3:
      return p.zones.length > 1 ? { type: 'pick', n: Math.ceil(3 * size), pay } : { type: 'treat', n: 1, pay }
    default:
      return p.zones.length > 1 ? { type: 'foe', n: Math.ceil(size), any: 1, pay } : { type: 'pieces', n: 6, pay }
  }
}
// Formula quests are fixed when they start (q.t), so they don't move while being played.
export function currentQuest(p) {
  const q = p.quest
  if (q.i < QUESTS.length) return QUESTS[q.i]
  if (!q.t) q.t = questAt(q.i, p)
  return q.t
}
// Quests about what the player has (not does) read it from the save, so old progress counts.
export function questProgress(p) {
  const t = currentQuest(p)
  const have = {
    ants: () => p.ants, level: () => p.level, foods: () => Object.keys(p.index).length, gate: () => (p.gates.includes(t.link) ? 1 : 0), egg: () => p.stats.eggs, team: () => p.team.length,
    foe: () => (t.any ? p.quest.n : p.foes[t.foe] ?? 0), burrows: () => p.burrows.length,
  }[t.type]
  const n = have ? have() : p.quest.n
  return { ...t, i: p.quest.i, have: Math.min(n, t.n), done: n >= t.n }
}
// Something happened: ev = { deliver: food, kg, cookies, golden } | { buy: 1 } | { treat: 1 } | { drink: 1 } | { pick: 1 } | { foe: 1 }.
const counts = (t, ev) => {
  if (t.type === 'deliver') return ev.deliver === t.food ? 1 : 0
  if (t.type === 'pieces') return ev.deliver ? 1 : 0
  return Number(ev[t.type]) || 0 // golden is true or false, kg and cookies are amounts
}
export function questEvent(p, ev) {
  p.quest.n += counts(currentQuest(p), ev)
  p.side.n += counts(currentSide(p), ev)
}
export function currentSide(p) {
  return (p.side.t ??= sideQuest(p.side.i, p))
}
export const sideProgress = (p) => ({ ...currentSide(p), have: Math.min(p.side.n, currentSide(p).n) })
export const questPay = (q, level) => q.pay ?? unitsToCookies(q.units ?? 0.5, level)
// Pays and moves on while the current quest is done; returns the finished ones.
export function settleQuests(p, now, knobs) {
  const done = []
  for (let guard = 0; guard < 10; guard++) {
    const q = questProgress(p)
    if (!q.done) break
    done.push({ ...q, cookies: earnCookies(p, questPay(q, p.level), now, knobs) })
    p.quest = { i: p.quest.i + 1, n: 0 }
  }
  const side = currentSide(p)
  if (p.side.n >= side.n) {
    done.push({ ...side, side: 1, cookies: earnCookies(p, side.pay, now, knobs) })
    p.side = { i: p.side.i + 1, n: 0 }
  }
  return done
}

// --- Daily reward (UTC days of the caller's clock) ----------------------------------------------
export const utcDay = (now) => Math.floor(now / DAY_MS)
// Unlocks today's day. Missing days never loses any: the count only pauses.
export function rollDaily(p, now) {
  const d = p.daily
  const today = utcDay(now)
  if (d.last >= today) return false
  if (d.day === 0 || d.claimed.length >= DAILY.length) {
    d.day = 1
    d.claimed = []
  } else d.day = Math.min(DAILY.length, d.day + 1)
  d.last = today
  return true
}
export function claimDaily(p, i, now, knobs) {
  rollDaily(p, now)
  const d = p.daily
  if (!Number.isInteger(i) || i < 0 || i >= d.day) return { ok: false, why: 'locked' }
  if (d.claimed.includes(i)) return { ok: false, why: 'claimed' }
  d.claimed.push(i)
  d.claimed.sort((a, b) => a - b)
  return { ok: true, day: i, ...grant(p, DAILY[i], now, knobs) }
}

// A prize { units, item, spins }: the item, or its units when it is already owned (`always` pays both).
function grant(p, prize, now, knobs, always = true) {
  const out = { cookies: 0, item: null, spins: 0 }
  if (prize.item && give(p, ...prize.item)) out.item = prize.item
  if (prize.units && (always || !out.item)) out.cookies = earnCookies(p, unitsToCookies(prize.units, p.level), now, knobs)
  if (prize.spins) {
    p.spin.spins += prize.spins
    out.spins = prize.spins
  }
  return out
}

// --- Spin wheel --------------------------------------------------------------------------
export function accrueSpins(p, now) {
  const s = p.spin
  const every = SPIN.every * 1000
  while (s.spins < SPIN.cap && now >= s.nextAt) {
    s.spins++
    s.nextAt += every
  }
  if (s.spins >= SPIN.cap) s.nextAt = now + every
}
export function rollWedge(r) {
  let left = r * SPIN.wedges.reduce((n, w) => n + w.weight, 0)
  for (let i = 0; i < SPIN.wedges.length; i++) {
    if (left < SPIN.wedges[i].weight) return i
    left -= SPIN.wedges[i].weight
  }
  return SPIN.wedges.length - 1
}
export function spin(p, r, now, knobs) {
  accrueSpins(p, now)
  if (p.spin.spins < 1) return { ok: false, why: 'none' }
  p.spin.spins--
  accrueSpins(p, now)
  const wedge = rollWedge(r)
  return { ok: true, wedge, ...grant(p, SPIN.wedges[wedge], now, knobs, false) }
}

// --- Secrets ------------------------------------------------------------------------------
export function claimSecret(p, area, id, now, knobs) {
  const s = area.secrets.find((x) => x.id === id)
  if (!s) return { ok: false, why: 'unknown' }
  const key = `${area.id}:${id}`
  if (p.secrets.includes(key)) return { ok: false, why: 'claimed' }
  p.secrets.push(key)
  return { ok: true, id, cookies: earnCookies(p, unitsToCookies(s.units, p.level), now, knobs) }
}

// --- Videos (the caller has verified the ad) ------------------------------------------------------
// `videos` = the live price (Boxity's admins can change it), else the declared one.
export function watchVideo(p, id, now, knobs, videos) {
  const item = VIDEO_ITEMS.find((v) => v.id === id)
  if (!item) return { ok: false, why: 'unknown' }
  if (item.kind === 'permanent' && ownsCosmetic(p, ...item.item)) return { ok: false, why: 'owned' }
  const need = videos > 0 ? videos : item.videos
  const have = (p.video[id] ?? 0) + 1
  if (have < need) {
    p.video[id] = have
    return { ok: true, id, have, need, given: false }
  }
  delete p.video[id]
  if (item.seconds) p.boost = Math.max(p.boost, now) + item.seconds * 1000
  return { ok: true, id, have: 0, need, given: true, ...grant(p, item, now, knobs) }
}
export const worthDoubling = (cookies, level) => cookies >= DOUBLE_DELIVERY_MIN_UNITS * unit(level)

// --- Team Lift ----------------------------------------------------------------------------
export const treatKg = (totalPower) => Math.max(TREAT.minKg, Math.round(totalPower * TREAT.share * 10) / 10)
// Cookies per kg that food of this weight pays (read off the food table between its entries).
export function rateFor(kg) {
  let prev = null
  for (const id of YARD_FOODS) {
    const f = FOODS[id]
    const m = (f.kg[0] + f.kg[1]) / 2
    if (kg <= m) return prev ? prev.r + ((f.rate - prev.r) * (kg - prev.m)) / (m - prev.m) : f.rate
    prev = { m, r: f.rate }
  }
  return prev.r
}
// The whole pot: worth a good piece of food for everyone who could come.
export const treatValue = (kg, players) => Math.max(TREAT.minCookies * players, Math.round(kg * rateFor(kg / Math.max(1, players)) * TREAT.bonus))
// The treat's weight `s` seconds after landing (birds nibble at it, so it can always be lifted).
export function treatWeight(kg, s) {
  const lost = Math.max(0, s - TREAT.softenAfter) * TREAT.softenRate
  return Math.max(0.5, kg * Math.max(TREAT.softenMin, 1 - lost))
}
// Splits the pot by strength given: [{ id, kg }] -> { id: cookies }.
export function treatShares(value, team) {
  const total = team.reduce((n, t) => n + t.kg, 0)
  const out = {}
  for (const t of team) out[t.id] = total ? Math.max(TREAT.minCookies, Math.round((value * t.kg) / total)) : 0
  return out
}

// --- Checks both sides use ---------------------------------------------------------------------
// World point -> a plot's own space (its yaw undone).
export function toPlot(plot, x, z) {
  const c = Math.cos(plot.yaw)
  const s = Math.sin(plot.yaw)
  const dx = x - plot.x
  const dz = z - plot.z
  return { x: dx * c - dz * s, z: dx * s + dz * c }
}
export function fromPlot(plot, x, z) {
  const c = Math.cos(plot.yaw)
  const s = Math.sin(plot.yaw)
  return { x: plot.x + x * c + z * s, z: plot.z - x * s + z * c }
}
export function onPlot(area, plot, x, z, pad = 0) {
  const h = area.plotSize / 2 + pad
  const l = toPlot(plot, x, z)
  return Math.abs(l.x) <= h && Math.abs(l.z) <= h
}
