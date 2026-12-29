// Every food of every zone. Pure data. kg [min, max], rate = Cookies per kg, size = radius in m at the middle
// weight, count = how many its zone holds, respawn = s, mid = where it lands (0 = the edge, 1 = the middle).
export const RARITY = {
  common: { name: 'Common', color: '#7be04a' },
  rare: { name: 'Rare', color: '#4aa8ff' },
  epic: { name: 'Epic', color: '#c77dff' },
  legendary: { name: 'Legendary', color: '#ffc93c' },
  mythic: { name: 'Mythic', color: '#ff4b8c' },
}
export const FOODS = {
  leaf: { name: 'Leaf', kg: [2, 3], rate: 2.0, rarity: 'common', size: 0.95, count: 15, respawn: 6, mid: 0.2, reward: 10 },
  crumb: { name: 'Crumb', kg: [4, 8], rate: 2.1, rarity: 'common', size: 1.05, count: 18, respawn: 6, mid: 0.15, reward: 10 },
  seed: { name: 'Seed', kg: [15, 22], rate: 2.6, rarity: 'common', size: 1.5, count: 12, respawn: 20, mid: 0.3, reward: 20 },
  acorn: { name: 'Acorn', kg: [30, 55], rate: 3, rarity: 'rare', size: 1.75, count: 8, respawn: 45, mid: 0.45, reward: 60 },
  berry: { name: 'Berry', kg: [70, 110], rate: 3.3, rarity: 'rare', size: 2.4, count: 4, respawn: 120, mid: 0.55, reward: 250 },
  mushroom: { name: 'Mushroom', kg: [140, 200], rate: 4.5, rarity: 'epic', size: 2.9, count: 3, respawn: 240, mid: 0.7, reward: 1200 },
  donut: { name: 'Donut', kg: [260, 360], rate: 6, rarity: 'epic', size: 3.7, count: 2, respawn: 420, mid: 0.8, reward: 6000 },
  cheese: { name: 'Cheese Slice', kg: [450, 600], rate: 10, rarity: 'legendary', size: 4.8, count: 1, respawn: 900, mid: 0.95, reward: 20000 },
}
export const YARD_FOODS = Object.keys(FOODS)

// The later zones: [id, name] from light to heavy, the trophy last as [id, name, kg, Cookies].
const LARDER = {
  garden: { trophy: ['pizza', 'Pizza Slice', 5500, 155000] },
  beds: { rate: 3.4, heavy: 200, foods: [['petal', 'Petal', 22], ['blueberry', 'Blueberry', 76], ['strawberry', 'Strawberry', 110], ['peanut', 'Peanut', 200]], trophy: ['pumpkin', 'Pumpkin', 900, 9000] },
  picnic: { rate: 4.2, heavy: 360, foods: [['cookiebit', 'Cookie', 45], ['grape', 'Grape', 110], ['sandwich', 'Sandwich', 220], ['ringdonut', 'Glazed Donut', 360]], trophy: ['bdaycake', 'Birthday Cake', 1500, 20000] },
  roots: { rate: 5, heavy: 480, foods: [['truffle', 'Truffle', 65], ['root', 'Root', 150], ['shell', 'Beetle Shell', 290], ['glowshroom', 'Glow Mushroom', 480]], trophy: ['potato', 'Giant Potato', 1900, 30000] },
  pond: { rate: 6, heavy: 700, foods: [['waterberry', 'Water Berry', 90], ['snail', 'Snail Shell', 220], ['corn', 'Corn', 420], ['lotus', 'Lotus Seed', 700]], trophy: ['fish', 'Fish', 2400, 45000] },
  blossom: { rate: 7, heavy: 1000, foods: [['cherry', 'Cherry', 130], ['honeydrop', 'Honey Drop', 310], ['peach', 'Peach', 600], ['nectar', 'Nectar', 1000]], trophy: ['honeycomb', 'Honeycomb', 3000, 70000] },
  shed: { rate: 8.5, heavy: 1400, foods: [['birdseed', 'Birdseed', 180], ['driedcorn', 'Dried Corn', 440], ['apple', 'Apple', 840], ['seedbag', 'Seed Bag', 1400]], trophy: ['seedsack', 'Pumpkin Seed Sack', 3800, 110000] },
  porch: { rate: 10, heavy: 2000, foods: [['piecrumb', 'Pie Crumb', 260], ['egg', 'Egg', 620], ['pretzel', 'Pretzel', 1200], ['milkdrop', 'Milk Drop', 2000]], trophy: ['milk', 'Milk Bottle', 4600, 160000] },
  living: { rate: 12, heavy: 2700, foods: [['popcorn', 'Popcorn', 350], ['chip', 'Chip', 840], ['candy', 'Candy', 1620], ['chocolate', 'Chocolate', 2700]], trophy: ['pizzabox', 'Pizza Box', 5400, 230000] },
  play: { rate: 14, heavy: 3600, foods: [['gummy', 'Gummy Bear', 470], ['lollipop', 'Lollipop', 1100], ['cupcake', 'Cupcake', 2150], ['jelly', 'Jelly Beans', 3600]], trophy: ['candyjar', 'Candy Jar', 6000, 300000] },
  laundry: { rate: 16.5, heavy: 4600, foods: [['mint', 'Mint', 600], ['biscuit', 'Biscuit', 1400], ['toffee', 'Toffee', 2750], ['coconut', 'Coconut', 4600]], trophy: ['wheel', 'Cheese Wheel', 6600, 380000] },
  attic: { rate: 19, heavy: 6000, foods: [['oldcandy', 'Old Candy', 780], ['nuttin', 'Nut Tin', 1850], ['fig', 'Fig', 3600], ['fruitcake', 'Fruit Cake', 6000]], trophy: ['gingerbread', 'Gingerbread House', 7300, 480000] },
  kitchen: { rate: 23, heavy: 8000, foods: [['bacon', 'Bacon', 1050], ['tomato', 'Tomato', 2500], ['bread', 'Bread', 4800], ['burger', 'Burger', 8000]], trophy: ['chicken', 'Roast Chicken', 8300, 650000] },
  fridge: { rate: 28, heavy: 11000, foods: [['icecream', 'Ice Cream', 1450], ['cheeseblock', 'Cheese Block', 3400], ['melon2', 'Melon', 6600], ['cakeslice', 'Cake Slice', 11000]], trophy: ['feast', 'The Royal Feast', 10600, 2500000] },
}
const STEP = [
  { rarity: 'common', size: 1.35, count: 11, respawn: 34, mid: 0.2, k: 0.94 },
  { rarity: 'rare', size: 2, count: 8, respawn: 76, mid: 0.45, k: 0.98 },
  { rarity: 'epic', size: 2.5, count: 5, respawn: 148, mid: 0.65, k: 1.02 },
  { rarity: 'legendary', size: 3.1, count: 3, respawn: 280, mid: 0.85, k: 1.08 },
]
// zone -> its ordinary foods and its trophy.
export const ZONE_FOODS = {}
const nice = (v) => (v < 100 ? Math.round(v) : v < 1000 ? Math.round(v / 5) * 5 : Math.round(v / 50) * 50)
for (const [zone, z] of Object.entries(LARDER)) {
  const ids = zone === 'garden' ? [...YARD_FOODS] : []
  ;(z.foods ?? []).forEach(([id, name, kg], i) => {
    const s = STEP[i]
    FOODS[id] = { name, kg: [nice(kg * 0.84), kg], rate: Math.round(z.rate * s.k * 100) / 100, rarity: s.rarity, size: s.size, count: s.count, respawn: s.respawn, mid: s.mid, reward: Math.round(z.heavy * z.rate * [0.5, 1, 2, 4][i]), zone }
    ids.push(id)
  })
  const [id, name, kg, pay] = z.trophy
  FOODS[id] = { name, kg: [kg, kg], rate: pay / kg, rarity: 'mythic', size: id === 'feast' ? 7 : 5.6, count: 1, respawn: id === 'feast' ? 60 : 1800, mid: 1, reward: pay, zone, trophy: true }
  if (id === 'feast') FOODS[id].homeOnly = true // a Burrow is too small for it: it is carried all the way home
  ZONE_FOODS[zone] = { ids, trophy: id }
}
for (const id of YARD_FOODS) FOODS[id].zone = 'garden'
export const FOOD_IDS = Object.keys(FOODS)
