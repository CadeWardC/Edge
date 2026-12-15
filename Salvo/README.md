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

## Tanks

Each has one trick, on the button at the bottom. Using it does not cost your shot, but it takes a few turns to
come back.

| Tank | Armour | Trick |
| --- | --- | --- |
| **Bulldog** | 130 | **Brace:** take half damage until your next turn. |
| **Hornet** | 85 | **Dash:** drive a good way left or right before you fire. |
| **Bertha** | 105 | **Cluster:** the next shell splits into three at the top of its arc. |
| **Longbow** | 95 | **Sight:** see the whole path of this shot before you let go. |
| **Patch** | 100 | **Repair:** mend 25 armour, and still fire. |
| **Ember** | 100 | **Napalm:** the next shell leaves the ground burning where it lands. |

## Guns

Any tank can carry any gun.

| Gun | |
| --- | --- |
| **Cannon** | A plain, honest shell. |
| **Howitzer** | A bigger bang that does not carry as far. |
| **Twin gun** | Two smaller shells, one just behind the other. |
| **Bouncer** | Skips off the ground once before it goes off. |
| **Driller** | Burrows in first: a huge crater, a lighter blow. |
| **Railgun** | Fast and nearly flat. Wind and gravity hardly touch it, but hills do. |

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
| `js/sim.js` | The rules: tanks, guns, maps, shells, craters, the computer's aim. No screen needed. |
| `js/draw.js` | Drawing the land, the tanks and the shots. |
| `js/main.js` | Aiming, the run of a turn, the menus, rooms. |
| `js/net.js` | Rooms over PeerJS. |
| `test/` | `node Salvo/test/sim.test.mjs` fights whole games on every map; `assets.test.mjs` checks every file the game loads is there. |
