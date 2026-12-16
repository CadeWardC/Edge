# Salvo

A tank duel, a turn at a time: draw back, let go, and mind the wind. It runs in the browser, installs as an app
(PWA) and works offline. Against the computer, two players passing one phone, or up to four friends in a room,
each on their own phone.

![Aiming a shot across the Volcano](docs/screenshot.png)

## A turn

Put a finger anywhere and draw it back, like a catapult: the gun points the other way, and the further you pull
the harder it fires. Dots show the start of the shell's path. Let go to fire; let go with hardly any pull to
cancel. The wind changes every turn and pushes the shell all the way. A shell hurts most with a direct hit and
less the further off it lands, and it takes a bite out of the ground, so a tank can be dug out from under.
The last tank standing wins.

Before you fire you can drive: hold ◀ or ▶ at the bottom (or the arrow keys) to go forward or back. The bar
above the buttons is the fuel for this turn; it is full again next turn. A steep bank, a steel wall or another
tank stops you.

## Tanks

Each has one trick, on the button at the bottom. Using it does not cost your shot, but it takes a few turns to
come back.

| Tank | Armour | Drives | Trick |
| --- | --- | --- | --- |
| **Bulldog** | 130 | 10 m | **Brace:** take half damage until your next turn. |
| **Hornet** | 85 | 22 m | **Dash:** a quick 15 m left or right, on top of the driving, whatever the slope. |
| **Bertha** | 105 | 12 m | **Cluster:** the next shell splits into three at the top of its arc. |
| **Longbow** | 95 | 15 m | **Sight:** see the whole path of this shot before you let go. |
| **Patch** | 100 | 15 m | **Repair:** mend 25 armour, and still fire. |
| **Ember** | 100 | 15 m | **Napalm:** the next shell leaves the ground burning where it lands. |

## Guns

Any tank can carry any of the twenty-four. In the garage, ‹ and › step back and forth through them, and a tap on
the name opens the whole list.

| Gun | |
| --- | --- |
| **Cannon** | A plain, honest shell. |
| **Howitzer** | A bigger bang that does not carry as far. |
| **Twin gun** | Two smaller shells, one just behind the other. |
| **Bouncer** | Skips off the ground once before it goes off. |
| **Driller** | Burrows in first: a huge crater, a lighter blow. |
| **Railgun** | Fast and nearly flat. Wind and gravity hardly touch it, but hills do. |
| **Scatter** | Three shells in a fan: one near, one far, one between. |
| **Grapeshot** | Six pellets in a tight spray. Fearsome up close. |
| **Flak** | Bursts into five at the top of its arc and rains down. |
| **Blockbuster** | Slow, short and enormous. Do not drop it near yourself. |
| **Needle** | A terrible blow on a direct hit, and next to nothing for a near miss. |
| **Firebomb** | A small bang that leaves the ground burning. |
| **Mudslinger** | Throws up a hill where it lands instead of a hole. |
| **Roller** | Lands, then rolls downhill until it meets a tank or runs out of slope. |
| **Jackhammer** | Goes off three times, hopping on between. |
| **Popcorn** | Bursts where it lands and throws four bomblets out around it. |
| **Air strike** | A flare: four bombs fall from the sky where it lands. |
| **Seeker** | Steers towards the nearest enemy on the way down. |
| **Piercer** | Bores through a good 15 m of hill before it goes off. |
| **Thumper** | A light blow that shoves tanks away: off a ledge, or into the lava. |
| **Leech** | Mends your own armour by over half the damage it does. |
| **Jammer** | Tanks caught in it cannot drive or use their trick next turn. |
| **Corroder** | A light blow, then armour eats away for three turns. |
| **Jump jet** | A light blow, and your tank arrives where it lands. |

## Maps

| Map | What is in it |
| --- | --- |
| **Green Hills** | Rolling country and a light breeze. |
| **The Pillar** | A tower of rock between you. Go over it, or go through it. |
| **Scrapyard** | Steel walls that nothing dents, and fuel drums that go up when hit. |
| **Frozen Lake** | Shells skip off the ice, and the wind is fierce. |
| **The Moon** | Low gravity, no wind at all, and rocks hanging in the sky. |
| **The Volcano** | Pools of lava that burn a tank sitting in them, and rocks falling from the sky. |

## With friends

**Play with friends** opens a room. One player hosts and shares its four-letter code; up to three more join.
Everyone picks a tank and a gun in the room, and the host picks the map. A turn lasts 45 seconds at most. If
someone leaves, their tank is out and the game goes on.

Phones talk to each other directly (WebRTC, through [PeerJS](https://peerjs.com/)'s free broker to find each
other); there is no server of our own.

## The code

| | |
| --- | --- |
| `js/sim.js` | The rules: tanks, guns, maps, driving, shells, craters, the computer's aim. No screen needed. |
| `js/draw.js` | Drawing the land, the tanks and the shots. |
| `js/main.js` | Aiming, driving, the run of a turn, the menus, rooms. |
| `js/net.js` | Rooms over PeerJS. |
| `test/` | `node Salvo/test/sim.test.mjs` fights whole games on every map; `assets.test.mjs` checks every file the game loads is there. |
