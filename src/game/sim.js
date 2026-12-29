// One room, authoritative: who is where, which food lies around, who carries what, Cookies, XP, hatching, gates,
// attackers, quests, the Team Lift. Pure logic with an injected clock, dice and outbox, so the same file runs as
// the offline server in the browser (net/local.js) and inside the Colyseus room.
//
// The room has several zones (AREAS). Every player is in one of them; food, attackers and positions belong to a
// zone and are told only to the players in it. Zones without players stand still.
//
//   const sim = new Sim({ now: () => ms, rng, out: (to, type, msg) => {} })   // to = player id or '*'
//   sim.join(id, { profile, name, look })   sim.handle(id, type, msg)   sim.tick()   sim.leave(id)
//
// Food goes home in one of two ways: a team of followers takes it alone (p.hauls, paid when the clock says they
// have arrived), or the player carries it (p.loads, paid on the plot). rules.js liftPlan() says which.
//
// Client -> sim: pose, lift, drop, deliver, hatch, buy, wear, claim, spin, treat, secret, home, emote, look, sync, guide,
// gate, travel, fight, busy, egg, equip, best, lock, release, fuse, craft, drink, slot, starter, collect, pick.
// Sim -> client: welcome, me (the player's own save), no (refused), to the room: join, leave, info, treat;
// to the zone: pos, here, away, food, gone, lift, haul, drop, deliver, hatch, emote, gate, foes, strike, foe, hit, ko, spot, eggs;
// to one player: area, earned, gift, bought, snap, found, hatched, team, brewed, hearts.
import {
  AREAS, EGGS, FIGHT, FOES, FOODS, GATES, GOLDEN, HAUL, ITEMS, MOVE, REACH, ROOM_SIZE, SPARKLES, SPAWN_RULES, START_AREA, TREAT, VIDEO_ITEMS,
} from './data.js'
import * as J from './journey.js'
import * as R from './rules.js'
import { BURROW, burrowMouth, routeHome } from './route.js'
import { groundAt, walkable } from './terrain.js'

const TAU = Math.PI * 2
const fin = (v) => typeof v === 'number' && Number.isFinite(v)
const round = (v, k = 100) => Math.round(v * k) / k
const STATES = ['idle', 'notice', 'chase', 'attack', 'rest', 'home', 'down'] // sent as numbers

// Where somebody stands after coming through a gate: a few steps in from its wall.
export function arrival(area, end) {
  const { x: hx, z: hz } = area.half
  const gaps = [[hx + end.x, 1, 0], [hx - end.x, -1, 0], [hz + end.z, 0, 1], [hz - end.z, 0, -1]].sort((a, b) => a[0] - b[0])
  const [, dx, dz] = gaps[0]
  const at = { x: end.x + dx * 7, z: end.z + dz * 7 }
  return { ...at, y: groundAt(area, at.x, at.z), yaw: Math.atan2(dx, dz) }
}
// A hazard's moment: 'warn' | 'live' | '' and how far it is (0..1). The same clock for everybody.
export function hazardAt(h, now) {
  const t = (now / 1000 + h.at) % h.every
  if (t < h.warn) return ['warn', t / h.warn]
  return t < h.warn + h.live ? ['live', (t - h.warn) / h.live] : ['', 0]
}
export const nearLamp = (area, x, z) => area.lamps.some((l) => Math.hypot(l.x - x, l.z - z) < l.r) || Math.hypot(area.burrow.x - x, area.burrow.z - z) < 10

export class Sim {
  constructor({ now, rng = Math.random, out, area = START_AREA, size = ROOM_SIZE }) {
    this.now = now
    this.rng = rng
    this.out = out
    this.area = AREAS[area] // the yard with the plots
    this.size = Math.min(size, this.area.plots.length)
    this.players = new Map()
    this.plots = this.area.plots.map(() => null) // player id per plot
    this.zones = new Map() // id -> { area, foods, respawns, foes, spots, ... }, made when first needed
    this.nextId = 1
    this.knobs = {} // live event values (Bloxity knobs)
    this.treat = null
    const t = now()
    this.treatAt = t + TREAT.first * 1000
    this.checkAt = 0
    this.foeAt = t
    this.zone(area)
  }

  // --- Zones -----------------------------------------------------------------------------
  zone(id) {
    let z = this.zones.get(id)
    if (z) return z
    const t = this.now()
    const area = AREAS[id]
    z = { id, area, foods: new Map(), respawns: [], foes: new Map(), spots: new Map(), spotAt: 0, goldenAt: t + this.between(GOLDEN.every) * 1000, guardedAt: 0, foesSent: '' }
    this.zones.set(id, z)
    for (const type of area.foods) for (let i = 0; i < FOODS[type].count; i++) this.spawn(z, type, null, true)
    this.spawn(z, area.trophyFood, null, true)
    if (area.guard) {
      this.addFoe(z, area.guard.kind, area.guard.x, area.guard.z, area.guard.power, true)
      for (let i = 0; i < (FOES[area.guard.kind].speed ? 2 : 0); i++) {
        // Away from the guard and from each other, so nobody has to face three at once.
        const others = [...z.foes.values()]
        let at = { x: 0, z: 0 }
        let gap = -1
        for (let n = 0; n < 8; n++) {
          const s = this.freeSpot(z, area.foods[1])
          const d = s ? Math.min(...others.map((f) => Math.hypot(f.hx - s.x, f.hz - s.z)), Math.hypot(area.burrow.x - s.x, area.burrow.z - s.z) + 4) : -1
          if (d > gap) {
            gap = d
            at = s
          }
        }
        this.addFoe(z, area.guard.kind, at.x, at.z, area.guard.power * FIGHT.wander, false)
      }
    }
    return z
  }
  // The yard's food, which the tests and the tools look at.
  get foods() {
    return this.zone(this.area.id).foods
  }
  zoneOf(p) {
    return this.zones.get(p.zone)
  }
  *inZone(id) {
    for (const p of this.players.values()) if (p.zone === id) yield p
  }
  tell(zone, type, msg, but = null) {
    for (const p of this.inZone(zone)) if (p.id !== but) this.out(p.id, type, msg)
  }

  between([a, b]) {
    return a + (b - a) * this.rng()
  }

  // --- Players -------------------------------------------------------------------------
  // Returns the plot index, or -1 when the garden is full.
  join(id, { profile, name = 'Ant', look = '', account = '' } = {}) {
    const plot = this.plots.indexOf(null)
    if (plot < 0 || this.players.has(id)) return -1
    this.plots[plot] = id
    const t = this.now()
    const p = {
      id, name, look, account, plot,
      profile: R.readProfile(profile, t),
      zone: this.area.id, hearts: FIGHT.hearts, hitAt: 0, healAt: 0, safeUntil: 0, down: 0, busy: false, fight: null, cold: 0, slowUntil: 0,
      x: 0, y: 0, z: 0, yaw: 0, s: 0, f: 0, t: 0, moved: false,
      loads: [], // in the player's own hands (one at most)
      hauls: [], // teams on their way: { load, points, length, at, speed, end }
      budget: 0, budgetAt: t, homeAt: 0, liftAt: 0,
      last: null, // the last delivery, for the double-delivery video
    }
    R.rollDaily(p.profile, t)
    R.accrueSpins(p.profile, t)
    J.settleAway(p.profile, t)
    J.settleBrews(p.profile, t)
    J.rollTasks(p.profile, t)
    R.settleQuests(p.profile, t, this.knobs)
    p.profile.zone = p.zone
    this.placeHome(p)
    this.players.set(id, p)
    this.ensureLiftable(p, true)
    this.out(id, 'welcome', this.welcome(p))
    this.out('*', 'join', this.publicInfo(p))
    return plot
  }

  // Everything a client needs to draw the room (also sent after a reconnect).
  welcome(p) {
    const t = this.now()
    return {
      id: p.id, plot: p.plot, now: t, me: p.profile, knobs: this.knobs,
      players: [...this.players.values()].map((q) => this.publicInfo(q)),
      ...this.zoneInfo(this.zoneOf(p)),
      hearts: p.hearts,
      treat: this.treatInfo(),
      treatAt: this.treatAt,
    }
  }
  zoneInfo(z) {
    return { area: z.id, foods: [...z.foods.values()].filter((f) => !f.by).map((f) => this.foodInfo(f)), foes: [...z.foes.values()].map((f) => this.foeInfo(f)), spots: [...z.spots.values()] }
  }

  publicInfo(p) {
    const m = p.profile
    return {
      id: p.id, name: p.name, look: p.look, account: p.account, plot: p.plot,
      zone: p.zone, level: m.level, xp: m.xp, ants: m.ants, team: J.teamOf(m).map((a) => [a.u, a.k, a.s]), wear: m.wear, str: R.antKg(m), kg: R.power(m), spd: R.speedBonus(m), feast: m.feast ? 1 : 0,
      loads: p.loads.map((l) => ({ ...l })), hauls: p.hauls.map((h) => this.haulInfo(h)), at: [round(p.x), round(p.y), round(p.z), round(p.yaw)],
    }
  }

  leave(id) {
    const p = this.players.get(id)
    if (!p) return null
    this.finishHauls(p)
    this.dropAll(p)
    this.leaveTreat(p)
    p.profile.seen = this.now()
    this.players.delete(id)
    this.plots[p.plot] = null
    this.out('*', 'leave', { id })
    return p.profile
  }

  placeHome(p) {
    const spot = this.homeSpot(p.plot)
    Object.assign(p, spot, { budget: 0, budgetAt: this.now() })
  }
  homeSpot(i) {
    const plot = this.area.plots[i]
    const at = R.fromPlot(plot, 0.5, this.area.plotSize / 2 - 4.5)
    return { x: at.x, y: 0, z: at.z, yaw: plot.yaw }
  }

  // Puts a player into a zone at a spot and tells everybody concerned.
  enter(p, id, at) {
    const from = p.zone
    this.leaveTreat(p)
    const z = this.zone(id)
    Object.assign(p, { zone: id, x: at.x, y: at.y, z: at.z, yaw: at.yaw, budget: 0, budgetAt: this.now(), fight: null, cold: 0, safeUntil: Math.max(p.safeUntil, this.now() + 2500), moved: true })
    const first = J.enterZone(p.profile, id)
    if (from !== id) this.tell(from, 'away', { id: p.id })
    this.out(p.id, 'area', { ...this.zoneInfo(z), at: [round(p.x), round(p.y), round(p.z), round(p.yaw)], first, here: [...this.inZone(id)].map((q) => this.publicInfo(q)) })
    if (from !== id) this.tell(id, 'here', this.publicInfo(p), p.id)
    this.findBurrow(p)
    this.settle(p)
    this.me(p)
    this.info(p)
  }
  findBurrow(p) {
    const a = AREAS[p.zone]
    if (!a.burrow || p.profile.burrows.includes(p.zone) || Math.hypot(p.x - a.burrow.x, p.z - a.burrow.z) > REACH.find) return
    p.profile.burrows.push(p.zone)
    this.out(p.id, 'found', { burrow: p.zone })
    this.settle(p)
    this.me(p)
  }

  me(p) {
    this.out(p.id, 'me', p.profile)
  }
  info(p) {
    this.out('*', 'info', this.publicInfo(p))
  }
  no(p, what, why, extra) {
    this.out(p.id, 'no', { what, why, ...extra })
  }

  // --- Messages ---------------------------------------------------------------------------
  handle(id, type, msg) {
    const p = this.players.get(id)
    const fn = HANDLERS[type]
    if (!p || !fn) return
    fn.call(this, p, msg && typeof msg === 'object' ? msg : {})
  }

  // Who has nothing to do (see pickCrew in rules.js).
  freeCrew(p) {
    if (this.treat?.team.has(p.id)) return { self: 0, plain: 0, sp: [] }
    const out = [...p.loads, ...p.hauls.map((h) => h.load)]
    const busy = new Set(out.flatMap((l) => l.sp))
    return {
      self: p.loads.length ? 0 : 1,
      plain: Math.max(0, R.plainAnts(p.profile) - out.reduce((n, l) => n + l.ants, 0)),
      sp: J.teamOf(p.profile).filter((a) => !busy.has(a.u)).map((a) => ({ u: a.u, lift: R.antLift(a) })),
    }
  }
  freeKg(p) {
    const c = this.freeCrew(p)
    return (c.self + c.plain + c.sp.reduce((n, a) => n + a.lift, 0)) * R.antKg(p.profile)
  }
  // Somebody whose ants are out can not change who is in the team.
  outAndAbout(p) {
    return p.loads.length > 0 || p.hauls.length > 0 || !!this.treat?.team.has(p.id)
  }

  topSpeed(p) {
    return MOVE.run * R.speedBonus(p.profile) * (this.knobs.moveSpeed ?? 1)
  }

  near(p, x, z, reach) {
    return Math.hypot(p.x - x, p.z - z) <= reach + REACH.serverSlack
  }

  // Where food is handed over in this zone: the plot at home, elsewhere the Burrow.
  atDelivery(p) {
    if (p.zone === this.area.id) return R.onPlot(this.area, this.area.plots[p.plot], p.x, p.z, REACH.plotPad + 1)
    if (!p.profile.burrows.includes(p.zone)) return false
    const m = burrowMouth(AREAS[p.zone])
    return Math.hypot(p.x - m.x, p.z - m.z) <= REACH.burrow
  }
  // What the player carries is home.
  bringHome(p) {
    if (!p.loads.length || !this.atDelivery(p)) return false
    if (p.zone !== this.area.id && FOODS[p.loads[0].type].homeOnly) return false
    const loads = p.loads
    p.loads = []
    this.pay(p, loads)
    return true
  }

  // --- Ant teams ---
  haulInfo(h) {
    return { load: { ...h.load }, points: h.points, length: h.length, at: h.at, speed: h.speed, zone: h.zone }
  }
  sendTeam(p, f, load) {
    const t = this.now()
    const yard = p.zone === this.area.id
    const { points, length } = yard ? routeHome(this.area, p.plot, f.x, f.z, R.moundRadius(p.profile.level)) : routeHome(AREAS[p.zone], BURROW, f.x, f.z, 2)
    const speed = R.haulSpeed(p.profile, this.knobs)
    const h = { load, points, zone: p.zone, length: round(length), at: t, speed, end: t + (HAUL.gather + length / speed) * 1000 }
    p.hauls.push(h)
    this.tell(p.zone, 'haul', { id: p.id, ...this.haulInfo(h) })
  }
  // Pays the teams that have arrived.
  tickHauls(p, t) {
    if (!p.hauls.some((h) => t >= h.end)) return
    const home = p.hauls.filter((h) => t >= h.end)
    p.hauls = p.hauls.filter((h) => t < h.end)
    for (const h of home) this.pay(p, [h.load], true, h.zone)
  }
  // The player goes: what is on its way counts as delivered.
  finishHauls(p) {
    this.tickHauls(p, Infinity)
  }

  // Delivered food: Cookies, XP, quests, and tells the room. team = brought by a team, not by the player.
  pay(p, loads, team = false, zone = p.zone) {
    const t = this.now()
    const m = p.profile
    let cookies = 0
    let levels = 0
    let xp = 0
    const found = []
    let kg = 0
    let golden = 0
    for (const l of loads) {
      const z = this.zone(l.zone)
      z.foods.delete(l.id)
      if (!l.guarded) this.queueRespawn(z, l.type)
      kg += l.kg
      golden += l.golden ? 1 : 0
      const r = R.deliver(m, l, t, this.knobs)
      cookies += r.cookies
      levels += r.levels
      xp += l.value
      if (r.discovered) found.push(l.type)
      R.questEvent(m, { deliver: l.type, kg: l.kg, cookies: r.cookies, golden: l.golden })
    }
    p.last = { cookies, at: t }
    J.taskEvent(m, { kg: Math.round(kg), pieces: loads.length, golden })
    const quests = R.settleQuests(m, t, this.knobs)
    const msg = { id: p.id, loads, cookies, levels, level: m.level, xp: m.xp, team, zone }
    this.tell(zone, 'deliver', msg)
    if (p.zone !== zone) this.out(p.id, 'deliver', msg)
    if (levels || loads.some((l) => l.type === 'feast')) this.info(p)
    this.out(p.id, 'earned', { cookies, xp, levels, found, quests, double: R.worthDoubling(cookies, m.level), team, type: loads[0].type, harvest: loads[0].zone === R.harvestZone(m, t) })
    this.me(p)
  }

  // After a change that may finish a quest.
  settle(p, ev) {
    if (ev) R.questEvent(p.profile, ev)
    const quests = R.settleQuests(p.profile, this.now(), this.knobs)
    if (quests.length) this.out(p.id, 'earned', { cookies: 0, xp: 0, levels: 0, found: [], quests })
  }

  hatched(p, r) {
    J.taskEvent(p.profile, { egg: r.ants.length })
    this.out(p.id, 'hatched', r)
    this.tell(p.zone, 'eggs', { id: p.id, egg: r.egg, kinds: r.ants.map((a) => a.k) }, p.id)
    this.settle(p)
    this.me(p)
  }
  teamed(p, r) {
    if (!r.ok) return this.no(p, 'team', r.why, { need: r.need, have: r.have })
    this.settle(p)
    this.me(p)
    this.info(p)
  }
  // Golden food in the wild zones sometimes sheds an ingredient.
  shake(p, z) {
    const list = Object.keys(ITEMS).filter((i) => ITEMS[i].zones.includes(z.id))
    if (!list.length) return
    const item = list[Math.floor(this.rng() * list.length)]
    J.giveItem(p.profile, item)
    this.out(p.id, 'gift', { from: 'pick', ok: true, cookies: 0, items: { [item]: 1 } })
    this.me(p)
  }

  // --- Food ---------------------------------------------------------------------------------
  foodInfo(f) {
    return { id: f.id, type: f.type, kg: f.kg, x: round(f.x), z: round(f.z), r: round(f.r), g: f.golden, at: f.at }
  }

  blocked(x, z, pad, plots = true, a = this.area) {
    if (Math.abs(x) > a.half.x - 4 - pad || Math.abs(z) > a.half.z - 4 - pad) return true
    if (plots) for (const plot of a.plots) if (R.onPlot(a, plot, x, z, 1.5 + pad)) return true
    if (a.middle.r && Math.hypot(x - a.middle.x, z - a.middle.z) < a.middle.r + pad) return true
    for (const o of a.props) {
      if (o.kind === 'log') {
        // Distance to the log's centre line.
        const c = Math.cos(o.yaw)
        const s = -Math.sin(o.yaw)
        const along = Math.max(-o.len / 2, Math.min(o.len / 2, (x - o.x) * c + (z - o.z) * s))
        if (Math.hypot(x - o.x - c * along, z - o.z - s * along) < 1.6 + pad) return true
      } else if (Math.hypot(x - o.x, z - o.z) < o.r + pad) return true
    }
    return false
  }

  // Places of a zone that food keeps away from.
  keepClear(a, x, z, pad) {
    for (const o of [a.burrow, a.egg, a.bench, a.gold, a.trophy]) if (o && Math.hypot(x - o.x, z - o.z) < 5.5 + pad) return true
    for (const g of GATES[a.id]) if (Math.hypot(x - g.end.x, z - g.end.z) < 7 + pad) return true
    for (const h of a.pads) if (Math.hypot(x - h.x, z - h.z) < h.r + pad) return true
    if (a.burrow) {
      const m = burrowMouth(a)
      if (Math.hypot(x - m.x, z - m.z) < 5 + pad) return true
    }
    // Not on an edge or a ramp, where it would hang in the air.
    if (a.terraces.length) {
      const h = groundAt(a, x, z)
      for (let i = 0; i < 6; i++) if (Math.abs(groundAt(a, x + Math.cos(i) * (pad + 0.6), z + Math.sin(i) * (pad + 0.6)) - h) > 0.05) return true
    }
    return false
  }
  freeSpot(zone, type, near) {
    const a = zone.area
    if (type === a.trophyFood) return { x: a.trophy.x, z: a.trophy.z }
    const mid = FOODS[type].mid
    const size = FOODS[type].size
    const far = Math.hypot(a.half.x, a.half.z)
    let best = null
    let bestScore = -Infinity
    for (let i = 0; i < 40; i++) {
      let x
      let z
      if (near) {
        const ang = this.rng() * TAU
        const d = a.plotSize * 0.55 + this.rng() * (SPAWN_RULES.liftableRange - a.plotSize * 0.55 - 2)
        x = near.x + Math.cos(ang) * d
        z = near.z + Math.sin(ang) * d
      } else {
        x = (this.rng() * 2 - 1) * a.half.x
        z = (this.rng() * 2 - 1) * a.half.z
      }
      if (this.blocked(x, z, size, true, a) || this.keepClear(a, x, z, size)) continue
      let ok = true
      for (const p of this.inZone(zone.id)) if (Math.hypot(p.x - x, p.z - z) < SPAWN_RULES.playerGap + size) ok = false
      if (ok) for (const f of zone.foods.values()) if (!f.by && Math.hypot(f.x - x, f.z - z) < SPAWN_RULES.foodGap + size + FOODS[f.type].size * 0.6) ok = false
      if (!ok) continue
      if (near) return { x, z }
      // Heavy food wants the middle, light food the plots.
      const closeness = 1 - Math.hypot(x - a.middle.x, z - a.middle.z) / far
      const score = -Math.abs(closeness - (0.3 + mid * 0.6)) + this.rng() * 0.25
      if (score > bestScore) {
        bestScore = score
        best = { x, z }
      }
      if (i > 22 && best) break
    }
    return best
  }

  spawn(zone, type, near = null, quiet = false, kg = 0) {
    const spot = this.freeSpot(zone, type, near)
    if (!spot) return null
    const f = { id: this.nextId++, type, kg: kg || R.rollKg(type, this.rng), ...spot, r: this.rng() * TAU, golden: 0, by: null, at: quiet ? 0 : this.now(), extra: !!near }
    zone.foods.set(f.id, f)
    if (!quiet) this.tell(zone.id, 'food', this.foodInfo(f))
    return f
  }

  queueRespawn(zone, type) {
    zone.respawns.push({ type, at: this.now() + FOODS[type].respawn * 1000 * (0.75 + this.rng() * 0.5) })
  }

  // Nobody is ever stuck: top up what this player can lift close to their plot.
  ensureLiftable(p, fresh = false) {
    const yard = this.zone(this.area.id)
    const plot = this.area.plots[p.plot]
    const can = R.power(p.profile)
    let n = 0
    for (const f of this.foods.values()) {
      if (!f.by && f.kg <= can && Math.hypot(f.x - plot.x, f.z - plot.z) < SPAWN_RULES.liftableRange) n++
    }
    const types = ['leaf', 'crumb', 'seed'].filter((t) => FOODS[t].kg[0] <= can)
    // A new colony starts next to a crumb one ant can carry.
    if (fresh && p.profile.ants === 0) {
      const at = R.fromPlot(plot, 3, this.area.plotSize / 2 + 6)
      if (![...this.foods.values()].some((f) => !f.by && f.type === 'crumb' && f.kg <= can && Math.hypot(f.x - at.x, f.z - at.z) < 6)) {
        for (const f of [...this.foods.values()]) {
          if (f.by || Math.hypot(f.x - at.x, f.z - at.z) > 4 + FOODS[f.type].size * 1.6) continue
          this.remove(yard, f)
          if (!f.extra) this.spawn(yard, f.type)
        }
        const f = { id: this.nextId++, type: 'crumb', kg: 4.6, x: at.x, z: at.z, r: 1, golden: 0, by: null, at: 0, extra: true }
        this.foods.set(f.id, f)
        this.tell(yard.id, 'food', this.foodInfo(f))
      }
    }
    for (; n < SPAWN_RULES.liftable; n++) {
      const type = types[Math.floor(this.rng() * types.length)]
      const kg = Math.min(R.rollKg(type, this.rng), Math.max(FOODS[type].kg[0], Math.floor(can)))
      if (!this.spawn(yard, type, plot, false, kg)) break
    }
  }

  remove(zone, f) {
    zone.foods.delete(f.id)
    this.tell(zone.id, 'gone', { id: f.id })
  }

  dropLoad(p, i) {
    const l = p.loads[i]
    if (!l) return
    p.loads.splice(i, 1)
    const area = AREAS[p.zone]
    const from = this.zone(l.zone)
    const f = from.foods.get(l.id)
    if (!f) return
    // Beside the player, never inside a solid (or it could not be reached again).
    const size = R.foodSize(l.type, l.kg)
    let x = p.x
    let z = p.z
    for (let k = 0; k < 16; k++) {
      const a = p.yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.4
      const d = size + 2 + (k > 8 ? 3 : 0)
      const tx = p.x + Math.sin(a) * d
      const tz = p.z + Math.cos(a) * d
      if (!this.blocked(tx, tz, 0, false, area) && walkable(area, p.x, p.z, tx, tz)) {
        x = tx
        z = tz
        break
      }
    }
    f.by = null
    f.x = x
    f.z = z
    f.at = this.now() - SPAWN_RULES.dropTime * 1000
    f.lost = this.now() + SPAWN_RULES.abandoned * 1000
    if (l.zone !== p.zone) {
      from.foods.delete(f.id)
      this.zoneOf(p).foods.set(f.id, f)
    }
    this.tell(p.zone, 'drop', { id: p.id, food: this.foodInfo(f) })
  }
  dropAll(p) {
    while (p.loads.length) this.dropLoad(p, 0)
  }

  // --- Team Lift --------------------------------------------------------------------------------
  treatInfo() {
    const t = this.treat
    if (!t) return null
    return { kind: t.kind, kg: t.kg, value: t.value, landAt: t.landAt, endAt: t.endAt, liftAt: t.liftAt, team: [...t.team].map(([id, kg]) => ({ id, kg })) }
  }
  startTreat() {
    const t = this.now()
    let total = 0
    const here = [...this.inZone(this.area.id)]
    for (const p of here) total += R.power(p.profile)
    const kg = R.treatKg(total)
    const landAt = t + TREAT.warn * 1000
    this.treat = {
      kind: TREAT.kinds[Math.floor(this.rng() * TREAT.kinds.length)], kg, value: R.treatValue(kg, here.length),
      landAt, endAt: landAt + TREAT.stay * 1000, liftAt: 0, team: new Map(),
    }
    this.out('*', 'treat', { ...this.treatInfo(), what: 'soon' })
  }
  endTreat(what, extra) {
    this.treat = null
    this.treatAt = this.now() + TREAT.every * 1000
    this.out('*', 'treat', { what, at: this.treatAt, ...extra })
  }
  leaveTreat(p) {
    const t = this.treat
    if (!t || t.liftAt || !t.team.delete(p.id)) return
    this.out('*', 'treat', { ...this.treatInfo(), what: 'team' })
  }
  tickTreat(t) {
    const r = this.treat
    if (!r) {
      if (t >= this.treatAt && [...this.inZone(this.area.id)].length) this.startTreat()
      return
    }
    if (r.liftAt) {
      if (t < r.liftAt) return
      const team = [...r.team].map(([id, kg]) => ({ id, kg })).filter((m) => this.players.has(m.id))
      const shares = R.treatShares(r.value, team)
      const paid = {}
      this.treat = null
      for (const m of team) {
        const p = this.players.get(m.id)
        paid[m.id] = R.earnCookies(p.profile, shares[m.id], t, this.knobs)
        const levels = R.earnXp(p.profile, shares[m.id], this.knobs)
        p.profile.stats.treats++
        R.questEvent(p.profile, { treat: 1, cookies: paid[m.id] })
        J.taskEvent(p.profile, { treat: 1 })
        this.out(m.id, 'earned', { cookies: paid[m.id], xp: shares[m.id], levels, found: [], quests: R.settleQuests(p.profile, t, this.knobs), treat: true })
        this.me(p)
        this.info(p)
      }
      this.endTreat('done', { paid, kind: r.kind })
      return
    }
    if (t >= r.endAt) return this.endTreat('gone')
    if (t < r.landAt) return
    for (const id of [...r.team.keys()]) {
      const p = this.players.get(id)
      if (!p || p.zone !== this.area.id || !this.near(p, this.area.middle.x, this.area.middle.z, TREAT.size + REACH.treat + 2)) {
        r.team.delete(id)
        this.out('*', 'treat', { ...this.treatInfo(), what: 'team' })
      }
    }
    let force = 0
    for (const kg of r.team.values()) force += kg
    if (force > 0 && force >= R.treatWeight(r.kg, (t - r.landAt) / 1000)) {
      r.liftAt = t + TREAT.hold * 1000
      this.out('*', 'treat', { ...this.treatInfo(), what: 'lift' })
    }
  }

  // --- Attackers ---------------------------------------------------------------------------------
  addFoe(z, kind, x, z0, power, guard) {
    const f = { id: this.nextId++, kind, guard, x, z: z0, hx: x, hz: z0, yaw: guard ? 0 : this.rng() * TAU, power, max: Math.round(power * FIGHT.guardSeconds), hp: 0, state: 'idle', until: 0, target: null, dmg: new Map(), strike: null, back: 0, n: 0, to: null }
    f.hp = f.max
    z.foes.set(f.id, f)
    return f
  }
  foeInfo(f) {
    return { id: f.id, kind: f.kind, guard: f.guard ? 1 : 0, x: round(f.x), z: round(f.z), yaw: round(f.yaw), s: STATES.indexOf(f.state), hp: round(f.hp / f.max, 1000), max: f.max, power: f.power, back: f.back }
  }
  // Can this player be seen, chased and hurt?
  target(p, t) {
    return !p.down && !p.busy && t >= p.safeUntil
  }
  walkFoe(z, f, x, zz, speed, dt) {
    const d = Math.hypot(x - f.x, zz - f.z)
    if (d < 0.05) return true
    const step = Math.min(d, speed * dt)
    const a0 = Math.atan2(x - f.x, zz - f.z)
    f.yaw = a0
    // Straight on, else round whatever is in the way.
    for (const turn of [0, 0.6, -0.6, 1.2, -1.2]) {
      const nx = f.x + Math.sin(a0 + turn) * step
      const nz = f.z + Math.cos(a0 + turn) * step
      if (this.blocked(nx, nz, 0.4, false, z.area) || !walkable(z.area, f.x, f.z, nx, nz)) continue
      f.x = nx
      f.z = nz
      return d <= step
    }
    return true
  }
  hurt(p, t, by, more = {}) {
    if (!this.target(p, t)) return
    p.hearts--
    p.hitAt = t
    p.safeUntil = t + FIGHT.safe * 1000
    if (more.grab) this.dropAll(p)
    this.tell(p.zone, 'hit', { id: p.id, hearts: p.hearts, by, slow: more.slow ?? 0, grab: more.grab ? 1 : 0 })
    if (p.hearts > 0) return
    p.down = t + FIGHT.down * 1000
    p.fight = null
    this.dropAll(p)
    this.leaveTreat(p)
    this.tell(p.zone, 'ko', { id: p.id })
  }
  wake(p, t) {
    p.down = 0
    p.hearts = R.heartsOf(p.profile)
    p.safeUntil = t + FIGHT.wakeSafe * 1000
    p.cold = 0
    const a = AREAS[p.zone]
    if (a.burrow) {
      const m = burrowMouth(a)
      Object.assign(p, { x: m.x, z: m.z, y: groundAt(a, m.x, m.z), yaw: a.burrow.yaw, budget: 0, budgetAt: t })
    } else this.placeHome(p)
    this.out(p.id, 'hearts', { n: p.hearts })
    this.out(p.id, 'snap', { x: p.x, y: p.y, z: p.z, yaw: p.yaw, home: 1, up: 1 })
  }
  beaten(z, f, t) {
    const total = [...f.dmg.values()].reduce((a, b) => a + b, 0)
    for (const [id, dmg] of f.dmg) {
      const p = this.players.get(id)
      if (!p || p.zone !== z.id || dmg < total * FIGHT.share) continue
      const prize = J.foePrize(p.profile, f.kind, z.id, f.guard, this.rng, t, this.knobs)
      J.taskEvent(p.profile, { foe: 1 })
      R.questEvent(p.profile, { foe: 1 })
      this.out(id, 'gift', { from: 'foe', kind: f.kind, guard: f.guard ? 1 : 0, ...prize })
      this.settle(p)
      this.me(p)
    }
    f.state = 'down'
    f.hp = 0
    f.dmg.clear()
    f.strike = null
    f.back = t + (f.guard ? FIGHT.guardBack : FIGHT.wanderBack) * 1000
    this.tell(z.id, 'foe', { what: 'down', ...this.foeInfo(f) })
  }
  inStrike(s, a, p) {
    if (a.shape === 'circle') return Math.hypot(p.x - s.x, p.z - s.z) < a.r
    const dx = p.x - s.x
    const dz = p.z - s.z
    const along = dx * s.dx + dz * s.dz
    return along > -0.5 && along < a.len && Math.abs(dx * s.dz - dz * s.dx) < a.w / 2 + 0.4
  }
  tickFoe(z, f, t, dt) {
    const k = FOES[f.kind]
    if (f.state === 'down') {
      if (t < f.back) return
      Object.assign(f, { state: 'idle', x: f.hx, z: f.hz, hp: f.max, target: null, back: 0 })
      this.tell(z.id, 'foe', { what: 'up', ...this.foeInfo(f) })
      return
    }
    // Swarms biting it.
    let bitten = 0
    for (const p of this.inZone(z.id)) {
      if (p.fight?.id !== f.id || t > p.fight.until || p.down || p.busy) continue
      if (Math.hypot(p.x - f.x, p.z - f.z) > k.size + FIGHT.reach + 1.5) continue
      const dmg = Math.min(f.hp, this.freeKg(p) * R.attackBonus(p.profile) * dt)
      f.dmg.set(p.id, (f.dmg.get(p.id) ?? 0) + dmg)
      f.hp -= dmg
      bitten += dmg
      if (!f.target && this.target(p, t)) {
        f.target = p.id
        if (f.state === 'idle' || f.state === 'home') Object.assign(f, { state: 'notice', until: t + FIGHT.notice * 1000 })
      }
      if (f.hp <= 0) return this.beaten(z, f, t)
    }
    f.bitten = bitten > 0
    const victim = f.target ? this.players.get(f.target) : null
    const lost = !victim || victim.zone !== z.id || !this.target(victim, Math.max(t, victim.safeUntil)) || Math.hypot(victim.x - f.hx, victim.z - f.hz) > k.chase
    switch (f.state) {
      case 'idle': {
        let best = k.notice
        for (const p of this.inZone(z.id)) {
          if (!this.target(p, t) || Math.hypot(p.x - f.hx, p.z - f.hz) > k.chase - 2) continue
          const d = Math.hypot(p.x - f.x, p.z - f.z)
          if (d < best) {
            best = d
            f.target = p.id
          }
        }
        if (f.target) {
          f.state = 'notice'
          f.until = t + FIGHT.notice * 1000
          break
        }
        // Strolls about.
        if (!k.speed || t < f.until) break
        f.to ??= { x: f.hx + (this.rng() - 0.5) * (f.guard ? 8 : 18), z: f.hz + (this.rng() - 0.5) * (f.guard ? 8 : 18) }
        if (this.walkFoe(z, f, f.to.x, f.to.z, k.speed * 0.35, dt)) {
          f.to = null
          f.until = t + 1200 + this.rng() * 2500
        }
        break
      }
      case 'notice':
        if (lost) {
          f.state = 'home'
          break
        }
        f.yaw = Math.atan2(victim.x - f.x, victim.z - f.z)
        if (t >= f.until) f.state = 'chase'
        break
      case 'chase': {
        if (lost) {
          f.state = 'home'
          break
        }
        const d = Math.hypot(victim.x - f.x, victim.z - f.z)
        const a = k.attacks[f.n % k.attacks.length]
        const range = a.shape === 'line' ? a.len * 0.8 : a.at === 'self' ? a.r * 0.75 : k.speed ? 13 : 26
        f.yaw = Math.atan2(victim.x - f.x, victim.z - f.z)
        if (d <= range) {
          f.n++
          const s = a.shape === 'line' || a.at === 'self' ? { x: f.x, z: f.z } : { x: victim.x, z: victim.z }
          Object.assign(s, { dx: Math.sin(f.yaw), dz: Math.cos(f.yaw), a, at: t, hit: t + a.warn * 1000 })
          f.strike = s
          f.state = 'attack'
          this.tell(z.id, 'strike', { id: f.id, a: a.id, x: round(s.x), z: round(s.z), yaw: round(f.yaw), at: t, hit: s.hit })
        } else if (k.speed && this.walkFoe(z, f, victim.x, victim.z, k.speed, dt) && d > range + 1) f.state = 'home'
        break
      }
      case 'attack': {
        const { a } = f.strike
        // A moment late, so a player who has already stepped aside on their own screen is not hit.
        if (t < f.strike.hit + FIGHT.lag * 1000) break
        for (const p of [...this.inZone(z.id)]) if (this.inStrike(f.strike, a, p)) this.hurt(p, t, f.id, a)
        const to = a.leap ? f.strike : a.dash ? { x: f.x + f.strike.dx * a.len * 0.7, z: f.z + f.strike.dz * a.len * 0.7 } : null
        if (to && !this.blocked(to.x, to.z, 0.4, false, z.area) && walkable(z.area, f.x, f.z, to.x, to.z)) Object.assign(f, { x: to.x, z: to.z })
        f.strike = null
        f.state = 'rest'
        f.until = t + a.rest * 1000
        break
      }
      case 'rest':
        if (t >= f.until) f.state = lost ? 'home' : 'chase'
        break
      default: // home, healed when it is there
        f.target = null
        if (this.walkFoe(z, f, f.hx, f.hz, Math.max(3, k.speed * 1.2), dt) || !k.speed) {
          // Stuck somewhere: it is simply back.
          f.x = f.hx
          f.z = f.hz
          f.state = 'idle'
          f.until = t + 1500
          if (!f.bitten) {
            f.hp = f.max
            f.dmg.clear()
          }
        }
    }
  }
  tickFights(t) {
    const dt = Math.min(0.3, (t - this.foeAt) / 1000)
    if (dt < 0.095) return
    this.foeAt = t
    const live = new Set()
    for (const p of this.players.values()) {
      live.add(p.zone)
      if (p.down) {
        if (t >= p.down) this.wake(p, t)
        continue
      }
      const a = AREAS[p.zone]
      for (const h of a.hazards) if (Math.hypot(p.x - h.x, p.z - h.z) < h.r && hazardAt(h, t - FIGHT.lag * 1000)[0] === 'live') this.hurt(p, t, 0)
      if (a.cold && !p.busy) {
        if (R.drinkOn(p.profile, 'cocoadrink') || nearLamp(a, p.x, p.z)) p.cold = Math.max(0, p.cold - dt * 12)
        else p.cold += dt
        if (p.cold > a.cold.grace) {
          p.cold = a.cold.grace - a.cold.every
          this.hurt(p, t, -1)
        }
      }
      const most = R.heartsOf(p.profile)
      if (p.hearts > most) p.hearts = most
      if (p.hearts < most && t - p.hitAt > FIGHT.healAfter * 1000 && t >= p.healAt) {
        p.hearts++
        p.healAt = t + FIGHT.healEvery * 1000
        this.out(p.id, 'hearts', { n: p.hearts })
      }
    }
    for (const id of live) {
      const z = this.zones.get(id)
      if (!z.foes.size) continue
      for (const f of z.foes.values()) this.tickFoe(z, f, t, dt)
      const list = [...z.foes.values()].filter((f) => f.state !== 'down').map((f) => [f.id, round(f.x), round(f.z), round(f.yaw), STATES.indexOf(f.state), round(f.hp / f.max, 1000)])
      const key = JSON.stringify(list)
      if (key !== z.foesSent) {
        z.foesSent = key
        this.tell(id, 'foes', { t, f: list })
      }
    }
  }

  // --- Clock ------------------------------------------------------------------------------------
  tick() {
    const t = this.now()
    for (const p of this.players.values()) this.tickHauls(p, t)
    this.tickFights(t)
    const second = t >= this.checkAt
    if (second) {
      const passed = Math.min(2000, t - (this.checkAt - 1000))
      this.checkAt = t + 1000
      for (const p of this.players.values()) {
        const m = p.profile
        if (p.zone === this.area.id) this.ensureLiftable(p)
        m.seen = t
        const spins = m.spin.spins
        R.accrueSpins(m, t)
        const day = R.rollDaily(m, t)
        const tasks = J.rollTasks(m, t)
        const brewed = J.settleBrews(m, t)
        const over = J.tickDrinks(m, passed)
        if (brewed.length) this.out(p.id, 'brewed', { list: brewed })
        if (over.length) this.info(p)
        if (day || tasks || brewed.length || over.length || m.spin.spins !== spins) this.me(p)
      }
    }
    for (const id of new Set([...this.players.values()].map((p) => p.zone))) this.tickZone(this.zones.get(id), t, second)
    this.tickTreat(t)
  }
  tickZone(z, t, second) {
    for (let i = z.respawns.length - 1; i >= 0; i--) {
      if (t < z.respawns[i].at) continue
      const { type } = z.respawns.splice(i, 1)[0]
      let have = 0
      for (const f of z.foods.values()) if (f.type === type && !f.extra) have++
      if (have < FOODS[type].count && !this.spawn(z, type)) z.respawns.push({ type, at: t + 3000 })
    }
    if (!second) return
    for (const f of z.foods.values()) {
      if (f.lost && !f.by && t > f.lost) {
        f.lost = 0
        f.extra = true
      }
    }
    if (t >= z.goldenAt) {
      let luck = 1
      for (const p of this.inZone(z.id)) luck = Math.max(luck, R.goldenBonus(p.profile))
      z.goldenAt = t + (this.between(GOLDEN.every) * 1000) / Math.max(0.1, (this.knobs.goldenFood ?? 1) * luck)
      const wild = [...z.foods.values()].filter((f) => !f.by && !FOODS[f.type].trophy)
      if (wild.filter((f) => f.golden).length < GOLDEN.max && wild.length) {
        const f = wild[Math.floor(this.rng() * wild.length)]
        if (!f.golden) {
          f.golden = 1
          this.tell(z.id, 'food', { ...this.foodInfo(f), turned: 1 })
        }
      }
    }
    // The golden piece the guard watches over.
    const a = z.area
    if (a.gold && t >= z.guardedAt && ![...z.foods.values()].some((f) => f.guarded)) {
      const type = a.foods[2]
      const f = { id: this.nextId++, type, kg: R.rollKg(type, this.rng), x: a.gold.x, z: a.gold.z, r: 0, golden: 2, by: null, at: t, extra: true, guarded: true }
      z.foods.set(f.id, f)
      z.guardedAt = t + GOLDEN.guarded * 1000
      this.tell(z.id, 'food', this.foodInfo(f))
    }
    if (a.id !== START_AREA && z.spots.size < SPARKLES.count && t >= z.spotAt) {
      const list = Object.keys(ITEMS).filter((i) => ITEMS[i].zones.includes(a.id))
      const at = list.length ? this.freeSpot(z, a.foods[0]) : null
      z.spotAt = t + (z.spots.size < SPARKLES.count - 1 ? 4000 : SPARKLES.respawn * 1000)
      if (at) {
        const s = { id: this.nextId++, item: list[Math.floor(this.rng() * list.length)], x: round(at.x), z: round(at.z) }
        z.spots.set(s.id, s)
        this.tell(z.id, 'spot', s)
      }
    }
  }

  // Compact positions of everyone who moved since the last call: [[id, x, y, z, yaw, speed, flags, sender's ms], ...].
  positions() {
    return [...this.movedByZone().values()].flat()
  }
  // The same, by zone: Map zone -> list.
  movedByZone() {
    const out = new Map()
    for (const p of this.players.values()) {
      if (!p.moved) continue
      p.moved = false
      if (!out.has(p.zone)) out.set(p.zone, [])
      out.get(p.zone).push([p.id, round(p.x), round(p.y), round(p.z), round(p.yaw), round(p.s, 10), p.f, p.t])
    }
    return out
  }
}

const HANDLERS = {
  // { x, y, z, r: yaw, s: speed, f: flags (1 = in the air), t: the sender's clock in ms, only passed on }
  pose(p, m) {
    if (!fin(m.x) || !fin(m.z)) return
    const t = this.now()
    if (p.down) return
    const a = AREAS[p.zone]
    const wind = a.winds.some((w) => Math.hypot(p.x - w.x, p.z - w.z) < w.r + 4) ? 6 : 0
    const top = (this.topSpeed(p) + wind) * MOVE.checkSlack
    p.budget = Math.min(top * MOVE.checkBurst, p.budget + (top * Math.max(0, t - p.budgetAt)) / 1000)
    p.budgetAt = t
    const d = Math.hypot(m.x - p.x, m.z - p.z)
    if (d > p.budget + 1.5 || Math.abs(m.x) > a.half.x + 3 || Math.abs(m.z) > a.half.z + 3) {
      this.out(p.id, 'snap', { x: p.x, y: p.y, z: p.z })
      return
    }
    p.budget = Math.max(0, p.budget - d)
    p.x = m.x
    p.z = m.z
    p.y = fin(m.y) ? Math.max(-5, Math.min(40, m.y)) : 0
    p.yaw = fin(m.r) ? m.r % TAU : p.yaw
    p.s = fin(m.s) ? Math.max(0, Math.min(40, m.s)) : 0
    p.f = fin(m.f) ? m.f & 15 : 0
    p.t = fin(m.t) ? Math.round(m.t) : t % 1e9
    p.moved = true
    if (p.loads.length) this.bringHome(p)
    if (a.burrow) this.findBurrow(p)
  },

  lift(p, m) {
    const z = this.zoneOf(p)
    const f = z.foods.get(m.id)
    const t = this.now()
    if (!f || f.by) return this.no(p, 'lift', 'gone', { id: m.id })
    if (t - p.liftAt < 250 || p.down) return this.no(p, 'lift', 'fast', { id: m.id })
    if (!this.near(p, f.x, f.z, REACH.lift + R.foodSize(f.type, f.kg))) return this.no(p, 'lift', 'far', { id: m.id })
    const plan = R.liftPlan(p.profile, {
      kg: f.kg, crew: this.freeCrew(p), carrying: p.loads.length > 0, teams: p.hauls.length,
      home: p.zone === this.area.id || p.profile.burrows.includes(p.zone), homeOnly: FOODS[f.type].homeOnly,
    })
    if (!plan.how) return this.no(p, 'lift', plan.why, { id: m.id, need: plan.need, ants: plan.ants })
    p.liftAt = t
    f.by = p.id
    f.extra = false
    const load = { id: f.id, type: f.type, kg: f.kg, golden: f.golden, value: R.foodValue(f.type, f.kg, f.golden), how: plan.how, ants: plan.crew.plain, sp: plan.crew.sp, zone: z.id }
    if (f.guarded) load.guarded = 1
    if (f.golden && p.zone !== this.area.id) this.shake(p, z)
    if (plan.how === 'team') return this.sendTeam(p, f, load)
    p.loads.push(load)
    this.tell(p.zone, 'lift', { id: p.id, load, x: round(f.x), z: round(f.z) })
  },

  drop(p, m) {
    if (!p.loads.length) return
    if (Number.isInteger(m.i)) this.dropLoad(p, m.i)
    else this.dropAll(p)
  },

  deliver(p) {
    this.bringHome(p)
  },

  hatch(p) {
    if (p.zone !== this.area.id) return this.no(p, 'hatch', 'far')
    const plot = this.area.plots[p.plot]
    const nest = R.fromPlot(plot, this.area.nest.x, this.area.nest.z)
    if (!this.near(p, nest.x, nest.z, REACH.nest)) return this.no(p, 'hatch', 'far')
    const r = R.hatch(p.profile)
    if (!r.ok) return this.no(p, 'hatch', r.why, { need: r.need })
    this.tell(p.zone, 'hatch', { id: p.id, ants: r.ants })
    this.settle(p)
    this.me(p)
    this.info(p)
  },

  // { upgrade, level } or { slot, item }
  buy(p, m) {
    const r = m.upgrade !== undefined ? R.buyUpgrade(p.profile, String(m.upgrade), m.level) : R.buyCosmetic(p.profile, String(m.slot), String(m.item))
    if (!r.ok) return this.no(p, 'buy', r.why, { need: r.need })
    this.settle(p, { buy: 1 })
    this.out(p.id, 'bought', r)
    this.me(p)
    this.info(p)
  },

  wear(p, m) {
    const r = R.wear(p.profile, String(m.slot), String(m.item))
    if (!r.ok) return this.no(p, 'wear', r.why)
    this.me(p)
    this.info(p)
  },

  // { daily: day }, { index: food }, { page: id } or { task: i | 'week' }
  claim(p, m) {
    const t = this.now()
    const from = ['index', 'page', 'task'].find((k) => m[k] !== undefined) ?? 'daily'
    const r = { index: () => R.claimIndex(p.profile, String(m.index), t, this.knobs), page: () => J.claimPage(p.profile, String(m.page), t, this.knobs), task: () => J.claimTask(p.profile, m.task, t, this.knobs), daily: () => R.claimDaily(p.profile, m.daily, t, this.knobs) }[from]()
    if (!r.ok) return this.no(p, 'claim', r.why)
    this.out(p.id, 'gift', { from, ...r })
    this.settle(p)
    this.me(p)
  },

  spin(p) {
    const r = R.spin(p.profile, this.rng(), this.now(), this.knobs)
    if (!r.ok) return this.no(p, 'spin', r.why)
    this.out(p.id, 'gift', { from: 'spin', ...r })
    this.me(p)
  },

  // { on: true } joins the Team Lift with every free ant, { on: false } lets go
  treat(p, m) {
    const r = this.treat
    if (!m.on) return this.leaveTreat(p)
    if (!r || r.liftAt || this.now() < r.landAt || p.zone !== this.area.id) return
    const { x, z } = this.area.middle
    if (!this.near(p, x, z, TREAT.size + REACH.treat)) return this.no(p, 'treat', 'far')
    r.team.delete(p.id)
    const kg = round(this.freeKg(p))
    if (kg <= 0) return this.no(p, 'treat', 'busy')
    r.team.set(p.id, kg)
    this.out('*', 'treat', { ...this.treatInfo(), what: 'team' })
  },

  secret(p, m) {
    const area = AREAS[p.zone]
    const s = area.secrets.find((x) => x.id === m.id)
    if (!s) return
    if (!this.near(p, s.x, s.z, REACH.secret)) return this.no(p, 'secret', 'far')
    const r = R.claimSecret(p.profile, area, s.id, this.now(), this.knobs)
    if (!r.ok) return this.no(p, 'secret', r.why)
    const list = Object.keys(ITEMS).filter((i) => ITEMS[i].zones.includes(area.id))
    if (list.length) J.giveItem(p.profile, (r.items = list[Math.floor(this.rng() * list.length)]), 2)
    this.out(p.id, 'gift', { from: 'secret', ...r })
    this.settle(p)
    this.me(p)
  },

  // Back to the plot (the portal's respawn button, or stuck). Loads are put down, not teleported home.
  home(p) {
    const t = this.now()
    if (t - p.homeAt < 3000) return
    p.homeAt = t
    if (p.down) return
    this.dropAll(p)
    this.leaveTreat(p)
    if (p.zone !== this.area.id) return this.enter(p, this.area.id, this.homeSpot(p.plot))
    this.placeHome(p)
    this.out(p.id, 'snap', { x: p.x, y: p.y, z: p.z, yaw: p.yaw, home: 1 })
  },

  emote(p, m) {
    if (typeof m.id === 'string' && /^[A-Za-z0-9_-]{0,40}$/.test(m.id)) this.tell(p.zone, 'emote', { id: p.id, emote: m.id })
  },

  look(p, m) {
    if (typeof m.look !== 'string' || m.look.length > 3000 || m.look === p.look) return
    p.look = m.look
    this.info(p)
  },

  // The client lost track (a refused guess): the whole room again.
  sync(p) {
    const t = this.now()
    if (t - (p.syncAt ?? 0) < 4000) return
    p.syncAt = t
    this.out(p.id, 'welcome', { ...this.welcome(p), again: 1 })
  },

  guide(p, m) {
    if (Number.isInteger(m.step) && m.step > p.profile.guide && m.step <= 100) p.profile.guide = m.step
  },

  // --- The journey ---
  // { id: link }: opens a way at the end the player stands at.
  gate(p, m) {
    const g = GATES[p.zone].find((x) => x.link.id === m.id)
    if (!g || p.down) return
    if (!this.near(p, g.end.x, g.end.z, REACH.gate)) return this.no(p, 'gate', 'far')
    const r = J.openGate(p.profile, g.link.id, g.side)
    if (!r.ok) return this.no(p, 'gate', r.why, { need: r.need, have: r.have, id: m.id })
    p.safeUntil = this.now() + 10000 // nothing touches somebody in a cutscene
    this.tell(p.zone, 'gate', { id: p.id, link: g.link.id })
    this.settle(p)
    this.me(p)
  },
  // { gate: link } through an open way, or { burrow: zone } from one Burrow (or home) to another.
  travel(p, m) {
    if (p.down) return this.no(p, 'travel', 'busy')
    if (m.gate !== undefined) {
      const g = GATES[p.zone].find((x) => x.link.id === m.gate)
      if (!g) return this.no(p, 'travel', 'unknown')
      if (!p.profile.gates.includes(g.link.id)) return this.no(p, 'travel', 'locked')
      if (!this.near(p, g.end.x, g.end.z, REACH.gate)) return this.no(p, 'travel', 'far')
      return this.enter(p, g.other.zone, arrival(AREAS[g.other.zone], g.other))
    }
    const to = m.burrow
    const home = to === this.area.id
    if (to === p.zone || (!home && !p.profile.burrows.includes(to))) return this.no(p, 'travel', 'locked')
    if (p.loads.length) return this.no(p, 'travel', 'hands')
    const a = AREAS[p.zone]
    if (!(p.zone === this.area.id ? this.atDelivery(p) : a.burrow && this.near(p, a.burrow.x, a.burrow.z, REACH.burrow + 4))) return this.no(p, 'travel', 'far')
    if (home) return this.enter(p, to, this.homeSpot(p.plot))
    const mouth = burrowMouth(AREAS[to])
    this.enter(p, to, { ...mouth, y: groundAt(AREAS[to], mouth.x, mouth.z), yaw: AREAS[to].burrow.yaw })
  },
  // { id }: sent again and again while the button is held near an attacker.
  fight(p, m) {
    const f = this.zoneOf(p).foes.get(m.id)
    if (!f || f.state === 'down' || p.down) return (p.fight = null)
    p.fight = { id: f.id, until: this.now() + 600 }
  },
  // A window is open: attackers look elsewhere (and the ants do not bite).
  busy(p, m) {
    p.busy = !!m.on
    if (p.busy) p.fight = null
  },
  pick(p, m) {
    const z = this.zoneOf(p)
    const s = z.spots.get(m.id)
    if (!s) return
    if (!this.near(p, s.x, s.z, REACH.pick)) return this.no(p, 'pick', 'far')
    z.spots.delete(s.id)
    J.giveItem(p.profile, s.item)
    p.profile.stats.picked++
    J.taskEvent(p.profile, { pick: 1 })
    this.settle(p, { pick: 1 })
    this.tell(p.zone, 'spot', { id: s.id, gone: 1, by: p.id })
    this.out(p.id, 'gift', { from: 'pick', ok: true, cookies: 0, items: { [s.item]: 1 } })
    this.me(p)
  },
  // { id: egg, n: 1 | 3, at: eggs hatched so far }
  egg(p, m) {
    const a = AREAS[p.zone]
    const id = String(m.id)
    if (!a.egg || !Object.hasOwn(EGGS, id) || EGGS[id].zone !== p.zone) return this.no(p, 'egg', 'far')
    if (!this.near(p, a.egg.x, a.egg.z, REACH.egg)) return this.no(p, 'egg', 'far')
    const r = J.hatchEgg(p.profile, id, m.n, m.at, this.rng)
    if (!r.ok) return this.no(p, 'egg', r.why, { need: r.need })
    this.hatched(p, r)
  },
  equip(p, m) {
    if (this.outAndAbout(p)) return this.no(p, 'team', 'out')
    this.teamed(p, J.equip(p.profile, m.u, !!m.on))
  },
  best(p) {
    if (this.outAndAbout(p)) return this.no(p, 'team', 'out')
    this.teamed(p, J.equipBest(p.profile))
  },
  lock(p, m) {
    if (J.lockAnt(p.profile, m.u, !!m.on).ok) this.me(p)
  },
  release(p, m) {
    const r = J.release(p.profile, m.u)
    if (!r.ok) return this.no(p, 'team', r.why)
    this.out(p.id, 'gift', { from: 'release', ...r })
    this.me(p)
  },
  fuse(p, m) {
    if (this.outAndAbout(p)) return this.no(p, 'team', 'out')
    const r = J.fuse(p.profile, m.ids)
    this.teamed(p, r)
    if (r.ok) this.out(p.id, 'gift', { from: 'fuse', cookies: 0, ...r })
  },
  // { d: drink, slow, at: crafted so far }
  craft(p, m) {
    const a = AREAS[p.zone]
    if (!a.bench || !this.near(p, a.bench.x, a.bench.z, REACH.bench)) return this.no(p, 'craft', 'far')
    const r = J.craft(p.profile, String(m.d), !!m.slow, m.at, p.zone, this.now())
    if (!r.ok) return this.no(p, 'craft', r.why)
    J.taskEvent(p.profile, { craft: 1 })
    this.out(p.id, 'brewing', r)
    this.me(p)
  },
  drink(p, m) {
    const r = J.drink(p.profile, String(m.d))
    if (!r.ok) return this.no(p, 'drink', r.why)
    if (r.d === 'tea') p.hearts = R.heartsOf(p.profile)
    this.tell(p.zone, 'drank', { id: p.id, d: r.d })
    this.settle(p, { drink: 1 })
    this.me(p)
    this.info(p)
  },
  slot(p, m) {
    const r = J.buySlot(p.profile, m.at)
    if (!r.ok) return this.no(p, 'buy', r.why, { need: r.need })
    this.out(p.id, 'bought', { ...r, id: 'slot' })
    this.me(p)
  },
  starter(p) {
    const r = J.buyStarter(p.profile, this.rng)
    if (!r.ok) return this.no(p, 'buy', r.why, { need: r.need })
    this.out(p.id, 'bought', { ok: true, cost: r.cost, id: 'starter' })
    this.hatched(p, r.hatch)
  },
  collect(p) {
    const r = J.collectAway(p.profile)
    if (!r.ok) return
    this.out(p.id, 'gift', { from: 'away', ...r })
    this.me(p)
  },
}

// Called by the server once an ad is verified (offline there are no ads).
export function videoWatched(sim, id, item, videos) {
  const p = sim.players.get(id)
  if (!p || !VIDEO_ITEMS.some((v) => v.id === item)) return { ok: false, why: 'unknown' }
  const r = R.watchVideo(p.profile, item, sim.now(), sim.knobs, videos)
  if (r.ok) {
    sim.out(id, 'gift', { from: 'video', ...r })
    sim.me(p)
    sim.info(p)
  }
  return r
}
export function doubleDelivery(sim, id) {
  const p = sim.players.get(id)
  if (!p?.last || sim.now() - p.last.at > 5 * 60_000) return { ok: false, why: 'gone' }
  const { cookies } = p.last
  p.last = null
  p.profile.cookies = Math.min(R.COOKIES_MAX, p.profile.cookies + cookies)
  p.profile.stats.earned += cookies
  sim.out(id, 'gift', { from: 'double', ok: true, cookies })
  sim.me(p)
  return { ok: true, cookies }
}
export function extraSpin(sim, id) {
  const p = sim.players.get(id)
  if (!p) return { ok: false, why: 'gone' }
  p.profile.spin.spins++
  sim.out(id, 'gift', { from: 'extra-spin', ok: true, cookies: 0, spins: 1 })
  sim.me(p)
  return { ok: true }
}
