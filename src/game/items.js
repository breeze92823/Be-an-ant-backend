// Ingredients and drinks. Pure data. zones = where an ingredient sparkles.
export const ITEMS = {
  gcrumb: { name: 'Golden Crumb', zones: ['garden', 'beds', 'picnic', 'play'], color: '#ffd23f' },
  clover: { name: 'Clover Leaf', zones: ['beds', 'blossom', 'laundry'], color: '#4fc04a' },
  peanutdust: { name: 'Peanut Dust', zones: ['beds', 'shed'], color: '#e8b060' },
  milk: { name: 'Milk Drop', zones: ['picnic', 'porch', 'fridge'], color: '#ffffff' },
  chiliseed: { name: 'Chili Seed', zones: ['picnic', 'shed', 'kitchen'], color: '#ff4a2e' },
  truffledust: { name: 'Truffle Dust', zones: ['roots'], color: '#8a5a3a' },
  glowcap: { name: 'Glow Cap', zones: ['roots'], color: '#58ffd2' },
  dew: { name: 'Dew', zones: ['pond', 'laundry'], color: '#8ee9ff' },
  honey: { name: 'Honey', zones: ['blossom', 'play'], color: '#ffa928' },
  softpetal: { name: 'Soft Petal', zones: ['blossom', 'beds'], color: '#ff9ad5' },
  cocoa: { name: 'Chocolate Bit', zones: ['living', 'kitchen'], color: '#6b3a1f' },
  mothdust: { name: 'Moth Dust', zones: ['attic'], color: '#d8c8ff' },
}
export const ITEM_IDS = Object.keys(ITEMS)
// power: what it changes; min = minutes it lasts; brew = hours of the slow brew (three drinks); s = craft time.
export const DRINKS = {
  sugar: { name: 'Sugar Rush', text: '+40% speed', min: 10, s: 3, brew: 2, needs: { gcrumb: 3 }, speed: 0.4, color: '#ff4fa8', bench: 'beds' },
  shake: { name: 'Protein Shake', text: '+20% lift', min: 10, s: 5, brew: 2, needs: { peanutdust: 1, milk: 1 }, lift: 0.2, color: '#a86a3f', bench: 'beds' },
  chili: { name: 'Chili Shot', text: '+50% attack', min: 10, s: 6, brew: 3, needs: { chiliseed: 2 }, attack: 0.5, color: '#ff3b1f', bench: 'beds' },
  lucky: { name: 'Lucky Clover', text: 'More golden food, 1.5x Legendary and Mythic odds', min: 10, s: 8, brew: 4, needs: { clover: 4 }, luck: 1.5, golden: 0.6, color: '#4fc04a', bench: 'beds' },
  dewtonic: { name: 'Dew Tonic', text: 'One more ant team', min: 10, s: 12, brew: 4, needs: { dew: 1, truffledust: 1 }, teams: 1, color: '#6fdcff', bench: 'roots' },
  tea: { name: 'Honey Tea', text: '+2 hearts', min: 10, s: 10, brew: 4, needs: { honey: 1, softpetal: 2 }, hearts: 2, color: '#ffb52e', bench: 'blossom' },
  cocoadrink: { name: 'Hot Cocoa', text: 'No cold', min: 15, s: 20, brew: 6, needs: { cocoa: 1, milk: 1, chiliseed: 1 }, warm: true, color: '#7a4326', bench: 'porch' },
  glow: { name: 'Glow Juice', text: 'Light and hidden secrets', min: 10, s: 30, brew: 8, needs: { glowcap: 1, mothdust: 1 }, glow: true, color: '#58ffd2', bench: 'living' },
}
export const DRINK_IDS = Object.keys(DRINKS)
// The last two benches have no recipe of their own: a slow brew started there gives one drink more.
export const BIG_BENCH = ['laundry', 'kitchen']
export const BREW = { drinks: 3, stackMin: 60, slotPrice: [20000, 1500000] }
export const STARTER = { price: 3000, items: { gcrumb: 3, peanutdust: 1, milk: 1, chiliseed: 2, clover: 4 } }
