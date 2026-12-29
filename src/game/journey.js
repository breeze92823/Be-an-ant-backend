// The rules of the journey, as pure functions over a save like rules.js: gates, eggs and special ants, ingredients
// and drinks, away earnings, small quests, collections. Each action checks, changes the save and answers
// { ok, ... } | { ok: false, why }. Everything that costs something names the state it expects (`at`), so the same
// request sent twice counts once.
import {
  ANTS, ANT_ROOM, AREAS, AWAY, BIG_BENCH, BREW, COLONY, DRINKS, EGGS, FOES, FOODS, FUSES, GATES, GEARS, ITEMS, LINK, LINKS, PITY, STAR, STARTER, START_AREA, TASKS, TIERS, TIER_IDS, ZONES, ZONE_FOODS,
} from './data.js'
import { antLift, antsUsed, DAY_MS, drinkOn, earnCookies, ownsCosmetic, plainAnts, power, teamOf, unit, unitsToCookies, utcDay } from './rules.js'

const no = (why, more) => ({ ok: false, why, ...more })
const has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k)

// --- Gates ------------------------------------------------------------------------------------------
export const gearsOf = (p) => GEARS.filter((g) => p.foes[g]).length
export const fusesOf = (p) => FUSES.filter((g) => p.foes[g]).length
// What a way still needs: null = nothing, it can be opened. side = the end somebody stands at.
export function gateNeed(p, link, side) {
  if (p.gates.includes(link.id)) return null
  if ((link.from ?? 'a') !== side) return { why: 'farside' }
  const n = link.need
  if (n.ants && p.ants < n.ants) return { why: 'ants', have: p.ants, need: n.ants }
  if (n.key && !p.foes[n.key]) return { why: 'key', key: n.key }
  if (n.gears && gearsOf(p) < n.gears) return { why: 'gears', have: gearsOf(p), need: n.gears }
  if (n.fuses && fusesOf(p) < n.fuses) return { why: 'fuses', have: fusesOf(p), need: n.fuses }
  return null
}
export function openGate(p, id, side) {
  if (!has(LINK, id)) return no('unknown')
  if (p.gates.includes(id)) return no('open')
  const need = gateNeed(p, LINK[id], side)
  if (need) return no(need.why, { need: need.need, have: need.have })
  p.gates.push(id)
  return { ok: true, id }
}
export function enterZone(p, id) {
  p.zone = id
  if (p.zones.includes(id)) return false
  p.zones.push(id)
  return true
}
// The furthest zone somebody has opened.
export const furthest = (p) => ZONES.reduce((a, z) => (p.zones.includes(z.id) ? z : a), ZONES[0])

// The next step from one zone towards another through opened ways: a GATES entry, or null.
export function stepTowards(p, from, to) {
  if (from === to) return null
  const first = new Map([[from, null]])
  const list = [from]
  while (list.length) {
    const z = list.shift()
    for (const g of GATES[z]) {
      if (!p.gates.includes(g.link.id) || first.has(g.other.zone)) continue
      first.set(g.other.zone, first.get(z) ?? g)
      if (g.other.zone === to) return first.get(to)
      list.push(g.other.zone)
    }
  }
  return null
}

// --- Eggs ---------------------------------------------------------------------------------------------
// The chance of each rarity for this player now, in %: what the egg shows is what is rolled.
export function eggOdds(p) {
  const luck = drinkOn(p, 'lucky') ? DRINKS.lucky.luck : 1
  const o = Object.fromEntries(TIER_IDS.map((t) => [t, TIERS[t].odds * (t === 'legendary' || t === 'mythic' ? luck : 1)]))
  o.common -= Object.values(o).reduce((a, b) => a + b, 0) - 100
  return o
}
export function rollTier(p, egg, r) {
  if (egg === 'garden' && !p.stats.eggs) return 'epic' // the very first egg is always the Honeypot Ant
  const [e, l] = p.pity[egg] ?? [0, 0]
  const least = l + 1 >= PITY.legendary ? 3 : e + 1 >= PITY.epic ? 2 : 0
  const odds = eggOdds(p)
  const list = TIER_IDS.slice(least)
  let left = r * list.reduce((n, t) => n + odds[t], 0)
  for (const t of list) {
    if (left < odds[t]) return t
    left -= odds[t]
  }
  return list[list.length - 1]
}
// Hatches `n` (1 or 3) eggs. at = eggs hatched so far.
export function hatchEgg(p, id, n, at, rng) {
  if (!has(EGGS, id) || ![1, 3].includes(n)) return no('unknown')
  if (at !== p.stats.eggs) return no('stale')
  const egg = EGGS[id]
  if (n === 3 && !p.pity[id]) return no('locked')
  if (p.sp.length + n > ANT_ROOM) return no('room')
  const cost = egg.price * n
  if (p.cookies < cost) return no('cookies', { need: cost - p.cookies })
  p.cookies -= cost
  const ants = []
  for (let i = 0; i < n; i++) {
    const tier = rollTier(p, id, rng())
    const pity = (p.pity[id] ??= [0, 0])
    const t = TIER_IDS.indexOf(tier)
    pity[0] = t >= 2 ? 0 : pity[0] + 1
    pity[1] = t >= 3 ? 0 : pity[1] + 1
    const a = { u: p.nu++, k: egg.kinds[t], s: 0, l: 0 }
    p.sp.push(a)
    const fresh = !p.seen_ants.includes(a.k)
    if (fresh) p.seen_ants.push(a.k)
    p.stats.eggs++
    ants.push({ ...a, fresh })
  }
  return { ok: true, egg: id, cost, ants }
}

// --- The team ------------------------------------------------------------------------------------------------
export function equip(p, u, on) {
  const a = p.sp.find((x) => x.u === u)
  if (!a) return no('unknown')
  const i = p.team.indexOf(u)
  if (on === i >= 0) return no('stale')
  if (!on) {
    p.team.splice(i, 1)
    return { ok: true, u, on }
  }
  const free = plainAnts(p)
  if (ANTS[a.k].takes > free) return no('ants', { need: ANTS[a.k].takes, have: free })
  p.team.push(u)
  return { ok: true, u, on }
}
// The strongest team that fits. Lift gained per ant given decides, then the best use of what is left over.
export function bestTeam(p) {
  const list = p.sp.map((a) => ({ u: a.u, takes: ANTS[a.k].takes, gain: antLift(a) - ANTS[a.k].takes })).filter((a) => a.gain > 0)
  const room = p.ants
  // A small knapsack: best[w] = [gain, chosen].
  let best = Array.from({ length: room + 1 }, () => [0, null])
  for (const a of list) {
    for (let w = room; w >= a.takes; w--) {
      const g = best[w - a.takes][0] + a.gain
      if (g > best[w][0] + 1e-9) best[w] = [g, { u: a.u, next: best[w - a.takes][1] }]
    }
  }
  const team = []
  for (let c = best[room][1]; c; c = c.next) team.push(c.u)
  return team
}
export function equipBest(p) {
  p.team = bestTeam(p)
  return { ok: true, n: p.team.length }
}
export function lockAnt(p, u, on) {
  const a = p.sp.find((x) => x.u === u)
  if (!a) return no('unknown')
  a.l = on ? 1 : 0
  return { ok: true, u }
}
export const releasePay = (a) => Math.max(1, Math.round((EGGS[ANTS[a.k].egg].price * TIERS[ANTS[a.k].tier].pay * (1 + a.s)) / 20))
export function release(p, u) {
  const a = p.sp.find((x) => x.u === u)
  if (!a) return no('unknown')
  if (a.l || p.team.includes(u)) return no('kept')
  p.sp.splice(p.sp.indexOf(a), 1)
  const cookies = releasePay(a)
  p.cookies += cookies // not "earned": nothing that counts Cookies earned may be raised this way
  return { ok: true, u, cookies }
}
// Three of one kind and star become one with a star more. ids = the three.
export function fuse(p, ids) {
  if (!Array.isArray(ids) || new Set(ids).size !== STAR.need) return no('unknown')
  const list = ids.map((u) => p.sp.find((a) => a.u === u))
  if (list.some((a) => !a)) return no('stale')
  const [a] = list
  if (list.some((b) => b.k !== a.k || b.s !== a.s)) return no('unlike')
  if (a.s >= STAR.max) return no('max')
  const worn = list.some((b) => p.team.includes(b.u))
  const locked = list.some((b) => b.l)
  p.sp = p.sp.filter((b) => !ids.includes(b.u))
  p.team = p.team.filter((u) => !ids.includes(u))
  const made = { u: p.nu++, k: a.k, s: a.s + 1, l: locked ? 1 : 0 }
  p.sp.push(made)
  if (worn) p.team.push(made.u)
  p.stats.fused++
  return { ok: true, ant: made, from: ids }
}
export const fusable = (p, a) => (a.s < STAR.max ? p.sp.filter((b) => b.k === a.k && b.s === a.s) : [])

// --- Ingredients, drinks ------------------------------------------------------------------------------------------
export function giveItem(p, id, n = 1) {
  p.items[id] = (p.items[id] ?? 0) + n
}
export const canCraft = (p, d) => Object.entries(DRINKS[d].needs).every(([i, n]) => (p.items[i] ?? 0) >= n)
// Recipes are known once their bench has been seen.
export const knowsDrink = (p, d) => p.zones.includes(DRINKS[d].bench)
export function craft(p, d, slow, at, zone, now) {
  if (!has(DRINKS, d)) return no('unknown')
  if (at !== p.stats.crafted) return no('stale')
  if (!knowsDrink(p, d)) return no('locked')
  if (p.brews.length >= p.slots) return no('slots')
  if (!canCraft(p, d)) return no('items')
  for (const [i, n] of Object.entries(DRINKS[d].needs)) p.items[i] -= n
  p.stats.crafted++
  const brew = { d, n: slow ? BREW.drinks + (BIG_BENCH.includes(zone) ? 1 : 0) : 1, at: now, end: now + (slow ? DRINKS[d].brew * 3600_000 : DRINKS[d].s * 1000) }
  p.brews.push(brew)
  return { ok: true, brew }
}
// Finished brews become bottles; returns them.
export function settleBrews(p, now) {
  if (!p.brews.some((b) => now >= b.end)) return []
  const done = p.brews.filter((b) => now >= b.end)
  p.brews = p.brews.filter((b) => now < b.end)
  for (const b of done) p.drinks[b.d] = (p.drinks[b.d] ?? 0) + b.n
  return done
}
export function drink(p, d) {
  if (!has(DRINKS, d) || !(p.drinks[d] > 0)) return no('none')
  const most = BREW.stackMin * 60000
  const left = p.fx[d] ?? 0
  if (left >= most - 1000) return no('stack')
  p.drinks[d]--
  p.fx[d] = Math.min(most, left + DRINKS[d].min * 60000)
  return { ok: true, d, left: p.fx[d] }
}
// Time runs only while playing. Returns the drinks that ended.
export function tickDrinks(p, ms) {
  const over = []
  for (const d of Object.keys(p.fx)) {
    p.fx[d] -= ms
    if (p.fx[d] <= 0) {
      delete p.fx[d]
      over.push(d)
    }
  }
  return over
}
export function buySlot(p, at) {
  if (at !== p.slots) return no('stale')
  if (p.slots > BREW.slotPrice.length) return no('max')
  const cost = BREW.slotPrice[p.slots - 1]
  if (p.cookies < cost) return no('cookies', { need: cost - p.cookies })
  p.cookies -= cost
  p.slots++
  return { ok: true, cost, slots: p.slots }
}
export function buyStarter(p, rng) {
  if (p.starter) return no('owned')
  if (!p.zones.includes('beds')) return no('locked')
  if (p.sp.length >= ANT_ROOM) return no('room')
  if (p.cookies < STARTER.price) return no('cookies', { need: STARTER.price - p.cookies })
  p.cookies -= STARTER.price
  p.starter = 1
  for (const [i, n] of Object.entries(STARTER.items)) giveItem(p, i, n)
  p.cookies += EGGS.garden.price
  return { ok: true, cost: STARTER.price, hatch: hatchEgg(p, 'garden', 1, p.stats.eggs, rng) }
}

// --- Away -----------------------------------------------------------------------------------------------------------
// Cookies an hour of normal play brings in the furthest zone, estimated from the colony.
export function incomePerHour(p) {
  const z = furthest(p)
  const best = z.foods.filter((f) => !FOODS[f].trophy).reduce((a, f) => (FOODS[f].kg[1] <= power(p) && FOODS[f].kg[1] > FOODS[a].kg[1] ? f : a), 'crumb')
  return Math.min(power(p), FOODS[best].kg[1] * 1.5) * FOODS[best].rate * AWAY.tripsPerHour
}
export const awayHours = (level) => (level >= AWAY.lateLevel ? AWAY.hoursLate : AWAY.hours)
// Called when somebody comes in: what the ants gathered since `seen`. Kept until it is collected.
export function settleAway(p, now) {
  const gone = Math.max(0, now - p.seen) / 3600_000
  p.seen = now
  if (gone < AWAY.least || p.stats.delivered < 5) return null
  const h = Math.min(awayHours(p.level), gone)
  const allowed = Math.max(0, Math.floor((AWAY.most * p.stats.earned - p.stats.away) / (1 - AWAY.most)) - (p.away?.c ?? 0))
  const c = Math.min(allowed, Math.round(incomePerHour(p) * AWAY.part * h))
  const days = Math.floor(gone / 24)
  if (c > 0 || days >= AWAY.gift) p.away = { c: (p.away?.c ?? 0) + c, h: Math.max(p.away?.h ?? 0, h), days: Math.max(p.away?.days ?? 0, days) }
  return p.away
}
export function collectAway(p) {
  if (!p.away) return no('none')
  const { c, days } = p.away
  p.away = null
  p.cookies += c
  p.stats.earned += c
  p.stats.away += c
  const drinks = {}
  if (days >= AWAY.gift) {
    for (const [d, n] of Object.entries(AWAY.giftItems)) {
      p.drinks[d] = (p.drinks[d] ?? 0) + n
      drinks[d] = n
    }
  }
  return { ok: true, cookies: c, drinks: days >= AWAY.gift ? drinks : null }
}

// --- Small quests: three a day, one line a week. All are picked from the date, so nobody can roll again. ---------------
const pick = (list, seed) => list[(((seed * 2654435761) >>> 0) % 9973) % list.length]
const WEEK = 7 * DAY_MS
export const utcWeek = (now) => Math.floor((now + 3 * DAY_MS) / WEEK) // weeks start on Monday
export function rollTasks(p, now) {
  const day = utcDay(now)
  const t = p.tasks
  let fresh = false
  if (t.day !== day) {
    fresh = true
    const far = p.zones.length > 1
    const kg = Math.max(20, Math.round((power(p) * 10) / 10) * 10)
    const pool = [[{ type: 'kg', n: kg }, { type: 'pieces', n: 12 }], far ? [{ type: 'foe', n: 2 }, { type: 'pick', n: 4 }] : [{ type: 'golden', n: 1 }, { type: 'pieces', n: 8 }], far ? [{ type: 'egg', n: 2 }, { type: 'craft', n: 1 }, { type: 'treat', n: 1 }] : [{ type: 'treat', n: 1 }]]
    t.day = day
    t.list = pool.map((list, i) => ({ ...pick(list, day * 3 + i + 1), have: 0, got: 0 }))
  }
  const week = utcWeek(now)
  if (t.week !== week) {
    fresh = true
    t.week = week
    t.got = 0
    const n = TASKS.weekNeeds
    t.line = [{ type: 'kg', n: Math.max(200, Math.round(power(p) * n.kg)), have: 0 }, ...(p.zones.length > 1 ? [{ type: 'foe', n: n.foe, have: 0 }] : []), { type: 'daily', n: n.daily, have: 0 }]
  }
  return fresh
}
// ev = { kg, pieces, golden, foe, pick, egg, craft, treat, daily }: adds to every small quest it fits.
export function taskEvent(p, ev) {
  let hit = false
  for (const q of [...p.tasks.list, ...p.tasks.line]) {
    const n = ev[q.type]
    if (!n || q.have >= q.n) continue
    q.have = Math.min(q.n, q.have + n)
    hit = true
  }
  return hit
}
export const weekPrize = (week) => TASKS.prizes[((week % TASKS.prizes.length) + TASKS.prizes.length) % TASKS.prizes.length]
export function claimTask(p, i, now, knobs) {
  const t = p.tasks
  if (i === 'week') {
    if (t.got) return no('claimed')
    if (!t.line.length || t.line.some((q) => q.have < q.n)) return no('locked')
    t.got = 1
    const [slot, id] = weekPrize(t.week)
    const fresh = !ownsCosmetic(p, slot, id)
    if (fresh) p.own.push(`${slot}:${id}`)
    return { ok: true, week: 1, item: fresh ? [slot, id] : null, cookies: earnCookies(p, unitsToCookies(TASKS.weekUnits, p.level), now, knobs) }
  }
  const q = Number.isInteger(i) ? t.list[i] : null
  if (!q) return no('unknown')
  if (q.got) return no('claimed')
  if (q.have < q.n) return no('locked')
  q.got = 1
  p.stats.tasks++
  taskEvent(p, { daily: 1 })
  return { ok: true, task: i, cookies: earnCookies(p, unitsToCookies(TASKS.units, p.level), now, knobs) }
}

// --- Collections: Index pages ----------------------------------------------------------------------------------------
// id -> { name, have, need, units, bonus }
export function pagesOf(p) {
  const out = []
  for (const z of ZONES) {
    const ids = [...ZONE_FOODS[z.id].ids, ZONE_FOODS[z.id].trophy]
    out.push({ id: `food:${z.id}`, name: z.name, have: ids.filter((f) => p.index[f]?.n > 0).length, need: ids.length, units: 5 })
  }
  for (const e of Object.values(EGGS)) out.push({ id: `ants:${e.id}`, name: e.name, have: e.kinds.filter((k) => p.seen_ants.includes(k)).length, need: 5, units: 5, bonus: '+1% speed' })
  const foes = Object.keys(FOES)
  out.push({ id: 'foes', name: 'Attackers', have: foes.filter((f) => p.foes[f]).length, need: foes.length, units: 10, bonus: '+5% attack' })
  out.push({ id: 'zones', name: 'Zones', have: p.zones.length, need: ZONES.length, units: 10, bonus: '+3% speed' })
  return out
}
export function claimPage(p, id, now, knobs) {
  const page = pagesOf(p).find((x) => x.id === id)
  if (!page) return no('unknown')
  if (p.pages.includes(id)) return no('claimed')
  if (page.have < page.need) return no('locked')
  p.pages.push(id)
  return { ok: true, page: id, bonus: page.bonus ?? null, cookies: earnCookies(p, unitsToCookies(page.units, p.level), now, knobs) }
}

// --- Fights ---------------------------------------------------------------------------------------------------------------
// The prize for a beaten attacker. guard = one that stays at a door.
export function foePrize(p, kind, zone, guard, rng, now, knobs) {
  const first = guard && !p.foes[kind]
  p.foes[kind] = (p.foes[kind] ?? 0) + (guard ? 1 : 0)
  if (!p.foes[kind]) delete p.foes[kind]
  p.stats.foes++
  const list = Object.keys(ITEMS).filter((i) => ITEMS[i].zones.includes(zone))
  const items = {}
  for (let i = 0; i < (guard ? 3 : 1); i++) {
    const id = list[Math.floor(rng() * list.length)]
    if (!id) break
    giveItem(p, id)
    items[id] = (items[id] ?? 0) + 1
  }
  const z = AREAS[zone]
  const worth = z.guard.power * FOODS[z.foods[0]].rate * (guard ? (first ? 3 : 1.6) : 0.35)
  return { first, items, cookies: earnCookies(p, Math.round(worth), now, knobs), gear: first && GEARS.includes(kind), fuse: first && FUSES.includes(kind) }
}

export { COLONY, LINKS, START_AREA, antsUsed, teamOf, unit }
