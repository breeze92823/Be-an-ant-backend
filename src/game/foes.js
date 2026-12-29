// Attackers. Pure data; sim.js moves every one of them with the same few steps.
// Attacks: shape 'circle' (r, at: 'target' | 'self') or 'line' (len, w, from the attacker towards its target).
//   warn = s it is shown on the ground before it hits (never under 0.7), leap = it lands there, grab = the load drops,
//   slow = s of slow feet, rest = s until the next one.
export const FIGHT = {
  reach: 5.5, // m from the attacker's edge
  guardSeconds: 12, // health = power x this
  wander: 0.32, // a wanderer's power against its zone's guard
  hearts: 5,
  healAfter: 5, // s without a hit
  healEvery: 0.7,
  safe: 1.3, // s nothing can hit again after a hit
  down: 2, // s knocked out
  wakeSafe: 4,
  lag: 0.16, // s a hit waits for late positions, in the player's favour
  share: 0.05, // part of the damage that earns the prize
  guardBack: 600,
  wanderBack: 45,
  notice: 0.8, // s between seeing somebody and the chase
}
const A = {
  jump: { id: 'jump', shape: 'circle', at: 'target', r: 4.2, warn: 1, leap: true, rest: 1.8 },
  web: { id: 'web', shape: 'line', len: 17, w: 2.6, warn: 0.9, slow: 2, rest: 1.6 },
  slam: { id: 'slam', shape: 'circle', at: 'self', r: 7, warn: 1, rest: 1.8 },
  dive: { id: 'dive', shape: 'circle', at: 'target', r: 3.8, warn: 0.85, leap: true, rest: 1.4 },
  sting: { id: 'sting', shape: 'line', len: 14, w: 3, warn: 0.85, rest: 1.5 },
  charge: { id: 'charge', shape: 'line', len: 20, w: 4, warn: 1.05, dash: true, rest: 2 },
  tongue: { id: 'tongue', shape: 'line', len: 19, w: 2.4, warn: 0.9, grab: true, rest: 1.7 },
  paw: { id: 'paw', shape: 'circle', at: 'target', r: 5.2, warn: 1.1, rest: 1.6 },
  swipe: { id: 'swipe', shape: 'line', len: 13, w: 7, warn: 1.1, rest: 1.9 },
  pull: { id: 'pull', shape: 'circle', at: 'self', r: 9, warn: 1.5, grab: true, rest: 2.2 },
  toss: { id: 'toss', shape: 'circle', at: 'target', r: 3.4, warn: 0.95, rest: 1 },
}
const F = (name, size, speed, attacks, more = {}) => ({ name, size, speed, notice: 15, chase: 24, attacks: attacks.map((k) => A[k]), ...more })
export const FOES = {
  spider: F('Spider', 2.6, 7, ['jump', 'web']),
  wasp: F('Wasp Queen', 2.4, 8, ['dive', 'sting'], { fly: 2.2 }),
  mole: F('Mole', 3.4, 6, ['slam', 'charge']),
  frog: F('Frog', 3.6, 6.5, ['jump', 'tongue', 'slam']),
  mantis: F('Mantis', 3.2, 7.5, ['swipe', 'dive']),
  scorpion: F('Scorpion', 3.3, 7, ['sting', 'swipe', 'slam']),
  cat: F("The Cat's Paw", 4, 0, ['paw', 'swipe'], { notice: 22, chase: 26 }),
  vacuum: F('Robot Vacuum', 4.4, 7.5, ['charge', 'pull']),
  robot: F('Wind-up Robot', 3.8, 6.5, ['slam', 'toss', 'charge']),
  centipede: F('Centipede', 3.4, 8.5, ['charge', 'web', 'swipe']),
  moth: F('Moth King', 3.8, 8, ['dive', 'slam', 'toss'], { fly: 2.8 }),
  mouse: F('Mouse Chef', 3.9, 8, ['swipe', 'toss', 'charge']),
  beetle: F('Frost Beetle', 4.2, 7, ['charge', 'slam', 'web']),
}
