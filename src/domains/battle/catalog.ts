export type Side = number
export type Commander = { name: string; team: number; house: number; computer?: Level }
export const colors = [
  '#6bafff',
  '#ff6255',
  '#63db89',
  '#ffd558',
  '#cd92ff',
  '#60e4ee',
  '#ff984e',
  '#ff99bf',
  '#b8f05a',
  '#3fb59b',
  '#c79064',
  '#f4f1e6',
  '#8f7bff',
  '#c43c7c',
  '#8fa3b5',
  '#8fae5c',
]
export const maxPlayers = 16
// Creatures of the wild belong to no commander.
export const neutral: Side = -1
export const banner = (side: Side) => colors[side] ?? '#d9c7a0'
export type Point = { x: number; y: number }
export const resources = ['food', 'wood', 'gold', 'stone'] as const
export type Material = (typeof resources)[number]
export type Cost = Partial<Record<Material, number>>
export const ages = ['Founding', 'Guild', 'Crown', 'Imperial']
// The kinds of land. `bridges` are parts of the northern half, and `middle` adds one in the center.
// `trees` are the chances of the third and the second tree. `forest` and `mines` scale the wild supplies.
export const regions = [
  {
    name: 'Kingsford',
    text: 'Green fields',
    bridges: [0.2865],
    middle: false,
    trees: [0.16, 0.44],
  },
  {
    name: 'Amber Vale',
    text: 'Autumn woods',
    bridges: [],
    middle: true,
    trees: [0.61, 0.32],
    forest: 0.8,
  },
  {
    name: 'Pinewatch',
    text: 'Deep forest',
    bridges: [0.182],
    middle: true,
    trees: [0.12, 0.86],
    forest: 1.3,
  },
  { name: 'Frostfell', text: 'Snow and pines', bridges: [0.12, 0.31], middle: true, trees: [0.2, 0.6] },
  {
    name: 'Sunscar',
    text: 'Desert, few trees, rich mines',
    bridges: [0.2, 0.37],
    middle: false,
    trees: [0.2, 0.5],
    forest: 0.3,
    mines: 2,
  },
  {
    name: 'Ashmoor',
    text: 'Burnt land, lava, rich mines',
    bridges: [],
    middle: true,
    trees: [0.2, 0.3],
    forest: 0.6,
    mines: 1.5,
  },
  {
    name: 'Mirewood',
    text: 'Swamp, dense trees',
    bridges: [0.16, 0.34],
    middle: true,
    trees: [0.2, 0.3],
    forest: 1.6,
    sway: 1.3,
  },
] as {
  name: string
  text: string
  bridges: number[]
  middle: boolean
  trees: number[]
  forest?: number
  mines?: number
  sway?: number
}[]
export const maps = regions.map((r) => r.name)
// The shapes of the land. Each works in every region, and `recipes` in tiles.ts paints all of them but the first.
export const layouts = [
  { name: 'River', text: 'One river with bridges' },
  { name: 'Open plains', text: 'Few ponds, fast attacks' },
  { name: 'Lakes', text: 'Many lakes, many ways' },
  { name: 'Great lake', text: 'One large lake in the center' },
  { name: 'Crossroads', text: 'Two rivers with fords' },
  { name: 'Islands', text: 'Narrow land between the towns' },
  { name: 'Mountain passes', text: 'Ridges with narrow gaps' },
  { name: 'Highlands', text: 'Scattered cliffs' },
]
export const placeName = ({ map, layout = 0 }: Pick<Options, 'map' | 'layout'>) =>
  layouts[layout].name + ' · ' + maps[map]
export const starts = ['Frontier', 'Town', 'Stronghold', 'Imperial'] as const
export const houses: { name: string; elite: Troop; bonus: string; names?: Partial<Record<Kind, string>> }[] = [
  { name: 'Westmere', elite: 'warden', bonus: 'Farms yield 20% more food. Villagers gather 10% faster.' },
  { name: 'Ironcliff', elite: 'breaker', bonus: 'Infantry deal 20% more damage. Towers deal 20% more.' },
  { name: 'Stormbay', elite: 'rider', bonus: 'Knights ride 20% faster. Archers fire 20% more often.' },
  { name: 'Thornwood', elite: 'ranger', bonus: 'Archers gain 30 range. Villagers cut wood 25% faster.' },
  { name: 'Highmoor', elite: 'lancer', bonus: 'Mounted troops deal 30% more damage.' },
  { name: 'Duskhaven', elite: 'sentinel', bonus: 'Siege deals 25% more damage. Mining is 25% faster.' },
  {
    name: 'Enzo',
    elite: 'nurse',
    bonus: 'House calls: allies near your homes recover 2 health per second. Healers restore 50% more.',
    names: {
      hall: 'Enzo Headquarters',
      house: 'Patient Home',
      farm: 'Kitchen Garden',
      mill: 'Meal Kitchen',
      depot: 'Supply Closet',
      barracks: 'Clinician Office',
      range: 'Scheduling Office',
      stable: 'Mileage Garage',
      market: 'Referral Office',
      forge: 'Compliance Office',
      workshop: 'Billing Department',
      tower: 'Triage Tower',
      keep: 'Home Health Agency',
      abbey: 'Care Clinic',
      borough: 'Branch Office',
      academy: 'OASIS Academy',
      beacon: 'Care Lookout',
      monument: 'Five-Star Rating',
      worker: 'Caregiver',
      sword: 'Case Manager',
      pike: 'Physical Therapist',
      archer: 'Scheduler',
      bowman: 'Medical Coder',
      skirmisher: 'Phlebotomist',
      gunner: 'Compliance Officer',
      knight: 'On-Call Clinician',
      scout: 'Intake Coordinator',
      medic: 'Home Health Aide',
      cart: 'Supply Van',
      ram: 'Appeals Ram',
      catapult: 'Prior Auth Launcher',
      trebuchet: 'Medicare Audit',
    },
  },
]
// One hero leads each house. A skill hits, heals, stuns, inspires or wards everyone inside its radius.
export type Effect = {
  radius: number
  harm?: number
  heal?: number
  stun?: number
  inspire?: number
  ward?: number
}
// How a skill looks on the screen.
export type Look = 'heal' | 'ward' | 'stun' | 'harm'
export type Skill = Effect & { name: string; text: string }
export type Hero = { name: string; skills: [Skill, Skill, Skill] }
// The level that unlocks each skill, its seconds of rest and its key.
export const training = [
  { level: 1, seconds: 40, key: 'V' },
  { level: 3, seconds: 60, key: 'C' },
  { level: 5, seconds: 120, key: 'X' },
]
export const heroes: Hero[] = [
  {
    name: 'Crown Marshal',
    skills: [
      {
        name: 'Royal Banner',
        text: 'Nearby allies recover health, take half damage for 2 seconds and deal 30% more for 15 seconds.',
        radius: 220,
        heal: 90,
        inspire: 150,
        ward: 20,
      },
      { name: 'Shield Wall', text: 'Nearby allies take half damage for 8 seconds.', radius: 220, ward: 80 },
      {
        name: 'Crown Judgment',
        text: 'Damages and stuns nearby enemies. Allies deal 30% more damage for 15 seconds.',
        radius: 240,
        harm: 55,
        stun: 20,
        inspire: 150,
      },
    ],
  },
  {
    name: 'Mountain Warlord',
    skills: [
      {
        name: 'Hammer Quake',
        text: 'Damages nearby enemies and stuns troops for 2.5 seconds.',
        radius: 150,
        harm: 40,
        stun: 25,
      },
      { name: 'Stone Skin', text: 'Nearby allies take half damage for 6 seconds.', radius: 160, ward: 60 },
      {
        name: 'Avalanche',
        text: 'Damages enemies in a wide area and stuns troops for 3.5 seconds.',
        radius: 240,
        harm: 75,
        stun: 35,
      },
    ],
  },
  {
    name: 'Storm Admiral',
    skills: [
      { name: 'Lightning Storm', text: 'Damages nearby enemies.', radius: 190, harm: 55 },
      { name: 'Sea Mist', text: 'Nearby allies take half damage for 8 seconds.', radius: 220, ward: 80 },
      {
        name: 'Hurricane',
        text: 'Damages enemies in a very wide area and stuns troops for 2 seconds.',
        radius: 270,
        harm: 60,
        stun: 20,
      },
    ],
  },
  {
    name: 'Forest Queen',
    skills: [
      {
        name: 'Entangling Roots',
        text: 'Holds nearby enemy troops in place for 5 seconds.',
        radius: 210,
        harm: 25,
        stun: 50,
      },
      {
        name: 'Forest Blessing',
        text: 'Nearby allies recover health and take half damage for 4 seconds.',
        radius: 240,
        heal: 100,
        ward: 40,
      },
      {
        name: 'Wrath of the Woods',
        text: 'Damages enemies in a wide area and holds troops in place for 3.5 seconds.',
        radius: 270,
        harm: 35,
        stun: 35,
      },
    ],
  },
  {
    name: 'Moor Champion',
    skills: [
      {
        name: 'War Horn',
        text: 'Damages nearby enemies. Nearby allies deal 30% more damage for 8 seconds.',
        radius: 180,
        harm: 40,
        inspire: 80,
      },
      {
        name: 'Thunder Charge',
        text: 'Damages enemies close to the hero and stuns troops for 3 seconds.',
        radius: 130,
        harm: 55,
        stun: 30,
      },
      {
        name: 'Call of the Moor',
        text: 'Allies in a wide area recover health, take half damage for 6 seconds and deal 30% more for 20 seconds.',
        radius: 320,
        heal: 120,
        inspire: 200,
        ward: 60,
      },
    ],
  },
  {
    name: 'Night Reaper',
    skills: [
      {
        name: 'Soul Harvest',
        text: 'Damages nearby enemies and heals nearby allies.',
        radius: 160,
        harm: 45,
        heal: 45,
      },
      { name: 'Dread', text: 'Nearby enemy troops cannot act for 4 seconds.', radius: 180, stun: 40 },
      {
        name: 'Night of Souls',
        text: 'Damages enemies and heals allies in a wide area.',
        radius: 250,
        harm: 65,
        heal: 100,
      },
    ],
  },
  {
    name: 'Chief of Nursing',
    skills: [
      {
        name: 'Visiting Hours',
        text: 'Allies in a wide area recover a large amount of health and take half damage for 5 seconds.',
        radius: 300,
        heal: 130,
        ward: 50,
      },
      {
        name: 'Protective Care',
        text: 'Allies in a wide area take half damage for 12 seconds and deal 30% more damage for 8 seconds.',
        radius: 260,
        ward: 120,
        inspire: 80,
      },
      {
        name: 'Full Recovery',
        text: 'Restores almost all health to allies in a very wide area. They take half damage for 12 seconds and deal 30% more for 15 seconds.',
        radius: 380,
        heal: 300,
        ward: 120,
        inspire: 150,
      },
    ],
  },
]
const ranks = [6, 16, 32, 55]
export const heroLevel = (f: Pick<Faction, 'valor'>) => 1 + ranks.filter((n) => (f.valor ?? 0) >= n).length
export const nextRank = (f: Pick<Faction, 'valor'>) => ranks.find((n) => (f.valor ?? 0) < n)
export const powerScale = (f: Pick<Faction, 'valor' | 'items'>) =>
  1 + 0.12 * (heroLevel(f) - 1) + bonus(f, 'might')
export const recharge = (f: Pick<Faction, 'items'>, skill: number) =>
  Math.round((training[skill].seconds * 10) / (1 + bonus(f, 'haste')))
type Boon = {
  power?: number
  hp?: number
  pace?: number
  mend?: number
  armor?: number
  haste?: number
  might?: number
}
// An item with an effect or a way home works once. The others work as long as the hero carries them.
export type Item = Boon &
  Partial<Effect> & { name: string; text: string; tier: number; price?: number; home?: boolean }
// Matches store the index, so new items go to the end.
export const items: Item[] = [
  { name: 'Wolf Fang', text: '+6 attack', tier: 0, price: 120, power: 6 },
  { name: 'Swift Boots', text: '+15% speed', tier: 0, price: 150, pace: 0.15 },
  { name: 'Healing Charm', text: 'Recovers 2 health per second', tier: 0, mend: 2 },
  { name: 'Iron Shield', text: 'Takes 3 less damage per hit', tier: 0, price: 150, armor: 3 },
  { name: 'Troll Heart', text: '+140 health', tier: 1, hp: 140 },
  { name: 'Silver Hourglass', text: 'Skills recharge 35% faster', tier: 1, haste: 0.35 },
  { name: 'Ember Staff', text: 'Skills are 35% stronger', tier: 1, might: 0.35 },
  { name: 'Dragon Scale', text: '+12 attack and +160 health', tier: 3, power: 12, hp: 160 },
  { name: 'Healing Potion', text: 'Restores 250 health to your hero', tier: 0, price: 60, radius: 0, heal: 250 },
  {
    name: 'Healing Salve',
    text: 'Restores 90 health to nearby allies',
    tier: 0,
    price: 90,
    radius: 220,
    heal: 90,
  },
  {
    name: 'War Scroll',
    text: 'Nearby allies deal 30% more damage for 15 seconds',
    tier: 1,
    price: 110,
    radius: 240,
    inspire: 150,
  },
  {
    name: 'Scroll of Protection',
    text: 'Nearby allies take half damage for 12 seconds',
    tier: 1,
    price: 110,
    radius: 240,
    ward: 120,
  },
  {
    name: 'Portal Stone',
    text: 'Takes your hero and nearby troops to your town',
    tier: 1,
    price: 130,
    radius: 260,
    home: true,
  },
  {
    name: 'Thunder Rune',
    text: 'Deals 120 damage to nearby enemies and stops them for 2 seconds',
    tier: 2,
    radius: 210,
    harm: 120,
    stun: 20,
  },
  { name: 'Berserker Axe', text: '+10 attack', tier: 2, power: 10 },
  { name: 'Royal Plate', text: 'Takes 5 less damage per hit and +80 health', tier: 2, armor: 5, hp: 80 },
  { name: 'Phoenix Feather', text: 'Recovers 6 health per second and +100 health', tier: 3, mend: 6, hp: 100 },
  {
    name: 'Crown of Ages',
    text: 'Skills are 50% stronger and recharge 30% faster',
    tier: 3,
    might: 0.5,
    haste: 0.3,
  },
]
export const maxItems = 6
export const usable = (i: Item) => i.radius !== undefined
export const bonus = (f: Pick<Faction, 'items'>, key: keyof Boon) =>
  (f.items ?? []).reduce((n, i) => n + (items[i][key] ?? 0), 0)
export const levels = ['Peaceful', 'Standard', 'Veteran'] as const
export type Level = (typeof levels)[number]
export const sizes = ['Standard', 'Large', 'Huge', 'Colossal'] as const
export type Options = {
  // Stored with the match so clients and replays agree on the starting positions.
  seed?: number
  // An index of `sizes`. Older matches have no size and keep the fixed land of their map.
  size?: number
  // An index of `layouts`. Older matches have none and keep their river.
  layout?: number
  players?: Commander[]
  map: number
  start?: (typeof starts)[number]
  house?: number
  rival?: number
  difficulty: Level | 'Duel'
}
export const buildings = [
  'hall',
  'house',
  'barracks',
  'farm',
  'tower',
  'stable',
  'mill',
  'depot',
  'market',
  'forge',
  'range',
  'workshop',
  'keep',
  'abbey',
  'wall',
  'gate',
  'borough',
  'academy',
  'beacon',
  'monument',
] as const
// The number is the experience that a kill gives to a hero.
export const creatures = {
  wolf: 1,
  bandit: 2,
  troll: 4,
  golem: 5,
  dragon: 12,
  spider: 1,
  skeleton: 2,
  ogre: 4,
  griffin: 4,
  hydra: 12,
  giant: 6,
}
export const troops = [
  'worker',
  'sword',
  'archer',
  'knight',
  'pike',
  'catapult',
  'medic',
  'ram',
  'bowman',
  'warden',
  'breaker',
  'rider',
  'scout',
  'skirmisher',
  'cart',
  'gunner',
  'trebuchet',
  'ranger',
  'lancer',
  'sentinel',
  'nurse',
  'hero',
  'wolf',
  'bandit',
  'troll',
  'golem',
  'dragon',
  'spider',
  'skeleton',
  'ogre',
  'griffin',
  'hydra',
  'giant',
] as const
export type Building = (typeof buildings)[number]
export type Troop = (typeof troops)[number]
export type Kind = Building | Troop
export type Research = 'advance' | keyof typeof tech
export type Product = Troop | Research

export type Entry = { name: string; cost: Cost; age: number; seconds: number; description: string }
type Stats = Entry & {
  hp: number
  radius: number
  speed: number
  power: number
  range: number
  reload: number
  size: number
  products: Product[]
}
function item(name: string, cost: Cost, seconds: number, age: number, description: string): Entry {
  return { name, cost, seconds, age, description }
}
function building(
  base: Entry,
  hp: number,
  radius: number,
  size: number,
  products: Product[] = [],
  power = 0,
  range = 0,
): Stats {
  return { ...base, hp, radius, size, products, power, range, speed: 0, reload: 1.5 }
}
function unit(base: Entry, hp: number, power: number, speed: number, range = 19, reload = 1.2, size = 50): Stats {
  return { ...base, hp, power, speed, range, reload, size, radius: size > 60 ? 19 : 13, products: [] }
}
export const stats: Record<Kind, Stats> = {
  hall: building(
    item(
      'Town Hall',
      { wood: 300, stone: 150 },
      32,
      1,
      'Train villagers, collect supplies and shelter workers. Adds 8 population. Keep one completed hall standing.',
    ),
    1650,
    90,
    227,
    ['worker', 'hero', 'advance', 'tools', 'scribe'],
    10,
    255,
  ),
  house: building(item('Cottage', { wood: 50 }, 7, 0, 'Provides 6 population space.'), 320, 49, 125),
  barracks: building(item('Barracks', { wood: 135 }, 12, 0, 'Trains swordsmen and pikemen.'), 720, 68, 175, [
    'sword',
    'pike',
    'guards',
    'halberds',
  ]),
  farm: building(
    item(
      'Farm',
      { wood: 65 },
      8,
      0,
      'Yields 420 food per crop. A farmer carries sheaves to a mill or hall. Replant for 35 wood.',
    ),
    250,
    54,
    144,
  ),
  tower: building(
    item('Watchtower', { wood: 55, stone: 100 }, 14, 1, 'Fires on nearby enemies. Reveals a wide area.'),
    750,
    42,
    150,
    [],
    23,
    315,
  ),
  stable: building(
    item('Stables', { wood: 150, gold: 35 }, 14, 1, 'Trains knights and improves mounted speed.'),
    750,
    69,
    180,
    ['knight', 'scout', 'stirrups', 'lancers'],
  ),
  mill: building(item('Windmill', { wood: 85 }, 10, 0, 'Accepts food from hunters and foragers.'), 430, 54, 161, [
    'rotation',
  ]),
  depot: building(
    item('Storehouse', { wood: 85 }, 10, 0, 'Drop off wood, gold and stone closer to the source.'),
    450,
    54,
    137,
    ['carts', 'mining', 'saws'],
  ),
  market: building(
    item('Market', { wood: 120 }, 14, 1, 'Buy or sell goods for gold at changing prices.'),
    510,
    65,
    168,
    ['cart', 'coinage'],
  ),
  forge: building(
    item('Blacksmith', { wood: 125 }, 13, 1, 'Research weapons and armor for the whole army.'),
    560,
    57,
    158,
    ['steel', 'armor', 'plate'],
  ),
  range: building(item('Archery Yard', { wood: 120 }, 12, 1, 'Trains archers and crossbowmen.'), 600, 65, 170, [
    'archer',
    'bowman',
    'skirmisher',
    'fletching',
    'marksmen',
  ]),
  workshop: building(
    item('Siege Works', { wood: 170, gold: 45 }, 17, 2, 'Assemble rams and catapults.'),
    650,
    68,
    186,
    ['ram', 'catapult', 'trebuchet', 'engines'],
  ),
  keep: building(
    item('Citadel', { stone: 350, wood: 120 }, 30, 2, 'Bombards intruders and trains your house guard.'),
    2100,
    93,
    242,
    [],
    37,
    335,
  ),
  abbey: building(
    item('Abbey', { wood: 140, stone: 60 }, 16, 2, 'Trains healers who tend nearby wounds.'),
    680,
    57,
    174,
    ['medic', 'herbs', 'vows', 'telehealth'],
  ),
  wall: building(
    item(
      'Curtain Wall',
      { stone: 20 },
      4,
      1,
      'Drag to plan walls. Turn a finished section into a gate for 40 wood and 45 stone.',
    ),
    660,
    36,
    96,
  ),
  gate: building(
    item('Gatehouse', { stone: 65, wood: 40 }, 9, 1, 'Lets allies through and blocks hostile troops.'),
    940,
    46,
    123,
  ),
  borough: building(
    item(
      'Guild Hall',
      { wood: 240, stone: 90 },
      25,
      2,
      'Train villagers and drop off resources at an expansion. Adds 8 population.',
    ),
    1230,
    74,
    188,
    ['worker'],
    8,
    228,
  ),
  academy: building(
    item(
      'Academy',
      { wood: 185, gold: 50 },
      19,
      2,
      'Trains gunners and researches late defenses and economic improvements.',
    ),
    710,
    69,
    172,
    ['gunner', 'cannons', 'estates', 'survey', 'ballistics'],
  ),
  beacon: building(
    item('Lookout', { wood: 35 }, 6, 0, 'Extend vision without weapons. Useful near roads and mines.'),
    215,
    25,
    113,
  ),
  monument: building(
    item(
      'Sunspire',
      { wood: 650, stone: 550, gold: 600 },
      90,
      3,
      'Win by protecting this landmark for two minutes after completion. Keep at least one Town Hall standing.',
    ),
    3150,
    105,
    255,
  ),
  scout: unit(
    item(
      'Pathfinder',
      { food: 65 },
      9,
      1,
      'Fast cavalry with exceptional sight. Can automatically explore dark territory.',
    ),
    72,
    8,
    184,
    21,
    1,
    74,
  ),
  skirmisher: unit(
    item('Javeliner', { wood: 30, food: 30 }, 8, 1, 'Resists arrows and deals triple damage to bow units.'),
    65,
    8,
    102,
    213,
    1.45,
    54,
  ),
  cart: unit(
    item(
      'Caravan',
      { wood: 75, gold: 45 },
      12,
      1,
      'Carries gold between two of your markets. Longer journeys earn more.',
    ),
    95,
    0,
    104,
    0,
    1,
    83,
  ),
  gunner: unit(
    item(
      'Arquebusier',
      { food: 75, gold: 55 },
      14,
      3,
      'Slow volleys pierce armor and deal double damage to foot soldiers.',
    ),
    83,
    31,
    84,
    263,
    2.1,
    62,
  ),
  trebuchet: unit(
    item(
      'Trebuchet',
      { wood: 190, gold: 145 },
      24,
      3,
      'Deploy to bombard buildings at extreme range. Cannot hit close enemies. Packs to travel.',
    ),
    170,
    43,
    54,
    555,
    3.7,
    113,
  ),
  worker: unit(
    item('Villager', { food: 45 }, 6, 0, 'Gathers, builds and repairs. Right-click a target to work.'),
    48,
    4,
    99,
    15,
    1.4,
    46,
  ),
  sword: unit(
    item('Swordsman', { food: 55, gold: 15 }, 8, 0, 'Armored infantry. Strong against pikemen.'),
    100,
    14,
    92,
  ),
  archer: unit(
    item('Archer', { wood: 40, gold: 30 }, 9, 1, 'Ranged. Deals extra damage to infantry.'),
    55,
    10,
    95,
    235,
    1.45,
  ),
  knight: unit(
    item(
      'Knight',
      { food: 85, gold: 60 },
      13,
      1,
      'Charges after a straight run for 50% extra damage against troops. Braced pikes stop the charge.',
    ),
    175,
    20,
    150,
    27,
    1.15,
    77,
  ),
  pike: unit(
    item(
      'Pikeman',
      { food: 40, wood: 20 },
      7,
      0,
      'Triple damage against cavalry. Hold ground to brace for a further 50% against riders.',
    ),
    78,
    11,
    98,
    42,
    1.3,
    54,
  ),
  catapult: unit(
    item(
      'Catapult',
      { wood: 120, gold: 90 },
      18,
      2,
      'Bombard an area with G. Siege stones strike everything hostile within 87 of impact.',
    ),
    95,
    29,
    57,
    375,
    3.1,
    83,
  ),
  medic: unit(
    item('Healer', { gold: 85 }, 12, 2, 'Restores 12 health per second to nearby allies.'),
    54,
    0,
    90,
    175,
    1,
    55,
  ),
  ram: unit(
    item('Battering Ram', { wood: 105, gold: 45 }, 15, 2, 'Resists arrows. Smashes gates and fortifications.'),
    245,
    16,
    58,
    26,
    1.75,
    97,
  ),
  bowman: unit(
    item('Crossbowman', { wood: 50, gold: 50 }, 12, 2, 'Long-range bolts punch through chain mail.'),
    72,
    17,
    85,
    265,
    1.6,
    58,
  ),
  warden: unit(
    item('Crown Warden', { food: 80, gold: 45 }, 13, 2, 'Westmere heavy infantry. Cleaves nearby enemies.'),
    165,
    22,
    102,
    24,
    1.3,
    64,
  ),
  breaker: unit(
    item('Axe Hurler', { food: 65, gold: 55 }, 12, 2, 'Ironcliff skirmishers. Axes shred infantry and buildings.'),
    108,
    16,
    105,
    170,
    1.15,
    62,
  ),
  rider: unit(
    item('Tide Rider', { wood: 65, gold: 65 }, 14, 2, 'Stormbay mounted archer. Fires rapidly on the frontier.'),
    104,
    13,
    158,
    220,
    1.15,
    80,
  ),
  ranger: unit(
    item('Thorn Ranger', { wood: 75, gold: 50 }, 13, 2, 'Thornwood longbowman. Outranges every other archer.'),
    82,
    18,
    104,
    285,
    1.5,
    60,
  ),
  lancer: unit(
    item('Moor Lancer', { food: 85, gold: 60 }, 14, 2, 'Highmoor heavy cavalry. Rides down archers and siege.'),
    215,
    25,
    152,
    30,
    1.25,
    82,
  ),
  sentinel: unit(
    item('Dusk Sentinel', { food: 70, gold: 50 }, 13, 2, 'Duskhaven halberdier. Double damage to mounted troops.'),
    165,
    21,
    96,
    44,
    1.3,
    64,
  ),
  nurse: unit(
    item('Visiting Nurse', { food: 60, gold: 55 }, 11, 2, 'Enzo healer. Faster and tougher than other healers.'),
    125,
    0,
    128,
    195,
    1,
    58,
  ),
  hero: unit(
    item(
      'Hero',
      { food: 180, gold: 120 },
      24,
      1,
      'Leads your house. Gains levels from nearby kills and keeps them after a return at the Town Hall.',
    ),
    380,
    26,
    122,
    26,
    1.1,
    76,
  ),
  wolf: unit(item('Dire Wolf', {}, 0, 0, 'Wild. Hunts in packs near the towns.'), 70, 8, 128, 20, 1.1, 58),
  bandit: unit(item('Bandit', {}, 0, 0, 'Wild. Guards a stolen item.'), 110, 11, 96, 20, 1.3, 58),
  troll: unit(item('Forest Troll', {}, 0, 0, 'Wild. Slow and heavy blows.'), 460, 28, 88, 30, 1.7, 88),
  golem: unit(item('Stone Golem', {}, 0, 0, 'Wild. Very tough and very slow.'), 700, 34, 66, 32, 2, 96),
  spider: unit(item('Giant Spider', {}, 0, 0, 'Wild. Fast and fragile.'), 80, 9, 118, 22, 0.9, 60),
  skeleton: unit(item('Skeleton', {}, 0, 0, 'Wild. Guards old graves.'), 120, 12, 86, 20, 1.3, 58),
  ogre: unit(item('Ogre', {}, 0, 0, 'Wild. Hits hard with a club.'), 420, 32, 84, 30, 1.9, 88),
  griffin: unit(item('Griffin', {}, 0, 0, 'Wild. Quick and dangerous.'), 330, 24, 132, 28, 1.2, 92),
  hydra: unit(item('Hydra', {}, 0, 0, 'Wild. Three heads and much gold.'), 1500, 46, 70, 42, 1.3, 140),
  giant: unit(item('Frost Giant', {}, 0, 0, 'Wild. Very strong and slow.'), 820, 40, 72, 34, 2.1, 112),
  dragon: {
    ...unit(
      item('Red Dragon', {}, 0, 0, 'Wild. Its fire burns everyone within 50 of the impact. Bring an army.'),
      1500,
      42,
      92,
      165,
      1.9,
      150,
    ),
    radius: 30,
  },
}
export const tech = {
  saws: item(
    'Crosscut saws',
    { food: 100, gold: 55 },
    14,
    1,
    'Fell trees twice as fast and collect wood 35% faster.',
  ),
  ballistics: item(
    'Ballistics',
    { wood: 190, gold: 145 },
    23,
    2,
    'Missile troops and defenses lead moving targets. Siege engines still aim at the ground.',
  ),
  guards: item(
    'Shield guard',
    { food: 155, gold: 100 },
    20,
    2,
    'Promote swordsmen to Oathguards. +6 attack and +35 health.',
  ),
  halberds: item(
    'Halberds',
    { food: 135, wood: 120 },
    18,
    2,
    'Promote pikemen to Halberdiers. +4 attack and +30 health.',
  ),
  marksmen: item(
    'Longbows',
    { wood: 160, gold: 110 },
    18,
    2,
    'Promote archers to Longbowmen. +4 attack, +15 health and +50 range.',
  ),
  lancers: item(
    'Heavy lances',
    { food: 260, gold: 190 },
    26,
    3,
    'Promote knights to Royal Lancers. +9 attack and +65 health.',
  ),
  vows: item(
    'Holy orders',
    { food: 120, gold: 100 },
    16,
    3,
    'Promote healers to Priors. +40 health and +65 healing range.',
  ),
  cannons: item(
    'Gunports',
    { wood: 220, stone: 165 },
    25,
    3,
    'Upgrade watchtowers to Cannon Towers. +18 attack and +55 range.',
  ),
  estates: item(
    'Town charter',
    { food: 180, wood: 100 },
    17,
    2,
    'Expand cottages into manors with room for 3 more residents each.',
  ),
  survey: item(
    'Surveying',
    { food: 120, gold: 80 },
    16,
    2,
    'Train all villagers as surveyors. +15 health and 35% faster construction.',
  ),
  rotation: item('Crop rotation', { wood: 90, food: 115 }, 14, 1, 'Farms produce 50% more food.'),
  carts: item(
    'Handcarts',
    { food: 85, wood: 65 },
    13,
    0,
    'Villagers carry 30 goods per trip and walk 20% faster.',
  ),
  mining: item('Deep shafts', { food: 100, wood: 85 }, 15, 1, 'Mine gold and stone 40% faster.'),
  coinage: item('Minting', { wood: 125, gold: 95 }, 17, 2, 'Reduces the spread on every trade by 20 gold.'),
  stirrups: item('Stirrups', { food: 95, gold: 60 }, 14, 1, 'Mounted troops move 20% faster.'),
  fletching: item('Fletching', { wood: 110, gold: 75 }, 16, 1, 'Bow units gain 40 range.'),
  herbs: item('Herbal lore', { food: 150, gold: 90 }, 18, 2, 'Healers restore twice as much health.'),
  engines: item(
    'Counterweights',
    { wood: 200, gold: 145 },
    25,
    3,
    'Catapults gain 75 range. Rams strike twice as hard.',
  ),
  plate: item(
    'Plate harness',
    { food: 240, gold: 175 },
    23,
    3,
    'Infantry and cavalry take 5 less damage per hit.',
  ),
  steel: item('Tempered steel', { food: 100, gold: 80 }, 15, 1, 'Adds 4 attack to all military units.'),
  armor: item('Chain mail', { gold: 110, stone: 50 }, 17, 2, 'Reduces damage to troops by 3 per hit.'),
  scribe: item(
    'Scribe notes',
    { food: 110, gold: 80 },
    15,
    1,
    'Enzo only. Less paperwork, so villagers gather 20% faster.',
  ),
  telehealth: item(
    'Telehealth visits',
    { food: 120, gold: 150 },
    18,
    2,
    'Enzo only. House calls reach twice as far and restore 3 health per second.',
  ),
  tools: item('Iron tools', { wood: 75, gold: 65 }, 12, 0, 'Villagers gather 50% faster.'),
}
export const advances = [
  item(
    'Guild Age',
    { food: 220, gold: 60 },
    20,
    0,
    'Unlocks additional Town Halls, trade, cavalry, archers, fortifications and steel.',
  ),
  item(
    'Crown Age',
    { food: 440, gold: 180, stone: 75 },
    28,
    1,
    'Unlocks citadels, house guards, healers and siege.',
  ),
  item('Imperial Age', { food: 700, gold: 320, stone: 150 }, 36, 2, 'All forces and defenses gain 30% attack.'),
]
export const maxRadius = Math.max(...Object.values(stats).map((s) => s.radius))
const troopKinds = new Set<string>(troops)
export function isTroop(k: string): k is Troop {
  return troopKinds.has(k)
}
// Research that only one house can do.
const exclusive: Partial<Record<Product, number>> = { scribe: 6, telehealth: 6 }
export const offered = (k: Building, house: number): Product[] =>
  k === 'keep' ? [houses[house].elite] : stats[k].products.filter((p) => (exclusive[p] ?? house) === house)
// The same unit or building, with the name that this house uses.
export const localName = (k: Kind, house: number) => (k === 'hero' ? heroes[house].name : houses[house].names?.[k])
export const local = (k: Kind, house: number): Entry & Stats => ({
  ...stats[k],
  name: localName(k, house) ?? stats[k].name,
})
export function product(k: Product, age: number, house?: number): Entry {
  if (isTroop(k)) return house === undefined ? stats[k] : local(k, house)
  return k === 'advance' ? advances[age] : tech[k]
}
export const promotions = {
  sword: { tech: 'guards', name: 'Oathguard', hp: 35, power: 6, range: 0, index: 0 },
  pike: { tech: 'halberds', name: 'Halberdier', hp: 30, power: 4, range: 0, index: 1 },
  archer: { tech: 'marksmen', name: 'Longbowman', hp: 15, power: 4, range: 50, index: 2 },
  knight: { tech: 'lancers', name: 'Royal Lancer', hp: 65, power: 9, range: 0, index: 3 },
  medic: { tech: 'vows', name: 'Prior', hp: 40, power: 0, range: 65, index: 4 },
  worker: { tech: 'survey', name: 'Surveyor', hp: 15, power: 0, range: 0, index: 5 },
  tower: { tech: 'cannons', name: 'Cannon Tower', hp: 0, power: 18, range: 55, index: 4 },
  house: { tech: 'estates', name: 'Manor', hp: 0, power: 0, range: 0, index: 5 },
} as const
export function promotion(f: Pick<Faction, 'research'>, k: Kind) {
  const bonus = promotions[k as keyof typeof promotions]
  return bonus && f.research.includes(bonus.tech) ? bonus : undefined
}
const wild: Faction = {
  house: 0,
  age: 0,
  stock: { food: 0, wood: 0, gold: 0, stone: 0 },
  research: [],
  kills: 0,
  gathered: 0,
}
// Read only: every neutral creature of every battle shares the wild faction.
export const factionOf = (b: Battle, side: Side): Readonly<Faction> => b.factions[side] ?? wild
export function maxHp(b: Battle, p: Piece) {
  const f = factionOf(b, p.side)
  const hero = p.kind === 'hero' ? 70 * (heroLevel(f) - 1) + bonus(f, 'hp') : 0
  return stats[p.kind].hp + (promotion(f, p.kind)?.hp ?? 0) + hero
}
export function pieceName(b: Battle, p: Piece) {
  const f = factionOf(b, p.side)
  return localName(p.kind, f.house) ?? promotion(f, p.kind)?.name ?? stats[p.kind].name
}
export const monumentTicks = 1200
const soldiers: ReadonlySet<Kind> = new Set(
  troops.filter((k) => k !== 'worker' && k !== 'cart' && !(k in creatures)),
)
export const isMilitary = (k: Kind) => soldiers.has(k)
export const canGuard = (k: Kind) => isMilitary(k) && !['catapult', 'trebuchet', 'ram'].includes(k) && !isHealer(k)
export const isHealer = (k: Kind) => k === 'medic' || k === 'nurse'
export const canExplore = (k: Kind) => ['scout', 'knight', 'rider', 'lancer'].includes(k)
export const stances = ['Aggressive', 'Defensive', 'Hold', 'Passive'] as const
export type Stance = (typeof stances)[number]
export const braced = (p: Partial<Piece>) => p.kind === 'pike' && p.stance === 'Hold' && !p.order && !p.moving
// How many troops fit inside.
export const lodging: Partial<Record<Kind, number>> = { hall: 15, keep: 20, tower: 5, ram: 4 }
const infantry: Kind[] = ['hero', 'sword', 'pike', 'warden', 'breaker', 'sentinel']
export const canEnter = (p: Piece, host: Piece) =>
  isTroop(p.kind) &&
  !['ram', 'catapult', 'trebuchet', 'cart'].includes(p.kind) &&
  (host.kind !== 'tower' || !canExplore(p.kind)) &&
  (host.kind !== 'ram' || infantry.includes(p.kind))
export const occupants = (b: Battle, host: { id?: number }) => b.pieces.filter((q) => q.inside === host.id)
export const formations = ['Block', 'Line', 'Spread'] as const
export type Order =
  | {
      type: 'move' | 'march' | 'patrol' | 'bombard'
      to: Point
      origin?: Point
      // The speed of the slowest unit in the group, and the time in which the whole group can arrive.
      march?: { pace: number; ticks: number; end?: number }
    }
  | { type: 'target'; id: number; enter?: boolean }
export type Piece = Point & {
  id: number
  side: Side
  kind: Kind
  hp: number
  progress: number
  queue: Product[]
  training: number
  order?: Order
  next?: Order[]
  // The building or ram that shelters the unit is in `inside`.
  sheltered?: boolean
  scout?: boolean
  destination?: Point
  caravan?: { home: number; away: number; loaded: boolean }
  deployed?: boolean
  setup?: number
  triumph?: number
  healed?: number
  rallyNode?: number
  stance?: Stance
  // The index of the camp that a creature belongs to.
  camp?: number
  post?: Point
  inside?: number
  // The tick when each hero skill is ready again.
  rest?: number[]
  warded?: number
  stunned?: number
  inspired?: number
  item?: number
  rally?: Point
  cargo?: { key: Material; amount: number }
  returning?: boolean
  delivery?: number
  crop?: number
  sowing?: number
  autoSeed?: boolean
  fired?: number
  velocity?: Point
  // Corners on the way around walls to a goal. An empty list means that no way was found.
  path?: { to: Point; via: Point[]; tick: number }
  cooldown: number
  hit?: number
  aim?: Point
  facing?: number
  moving?: boolean
  working?: boolean
  labor?: number
  resume?: number
  windup?: { start: number; release: number; target?: number }
  runUp?: number
  charged?: number
  wound?: number
}
export type Faction = {
  defeated?: boolean
  raid?: number
  house: number
  age: number
  stock: Record<Material, number>
  research: Research[]
  alarm?: boolean
  kills: number
  valor?: number
  items?: number[]
  gathered: number
  known?: number[]
  income?: { window: number; amounts: Cost }[]
}
export const score = (f: Faction) => Math.floor(f.gathered / 10) + 25 * f.kills + 100 * f.age
// A shrine pays gold unless it has a key.
export type Shrine = Point & { control: number; contested?: boolean; claimant?: Side; key?: Material }
// Creatures come back to a camp some time after it falls. `due` is the tick of the return.
export const tiers = ['Easy', 'Medium', 'Hard', 'Boss'] as const
// The first creature of a pack is the strongest and carries the item.
export const packs = {
  weak: { tier: 0, troops: ['bandit', 'wolf', 'wolf'] },
  spider: { tier: 0, troops: ['spider', 'spider', 'spider'] },
  undead: { tier: 0, troops: ['skeleton', 'skeleton', 'skeleton'] },
  den: { tier: 0, troops: ['wolf', 'wolf', 'wolf', 'wolf'] },
  troll: { tier: 1, troops: ['troll', 'bandit', 'bandit'] },
  ogre: { tier: 1, troops: ['ogre', 'wolf', 'wolf'] },
  griffin: { tier: 1, troops: ['griffin', 'griffin'] },
  outlaws: { tier: 1, troops: ['bandit', 'bandit', 'bandit', 'bandit', 'bandit'] },
  golem: { tier: 2, troops: ['golem', 'wolf', 'wolf'] },
  giant: { tier: 2, troops: ['giant', 'skeleton', 'skeleton'] },
  warband: { tier: 2, troops: ['ogre', 'troll', 'bandit', 'bandit'] },
  crypt: { tier: 2, troops: ['giant', 'skeleton', 'skeleton', 'skeleton', 'skeleton'] },
  dragon: { tier: 3, troops: ['dragon'] },
  hydra: { tier: 3, troops: ['hydra'] },
} satisfies Record<string, { tier: number; troops: Troop[] }>
export type Pack = keyof typeof packs
export type Camp = Point & { pack: Pack; item: number; due?: number }
export const captureTicks = 60
export const shrineOwner = (s: Shrine) =>
  s.control === captureTicks ? (s.claimant ?? 0) : s.control === -captureTicks ? 1 : undefined
export type Shot = {
  from: Point
  to: Point
  side: Side
  kind: Kind
  start: number
  end: number
  power: number
  target?: number
}
export type Trace = Point & { tick: number } & (
    | { type: 'ruin' | 'fallen' | 'impact'; size: number }
    | { type: 'timber'; node: number; direction: number }
    | { type: 'complete'; size: number }
    | { type: 'power'; size: number; side: Side; healing: boolean; look?: Look }
    | { type: 'income'; side: Side; key: Material; amount: number }
  )
export type Battle = {
  reports?: (Point & {
    tick: number
    side: Side
    message: string
    unitId?: number
    type: 'attack' | 'news' | 'signal' | 'aid'
  })[]
  shots?: Shot[]
  traces?: Trace[]
  worked?: Record<number, number>
  mission?: { chapter: number; progress: number }
  shrines?: Shrine[]
  camps?: Camp[]
  items?: (Point & { item: number })[]
  options: Options
  tick: number
  nextId: number
  factions: Faction[]
  pieces: Piece[]
  taken: Record<number, number>
  winner?: Side
  victory?: 'monument' | 'surrender' | 'conquest' | 'mission'
  prices?: Cost
}
export function allied(b: Battle, a: Side, z: Side) {
  if (a === z) return true
  const players = b.options.players
  return !!players?.[a]?.team && players[a].team === players[z]?.team
}
export function report(
  b: Battle,
  side: Side,
  at: Point,
  message: string,
  type: NonNullable<Battle['reports']>[number]['type'] = 'news',
  unitId?: number,
) {
  const log = (b.reports ??= [])
  if (
    (type === 'attack' || type === 'signal') &&
    log.some((e) => e.type === type && e.side === side && b.tick - e.tick < (type === 'signal' ? 25 : 70))
  )
    return
  log.push({ tick: b.tick, side, x: at.x, y: at.y, message, type, unitId })
  if (log.length > 48) log.shift()
}
export function eliminate(b: Battle, side: Side, cause: 'conquest' | 'surrender') {
  b.factions[side].defeated = true
  for (const p of b.pieces) if (p.side === side) p.hp = 0
  const living = b.factions.map((_, i) => i).filter((i) => !b.factions[i].defeated)
  if (living.length && living.every((i) => allied(b, i, living[0]))) {
    b.winner = living[0]
    b.victory = cause
  }
}
export const goods = ['food', 'wood', 'stone'] as const
export type Good = (typeof goods)[number]
export type Command =
  | { type: 'signal'; to: Point }
  | { type: 'aid'; recipient: Side; key: Material }
  | { type: 'trade'; key: Good; buy: boolean }
  | { type: 'abandon' | 'reseed' | 'autoSeed' | 'gatehouse'; id: number }
  | { type: 'deliver'; ids: number[] }
  | { type: 'bell' }
  | { type: 'special'; ids: number[]; action: 'explore' | 'deploy' | 'tradeRoute' }
  | { type: 'train'; id: number; kind: Product }
  | { type: 'cancel'; id: number; index: number }
  | { type: 'build'; ids: number[]; kind: Building; to: Point; end?: Point; append?: boolean }
  | { type: 'stance'; ids: number[]; stance: Stance }
  | { type: 'garrison'; ids: number[]; id: number; append?: boolean }
  | { type: 'unload'; id: number }
  | { type: 'power'; id: number; skill?: number }
  | { type: 'item'; id: number; slot: number; action: 'use' | 'drop' }
  | { type: 'buy'; id: number; item: number }
  | { type: 'order'; ids: number[]; order?: Order; append?: boolean; formation?: (typeof formations)[number] }
  | { type: 'resign' }
export const stepMs = 100
export const queueLimit = 20
export const batchSize = 5
export const populationCap = 200
export function shelteredCount(b: Battle, hall: Piece) {
  return occupants(b, hall).filter((p) => p.kind === 'worker' && p.hp > 0).length
}
export function population(b: Battle, side: Side) {
  let used = 0,
    limit = 0,
    queued = 0
  for (const p of b.pieces)
    if (p.side === side) {
      if (isTroop(p.kind)) used++
      if (p.kind === 'house' && p.progress === 1) limit += b.factions[side].research.includes('estates') ? 9 : 6
      if ((p.kind === 'hall' || p.kind === 'borough') && p.progress === 1 && p.hp > 0) limit += 8
      for (const k of p.queue) if (isTroop(k)) queued++
    }
  return { used, limit: Math.min(limit, populationCap), queued }
}
export const isBow = (k: Kind) => ['archer', 'bowman', 'rider', 'ranger'].includes(k)
const mounted = (k: Kind) => canExplore(k)
export function reach(b: Battle, p: Piece) {
  const f = factionOf(b, p.side)
  const { research: r, house } = f
  return (
    stats[p.kind].range +
    (promotion(f, p.kind)?.range ?? 0) +
    (isBow(p.kind) && r.includes('fletching') ? 40 : p.kind === 'catapult' && r.includes('engines') ? 75 : 0) +
    (house === 3 && isBow(p.kind) ? 30 : 0)
  )
}
export function speed(b: Battle, p: Piece) {
  const f = factionOf(b, p.side)
  const { house, research } = f
  let n = stats[p.kind].speed
  if ((mounted(p.kind) && research.includes('stirrups')) || (p.kind === 'worker' && research.includes('carts')))
    n *= 1.2
  if (house === 2 && p.kind === 'knight') n *= 1.2
  if (p.kind === 'hero') n *= 1 + bonus(f, 'pace')
  return n
}
export const chargeDistance = 100
export function charging(p: Pick<Piece, 'kind' | 'runUp'>) {
  return (p.kind === 'knight' || p.kind === 'scout') && (p.runUp ?? 0) >= chargeDistance
}
// The planned length of a match in minutes. More commanders need more time.
export const plannedMinutes = (b: Pick<Battle, 'options'>) => {
  const n = b.options.players?.length ?? 2
  return n <= 2 ? 20 : n <= 4 ? 30 : n <= 8 ? 45 : 60
}
// The part of the planned length that is over. Battles without a seed have no plan.
export const progress = (b: Pick<Battle, 'options' | 'tick'>) =>
  b.options.seed === undefined ? 1 : b.tick / 600 / plannedMinutes(b)
export function levelOf(b: Pick<Battle, 'options'>, side: Side): Level | undefined {
  const { players, difficulty } = b.options
  return players ? players[side].computer : side && difficulty !== 'Duel' ? difficulty : undefined
}
// A computer never pauses, so it gathers at half speed. Campaign missions have no seed and keep their own strength.
export const handicap = (b: Pick<Battle, 'options'>, side: Side) =>
  b.options.seed !== undefined && levelOf(b, side) ? 0.5 : 1
// The Sunspire wins a match alone, so it must wait for the last part of the planned length.
export const sunspireReady = (b: Pick<Battle, 'options' | 'tick'>) => progress(b) >= 0.8
// Town Halls resist early raids. After the planned length they weaken, so that every match ends.
export function siegePace(b: Pick<Battle, 'options' | 'tick'>) {
  const t = progress(b)
  const early = 0.1
  return t < 0.5 ? early : t < 1 ? early + (1 - early) * (2 * t - 1) : Math.min(4, 1 + (t - 1) * 6)
}
export function damage(
  b: Battle,
  p: Pick<Piece, 'side' | 'kind' | 'runUp'> &
    Partial<Pick<Piece, 'id' | 'stance' | 'moving' | 'order' | 'inspired'>>,
  t?: Piece,
  power?: number,
) {
  const f = factionOf(b, p.side)
  let n = stats[p.kind].power + (promotion(f, p.kind)?.power ?? 0)
  if (!n) return 0
  // Villagers in a hall shoot their own arrows instead. See shelteredCount.
  if (p.id && lodging[p.kind])
    for (const q of occupants(b, p))
      if (p.kind !== 'hall' || q.kind !== 'worker') n += isBow(q.kind) || q.kind === 'gunner' ? 5 : 2
  if (p.kind === 'ram' && f.research.includes('engines')) n *= 2
  if (f.research.includes('steel') && isTroop(p.kind) && p.kind !== 'worker') n += 4
  if (f.house === 1) {
    if (p.kind === 'pike' || p.kind === 'sword') n *= 1.2
    if (p.kind === 'tower') n *= 1.2
  }
  if (f.house === 4 && mounted(p.kind)) n *= 1.3
  if (f.house === 5 && ['ram', 'catapult', 'trebuchet'].includes(p.kind)) n *= 1.25
  if (p.kind === 'hero') n += 6 * (heroLevel(f) - 1) + bonus(f, 'power')
  if (f.age === 3) n *= 1.3
  if ((p.inspired ?? 0) > b.tick) n *= 1.3
  n = power ?? n
  if (t) {
    if (charging(p) && isTroop(t.kind) && !braced(t)) n *= 1.5
    if (p.kind === 'trebuchet' && !isTroop(t.kind)) n *= 5
    if (p.kind === 'gunner' && ['sword', 'pike', 'warden', 'breaker', 'skirmisher', 'sentinel'].includes(t.kind))
      n *= 2
    if (p.kind === 'skirmisher' && isBow(t.kind)) n *= 3
    if (t.kind === 'skirmisher' && isBow(p.kind)) n *= 0.4
    if (p.kind === 'pike' && mounted(t.kind)) n *= braced(p) ? 4.5 : 3
    if (p.kind === 'sentinel' && mounted(t.kind)) n *= 2
    if (p.kind === 'sword' && t.kind === 'pike') n *= 1.8
    if ((isBow(p.kind) || p.kind === 'breaker') && ['pike', 'sword', 'warden', 'sentinel'].includes(t.kind))
      n *= 1.5
    if (
      (p.kind === 'knight' || p.kind === 'lancer') &&
      ['archer', 'bowman', 'ranger', 'medic', 'nurse', 'catapult', 'ram'].includes(t.kind)
    )
      n *= 1.7
    if (p.kind === 'catapult' && !isTroop(t.kind)) n *= 4
    if (p.kind === 'ram' && !isTroop(t.kind)) n *= 9
    if (p.kind === 'breaker' && !isTroop(t.kind)) n *= 2
    if (t.kind === 'ram' && (isBow(p.kind) || !isTroop(p.kind))) n *= 0.15
    const foe = factionOf(b, t.side)
    const r = foe.research
    if (t.kind === 'hero') n -= bonus(foe, 'armor')
    if (r.includes('armor') && isTroop(t.kind) && p.kind !== 'bowman' && p.kind !== 'gunner') n -= 3
    if (
      p.kind !== 'gunner' &&
      r.includes('plate') &&
      ['warden', 'pike', 'sword', 'knight', 'rider', 'breaker', 'lancer', 'sentinel'].includes(t.kind)
    )
      n -= 5
    if ((t.warded ?? 0) > b.tick) n /= 2
    if (t.kind === 'hall') n *= siegePace(b)
  }
  return Math.max(1, Math.round(n))
}
