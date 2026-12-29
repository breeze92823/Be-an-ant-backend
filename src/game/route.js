// The way a team of ants walks home (to its nest, or to a zone's Burrow): round the plants, logs, rocks and other nests. Pure and without dice, so
// the client can draw the same way the server chose. One distance field per place food is brought to, made when first needed.
import { fromPlot } from './rules.js'
import { groundAt, walkable } from './terrain.js'

const CELL = 1.5
const PAD = 1.4 // m kept from solids
const SOLID = 40 // cost of a blocked cell: never impossible, so food dropped in a corner still gets home
const CLIFF = 200 // ... and of stepping off or up a terrace's edge
const fields = new Map()
export const BURROW = -1 // instead of a plot: the zone's Burrow
// The middle of a Burrow's mouth: where food is handed over.
export const burrowMouth = (area) => ({ x: area.burrow.x + Math.sin(area.burrow.yaw) * 5.6, z: area.burrow.z + Math.cos(area.burrow.yaw) * 5.6 })

function solids(area, plot) {
  const list = []
  for (const o of area.props) {
    if (o.kind === 'log') {
      const c = Math.cos(o.yaw)
      const s = -Math.sin(o.yaw)
      const n = Math.ceil(o.len / 1.5)
      for (let i = 0; i <= n; i++) {
        const d = o.len * (i / n - 0.5)
        list.push({ x: o.x + c * d, z: o.z + s * d, r: 1.6 })
      }
    } else if (o.r) list.push(o)
  }
  area.plots.forEach((p, i) => {
    if (i !== plot) list.push({ ...fromPlot(p, area.mound.x, area.mound.z), r: 8.5 })
    list.push({ ...fromPlot(p, area.nest.x, area.nest.z), r: 2.7 })
  })
  return list
}

function makeField(area, plot) {
  const w = Math.ceil((area.half.x * 2) / CELL)
  const h = Math.ceil((area.half.z * 2) / CELL)
  const px = (i) => (i + 0.5) * CELL - area.half.x
  const pz = (j) => (j + 0.5) * CELL - area.half.z
  const cost = new Float32Array(w * h).fill(1)
  for (const o of solids(area, plot)) {
    const r = o.r + PAD
    for (let j = 0; j < h; j++) {
      if (Math.abs(pz(j) - o.z) > r) continue
      for (let i = 0; i < w; i++) if (Math.hypot(px(i) - o.x, pz(j) - o.z) < r) cost[j * w + i] = SOLID
    }
  }
  const goal = plot === BURROW ? burrowMouth(area) : fromPlot(area.plots[plot], area.mound.x, area.mound.z)
  const steps = area.terraces.length > 0
  const high = new Float32Array(w * h)
  if (steps) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const c = j * w + i
      high[c] = groundAt(area, px(i), pz(j))
      // Not along an edge: a wide load would hang over it.
      for (let k = 0; k < 8 && cost[c] === 1; k++) if (!walkable(area, px(i), pz(j), px(i) + Math.cos(k * 0.785) * 1.3, pz(j) + Math.sin(k * 0.785) * 1.3)) cost[c] = 5
    }
  }
  const cell = (x, z) => {
    const i = Math.max(0, Math.min(w - 1, Math.floor((x + area.half.x) / CELL)))
    const j = Math.max(0, Math.min(h - 1, Math.floor((z + area.half.z) / CELL)))
    return j * w + i
  }
  // Dijkstra from the nest outwards, with a small binary heap of [distance, cell].
  const dist = new Float64Array(w * h).fill(Infinity)
  const next = new Int32Array(w * h).fill(-1)
  const heap = []
  const push = (d, c) => {
    let i = heap.push([d, c]) - 1
    while (i > 0) {
      const up = (i - 1) >> 1
      if (heap[up][0] <= heap[i][0]) break
      ;[heap[up], heap[i]] = [heap[i], heap[up]]
      i = up
    }
  }
  const pop = () => {
    const top = heap[0]
    const last = heap.pop()
    if (heap.length) {
      heap[0] = last
      for (let i = 0; ;) {
        let k = i
        for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[k][0]) k = c
        if (k === i) break
        ;[heap[k], heap[i]] = [heap[i], heap[k]]
        i = k
      }
    }
    return top
  }
  const start = cell(goal.x, goal.z)
  dist[start] = 0
  push(0, start)
  while (heap.length) {
    const [d, c] = pop()
    if (d > dist[c]) continue
    const ci = c % w
    const cj = (c - ci) / w
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const i = ci + di
      const j = cj + dj
      if ((!di && !dj) || i < 0 || j < 0 || i >= w || j >= h) continue
      const n = j * w + i
      const cliff = steps && Math.abs(high[n] - high[c]) > 0.6 && !walkable(area, px(i), pz(j), px(ci), pz(cj)) ? CLIFF : 0
      const nd = d + Math.hypot(di, dj) * cost[n] + cliff
      if (nd >= dist[n] - 1e-4) continue
      dist[n] = nd
      next[n] = c
      push(nd, n)
    }
  }
  return { w, px, pz, cost, next, cell, goal }
}

// From (x, z) to the edge of the plot's mound: { points: [x0, z0, x1, z1, ...], length }. `stop` = m from its centre.
// plot = its index, or BURROW.
export function routeHome(area, plot, x, z, stop) {
  const key = `${area.id}:${plot}`
  let f = fields.get(key)
  if (!f) fields.set(key, (f = makeField(area, plot)))
  const cells = [[x, z]]
  for (let c = f.next[f.cell(x, z)]; c >= 0; c = f.next[c]) cells.push([f.px(c % f.w), f.pz(Math.floor(c / f.w))])
  cells.push([f.goal.x, f.goal.z])
  const clear = (a, b) => {
    if (!walkable(area, a[0], a[1], b[0], b[1])) return false
    const d = Math.hypot(b[0] - a[0], b[1] - a[1])
    const n = Math.ceil(d / 0.7)
    for (let i = 0; i <= n; i++) if (f.cost[f.cell(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)] > 1) return false
    return true
  }
  // Straight lines wherever nothing is in between.
  const way = [cells[0]]
  for (let i = 0; i < cells.length - 1;) {
    let k = i + 1
    for (let j = i + 2; j < cells.length; j++) if (clear(cells[i], cells[j])) k = j
    way.push(cells[k])
    i = k
  }
  // Ends at the foot of the mound.
  const points = [way[0][0], way[0][1]]
  let length = 0
  for (let i = 1; i < way.length; i++) {
    let [bx, bz] = way[i]
    const [ax, az] = way[i - 1]
    const far = Math.hypot(ax - f.goal.x, az - f.goal.z)
    if (far <= stop) break
    let last = false
    const d = Math.hypot(bx - ax, bz - az)
    if (Math.hypot(bx - f.goal.x, bz - f.goal.z) < stop && d > 0) {
      let lo = 0
      let hi = 1
      for (let n = 0; n < 20; n++) {
        const u = (lo + hi) / 2
        if (Math.hypot(ax + (bx - ax) * u - f.goal.x, az + (bz - az) * u - f.goal.z) > stop) lo = u
        else hi = u
      }
      bx = ax + (bx - ax) * hi
      bz = az + (bz - az) * hi
      last = true
    }
    length += Math.hypot(bx - ax, bz - az)
    points.push(Math.round(bx * 100) / 100, Math.round(bz * 100) / 100)
    if (last) break
  }
  return { points, length }
}

// Where a team is `d` metres along its way: writes x, z and the direction tx, tz into `out`.
export function alongRoute(points, d, out) {
  for (let i = 2; i < points.length; i += 2) {
    const dx = points[i] - points[i - 2]
    const dz = points[i + 1] - points[i - 1]
    const l = Math.hypot(dx, dz)
    if (l > 0) {
      out.tx = dx / l
      out.tz = dz / l
    }
    if (d <= l || i === points.length - 2) {
      const u = l > 0 ? Math.min(1, Math.max(0, d) / l) : 1
      out.x = points[i - 2] + dx * u
      out.z = points[i - 1] + dz * u
      return out
    }
    d -= l
  }
  out.x = points[0]
  out.z = points[1]
  return out
}
