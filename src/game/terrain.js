// How high the ground is at (x, z) of a zone: raised blocks and the ramps up to them. One flat function of x and
// z (nothing is ever above anything else), shared by the simulation, the ants, the food and the physics.
const SIDE = { w: [-1, 0], e: [1, 0], n: [0, -1], s: [0, 1] }

// A ramp as a box: its middle, half size, the direction up, and its two heights.
export function rampOf(area, i) {
  const t = area.terraces[i]
  if (!t.ramp) return null
  if (t.rampBox) return t.rampBox
  const [sx, sz] = SIDE[t.ramp.side]
  const { at, w, len } = t.ramp
  const x = t.x + (sx ? sx * (t.w / 2 + len / 2) : at)
  const z = t.z + (sz ? sz * (t.d / 2 + len / 2) : at)
  const low = levelAt(area, i, x + (sx * len) / 2, z + (sz * len) / 2)
  return (t.rampBox = { x, z, hx: sx ? len / 2 : w / 2, hz: sz ? len / 2 : w / 2, ux: -sx, uz: -sz, len, w, low, high: t.h })
}
// The ground made by the first `n` terraces only (a ramp starts on what is already there).
function levelAt(area, n, x, z) {
  let h = 0
  for (let i = 0; i < n; i++) {
    const t = area.terraces[i]
    if (Math.abs(x - t.x) <= t.w / 2 && Math.abs(z - t.z) <= t.d / 2) h = Math.max(h, t.h)
    const r = rampOf(area, i)
    if (r && Math.abs(x - r.x) <= r.hx && Math.abs(z - r.z) <= r.hz) {
      const u = ((x - r.x) * r.ux + (z - r.z) * r.uz) / r.len + 0.5
      h = Math.max(h, r.low + (r.high - r.low) * u)
    }
  }
  return h
}
export const groundAt = (area, x, z) => (area.terraces.length ? levelAt(area, area.terraces.length, x, z) : 0)
// Can feet walk straight from a to b? (No cliffs in between.)
export function walkable(area, ax, az, bx, bz) {
  if (!area.terraces.length) return true
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.6))
  let h = groundAt(area, ax, az)
  for (let i = 1; i <= n; i++) {
    const g = groundAt(area, ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)
    if (Math.abs(g - h) > 0.75) return false
    h = g
  }
  return true
}
