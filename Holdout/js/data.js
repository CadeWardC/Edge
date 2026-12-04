// Every number that sets the balance: the map, what can be built, the zombies, the places to loot and the truck.
// No DOM and no state, so the simulation, the drawing and the tests all read the same table.
export const T = 16, N = 72, C = N / 2, W = N * T;          // tile size in pixels, tiles across, centre tile, world size
export const HQX = C * T, HQY = C * T;                      // the bunker sits on the four centre tiles
export const GX = HQX, GY = (C + 1) * T + 8;                // where the truck parks
export const BUILD_R = 9;                                   // how far from the bunker you can build, in tiles
export const DAY = { secs: 70, dusk: 20 };                 // how long daylight lasts, and how long before dark the sky starts to turn


export const RES = ['cash', 'mat', 'food', 'gun', 'med', 'fuel'];
export const RES_NAME = { cash: 'cash', mat: 'materials', food: 'food', gun: 'guns', med: 'medkits', fuel: 'fuel' };
export const START = { cash: 140, mat: 60, food: 14, gun: 1, med: 1, fuel: 30 };

// Levels are arrays: [level 1, level 2, ...]. `up` is the price of going to the next level.
export const BUILD = {
  wall: { name: 'WALL', names: ['WOOD WALL', 'METAL WALL', 'CONCRETE WALL'], desc: 'Blocks the way. Reinforce it twice.', cost: { mat: 5 }, up: [{ mat: 12 }, { mat: 26 }], hp: [70, 180, 360], block: true },
  gate: { name: 'GATE', desc: 'A wall your own people walk straight through. Zombies have to break it.', cost: { mat: 8 }, up: [{ mat: 14 }, { mat: 28 }], hp: [60, 150, 300], block: true, gate: true },
  gun: { name: 'GUN TOWER', desc: 'Fast, all-round.', cost: { cash: 50, mat: 10 }, up: [{ cash: 70, gun: 1 }, { cash: 130, gun: 2 }], hp: [90, 120, 150], range: [72, 80, 90], dmg: [7, 11, 16], rate: [2.2, 2.8, 3.4], block: true },
  sniper: { name: 'SNIPER NEST', desc: 'Long range, picks the toughest.', cost: { cash: 90, mat: 15 }, up: [{ cash: 100, gun: 1 }, { cash: 170, gun: 2 }], hp: [80, 100, 120], range: [125, 145, 165], dmg: [42, 75, 120], rate: [.45, .5, .6], block: true },
  flame: { name: 'FLAMER', desc: 'Burns packs up close. Weak in rain.', cost: { cash: 80, mat: 20 }, up: [{ cash: 90, mat: 25 }, { cash: 150, mat: 45 }], hp: [100, 130, 160], range: [40, 44, 50], dmg: [16, 24, 34], block: true },
  light: { name: 'SEARCHLIGHT', desc: 'Lit zombies are seen at full range and take +25%.', cost: { cash: 40, mat: 8 }, up: [{ cash: 60, mat: 12 }], hp: [60, 80], range: [110, 150], arc: [.3, .42], block: true },
  wire: { name: 'BARBED WIRE', names: ['BARBED WIRE', 'RAZOR WIRE'], desc: 'Slows and cuts. Stops dogs dead.', cost: { mat: 4 }, up: [{ mat: 9 }], hp: [45, 110] },
  mine: { name: 'LANDMINE', desc: 'One big bang.', cost: { cash: 12, mat: 3 }, up: [], hp: [1], dmg: 75, rad: 26 },
};
export const SELL = .75;

// spd in pixels a second, dmg per hit, rate in hits a second, r is body size, wire is the speed kept on barbed wire.
export const ZOM = {
  walker: { hp: 26, spd: 16, dmg: 6, rate: 1, r: 4, cash: 3, wire: .5 },
  runner: { hp: 15, spd: 30, dmg: 4, rate: 1.2, r: 4, cash: 4, wire: .5 },
  dog: { hp: 11, spd: 46, dmg: 4, rate: 1.6, r: 4, cash: 4, wire: .22, cut: 3 },
  brute: { hp: 140, spd: 11, dmg: 16, rate: .8, r: 6, cash: 12, wire: .7 },
  butcher: { hp: 720, spd: 10, dmg: 30, rate: .8, r: 10, cash: 100, wire: .9, smash: 2, boss: 'THE BUTCHER' },
  alpha: { hp: 520, spd: 30, dmg: 14, rate: 1.5, r: 9, cash: 100, wire: .45, cut: 2, boss: 'THE ALPHA HOUND' },
  colossus: { hp: 1500, spd: 9, dmg: 45, rate: .7, r: 13, cash: 150, wire: 1, smash: 2.5, boss: 'THE COLOSSUS' },
  warden: { hp: 130, spd: 22, dmg: 12, rate: .9, r: 7, cash: 30, wire: .8 },      // guards a radio part, indoors
};
// The boss of every fifth round, in turn, each time around half as tough again.
export const BOSSES = ['butcher', 'alpha', 'colossus'];
export const BOSS_GROW = 1.5;

// Places on the map. `loot` weighs what a crate holds, `n` is how many crates, `guards` multiplies the lurkers.
export const POI = {
  clinic: { name: 'CLINIC', icon: 'med', roof: '#f4f4f4', wall: '#94b0c2', loot: { med: 5, food: 2, cash: 1 }, n: 5 },
  gunshop: { name: 'GUN SHOP', icon: 'gun', roof: '#b13e53', wall: '#c28a52', loot: { gun: 4, cash: 3 }, n: 4 },
  hardware: { name: 'HARDWARE', icon: 'mat', roof: '#ef7d57', wall: '#94b0c2', loot: { mat: 7, fuel: 1 }, n: 6 },
  military: { name: 'CHECKPOINT', icon: 'star', roof: '#257179', wall: '#566c86', loot: { gun: 3, mat: 2, med: 2, fuel: 2 }, n: 6, guards: 2 },
  gas: { name: 'GAS STATION', icon: 'fuel', roof: '#ffcd75', wall: '#f4f4f4', loot: { fuel: 5, cash: 2, food: 1 }, n: 5 },
  market: { name: 'MARKET', icon: 'food', roof: '#41a6f6', wall: '#c28a52', loot: { food: 7, cash: 2 }, n: 6 },
};
export const CRATE = { cash: 30, mat: 14, food: 6, gun: 1, med: 1, fuel: 25 };   // what one crate is worth at camp

export const CAR = { cost: { cash: 140, mat: 20 }, hp: 100, tank: 100, cap: 6, spd: 100, burn: .04, fuelCost: { cash: 20 }, fuelBuy: 25 };
export const CARUP = {
  ram: { name: 'RAM PLOW', desc: 'Smash through zombies unharmed.', cost: [{ cash: 90, mat: 25 }] },
  armor: { name: 'ARMOR PLATING', desc: '+50 hull, 25% less damage.', cost: [{ cash: 70, mat: 30 }, { cash: 120, mat: 50 }] },
  lights: { name: 'HEADLIGHTS', desc: 'Full speed and quick looting at night.', cost: [{ cash: 60, mat: 10 }] },
  cargo: { name: 'CARGO RACK', desc: '+4 cargo space.', cost: [{ cash: 80, mat: 20 }, { cash: 130, mat: 35 }] },
  tank: { name: 'BIG TANK', desc: '+60 fuel capacity.', cost: [{ cash: 60, mat: 15 }] },
};
export const MED_HEAL = 80;

// A player on foot: how fast they walk, how far and how hard they shoot, how quickly they patch up what they stand
// next to, how close they must be to climb into the truck, and how long they lie there when they go down (longer with friends, who can get them up), and how fast they crawl.
export const PLAYER = { hp: 100, spd: 50, fix: 9, reach: 26, down: 8, downMp: 14, crawl: 14, revive: 2.5, bag: 4 };


// What a player carries, one at a time. dmg is per hit, rate in hits a second, noise is what each one adds to the
// meter that sizes the next wave. Bought at the camp or found in a crate; once the camp has one, anyone can take it.
export const WEAPON = {
  pistol: { name: 'PISTOL', desc: 'What everybody starts with.', dmg: 9, rate: 2.2, range: 74, noise: .25 },
  bat: { name: 'SPIKED BAT', desc: 'Hits up to three at arm\'s length and knocks them back.', cost: { cash: 40, mat: 5 }, dmg: 20, rate: 1.7, range: 22, noise: 0, melee: true, kb: 9 },
  crossbow: { name: 'CROSSBOW', desc: 'A long reach and a hard hit, slow to load.', cost: { cash: 90, mat: 10 }, dmg: 32, rate: .85, range: 105, noise: 0 },
  shotgun: { name: 'SHOTGUN', desc: 'A wide blast that throws them back.', cost: { cash: 120, gun: 1 }, dmg: 15, rate: 1, range: 54, noise: 1.1, cone: .6, kb: 6 },
  rifle: { name: 'ASSAULT RIFLE', desc: 'Fast and far.', cost: { cash: 170, gun: 2 }, dmg: 12, rate: 4, range: 90, noise: .4 },
  flamer: { name: 'FLAMETHROWER', desc: 'Burns a crowd up close. Weak in rain.', cost: { cash: 150, fuel: 20 }, dmg: 7.5, rate: 5, range: 42, noise: .08, flame: true },
};
// Things to throw. The camp shares one stock of each.
export const THROW = {
  molotov: { name: 'MOLOTOV', desc: 'A pool of fire.', cost: { cash: 25, fuel: 5 }, rad: 24, secs: 6, dps: 16 },
  decoy: { name: 'NOISEMAKER', desc: 'Drags zombies to the spot.', cost: { cash: 20, mat: 4 }, rad: 120, secs: 8 },
  flare: { name: 'FLARE', desc: 'Lights the dark: +25% damage in its glow.', cost: { cash: 15 }, rad: 76, secs: 16 },
};
export const THROW_R = 120, START_THROW = { molotov: 1, decoy: 1, flare: 1 };
// The way out: three radio parts from the places, a tower at the camp, and one last night until the helicopter.
export const RADIO = { parts: 3, cost: { cash: 150, mat: 40 }, secs: 100, weight: 4 };
// Kills in a row fill the rage bar; full, it makes a player faster on their feet and on the trigger for a while.
export const RAGE = { kill: .125, hold: 3, fade: .3, secs: 6, spd: 1.3, rate: 1.6 };
export const COIN = { secs: 10, reach: 14, pull: 36, now: .6 };       // `now` is the share of a kill's cash paid at once; as much again lies on the ground
export const NOISE = { truck: .02, boom: 4, low: .8, high: 1.4, keep: .4 };