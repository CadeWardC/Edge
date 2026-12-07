// Every number that sets the balance: the map, what can be built, the zombies, the places to loot and the truck.
// No DOM and no state, so the simulation, the drawing and the tests all read the same table.
export const T = 16, N = 176, C = N / 2, W = N * T;          // tile size in pixels, tiles across, centre tile, world size
export const HQX = C * T, HQY = C * T;                      // the bunker sits on the four centre tiles
export const GX = HQX, GY = (C + 1) * T + 8;                // where the truck parks
export const BUILD_R = 9;                                   // how far from the bunker you can build, in tiles
export const DAY = { secs: 300, dusk: 45 };                 // how long daylight lasts, and how long before dark the sky starts to turn
// A night lasts until morning, longer as the rounds climb, and they come in pushes with a breath between them.
// Once the last of them is dead the rest of the night is quiet, and dawn is only `calm` seconds away.
export const NIGHT = { secs: 110, more: 6, max: 170, pushes: 3, span: .72, calm: 10, mul: 1.6, hp: 1.2 };


// Scrap builds and makes, food feeds, ammo shoots. Gears are the fourth thing, and the camp cannot make them: they
// come out of the places, the supply drops and the nests, and everything past the basics is paid for in them.
export const RES = ['scrap', 'food', 'ammo'];
export const RES_NAME = { scrap: 'scrap', food: 'food', ammo: 'ammo', fuel: 'fuel', gear: 'gears' };
export const START = { scrap: 150, food: 14, ammo: 60, gear: 0 };

// Levels are arrays: [level 1, level 2, ...]. `up` is the price of going to the next level.
export const BUILD = {
  wall: { secs: 3, name: 'WALL', names: ['WOOD WALL', 'METAL WALL', 'CONCRETE WALL'], desc: 'Blocks the way. Reinforce it twice.', cost: { scrap: 5 }, up: [{ scrap: 12 }, { scrap: 26 }], hp: [70, 180, 360], block: true },
  gate: { secs: 4, name: 'GATE', desc: 'A wall your own people walk straight through. Zombies have to break it.', cost: { scrap: 8 }, up: [{ scrap: 14 }, { scrap: 28 }], hp: [60, 150, 300], block: true, gate: true },
  gun: { secs: 8, name: 'GUN TOWER', desc: 'Fast, all-round.', cost: { scrap: 25 }, up: [{ scrap: 32 }, { scrap: 60, gear: 1 }], hp: [90, 120, 150], range: [72, 80, 90], dmg: [7, 11, 16], rate: [2.2, 2.8, 3.4], block: true },
  sniper: { needs: 'shop', secs: 10, name: 'SNIPER NEST', desc: 'Long range, picks the toughest.', cost: { scrap: 42, gear: 1 }, up: [{ scrap: 44, gear: 1 }, { scrap: 75, gear: 2 }], hp: [80, 100, 120], range: [125, 145, 165], dmg: [42, 75, 120], rate: [.45, .5, .6], block: true },
  flame: { needs: 'shop', secs: 10, name: 'FLAMER', desc: 'Burns packs up close. Weak in rain.', cost: { scrap: 44, gear: 1 }, up: [{ scrap: 52, gear: 1 }, { scrap: 90, gear: 2 }], hp: [100, 130, 160], range: [40, 44, 50], dmg: [16, 24, 34], block: true },
  light: { needs: 'shop', secs: 6, name: 'SEARCHLIGHT', desc: 'Lit zombies are seen at full range and take +25%.', cost: { scrap: 20 }, up: [{ scrap: 30 }], hp: [60, 80], range: [110, 150], arc: [.3, .42], block: true },
  fire: { secs: 3, name: 'CAMPFIRE', desc: 'Light in the dark: what comes near is seen. Sit by it and wounds close.', cost: { scrap: 10 }, up: [], hp: [40], light: 64, warm: 40, heal: 3 },
  wire: { secs: 2, name: 'BARBED WIRE', names: ['BARBED WIRE', 'RAZOR WIRE'], desc: 'Slows and cuts. Stops dogs dead.', cost: { scrap: 4 }, up: [{ scrap: 9 }], hp: [45, 110] },
  mine: { secs: 2, name: 'LANDMINE', desc: 'One big bang.', cost: { scrap: 6 }, up: [], hp: [1], dmg: 75, rad: 26, needs: 'shop' },
  shop: { secs: 10, name: 'WORKSHOP', desc: 'Unlocks snipers, flamers, searchlights and mines, and the bigger weapons at the bench.', cost: { scrap: 25, gear: 2 }, up: [], hp: [140], block: true, one: true },
  garage: { secs: 12, name: 'GARAGE', desc: 'Where the truck is built, parked, fuelled and upgraded. Tap it once it stands.', cost: { scrap: 20 }, up: [], hp: [160], block: true, one: true },
};
export const SELL = .75;

// spd in pixels a second, dmg per hit, rate in hits a second, r is body size, wire is the speed kept on barbed wire.
export const ZOM = {
  walker: { hp: 26, spd: 16, dmg: 6, rate: 1, r: 4, drop: 1, wire: .5 },
  runner: { hp: 15, spd: 30, dmg: 4, rate: 1.2, r: 4, drop: 1, wire: .5 },
  dog: { hp: 11, spd: 46, dmg: 4, rate: 1.6, r: 4, drop: 1, wire: .22, cut: 3 },
  brute: { hp: 140, spd: 11, dmg: 16, rate: .8, r: 6, drop: 4, wire: .7 },
  butcher: { hp: 720, spd: 10, dmg: 30, rate: .8, r: 10, drop: 30, wire: .9, smash: 2, boss: 'THE BUTCHER' },
  alpha: { hp: 520, spd: 30, dmg: 14, rate: 1.5, r: 9, drop: 30, wire: .45, cut: 2, boss: 'THE ALPHA HOUND' },
  colossus: { hp: 1500, spd: 9, dmg: 45, rate: .7, r: 13, drop: 45, wire: 1, smash: 2.5, boss: 'THE COLOSSUS' },
  screamer: { hp: 18, spd: 20, dmg: 3, rate: 1, r: 4, drop: 2, wire: .5, scream: 230 },      // wanders by day: when it sees you, every wanderer in earshot comes
  bloater: { hp: 70, spd: 12, dmg: 8, rate: .8, r: 6, drop: 3, wire: .6, burst: { rad: 30, dmg: 28 } },      // comes at night: bursts when it dies, over friend and foe alike
  nest: { hp: 240, spd: 0, dmg: 0, rate: 1, r: 9, drop: 20, wire: 1, still: true, gear: 3 },      // a nest out in the country: it does not move, and while it stands the nights are worse
  warden: { hp: 130, spd: 22, dmg: 12, rate: .9, r: 7, drop: 9, wire: .8 },      // guards a radio part, indoors
};
// The boss of every fifth round, in turn, each time around half as tough again.
export const BOSSES = ['butcher', 'alpha', 'colossus'];
export const BOSS_GROW = 1.5;

// Places on the map. `loot` weighs what a crate holds, `n` is how many crates, `guards` multiplies the lurkers.
export const POI = {
  clinic: { name: 'CLINIC', icon: 'med', roof: '#f4f4f4', wall: '#94b0c2', loot: { band: 4, food: 2, ammo: 1, gear: 1 }, n: 5 },
  gunshop: { name: 'GUN SHOP', icon: 'gun', roof: '#b13e53', wall: '#c28a52', loot: { ammo: 5, scrap: 2, gear: 2 }, n: 4 },
  hardware: { name: 'HARDWARE', icon: 'mat', roof: '#ef7d57', wall: '#94b0c2', loot: { scrap: 6, ammo: 1, fuel: 1, gear: 3 }, n: 6 },
  military: { name: 'CHECKPOINT', icon: 'star', roof: '#257179', wall: '#566c86', loot: { ammo: 4, scrap: 2, band: 1, food: 1, fuel: 1, gear: 3 }, n: 6, guards: 2 },
  gas: { name: 'GAS STATION', icon: 'fuel', roof: '#ffcd75', wall: '#f4f4f4', loot: { fuel: 5, scrap: 2, food: 1, gear: 2 }, n: 5 },
  market: { name: 'MARKET', icon: 'food', roof: '#41a6f6', wall: '#c28a52', loot: { food: 7, scrap: 2, gear: 1 }, n: 6 },
};
export const CRATE = { scrap: 14, food: 6, ammo: 24, fuel: 60, gear: 2 };   // what one crate is worth at camp

export const CAR = { cost: { scrap: 20 }, fill: 6, fuel0: 100, hp: 100, tank: 100, cap: 6, seats: 4, spd: 62, turn: 1.3, burn: .016 };
export const CARUP = {
  ram: { name: 'RAM PLOW', desc: 'Smash through zombies unharmed.', cost: [{ scrap: 50, gear: 2 }] },
  armor: { name: 'ARMOR PLATING', desc: '+50 hull, 25% less damage.', cost: [{ scrap: 50, gear: 1 }, { scrap: 85, gear: 2 }] },
  lights: { name: 'HEADLIGHTS', desc: 'Full speed and quick looting at night.', cost: [{ scrap: 28, gear: 1 }] },
  cargo: { name: 'CARGO RACK', desc: '+4 cargo space.', cost: [{ scrap: 44, gear: 1 }, { scrap: 75, gear: 2 }] },
  tank: { name: 'BIG TANK', desc: '+60 fuel capacity.', cost: [{ scrap: 33, gear: 1 }] },
};
// Made at the workbench: a bandage for yourself, a box of bullets, a patch for the bunker.
export const BAND = { cost: { scrap: 6 }, heal: 50, start: 1 };
export const AMMO = { cost: { scrap: 8 }, n: 20 };
export const MEND = { cost: { scrap: 15 }, heal: 80 };
export const BENCH_R = 60;                                  // how close to the bunker the workbench is in reach

// A player on foot: how fast they walk, how far and how hard they shoot, how quickly they patch up what they stand
// next to, how close they must be to climb into the truck, and how long they lie there when they go down (longer with friends, who can get them up), and how fast they crawl.
export const PLAYER = { hp: 100, spd: 36, work: 34, fix: 9, reach: 26, down: 8, downMp: 14, crawl: 14, revive: 2.5, bag: 4, ammo: 60, slots: 8, stack: 3 };      // slots: what the pack holds; a weapon, a loot crate, or up to `stack` of one small thing each take one


// What a player carries, one at a time. dmg is per hit, rate in hits a second, noise is what each one adds to the
// meter that sizes the next wave. Bought at the camp or found in a crate; once the camp has one, anyone can take it.
export const WEAPON = {
  pistol: { name: 'PISTOL', desc: 'What everybody starts with.', use: 1, dmg: 9, rate: 2.2, range: 74, noise: .25 },
  bat: { name: 'SPIKED BAT', desc: 'Hits up to three at arm\'s length and knocks them back.', cost: { scrap: 15 }, dmg: 20, rate: 1.7, range: 22, noise: 0, melee: true, kb: 9 },
  crossbow: { name: 'CROSSBOW', desc: 'A long reach and a hard hit, slow to load.', cost: { scrap: 35 }, use: 1, dmg: 32, rate: .85, range: 105, noise: 0 },
  shotgun: { needs: 'shop', name: 'SHOTGUN', desc: 'A wide blast that throws them back.', cost: { scrap: 50, gear: 2 }, use: 2, dmg: 15, rate: 1, range: 54, noise: 1.1, cone: .6, kb: 6 },
  rifle: { needs: 'shop', name: 'ASSAULT RIFLE', desc: 'Fast and far.', cost: { scrap: 80, gear: 3 }, use: 1, dmg: 12, rate: 4, range: 90, noise: .4 },
  flamer: { needs: 'shop', name: 'FLAMETHROWER', desc: 'Burns a crowd up close. Weak in rain.', cost: { scrap: 60, gear: 3 }, use: .25, dmg: 7.5, rate: 5, range: 42, noise: .08, flame: true },
};
// Things to throw. The camp shares one stock of each.
// What is left when the bullets are gone.
export const KNIFE = { name: 'KNIFE', dmg: 9, rate: 1.6, range: 18, noise: 0, melee: true, kb: 4 };
export const THROW = {
  molotov: { name: 'MOLOTOV', desc: 'A pool of fire.', cost: { scrap: 10 }, rad: 24, secs: 6, dps: 16 },
  decoy: { name: 'NOISEMAKER', desc: 'Drags zombies to the spot.', cost: { scrap: 8 }, rad: 120, secs: 8 },
  flare: { name: 'FLARE', desc: 'Lights the dark: +25% damage in its glow.', cost: { scrap: 5 }, rad: 76, secs: 16 },
};
export const THROW_R = 120, START_THROW = { molotov: 1, decoy: 0, flare: 0 }, STASH_THROW = { molotov: 0, decoy: 1, flare: 1 };      // what each player sets out with, and what waits in the stash at the bunker
// The way out: three radio parts from the places, a tower at the camp, and one last night until the helicopter.
export const RADIO = { parts: 3, cost: { scrap: 80, gear: 4 }, secs: 130, weight: 4 };
// Kills in a row fill the rage bar; full, it makes a player faster on their feet and on the trigger for a while.
export const RAGE = { kill: .125, hold: 3, fade: .3, secs: 6, spd: 1.3, rate: 1.6 };
export const COIN = { secs: 22, reach: 14, pull: 36, bag: 120 };       // scrap a kill leaves on the ground, and how long a dropped bag lies there
export const NOISE = { truck: .02, boom: 4, low: .8, high: 1.4, keep: .4 };
// The country around the camp, a quarter each: how thick the trees stand, what lies about, and how many of them wander there.
export const REGION = [
  { name: 'THE WOODS', trees: .3, tint: 'rgba(16,60,44,.3)', find: { scrap: 2, food: 3, ammo: 1, band: 1 }, roam: 1.3 },
  { name: 'THE FIELDS', trees: .03, tint: 'rgba(214,190,96,.2)', find: { scrap: 1, food: 6, ammo: 1, band: 1 }, roam: .6 },
  { name: 'OLD TOWN', trees: .05, tint: 'rgba(96,98,122,.3)', find: { scrap: 5, food: 1, ammo: 3, band: 1 }, roam: 1.5 },
  { name: 'THE MARSH', trees: .12, tint: 'rgba(40,96,120,.28)', find: { scrap: 1, food: 1, ammo: 2, band: 3 }, roam: 1 },
];
export const FIND = { scrap: 6, food: 2, ammo: 12, band: 1, n: 80, keep: 55 };      // what one small find is worth, how many lie about at first and how many each morning tops up to
export const ROAM = { base: 28, round: 4, max: 66, see: 60, keep: 90, hear: 200, rush: 1.1, join: 24 * 16 };   // the ones that wander: how many, how far they see, and how far a shot carries
// The people of the camp. Each has a job: on WATCH they shoot from the bunker; a BUILDER walks out to put up what is
// marked and mend what is broken; a COOK makes the food go further and patches people up at the bunker far faster.
// A SCOUT is gone all day and comes home at dusk with what they could carry: the plain things, never gears.
export const JOBS = { watch: { name: 'ON WATCH', desc: 'Shoots from the bunker, safe inside' }, builder: { name: 'BUILDER', desc: 'Puts up what you mark out and mends what is broken' }, cook: { name: 'COOK AND MEDIC', desc: 'Food goes a quarter further; you heal far faster at the bunker' }, scout: { name: 'SCOUT', desc: 'Out all day, home at dusk with scrap, food or ammo' } };
export const SCOUT = { loot: { scrap: 5, food: 3, ammo: 3 }, got: { scrap: 12, food: 5, ammo: 16 }, miss: .15, day: .5 };      // what a scout may bring, how much of it, how often they come back with nothing, and how much of the day they must have been out
export const CREW = { hp: 40, spd: 30, down: 45, revive: 2.5, fix: 7, cook: .25, cooks: 2, heal: 8, see: 44 };
export const TREE = { scrap: 3, hits: 3, reach: 30, noise: 1.5, hear: 150 };      // an axe to a tree: what it gives, how many clean swings, and how far the chopping carries
export const WOUND = { chance: .22, hard: .5, rate: 1.2, floor: 12 };      // a bite may open a wound: it bleeds you down to the floor until it is bandaged or you sit by a fire
export const SNEAK = { push: .6, seen: .5, behind: .55, steps: 44, kill: 3 };   // creeping: how far the stick may be pushed, how much less they see of you, less again from behind; how far running feet carry; and what a blade does to one that has not noticed
// Out in the country, one to a quarter: a nest. Each one standing makes every night bigger; burn it out and what
// was in it is yours. `base` is a night with no nests at all, `each` what one adds; after a boss one grows back.
export const NEST = { n: 4, base: .85, each: .08, far: 30, guards: 3, hear: 160 };
// Most mornings something comes down on a parachute, somewhere out there, and is gone by dark. The dead saw it too.
export const DROP = { got: { gear: 3, scrap: 20, ammo: 24, food: 4 }, far: 24, pack: 4, hear: 330 };
// Kit for everybody at the camp, made at the bench out of gears. Once made, every player has it.
export const KIT = {
  frame: { name: 'PACK FRAMES', desc: 'Two more slots in every pack', cost: { gear: 3, scrap: 25 }, slots: 2 },
  boots: { name: 'GOOD BOOTS', desc: 'Everybody walks an eighth faster', cost: { gear: 2, scrap: 20 }, spd: 1.125 },
  vest: { name: 'PADDED VESTS', desc: 'Bites and blows hurt a quarter less', cost: { gear: 3, scrap: 30 }, dmg: .75 },
  pouch: { name: 'AMMO POUCHES', desc: '40 more rounds in your pockets', cost: { gear: 2, scrap: 20 }, ammo: 40 },
};
