// One room of the garden, authoritative: who is where, which food lies around, who carries what, Cookies,
// XP, hatching, quests, the Team Lift. Pure logic with an injected clock, dice and outbox, so the same file
// runs as the offline server in the browser (net/local.js) and inside the Colyseus room.
//
//   const sim = new Sim({ now: () => ms, rng, out: (to, type, msg) => {} })   // to = player id or '*'
//   sim.join(id, { profile, name, look })   sim.handle(id, type, msg)   sim.tick()   sim.leave(id)
//
// Food goes home in one of two ways: a team of followers takes it alone (p.hauls, paid when the clock says they
// have arrived), or the player carries it (p.loads, paid on the plot). rules.js liftPlan() says which.
//
// Client -> sim: pose, lift, drop, deliver, hatch, buy, wear, claim, spin, treat, secret, home, emote, look, sync, guide.
// Sim -> client: welcome, me (the player's own save), no (refused), and the shared world: join, leave, info,
// pos, food, gone, lift, haul, drop, deliver, hatch, treat, secret, gift, emote, snap.
import { AREAS, FOODS, FOOD_IDS, GOLDEN, HAUL, MOVE, REACH, ROOM_SIZE, SPAWN_RULES, START_AREA, TREAT, VIDEO_ITEMS } from './data.js'
import * as R from './rules.js'
import { routeHome } from './route.js'

const TAU = Math.PI * 2
const fin = (v) => typeof v === 'number' && Number.isFinite(v)
const round = (v, k = 100) => Math.round(v * k) / k

export class Sim {
  constructor({ now, rng = Math.random, out, area = START_AREA, size = ROOM_SIZE }) {
    this.now = now
    this.rng = rng
    this.out = out
    this.area = AREAS[area]
    this.size = Math.min(size, this.area.plots.length)
    this.players = new Map()
    this.plots = this.area.plots.map(() => null) // player id per plot
    this.foods = new Map()
    this.nextId = 1
    this.respawns = [] // { type, at }
    this.knobs = {} // live event values (Bloxity knobs)
    this.treat = null
    const t = now()
    this.treatAt = t + TREAT.first * 1000
    this.goldenAt = t + this.between(GOLDEN.every) * 1000
    this.checkAt = 0
    this.posAt = 0
    for (const type of FOOD_IDS) for (let i = 0; i < FOODS[type].count; i++) this.spawn(type, null, true)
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
      x: 0, y: 0, z: 0, yaw: 0, s: 0, f: 0, t: 0, moved: false,
      loads: [], // in the player's own hands (one at most)
      hauls: [], // teams on their way: { load, points, length, at, speed, end }
      budget: 0, budgetAt: t, homeAt: 0, liftAt: 0,
      last: null, // the last delivery, for the double-delivery video
    }
    R.rollDaily(p.profile, t)
    R.accrueSpins(p.profile, t)
    R.settleQuests(p.profile, t, this.knobs)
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
      id: p.id, plot: p.plot, area: this.area.id, now: t, me: p.profile, knobs: this.knobs,
      players: [...this.players.values()].map((q) => this.publicInfo(q)),
      foods: [...this.foods.values()].filter((f) => !f.by).map((f) => this.foodInfo(f)),
      treat: this.treatInfo(),
      treatAt: this.treatAt,
    }
  }

  publicInfo(p) {
    const m = p.profile
    return {
      id: p.id, name: p.name, look: p.look, account: p.account, plot: p.plot,
      level: m.level, xp: m.xp, ants: m.ants, wear: m.wear, str: R.strength(m), spd: R.speedBonus(m),
      loads: p.loads.map((l) => ({ ...l })), hauls: p.hauls.map((h) => this.haulInfo(h)), at: [round(p.x), round(p.y), round(p.z), round(p.yaw)],
    }
  }

  leave(id) {
    const p = this.players.get(id)
    if (!p) return null
    this.finishHauls(p)
    this.dropAll(p)
    this.leaveTreat(p)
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

  freeAnts(p) {
    return 1 + p.profile.ants - p.loads.reduce((n, l) => n + l.ants, 0) - p.hauls.reduce((n, h) => n + h.load.ants, 0) - (this.treat?.team.get(p.id) ?? 0)
  }

  topSpeed(p) {
    return MOVE.run * R.speedBonus(p.profile) * (this.knobs.moveSpeed ?? 1)
  }

  near(p, x, z, reach) {
    return Math.hypot(p.x - x, p.z - z) <= reach + REACH.serverSlack
  }

  // What the player carries is home.
  bringHome(p) {
    if (!p.loads.length || !R.onPlot(this.area, this.area.plots[p.plot], p.x, p.z, REACH.plotPad + 1)) return false
    const loads = p.loads
    p.loads = []
    this.pay(p, loads)
    return true
  }

  // --- Ant teams ---
  haulInfo(h) {
    return { load: { ...h.load }, points: h.points, length: h.length, at: h.at, speed: h.speed }
  }
  sendTeam(p, f, load) {
    const t = this.now()
    const { points, length } = routeHome(this.area, p.plot, f.x, f.z, R.moundRadius(p.profile.level))
    const speed = R.haulSpeed(p.profile, this.knobs)
    const h = { load, points, length: round(length), at: t, speed, end: t + (HAUL.gather + length / speed) * 1000 }
    p.hauls.push(h)
    this.out('*', 'haul', { id: p.id, ...this.haulInfo(h) })
  }
  // Pays the teams that have arrived.
  tickHauls(p, t) {
    if (!p.hauls.some((h) => t >= h.end)) return
    const home = p.hauls.filter((h) => t >= h.end)
    p.hauls = p.hauls.filter((h) => t < h.end)
    for (const h of home) this.pay(p, [h.load], true)
  }
  // The player goes: what is on its way counts as delivered.
  finishHauls(p) {
    this.tickHauls(p, Infinity)
  }

  // Delivered food: Cookies, XP, quests, and tells the room. team = brought by a team, not by the player.
  pay(p, loads, team = false) {
    const t = this.now()
    const m = p.profile
    let cookies = 0
    let levels = 0
    let xp = 0
    const found = []
    for (const l of loads) {
      this.foods.delete(l.id)
      this.queueRespawn(l.type)
      const r = R.deliver(m, l, t, this.knobs)
      cookies += r.cookies
      levels += r.levels
      xp += l.value
      if (r.discovered) found.push(l.type)
      R.questEvent(m, { deliver: l.type, kg: l.kg, cookies: r.cookies, golden: l.golden })
    }
    p.last = { cookies, at: t }
    const quests = R.settleQuests(m, t, this.knobs)
    this.out('*', 'deliver', { id: p.id, loads, cookies, levels, level: m.level, xp: m.xp, team })
    this.out(p.id, 'earned', { cookies, xp, levels, found, quests, double: R.worthDoubling(cookies, m.level), team, type: loads[0].type })
    this.me(p)
  }

  // After a change that may finish a quest.
  settle(p, ev) {
    if (ev) R.questEvent(p.profile, ev)
    const quests = R.settleQuests(p.profile, this.now(), this.knobs)
    if (quests.length) this.out(p.id, 'earned', { cookies: 0, xp: 0, levels: 0, found: [], quests })
  }

  // --- Food ---------------------------------------------------------------------------------
  foodInfo(f) {
    return { id: f.id, type: f.type, kg: f.kg, x: round(f.x), z: round(f.z), r: round(f.r), g: f.golden ? 1 : 0, at: f.at }
  }

  blocked(x, z, pad, plots = true) {
    const a = this.area
    if (Math.abs(x) > a.half.x - 4 - pad || Math.abs(z) > a.half.z - 4 - pad) return true
    if (plots) for (const plot of a.plots) if (R.onPlot(a, plot, x, z, 1.5 + pad)) return true
    if (Math.hypot(x - a.middle.x, z - a.middle.z) < a.middle.r + pad) return true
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

  freeSpot(type, near) {
    const a = this.area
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
      if (this.blocked(x, z, size)) continue
      let ok = true
      for (const p of this.players.values()) if (Math.hypot(p.x - x, p.z - z) < SPAWN_RULES.playerGap + size) ok = false
      if (ok) for (const f of this.foods.values()) if (!f.by && Math.hypot(f.x - x, f.z - z) < SPAWN_RULES.foodGap + size + FOODS[f.type].size * 0.6) ok = false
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

  spawn(type, near = null, quiet = false, kg = 0) {
    const spot = this.freeSpot(type, near)
    if (!spot) return null
    const f = { id: this.nextId++, type, kg: kg || R.rollKg(type, this.rng), ...spot, r: this.rng() * TAU, golden: false, by: null, at: quiet ? 0 : this.now(), extra: !!near }
    this.foods.set(f.id, f)
    if (!quiet) this.out('*', 'food', this.foodInfo(f))
    return f
  }

  queueRespawn(type) {
    this.respawns.push({ type, at: this.now() + FOODS[type].respawn * 1000 * (0.75 + this.rng() * 0.5) })
  }

  // Nobody is ever stuck: top up what this player can lift close to their plot.
  ensureLiftable(p, fresh = false) {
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
          this.remove(f)
          if (!f.extra) this.spawn(f.type)
        }
        const f = { id: this.nextId++, type: 'crumb', kg: 4.6, x: at.x, z: at.z, r: 1, golden: false, by: null, at: 0, extra: true }
        this.foods.set(f.id, f)
        this.out('*', 'food', this.foodInfo(f))
      }
    }
    for (; n < SPAWN_RULES.liftable; n++) {
      const type = types[Math.floor(this.rng() * types.length)]
      const kg = Math.min(R.rollKg(type, this.rng), Math.max(FOODS[type].kg[0], Math.floor(can)))
      if (!this.spawn(type, plot, false, kg)) break
    }
  }

  remove(f) {
    this.foods.delete(f.id)
    this.out('*', 'gone', { id: f.id })
  }

  dropLoad(p, i) {
    const l = p.loads[i]
    if (!l) return
    p.loads.splice(i, 1)
    const f = this.foods.get(l.id)
    // Beside the player, never inside a solid (or it could not be reached again).
    const size = R.foodSize(l.type, l.kg)
    let x = p.x
    let z = p.z
    for (let k = 0; k < 16; k++) {
      const a = p.yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.4
      const d = size + 2 + (k > 8 ? 3 : 0)
      const tx = p.x + Math.sin(a) * d
      const tz = p.z + Math.cos(a) * d
      if (!this.blocked(tx, tz, 0, false)) {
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
    this.out('*', 'drop', { id: p.id, food: this.foodInfo(f) })
  }
  dropAll(p) {
    while (p.loads.length) this.dropLoad(p, 0)
  }

  // --- Team Lift --------------------------------------------------------------------------------
  treatInfo() {
    const t = this.treat
    if (!t) return null
    return { kind: t.kind, kg: t.kg, value: t.value, landAt: t.landAt, endAt: t.endAt, liftAt: t.liftAt, team: [...t.team].map(([id, ants]) => ({ id, ants })) }
  }
  startTreat() {
    const t = this.now()
    let total = 0
    for (const p of this.players.values()) total += R.power(p.profile)
    const kg = R.treatKg(total)
    const landAt = t + TREAT.warn * 1000
    this.treat = {
      kind: TREAT.kinds[Math.floor(this.rng() * TREAT.kinds.length)], kg, value: R.treatValue(kg, this.players.size),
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
      if (t >= this.treatAt && this.players.size) this.startTreat()
      return
    }
    if (r.liftAt) {
      if (t < r.liftAt) return
      const team = [...r.team].map(([id, ants]) => ({ id, ants })).filter((m) => this.players.has(m.id))
      const shares = R.treatShares(r.value, team)
      const paid = {}
      this.treat = null
      for (const m of team) {
        const p = this.players.get(m.id)
        paid[m.id] = R.earnCookies(p.profile, shares[m.id], t, this.knobs)
        const levels = R.earnXp(p.profile, shares[m.id], this.knobs)
        p.profile.stats.treats++
        R.questEvent(p.profile, { treat: 1, cookies: paid[m.id] })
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
      if (!p || !this.near(p, this.area.middle.x, this.area.middle.z, TREAT.size + REACH.treat + 2)) {
        r.team.delete(id)
        this.out('*', 'treat', { ...this.treatInfo(), what: 'team' })
      }
    }
    let force = 0
    for (const [id, ants] of r.team) force += ants * R.strength(this.players.get(id).profile)
    if (force > 0 && force >= R.treatWeight(r.kg, (t - r.landAt) / 1000)) {
      r.liftAt = t + TREAT.hold * 1000
      this.out('*', 'treat', { ...this.treatInfo(), what: 'lift' })
    }
  }

  // --- Clock ------------------------------------------------------------------------------------
  tick() {
    const t = this.now()
    for (const p of this.players.values()) this.tickHauls(p, t)
    for (let i = this.respawns.length - 1; i >= 0; i--) {
      if (t < this.respawns[i].at) continue
      const { type } = this.respawns.splice(i, 1)[0]
      let have = 0
      for (const f of this.foods.values()) if (f.type === type && !f.extra) have++
      if (have < FOODS[type].count && !this.spawn(type)) this.respawns.push({ type, at: t + 3000 })
    }
    if (t >= this.checkAt) {
      this.checkAt = t + 1000
      for (const p of this.players.values()) {
        this.ensureLiftable(p)
        if (R.rollDaily(p.profile, t)) this.me(p)
        const spins = p.profile.spin.spins
        R.accrueSpins(p.profile, t)
        if (p.profile.spin.spins !== spins) this.me(p)
      }
      for (const f of this.foods.values()) {
        if (f.lost && !f.by && t > f.lost) {
          f.lost = 0
          f.extra = true
        }
      }
      if (t >= this.goldenAt) {
        this.goldenAt = t + (this.between(GOLDEN.every) * 1000) / Math.max(0.1, this.knobs.goldenFood ?? 1)
        const wild = [...this.foods.values()].filter((f) => !f.by)
        if (wild.filter((f) => f.golden).length < GOLDEN.max && wild.length) {
          const f = wild[Math.floor(this.rng() * wild.length)]
          f.golden = true
          this.out('*', 'food', { ...this.foodInfo(f), turned: 1 })
        }
      }
    }
    this.tickTreat(t)
  }

  // Compact positions of everyone who moved since the last call: [[id, x, y, z, yaw, speed, flags, sender's ms], ...].
  positions() {
    const list = []
    for (const p of this.players.values()) {
      if (!p.moved) continue
      p.moved = false
      list.push([p.id, round(p.x), round(p.y), round(p.z), round(p.yaw), round(p.s, 10), p.f, p.t])
    }
    return list
  }
}

const HANDLERS = {
  // { x, y, z, r: yaw, s: speed, f: flags (1 = in the air), t: the sender's clock in ms, only passed on }
  pose(p, m) {
    if (!fin(m.x) || !fin(m.z)) return
    const t = this.now()
    const top = this.topSpeed(p) * MOVE.checkSlack
    p.budget = Math.min(top * MOVE.checkBurst, p.budget + (top * Math.max(0, t - p.budgetAt)) / 1000)
    p.budgetAt = t
    const d = Math.hypot(m.x - p.x, m.z - p.z)
    const a = this.area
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
  },

  lift(p, m) {
    const f = this.foods.get(m.id)
    const t = this.now()
    if (!f || f.by) return this.no(p, 'lift', 'gone', { id: m.id })
    if (t - p.liftAt < 250) return this.no(p, 'lift', 'fast', { id: m.id })
    if (!this.near(p, f.x, f.z, REACH.lift + R.foodSize(f.type, f.kg))) return this.no(p, 'lift', 'far', { id: m.id })
    const ants = R.antsFor(f.kg, R.strength(p.profile))
    const plan = R.liftPlan(p.profile, { need: ants, free: this.freeAnts(p), carrying: p.loads.length > 0, busy: !!this.treat?.team.has(p.id), teams: p.hauls.length })
    if (!plan.how) return this.no(p, 'lift', plan.why, { id: m.id, need: plan.need })
    p.liftAt = t
    f.by = p.id
    f.extra = false
    const load = { id: f.id, type: f.type, kg: f.kg, golden: f.golden, value: R.foodValue(f.type, f.kg, f.golden), ants }
    if (plan.how === 'team') return this.sendTeam(p, f, load)
    p.loads.push(load)
    this.out('*', 'lift', { id: p.id, load, x: round(f.x), z: round(f.z) })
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
    const plot = this.area.plots[p.plot]
    const nest = R.fromPlot(plot, this.area.nest.x, this.area.nest.z)
    if (!this.near(p, nest.x, nest.z, REACH.nest)) return this.no(p, 'hatch', 'far')
    const r = R.hatch(p.profile)
    if (!r.ok) return this.no(p, 'hatch', r.why, { need: r.need })
    this.out('*', 'hatch', { id: p.id, ants: r.ants })
    this.settle(p)
    this.me(p)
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

  // { daily: day } or { index: food }
  claim(p, m) {
    const t = this.now()
    const r = m.index !== undefined ? R.claimIndex(p.profile, String(m.index), t, this.knobs) : R.claimDaily(p.profile, m.daily, t, this.knobs)
    if (!r.ok) return this.no(p, 'claim', r.why)
    this.out(p.id, 'gift', { from: m.index !== undefined ? 'index' : 'daily', ...r })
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
    if (!r || r.liftAt || this.now() < r.landAt) return
    const { x, z } = this.area.middle
    if (!this.near(p, x, z, TREAT.size + REACH.treat)) return this.no(p, 'treat', 'far')
    r.team.delete(p.id)
    const ants = this.freeAnts(p)
    if (ants < 1) return this.no(p, 'treat', 'busy')
    r.team.set(p.id, ants)
    this.out('*', 'treat', { ...this.treatInfo(), what: 'team' })
  },

  secret(p, m) {
    const s = this.area.secrets.find((x) => x.id === m.id)
    if (!s) return
    if (!this.near(p, s.x, s.z, REACH.secret)) return this.no(p, 'secret', 'far')
    const r = R.claimSecret(p.profile, this.area, s.id, this.now(), this.knobs)
    if (!r.ok) return this.no(p, 'secret', r.why)
    this.out(p.id, 'gift', { from: 'secret', ...r })
    this.settle(p)
    this.me(p)
  },

  // Back to the plot (the portal's respawn button, or stuck). Loads are put down, not teleported home.
  home(p) {
    const t = this.now()
    if (t - p.homeAt < 3000) return
    p.homeAt = t
    this.dropAll(p)
    this.leaveTreat(p)
    this.placeHome(p)
    this.out(p.id, 'snap', { x: p.x, y: p.y, z: p.z, yaw: p.yaw, home: 1 })
  },

  emote(p, m) {
    if (typeof m.id === 'string' && /^[A-Za-z0-9_-]{0,40}$/.test(m.id)) this.out('*', 'emote', { id: p.id, emote: m.id })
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
