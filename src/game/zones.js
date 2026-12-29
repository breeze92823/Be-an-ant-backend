// The fourteen zones and the ways between them. Pure data: both the simulation and the client build a zone from
// one entry here, so a new zone needs no new game logic (only, if wanted, new kinds of props in world/props.js).
// Every zone has its own flat coordinates: +X east, +Z south, +Y up, metres.
//
//   half       walkable half extents
//   terraces   { x, z, w, d, h, ramp: { side: 'n' | 'e' | 's' | 'w', at, w, len } }: raised blocks; at = along that side
//   props      drawn (world/) and kept clear of food (r = the solid radius, 0 = walk through)
//   burrow     delivery point and fast travel; bench, egg, trophy, gold (guarded golden food), guard, secrets
//   hazards    { kind, x, z, r, every, warn, live, at }: one clock for everybody, always shown `warn` s before
//   pads       { x, z, r, up }: throw the player up; winds { x, z, r, dx, dz }: push the player
//   look       what the client paints it with
import { ZONE_FOODS } from './foods.js'

// The solid radius of each kind of prop at scale 1.
const R = {
  boulder: 4.4, gnome: 4.6, sprinkler: 1.8, basket: 7.5, plate: 0, bottle: 3, cup: 2.8, stump: 4.4, crystal: 2.4, rootpillar: 3, glowtree: 2.4, geode: 7,
  lily: 0, reed: 1.4, waterlily: 6.5, stone: 2.2, blossomtree: 5.4, petals: 0, beehive: 3.4, shelf: 0, toolbox: 8, bucket: 3.6, hammer: 2, paintcan: 3, spool: 2.6,
  boot: 4.6, mailbox: 2.4, doormat: 0, reddoor: 0, pumpkinlamp: 3.2, sofa: 0, lamp: 2.6, tv: 0, cushion: 3.4, books: 3.2, castle: 8, blocks: 2.8, rocket: 3.4, ball: 3, dice: 2.4,
  washer: 0, pipe: 1.4, sockpile: 3.4, soapbox: 3, laundrybasket: 4.6, chestbox: 4.6, musicbox: 6.4, moonwindow: 0, web: 0, framepic: 2.4, candle: 1.8,
  stove: 0, knifeblock: 3.6, sink: 0, panpot: 4.2, saltmill: 2, jar: 2.8, carton: 3, icecube: 2.2, fridgelamp: 2, throne: 8, clump: 2.2, flower: 1, rock: 1.8, pot: 5.5, trunk: 9,
}
const P = (kind, x, z, s = 1, yaw = 0, more = {}) => ({ kind, x, z, s, yaw, r: R[kind] * s, ...more })
const flower = (x, z, color, s = 1) => ({ kind: 'flower', x, z, s, yaw: x, color, r: 1 })
const clump = (x, z, s = 1, yaw = 0) => ({ kind: 'clump', x, z, s, yaw, r: 2.2 * s })
const planter = (x, z, w, d) => ({ kind: 'planter', x, z, w, d, s: 1, yaw: 0, r: 0 })
const H = (kind, x, z, r, every, at = 0, more = {}) => ({ kind, x, z, r, every, warn: 1.2, live: 0.9, at, ...more })
const S = (id, x, z, hint, units = 6) => ({ id, x, z, units, hint })

const Z = (id, n, name, z) => ({
  id, n, name, terraces: [], hazards: [], pads: [], winds: [], ...z,
  foods: ZONE_FOODS[id].ids, trophyFood: ZONE_FOODS[id].trophy,
  middle: { x: 0, z: 0, r: 0 }, plots: [], plotSize: 0,
  // The Burrow is a solid thing of the zone like any other.
  props: [...z.props, { kind: 'burrow', x: z.burrow.x, z: z.burrow.z, yaw: z.burrow.yaw, s: 0.72, r: 4.4 }],
})

export const JOURNEY = {
  beds: Z('beds', 2, 'Garden Beds', {
    half: { x: 56, z: 42 },
    terraces: [{ x: 47, z: -14, w: 18, d: 56, h: 5, ramp: { side: 'w', at: -6, w: 10, len: 13 } }, { x: 2, z: -37, w: 26, d: 10, h: 2.6, ramp: { side: 'w', at: 0, w: 7, len: 8 } }],
    burrow: { x: -40, z: 34, yaw: 2.6 }, egg: { x: -22, z: 27 }, bench: { x: 6, z: 36, yaw: 3.14 }, trophy: { x: 47, z: 32 }, gold: { x: 24, z: -20 },
    guard: { kind: 'spider', power: 170, x: 26, z: -30 },
    props: [planter(-20, 4, 18, 11), planter(6, 12, 18, 11), planter(-4, -16, 17, 10), planter(24, -20, 13, 10), P('gnome', -44, -30, 1.25, 0.8), P('sprinkler', -24, -14), P('boulder', 28, 26, 1.1, 0.4), P('boulder', -6, -29.5, 0.6, 2), P('boulder', 34, 4, 0.7, 1),
      clump(-50, 2, 1), clump(-34, -20, 0.9, 1), clump(20, 36, 0.8, 2), clump(52, 8, 0.8, 1), clump(-22, -36, 1.1, 0.4), flower(-34, 14, 'pink'), flower(-8, 26, 'yellow'), flower(16, 0, 'white', 0.9), flower(52, -34, 'pink', 0.8)],
    secrets: [S('gnome', -50, -37, 'Behind the gnome'), S('ledge', 9, -38, 'On the grey ledge'), S('corner', 52, -38, 'The far corner upstairs')],
    hazards: [H('sprinkler', -24, -14, 7.5, 9)],
    look: { ground: 'lawn', tint: '#b8e04a', wall: 'fence', wall2: 'dirt', soil: '#8a4a26', mood: 'day' }, music: 1,
  }),
  picnic: Z('picnic', 3, 'Picnic Lawn', {
    half: { x: 58, z: 44 },
    terraces: [{ x: 0, z: -34, w: 44, d: 20, h: 3.4, ramp: { side: 's', at: -10, w: 11, len: 10 } }, { x: 40, z: 26, w: 22, d: 18, h: 2.4, ramp: { side: 'w', at: 0, w: 8, len: 7 } }],
    burrow: { x: -42, z: -8, yaw: 1.4 }, egg: { x: -26, z: 32 }, bench: null, trophy: { x: 6, z: -34 }, gold: { x: 26, z: -10 },
    guard: { kind: 'wasp', power: 300, x: 34, z: -6 },
    props: [P('basket', -38, -34, 1.1, 0.7), P('plate', -6, 8, 1.3), P('plate', 18, 20, 1), P('plate', -26, 12, 0.9), P('bottle', 46, -34, 1.2, 0.3), P('cup', 8, -8, 1), P('cup', -12, -14, 0.9, 1), P('stump', 28, 38, 0.8, 2),
      clump(-52, 24, 1), clump(54, 6, 1.1, 2), clump(-50, 38, 0.9, 1), clump(10, 40, 0.8), flower(-44, 14, 'white'), flower(36, 10, 'yellow', 0.9), flower(-8, 36, 'pink'), flower(52, -16, 'pink')],
    secrets: [S('basket', -50, -39, 'Behind the basket'), S('stump', 34, 41, 'By the stump'), S('hill', 18, -40, 'On the blanket hill')],
    hazards: [H('plate', -6, 8, 6.5, 11, 2), H('plate', 18, 20, 5, 11, 7)],
    pads: [{ x: -26, z: 12, r: 3.2, up: 17 }],
    look: { ground: 'blanket', tint: '#ffffff', wall: 'hedge', wall2: 'hedge', mood: 'day' }, music: 2,
  }),
  roots: Z('roots', 4, 'Root Tunnels', {
    half: { x: 56, z: 40 },
    terraces: [{ x: -30, z: -28, w: 34, d: 16, h: 3.2, ramp: { side: 'e', at: 0, w: 8, len: 9 } }, { x: 38, z: 24, w: 26, d: 16, h: 2.6, ramp: { side: 'w', at: 0, w: 8, len: 8 } }],
    burrow: { x: -42, z: 2, yaw: 1.5 }, egg: null, bench: { x: -20, z: 30, yaw: 3.14 }, trophy: { x: 42, z: 24 }, gold: { x: 28, z: -22 },
    guard: { kind: 'mole', power: 800, x: 38, z: -20 },
    props: [P('geode', 8, -28, 1, 0), P('glowtree', -12, -10, 1.1), P('glowtree', 14, 8, 1.3, 1), P('glowtree', -30, 12, 0.9, 2), P('glowtree', 30, 6, 1, 3), P('glowtree', 2, 34, 0.9, 1), P('rootpillar', -4, 14, 1.2), P('rootpillar', 22, -8, 1, 2), P('rootpillar', -22, -4, 1, 4), P('rootpillar', 50, 2, 1.1, 1), P('crystal', 18, 32, 1, 0.5), P('crystal', -50, -10, 0.9, 1), P('crystal', 52, -34, 1.1, 2), P('stone', 6, 0, 0.9)],
    secrets: [S('geode', 20, -36, 'Beside the geode'), S('shelf', -44, -33, 'On the root shelf'), S('nook', 20, 37, 'Behind the crystals')],
    hazards: [H('rubble', 0, -8, 4.5, 10, 1), H('rubble', 34, -2, 4.5, 12, 6)],
    look: { ground: 'dirt', tint: '#9a6a4a', wall: 'cave', wall2: 'cave', mood: 'cave', indoor: true }, music: 3,
  }),
  pond: Z('pond', 5, 'Lily Pond', {
    half: { x: 58, z: 44 },
    terraces: [{ x: 0, z: 34, w: 60, d: 18, h: 2.4, ramp: { side: 'n', at: -16, w: 10, len: 8 } }, { x: 46, z: -34, w: 22, d: 18, h: 3, ramp: { side: 'w', at: 0, w: 8, len: 9 } }],
    burrow: { x: -42, z: -30, yaw: 0.8 }, egg: { x: -36, z: 8 }, bench: null, trophy: { x: 16, z: 34 }, gold: { x: 26, z: -4 },
    guard: { kind: 'frog', power: 1200, x: 36, z: 4 }, water: { y: 0.35, tide: 26 },
    props: [P('waterlily', 0, -8, 1.1), P('lily', -18, -12, 1.2), P('lily', -14, 10, 1), P('lily', 16, 10, 1.3), P('lily', 20, -22, 1), P('lily', -2, -30, 1.1), P('reed', -50, -8), P('reed', -54, 20, 1.2, 1), P('reed', 52, 16, 1.1, 2), P('reed', 28, 20, 1, 1), P('reed', -26, -36, 1.2, 3), P('reed', 54, -12, 1, 1), P('stone', -26, 20, 1.4), P('stone', 42, -16, 1.2, 1), P('stone', 10, 22, 1, 2), flower(-44, 38, 'white'), flower(50, 38, 'pink')],
    secrets: [S('reeds', -52, 38, 'Behind the reeds'), S('stone', 53, -39, 'On the high stone'), S('bank', 27, 40, 'The far bank')],
    hazards: [H('splash', -18, -12, 4.4, 9, 0), H('splash', 16, 10, 4.8, 9, 3), H('splash', 20, -22, 4, 9, 6)],
    pads: [{ x: -14, z: 10, r: 3.4, up: 16 }, { x: -2, z: -30, r: 3.6, up: 18 }],
    look: { ground: 'pond', tint: '#7fc8a8', wall: 'hedge', wall2: 'dirt', mood: 'pond' }, music: 4,
  }),
  blossom: Z('blossom', 6, 'Blossom Hill', {
    half: { x: 56, z: 44 },
    terraces: [{ x: 20, z: -26, w: 72, d: 36, h: 4, ramp: { side: 's', at: -16, w: 12, len: 11 } }, { x: 34, z: -32, w: 44, d: 24, h: 8, ramp: { side: 'w', at: 4, w: 9, len: 11 } }],
    burrow: { x: -42, z: 32, yaw: 2.4 }, egg: { x: 14, z: 30 }, bench: { x: -16, z: 34, yaw: 3.14 }, trophy: { x: 28, z: -26 }, gold: { x: 4, z: -16 },
    guard: { kind: 'mantis', power: 1700, x: 16, z: -14 },
    props: [P('blossomtree', -36, -22, 1.4), P('blossomtree', 46, -14, 0.8, 1), P('blossomtree', 42, 32, 0.9, 2), P('petals', 0, 14, 1.4), P('petals', -30, 10, 1), P('petals', 34, 12, 1.2), P('beehive', 48, 4, 1, 1), P('rock', -4, 24, 1.2), P('rock', -50, 4, 1.2, 2), clump(-50, -38, 1), clump(28, 40, 0.8, 1), flower(-24, 22, 'pink'), flower(24, 18, 'white'), flower(52, 22, 'yellow'), flower(-14, -8, 'pink', 0.8)],
    secrets: [S('tree', -45, -33, 'Behind the great tree'), S('top', 52, -40, 'The top of the hill'), S('hive', 53, 10, 'Behind the beehive')],
    winds: [{ x: 0, z: 10, r: 11, dx: 5, dz: 0 }, { x: -20, z: -30, r: 9, dx: 0, dz: 5 }],
    hazards: [H('gust', -28, 4, 4.5, 10, 2)],
    look: { ground: 'lawn', tint: '#ffb0d8', wall: 'hedge', wall2: 'dirt', soil: '#7a3f5a', mood: 'blossom' }, music: 5,
  }),
  shed: Z('shed', 7, 'Tool Shed', {
    half: { x: 54, z: 42 },
    terraces: [{ x: 0, z: -35, w: 108, d: 14, h: 5, ramp: { side: 's', at: -30, w: 9, len: 13 } }, { x: 40, z: 24, w: 28, d: 14, h: 3.2, ramp: { side: 'w', at: 0, w: 8, len: 9 } }],
    burrow: { x: -42, z: 30, yaw: 2.2 }, egg: null, bench: null, trophy: { x: 36, z: -35 }, gold: { x: 20, z: 4 },
    guard: { kind: 'scorpion', power: 2750, x: 32, z: 2 },
    props: [P('toolbox', -4, 8, 1.1, 0.4), P('bucket', -44, -4, 1.1), P('hammer', -20, 34, 1.2, 1), P('paintcan', 12, -20, 1), P('paintcan', 18, -16, 0.9, 1), P('spool', -24, -14, 1.2), P('spool', -18, -22, 0.9, 1), P('bucket', 14, 34, 0.9, 2), P('bottle', 50, -18, 0.8), P('jar', -44, -35, 1), P('jar', 0, -36, 0.9), P('stone', -30, 10, 0.7)],
    secrets: [S('shelf', 50, -38, 'The end of the shelf'), S('tools', -14, 0, 'Behind the toolbox'), S('crate', 50, 28, 'On the crate')],
    hazards: [H('drip', 12, -10, 4, 7, 0), H('drip', -26, 22, 4, 8, 3)],
    pads: [{ x: 46, z: -22, r: 3, up: 20 }],
    look: { ground: 'planks', tint: '#c89a68', wall: 'boards', wall2: 'boards', mood: 'shed', indoor: true }, music: 6,
  }),
  porch: Z('porch', 8, 'Front Porch', {
    half: { x: 58, z: 38 },
    terraces: [{ x: 22, z: -28, w: 72, d: 20, h: 3, ramp: { side: 's', at: -20, w: 12, len: 9 } }, { x: 34, z: -31, w: 48, d: 14, h: 6, ramp: { side: 'w', at: 0, w: 9, len: 9 } }],
    burrow: { x: -44, z: 24, yaw: 2 }, egg: { x: -30, z: -24 }, bench: { x: -8, z: 30, yaw: 3.14 }, trophy: { x: 46, z: 24 }, gold: { x: 20, z: 6 },
    guard: { kind: 'cat', power: 1800, x: 34, z: 8 },
    props: [P('reddoor', 34, -37, 1), P('doormat', 34, -30, 1), P('boot', -14, 6, 1.1, 0.6), P('boot', -6, 11, 1, 0.9), P('mailbox', -50, -4, 1.1), P('pumpkinlamp', 14, -32, 1), P('pumpkinlamp', 54, -20, 0.8, 1), P('pot', -48, -30, 0.7), P('pot', 22, 32, 0.6), clump(-54, 34, 0.8), flower(-52, 10, 'yellow', 0.8), P('stone', 52, 4, 0.9)],
    secrets: [S('boots', -20, 13, 'Between the boots'), S('post', -53, -12, 'Behind the mailbox'), S('sill', 54, -34, 'Beside the red door')],
    hazards: [H('shoe', -24, 24, 6, 12, 0, { warn: 1.8 }), H('shoe', 0, 22, 6, 12, 4, { warn: 1.8 }), H('shoe', 22, 20, 6, 12, 8, { warn: 1.8 })],
    look: { ground: 'planks', tint: '#dcc3a0', wall: 'fence', wall2: 'house', mood: 'sunset' }, music: 7,
  }),
  living: Z('living', 9, 'Living Room', {
    half: { x: 60, z: 46 },
    terraces: [{ x: 6, z: -36, w: 64, d: 20, h: 6, ramp: { side: 's', at: -20, w: 10, len: 15 } }, { x: 46, z: 30, w: 22, d: 20, h: 3, ramp: { side: 'n', at: 0, w: 8, len: 9 } }],
    burrow: { x: -46, z: 16, yaw: 1.6 }, egg: null, bench: { x: -24, z: 36, yaw: 3.14 }, trophy: { x: 24, z: -36 }, gold: { x: 14, z: 6 },
    guard: { kind: 'vacuum', power: 3500, x: 26, z: 8 },
    props: [P('sofa', 6, -43, 1), P('cushion', -14, -36, 1), P('lamp', -46, -34, 1.2), P('tv', -58, 34, 1), P('books', -18, 10, 1.1), P('books', 4, 34, 0.9, 1), P('cushion', 40, -6, 1.1, 1), P('cup', -34, -14, 1), P('dice', 0, -14, 1), P('ball', 24, 32, 0.9), P('plate', -4, 16, 1.1), P('books', 52, -30, 1, 2)],
    secrets: [S('lamp', -54, -40, 'Behind the lamp'), S('cushions', 34, -42, 'Down the side of the sofa'), S('table', 54, 36, 'On the side table')],
    hazards: [H('vac', 20, 24, 5, 13, 2), H('vac', -22, -4, 5, 13, 8)],
    pads: [{ x: 40, z: -18, r: 3.4, up: 21 }],
    look: { ground: 'carpet', tint: '#c84a5f', wall: 'paper', wall2: 'paper', color: '#f2d9a8', mood: 'indoor', indoor: true }, music: 8,
  }),
  play: Z('play', 10, 'Playroom', {
    half: { x: 56, z: 44 },
    terraces: [{ x: 34, z: -30, w: 34, d: 22, h: 4, ramp: { side: 'w', at: 0, w: 9, len: 11 } }, { x: -32, z: 34, w: 30, d: 14, h: 3, ramp: { side: 'e', at: 0, w: 8, len: 8 } }],
    burrow: { x: -42, z: 4, yaw: 1.5 }, egg: { x: -26, z: -30 }, bench: null, trophy: { x: 38, z: -30 }, gold: { x: 26, z: 10 },
    guard: { kind: 'robot', power: 4400, x: 36, z: 16 },
    props: [P('castle', 0, -6, 1.1, 0.3), P('rocket', 46, 36, 1.2), P('blocks', -20, 16, 1.1), P('blocks', 18, -34, 1, 1), P('blocks', 10, 32, 0.9, 2), P('ball', -46, -26, 1.3), P('ball', 24, 34, 0.9, 1), P('dice', -8, 28, 1.1, 1), P('dice', 50, -8, 1, 2), P('books', -50, 22, 0.8)],
    secrets: [S('castle', 8, -20, 'Behind the castle'), S('rocket', 52, 41, 'Under the rocket'), S('shelf', -44, 38, 'On the toy shelf')],
    hazards: [H('train', -10, 14, 4.5, 14, 0, { warn: 1.5 }), H('train', 14, 14, 4.5, 14, 3, { warn: 1.5 }), H('train', 22, -12, 4.5, 14, 6, { warn: 1.5 }), H('train', -20, -14, 4.5, 14, 10, { warn: 1.5 })],
    pads: [{ x: 13, z: -18, r: 3, up: 20 }, { x: -34, z: 18, r: 3, up: 17 }],
    look: { ground: 'mat', tint: '#ffffff', wall: 'paper', wall2: 'paper', color: '#a8dcff', mood: 'indoor', indoor: true }, music: 9, track: { x: 0, z: 0, rx: 24, rz: 17 },
  }),
  laundry: Z('laundry', 11, 'Laundry Basement', {
    half: { x: 56, z: 42 },
    terraces: [{ x: -26, z: -32, w: 42, d: 18, h: 4.4, ramp: { side: 'e', at: 0, w: 9, len: 12 } }, { x: 40, z: 28, w: 26, d: 16, h: 3, ramp: { side: 'w', at: 0, w: 8, len: 8 } }],
    burrow: { x: -42, z: 6, yaw: 1.6 }, egg: null, bench: { x: -18, z: 34, yaw: 3.14 }, trophy: { x: -32, z: -32 }, gold: { x: 20, z: -14 },
    guard: { kind: 'centipede', power: 5400, x: 32, z: -16 },
    props: [P('washer', 26, -41, 1), P('washer', 46, -41, 1), P('laundrybasket', -2, 4, 1.1), P('sockpile', -24, 14, 1.1), P('sockpile', 14, 32, 1, 1), P('soapbox', 48, -22, 1.1), P('soapbox', -48, 32, 1, 1), P('pipe', 6, -22, 1), P('pipe', 28, 8, 1), P('pipe', -14, -14, 1), P('bucket', 50, 8, 1), P('sockpile', 4, 20, 0.7, 2)],
    secrets: [S('machine', 52, -34, 'Beside the machine'), S('pipes', -44, -37, 'Behind the pipes'), S('socks', 50, 33, 'Under the socks')],
    hazards: [H('steam', 6, -16, 4.2, 8, 0), H('steam', 28, 14, 4.2, 8, 3), H('steam', -14, -8, 4.2, 8, 5)],
    pads: [{ x: 18, z: 20, r: 3.2, up: 22 }, { x: -30, z: -14, r: 3.2, up: 20 }],
    look: { ground: 'tiles', tint: '#8fb8c8', wall: 'brick', wall2: 'brick', mood: 'basement', indoor: true }, music: 10,
  }),
  attic: Z('attic', 12, 'Attic', {
    half: { x: 54, z: 42 },
    terraces: [{ x: 32, z: -30, w: 40, d: 20, h: 4.6, ramp: { side: 'w', at: 0, w: 9, len: 12 } }, { x: -34, z: 32, w: 30, d: 16, h: 3, ramp: { side: 'e', at: 0, w: 8, len: 8 } }],
    burrow: { x: -40, z: 2, yaw: 1.5 }, egg: { x: -28, z: -28 }, bench: null, trophy: { x: 36, z: -30 }, gold: { x: 18, z: 14 },
    guard: { kind: 'moth', power: 6700, x: 28, z: 18 },
    props: [P('moonwindow', 0, -41, 1), P('musicbox', 0, 0, 1), P('chestbox', 46, 32, 1), P('chestbox', -10, 28, 0.9, 1), P('framepic', -46, -20, 1.2, 1), P('framepic', 22, 36, 1, 2), P('candle', -18, 10, 1), P('candle', 14, -18, 1.1), P('candle', 46, 4, 1), P('web', 50, -8, 1.2), P('web', -50, 24, 1), P('books', 6, 34, 0.9), P('spool', -14, -14, 1)],
    secrets: [S('window', -14, -38, 'Under the moon window'), S('chest', 51, 38, 'Behind the old chest'), S('beam', -45, 36, 'On the dusty beam')],
    hazards: [H('dust', 8, -30, 4.2, 10, 0), H('dust', -26, 16, 4.2, 10, 5)],
    look: { ground: 'planks', tint: '#8a7aa0', wall: 'boards', wall2: 'boards', mood: 'moon', indoor: true }, music: 11,
  }),
  kitchen: Z('kitchen', 13, 'Kitchen', {
    half: { x: 62, z: 46 },
    terraces: [{ x: 10, z: -36, w: 90, d: 20, h: 7, ramp: { side: 's', at: -26, w: 10, len: 17 } }, { x: 44, z: 32, w: 28, d: 18, h: 3.4, ramp: { side: 'w', at: 0, w: 8, len: 9 } }],
    burrow: { x: -48, z: 14, yaw: 1.6 }, egg: { x: -30, z: -10 }, bench: { x: -22, z: 38, yaw: 3.14 }, trophy: { x: 48, z: 32 }, gold: { x: 18, z: 2 },
    guard: { kind: 'mouse', power: 8400, x: 32, z: 4 },
    props: [P('stove', 10, -45, 1), P('sink', 44, -45, 1), P('knifeblock', -26, -38, 1), P('panpot', 0, 14, 1.2), P('panpot', -8, -34, 0.8, 1), P('saltmill', -14, 24, 1.3), P('saltmill', 20, 30, 1.1), P('jar', 54, -4, 1.2), P('jar', 48, -10, 1, 1), P('cup', 6, 36, 1.1), P('bucket', -54, -32, 1.1), P('carton', -52, 36, 1)],
    secrets: [S('sink', 52, -41, 'By the sink'), S('bin', -56, -40, 'Behind the bin'), S('stool', 53, 38, 'On the stool')],
    hazards: [H('stove', 4, -36, 4.6, 8, 0), H('stove', 18, -36, 4.6, 8, 4), H('drip', 34, -20, 4, 9, 2)],
    pads: [{ x: 54, z: -20, r: 3.2, up: 24 }],
    look: { ground: 'tiles', tint: '#f0e6d8', wall: 'tile', wall2: 'tile', mood: 'kitchen', indoor: true }, music: 12,
  }),
  fridge: Z('fridge', 14, 'Pantry & Fridge', {
    half: { x: 58, z: 42 },
    terraces: [{ x: 26, z: -29, w: 60, d: 24, h: 4, ramp: { side: 'w', at: 0, w: 10, len: 11 } }, { x: 36, z: -32, w: 40, d: 18, h: 7.6, ramp: { side: 'w', at: 0, w: 9, len: 10 } }],
    burrow: { x: -44, z: 20, yaw: 1.8 }, egg: null, bench: null, trophy: { x: 38, z: -32 }, gold: { x: 18, z: 14 },
    guard: { kind: 'beetle', power: 9300, x: 32, z: 16 }, cold: { every: 9, grace: 40 }, lamps: [{ x: -30, z: 30, r: 9 }, { x: -20, z: -22, r: 9 }, { x: 20, z: 34, r: 9 }, { x: 48, z: 2, r: 9 }],
    props: [P('throne', 48, -37, 0.7), P('fridgelamp', -30, 30, 1), P('fridgelamp', -20, -22, 1), P('fridgelamp', 20, 34, 1), P('fridgelamp', 48, 2, 1), P('jar', -50, -14, 1.3), P('jar', -44, -20, 1, 1), P('carton', -8, 8, 1.3), P('carton', -2, 14, 1.1, 1), P('icecube', 4, -8, 1.2), P('icecube', -26, 0, 1, 1), P('icecube', 50, 30, 1.2, 2), P('bottle', -4, 36, 1), P('bottle', -50, 34, 0.9, 1), P('icecube', 14, -4, 0.8, 2)],
    secrets: [S('jars', -53, -30, 'Behind the jars'), S('top', 20, -38, 'Below the throne'), S('ice', 54, 37, 'Inside the ice corner')],
    hazards: [H('icicle', 0, 24, 4.4, 9, 0), H('icicle', 34, -4, 4.4, 9, 4)],
    look: { ground: 'frost', tint: '#d8f0ff', wall: 'ice', wall2: 'ice', mood: 'ice', indoor: true }, music: 13,
  }),
}

// --- The ways between zones ----------------------------------------------------------------------------------
// a, b = the two ends. need: ants (needed, not used up), key (a beaten guard), gears / fuses (how many).
// from = the end it is opened at when that is not `a` (shortcuts open from the far side).
export const LINKS = [
  { id: 'fence', kind: 'dig', a: ['garden', 40, 61], b: ['beds', -52, 18], need: { ants: 8 } },
  { id: 'ramp', kind: 'push', a: ['beds', 51, -20], b: ['picnic', -54, 4], need: { ants: 16 } },
  { id: 'spiderdoor', kind: 'key', a: ['beds', 26, -38], b: ['roots', -52, 12], need: { ants: 24, key: 'spider' } },
  { id: 'lane', kind: 'key', a: ['picnic', 54, -8], b: ['pond', -54, -20], need: { ants: 32, key: 'wasp' } },
  { id: 'hill', kind: 'climb', a: ['picnic', -20, 40], b: ['blossom', -52, 24], need: { ants: 52 } },
  { id: 'molegate', kind: 'gnaw', a: ['roots', 52, -14], b: ['shed', -50, 18], need: { ants: 56, key: 'mole' } },
  { id: 'porchgate', kind: 'gear', a: ['shed', 50, 8], b: ['porch', -54, 18], need: { ants: 60, gears: 1 } },
  { id: 'reddoor', kind: 'bell', a: ['porch', 34, -34], b: ['living', -56, 6], need: { ants: 64, gears: 3 } },
  { id: 'toys', kind: 'key', a: ['living', 56, 4], b: ['play', -52, 12], need: { ants: 70, key: 'vacuum' } },
  { id: 'stairsdown', kind: 'key', a: ['living', 34, 42], b: ['laundry', -52, 16], need: { ants: 76, key: 'robot' } },
  { id: 'ladder', kind: 'climb', a: ['living', -34, -42], b: ['attic', -50, 10], need: { ants: 82, key: 'centipede' } },
  { id: 'kitchendoor', kind: 'gear', a: ['living', 56, -14], b: ['kitchen', -58, 2], need: { ants: 90, fuses: 3 } },
  { id: 'fridgedoor', kind: 'key', a: ['kitchen', 58, 12], b: ['fridge', -54, 6], need: { ants: 100, key: 'mouse' } },
  { id: 'cut1', kind: 'dig', a: ['garden', 82, -53], b: ['roots', -52, -30], need: { ants: 24 }, from: 'b', shortcut: true },
  { id: 'cut2', kind: 'gnaw', a: ['roots', 10, 36], b: ['pond', 54, 28], need: { ants: 32 }, from: 'b', shortcut: true },
  { id: 'cut3', kind: 'climb', a: ['roots', 52, 12], b: ['laundry', 52, -4], need: { ants: 76 }, from: 'b', shortcut: true },
  { id: 'cut4', kind: 'climb', a: ['blossom', 2, 40], b: ['attic', 50, 18], need: { ants: 82 }, from: 'b', shortcut: true },
].map((l) => ({ ...l, a: { zone: l.a[0], x: l.a[1], z: l.a[2] }, b: { zone: l.b[0], x: l.b[1], z: l.b[2] } }))
export const LINK = Object.fromEntries(LINKS.map((l) => [l.id, l]))
export const GEARS = ['frog', 'mantis', 'scorpion'] // guards that carry a Brass Gear
export const FUSES = ['robot', 'centipede', 'moth'] // ... and a Fuse
export const HARVEST = { hours: 4, value: 2 }
