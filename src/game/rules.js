// The rules of the game as pure functions over plain objects. No Three.js, no DOM, no clock of its own
// (callers pass `now` in ms and `rng`). sim.js runs a room with these; the server runs the same files.
import {
  COLONY, COSMETICS, DAILY, DEFAULT_WEAR, DOUBLE_DELIVERY_MIN_UNITS, FOOD_IDS, FOODS, GOLDEN, HAUL, MOVE, QUESTS, SPIN, TREAT, UPGRADES, VIDEO_ITEMS,
} from './data.js'

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const int = (v, lo, hi, def = lo) => (Number.isFinite(v) ? clamp(Math.floor(v), lo, hi) : def)
export const DAY_MS = 86_400_000
export const COOKIES_MAX = 1e12

// --- Numbers -----------------------------------------------------------------------------
export const xpNeed = (level) => (level >= COLONY.maxLevel ? Infinity : Math.round(COLONY.xpBase * COLONY.xpGrowth ** (level - 1)))
export const antLimit = (level) => COLONY.antsPerLevel * level
// `ants` = hatched so far (the player's own ant is not counted).
export const antCost = (ants) => (ants < 2 ? COLONY.antCostBase : Math.round(COLONY.antCostBase * COLONY.antCostGrowth ** (ants - 1)))
export const strength = (p) => COLONY.baseStrength + p.up.strength * UPGRADES.strength.step
export const power = (p) => strength(p) * (1 + p.ants)
// Teams of followers that may be on their way home at once. The player can carry one piece on top of that.
export const maxTeams = (p) => 1 + p.up.loads
// m/s of a team carrying food home, fixed when it sets off.
export const haulSpeed = (p, knobs) => HAUL.speed * speedBonus(p) * (knobs?.moveSpeed ?? 1)
// Radius of the mound on the plot, which is where teams arrive.
export const moundRadius = (level) => 2.3 + 6.3 * ((clamp(level, 1, COLONY.maxLevel) - 1) / (COLONY.maxLevel - 1)) ** 0.62
// Who takes a piece that needs `need` ants: { how: 'team' } = followers alone, { how: 'self' } = the player with the
// followers' help, or { why, need } = nobody. free = lifters with nothing to do, the player included;
// carrying = the player has a load; busy = the player is tied up in another way (Team Lift); teams = teams out.
export function liftPlan(p, { need, free, carrying, busy, teams }) {
  const followers = free - (carrying || busy ? 0 : 1)
  if (teams < maxTeams(p) && need <= followers) return { how: 'team' }
  if (need > 1 + p.ants) return { why: 'heavy', need: need - 1 - p.ants }
  if (carrying) return { why: 'hands' }
  if (busy || need > free) return { why: 'busy' }
  return { how: 'self' }
}
export const speedBonus = (p) => 1 + p.up.speed * UPGRADES.speed.step
// Whole ants per load: a 4 kg crumb takes one 5 kg ant.
export const antsFor = (kg, perAnt) => Math.max(1, Math.ceil(kg / perAnt - 1e-9))
// 1 .. 0.75: how much a load slows the colony.
export const loadSpeed = (used, total) => 1 - MOVE.loadSlow * clamp(total > 0 ? used / total : 0, 0, 1)
export const foodValue = (type, kg, golden = false) => Math.max(1, Math.round(kg * FOODS[type].rate * (golden ? GOLDEN.value : 1)))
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
export const unit = (level) => Math.max(10, Math.round(COLONY.xpBase * 0.05 * COLONY.xpGrowth ** (Math.min(level, COLONY.maxLevel) - 1)))
export const unitsToCookies = (units, level) => Math.round(units * unit(level))

// --- The player's save --------------------------------------------------------------------
export function newProfile(now = 0) {
  return {
    v: 1, cookies: 0, level: 1, xp: 0, ants: 0,
    up: { strength: 0, speed: 0, loads: 0 },
    own: [], // cosmetics as 'slot:id'; free ones are never listed
    wear: { ...DEFAULT_WEAR },
    index: {}, // food -> { n, max, c } (carried, heaviest, reward claimed)
    quest: { i: 0, n: 0 }, // which one, progress
    stats: { earned: 0, delivered: 0, kg: 0, heaviest: 0, treats: 0, golden: 0, hatched: 0 },
    daily: { day: 0, last: -1, claimed: [] },
    spin: { spins: SPIN.start, nextAt: now + SPIN.every * 1000 },
    secrets: [],
    boost: 0, // 2x Cookies until (ms)
    video: {}, // video item -> videos watched so far
    guide: 0, // first-minute hints done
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
  const cookies = earnCookies(p, load.value, now, knobs)
  const levels = earnXp(p, load.value, knobs)
  const e = (p.index[load.type] ??= { n: 0, max: 0, c: 0 })
  const discovered = e.n === 0
  e.n++
  e.max = Math.max(e.max, load.kg)
  p.stats.delivered++
  p.stats.kg += load.kg
  p.stats.heaviest = Math.max(p.stats.heaviest, load.kg)
  if (load.golden) p.stats.golden++
  return { cookies, levels, discovered }
}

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
  const k = i - QUESTS.length
  const level = p.level
  const pay = unitsToCookies(0.8 + 0.2 * (k % 4), level)
  switch (k % 5) {
    case 0:
      return { type: 'kg', n: Math.round((power(p) * 8) / 10) * 10 || 10, pay }
    case 1:
      return { type: 'cookies', n: unitsToCookies(6, level), pay }
    case 2: {
      // The heaviest kind this colony can surely lift.
      let food = 'crumb'
      for (const f of FOOD_IDS) if (FOODS[f].kg[1] <= power(p)) food = f
      return { type: 'deliver', food, n: food === 'cheese' ? 2 : 4, pay }
    }
    case 3:
      return { type: 'treat', n: 1, pay: pay * 2 }
    default:
      return p.ants < antLimit(COLONY.maxLevel) ? { type: 'ants', n: Math.min(p.ants + 3, antLimit(COLONY.maxLevel)), pay } : { type: 'kg', n: power(p) * 12, pay }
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
  const n = t.type === 'ants' ? p.ants : t.type === 'level' ? p.level : t.type === 'foods' ? Object.keys(p.index).length : p.quest.n
  return { ...t, i: p.quest.i, have: Math.min(n, t.n), done: n >= t.n }
}
// Something happened: ev = { deliver: food, kg, cookies, golden } | { buy: 1 } | { treat: 1 }.
export function questEvent(p, ev) {
  const t = currentQuest(p)
  if (t.type === 'deliver' && ev.deliver === t.food) p.quest.n++
  else if (t.type === 'kg' && ev.kg) p.quest.n += ev.kg
  else if (t.type === 'cookies' && ev.cookies) p.quest.n += ev.cookies
  else if (t.type === 'golden' && ev.golden) p.quest.n++
  else if (t.type === 'buy' && ev.buy) p.quest.n++
  else if (t.type === 'treat' && ev.treat) p.quest.n++
}
// Pays and moves on while the current quest is done; returns the finished ones.
export function settleQuests(p, now, knobs) {
  const done = []
  for (let guard = 0; guard < 10; guard++) {
    const q = questProgress(p)
    if (!q.done) break
    done.push({ ...q, cookies: earnCookies(p, q.pay, now, knobs) })
    p.quest = { i: p.quest.i + 1, n: 0 }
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
  for (const id of FOOD_IDS) {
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
// Splits the pot by ants given: [{ id, ants }] -> { id: cookies }.
export function treatShares(value, team) {
  const total = team.reduce((n, t) => n + t.ants, 0)
  const out = {}
  for (const t of team) out[t.id] = total ? Math.max(TREAT.minCookies, Math.round((value * t.ants) / total)) : 0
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
