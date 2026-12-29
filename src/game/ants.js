// Special ants: 8 eggs with 5 kinds each. Pure data.
//   takes = plain ants it replaces, lift = takes x egg level x rarity value (in plain ants).
export const TIERS = {
  common: { name: 'Common', color: '#7be04a', odds: 55, takes: 2, value: 1.05, pay: 1 },
  rare: { name: 'Rare', color: '#4aa8ff', odds: 28, takes: 3, value: 1.15, pay: 2 },
  epic: { name: 'Epic', color: '#c77dff', odds: 13, takes: 5, value: 1.25, pay: 5 },
  legendary: { name: 'Legendary', color: '#ffc93c', odds: 3.6, takes: 8, value: 1.45, pay: 15 },
  mythic: { name: 'Mythic', color: '#ff4b8c', odds: 0.4, takes: 10, value: 1.7, pay: 60 },
}
export const TIER_IDS = Object.keys(TIERS)
export const PITY = { epic: 12, legendary: 60 } // sure to be at least this good within so many hatches of an egg
export const STAR = { need: 3, bonus: 0.08, max: 3 }
export const ANT_ROOM = 150 // special ants one player can keep
export const TALENTS = {
  haste: { name: 'Quick Feet', text: '+4% speed', step: 0.04, max: 0.2 },
  lucky: { name: 'Golden Nose', text: '+8% chance that food turns golden', step: 0.08, max: 0.4 },
  fierce: { name: 'Strong Bite', text: '+6% attack', step: 0.06, max: 0.3 },
}

// parts: [abdomen 0-3, antennae 0-2, back 0-3, head 0-3]; colours: body, second, accent; glow 0/1.
const E = (id, zone, name, price, level, look, kinds) => ({ id, zone, name, price, level, look, kinds })
export const EGG_LIST = [
  E('garden', 'beds', 'Garden Egg', 100, 1, ['#ffe21a', '#ffffff', '#ff9a2e'], [
    ['clover', 'Clover Ant', '#3fae45', '#8be05a', '#d8ffb0', [0, 0, 0, 1]],
    ['ladybug', 'Ladybug Ant', '#2a2230', '#e8303a', '#ffffff', [1, 1, 1, 0]],
    ['honeypot', 'Honeypot Ant', '#a8551c', '#ffa928', '#ffd873', [2, 0, 0, 0], 'lucky'],
    ['sunflower', 'Sunflower Ant', '#8a5a1e', '#ffd21f', '#fff3a0', [0, 2, 3, 2], 'haste'],
    ['rainbow', 'Rainbow Ant', '#ff5a8c', '#4ad0ff', '#ffe04a', [3, 2, 2, 3], 'fierce', 1],
  ]),
  E('picnic', 'picnic', 'Picnic Egg', 1500, 1.35, ['#ff5a5f', '#ffffff', '#ffd23f'], [
    ['crumbling', 'Crumb Ant', '#c98a3f', '#f0c070', '#fff0c9', [0, 0, 0, 0]],
    ['jam', 'Jam Ant', '#8c1f4a', '#ff3d6e', '#ffc4d6', [2, 1, 0, 0]],
    ['soda', 'Soda Ant', '#2f6fd0', '#7fe3ff', '#ffffff', [2, 0, 3, 1], 'haste'],
    ['waspy', 'Wasp Ant', '#2a2230', '#ffc81f', '#fff6c0', [1, 1, 2, 0], 'fierce'],
    ['firework', 'Firework Ant', '#5a2bd8', '#ff4fc0', '#ffe04a', [3, 2, 3, 3], 'lucky', 1],
  ]),
  E('pond', 'pond', 'Pond Egg', 12000, 1.8, ['#4fd0d8', '#dffcff', '#ff9ad5'], [
    ['tadpole', 'Tadpole Ant', '#2f6f5a', '#5fc48a', '#c8ffd8', [3, 0, 0, 0]],
    ['lily', 'Lily Ant', '#2f9b5a', '#ff9ad5', '#ffffff', [0, 1, 0, 2]],
    ['dragonfly', 'Dragonfly Ant', '#1f8fae', '#6ff0ff', '#d8ffff', [3, 0, 2, 0], 'haste'],
    ['frogling', 'Frog King Ant', '#3fae45', '#b8f04a', '#ffd23f', [2, 1, 1, 3], 'fierce'],
    ['moonwater', 'Moonwater Ant', '#26307f', '#7fa8ff', '#e8f0ff', [2, 2, 2, 1], 'lucky', 1],
  ]),
  E('blossom', 'blossom', 'Blossom Egg', 45000, 2.4, ['#ffb7da', '#ffffff', '#ff5fa8'], [
    ['petalant', 'Petal Ant', '#e0709f', '#ffc4de', '#ffffff', [0, 0, 0, 2]],
    ['cherryant', 'Cherry Ant', '#a31530', '#ff4a5f', '#7be04a', [2, 1, 0, 0]],
    ['bumble', 'Bumblebee Ant', '#3a2a1a', '#ffc21a', '#ffffff', [1, 0, 2, 0], 'lucky'],
    ['peacock', 'Peacock Ant', '#1f6fae', '#2fd8a8', '#ffd23f', [0, 2, 3, 3], 'haste'],
    ['phoenix', 'Phoenix Ant', '#d8301f', '#ff9a1f', '#fff08a', [3, 2, 2, 3], 'fierce', 1],
  ]),
  E('porch', 'porch', 'Porch Egg', 200000, 3.2, ['#8a5a34', '#e8c48a', '#e2262e'], [
    ['boot', 'Boot Ant', '#6b3d20', '#a8693a', '#ffd23f', [1, 0, 0, 1]],
    ['button', 'Button Ant', '#3d7bff', '#ffffff', '#ff5a6e', [0, 1, 1, 0]],
    ['brass', 'Brass Ant', '#9a6a1f', '#ffcf5a', '#fff2b8', [1, 1, 1, 1], 'fierce'],
    ['lantern', 'Lantern Ant', '#3a3f4a', '#ffb52e', '#fff3a0', [2, 2, 0, 1], 'lucky', 1],
    ['thunder', 'Thunder Ant', '#3a2b8f', '#ffe83f', '#9be8ff', [3, 2, 3, 3], 'haste', 1],
  ]),
  E('play', 'play', 'Toy Egg', 700000, 4.3, ['#3d9bff', '#ffe04a', '#ff5a6e'], [
    ['block', 'Block Ant', '#e8303a', '#ffd23f', '#3d9bff', [1, 0, 0, 1]],
    ['marble', 'Marble Ant', '#4a5cd8', '#9be8ff', '#ffffff', [2, 1, 0, 0]],
    ['robo', 'Robo Ant', '#7a8494', '#c9d4e4', '#58ffd2', [1, 1, 1, 1], 'fierce', 1],
    ['unicorn', 'Unicorn Ant', '#ffffff', '#ffb7ec', '#8ee9ff', [0, 2, 2, 2], 'haste'],
    ['galaxy', 'Galaxy Ant', '#2a1a5f', '#8a5cff', '#ffe27a', [3, 2, 3, 3], 'lucky', 1],
  ]),
  E('attic', 'attic', 'Attic Egg', 2000000, 5.8, ['#5a4b7f', '#c8b8f0', '#ffe27a'], [
    ['dusty', 'Dust Ant', '#8a8494', '#c8c2d2', '#ffffff', [0, 0, 0, 0]],
    ['mothy', 'Moth Ant', '#8a6a4a', '#d8b88a', '#fff2d8', [0, 2, 2, 0]],
    ['ghost', 'Ghost Ant', '#c8e8ff', '#ffffff', '#7fd8ff', [3, 1, 0, 0], 'haste', 1],
    ['musicbox', 'Music Box Ant', '#a33d5f', '#ffcf5a', '#fff0f5', [1, 1, 1, 3], 'lucky'],
    ['starlight', 'Starlight Ant', '#1a2468', '#a8c4ff', '#ffffff', [3, 2, 3, 3], 'fierce', 1],
  ]),
  E('kitchen', 'kitchen', 'Kitchen Egg', 5000000, 7.8, ['#ffffff', '#ff8a3d', '#e2262e'], [
    ['salty', 'Salt Ant', '#e8eefc', '#b9c3d4', '#ffffff', [0, 0, 0, 1]],
    ['peppery', 'Pepper Ant', '#2a2a30', '#5a5a66', '#ff5a4a', [1, 0, 0, 1]],
    ['chiliant', 'Chili Ant', '#c41f1a', '#ff5a2e', '#7be04a', [3, 1, 3, 0], 'fierce', 1],
    ['chefant', 'Chef Ant', '#e0a878', '#ffffff', '#e2262e', [2, 1, 1, 2], 'lucky'],
    ['royalant', 'Royal Ant', '#7a1fb0', '#ffcf2e', '#fff6c0', [2, 2, 2, 3], 'haste', 1],
  ]),
]
export const EGGS = Object.fromEntries(EGG_LIST.map((e) => [e.id, { ...e, kinds: e.kinds.map(([id]) => id) }]))
export const ANTS = {}
for (const e of EGG_LIST) {
  e.kinds.forEach(([id, name, a, b, c, parts, talent = '', glow = 0], i) => {
    const tier = TIER_IDS[i]
    const t = TIERS[tier]
    ANTS[id] = { id, name, egg: e.id, tier, takes: t.takes, lift: t.takes * e.level * t.value, colors: [a, b, c], parts, glow, talent: talent || null }
  })
}
export const ANT_IDS = Object.keys(ANTS)
