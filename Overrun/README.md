# Overrun

Four survivors, seen from above, shooting their way from one safe room to the next while a horde does its best to
stop them. Ten campaigns of five chapters each. It runs in the browser, installs as an app (PWA) and works offline.
Alone with three bots, or with up to three friends in a room, each on their own phone.

![A swamp crossing in the rain, a hospital basement, a market and the end of a chapter](docs/screenshot.png)

## The controls

| | |
| --- | --- |
| **Move** | Left thumb, anywhere on the left half. Keyboard: WASD. |
| **Aim and shoot** | Right thumb: drag and you fire that way. Mouse: point and hold the button. |
| **Shove** | A quick tap on the right half, the Shove button, Space or the right mouse button. It knocks back whatever is on you and frees a pinned friend. |
| **Use** (E) | Hold it: lift a fallen friend, work a switch, take the gun at your feet, pick up what the chapter asks for. |
| **Heal** (H), **Throw** (G), **Swap** (Q) | Appear when you have something to heal with, throw or swap to. Tap the ammo counter (R) to reload. |

## The fifty chapters

| Campaign | Where | What is different there |
| --- | --- | --- |
| **Last Train** | Tenements, the metro, a market, a goods yard | Trains still run on the tracks you have to cross |
| **Quarantine** | A hospital, from admissions down to the incinerator | Sleepers that wake at noise, cold storage, gas |
| **Drowned County** | Levees, cane fields, a boardwalk, a ferry | A storm, fog, and a flood rising behind you |
| **Deep Shift** | A mining town and the mine under it | The dark, a nest, and a way out that has to be blasted |
| **Whiteout** | A mountain road up to a radio relay | Cold that kills away from a fire, fog, an avalanche |
| **Salt Line** | A promenade, a cannery, a port, a freighter | Sea fog, gas, a storm |
| **Hard Border** | A checkpoint, a bunker, a motor pool, an airstrip | Shelling and blackouts |
| **Night Shift** | A mall, a car park, a library, a broadcast tower | The dark, sleepers, lightning |
| **Burn Season** | A forest on fire, down to a lake | The fire front follows you |
| **Ground Zero** | The exclusion zone, where it started | Spores, nests, gas, and the thing at the middle |

Each chapter is its own place with its own jobs before the safe room: fetch fuel, fuses or a keycard, hold while a
gate grinds open, walk a cart or a truck through, defend a machine, burn nests, bring down something enormous, or
get out before the timer does. The fifth chapter of a campaign is a finale. The layout of a chapter is always the
same; where the infected and the supplies are is not.

**The infected.** Walkers and crawlers in bulk, and eleven that take thought: the Lunger pins one survivor, the
Weaver reels one in, the Bull carries one off, the Howler calls a horde, the Burster brings one down on whoever it
bursts over, the Retcher spits pools of acid, the Shade hunts whoever wanders off, the Shellback only dies from
behind or by fire, Nests keep hatching until they burn, and the Brute and the Mother are a job for all four of you.
Each has its own sound just before it turns up.

**The guns.** A pistol that never runs dry, and one bigger gun: magnum, SMG, shotgun, rifle, auto shotgun, hunting
rifle, crossbow (silent), machine gun, flamethrower, grenade launcher, arc gun or chainsaw. Beeper bombs, firebombs
and stun grenades to throw; first aid kits, painkillers and adrenaline to heal with.

**The director.** The horde comes when things are going well and backs off when they are not, and always comes when
you make a racket. Four difficulties, Easy to Nightmare.

## What is kept

On each phone: which chapters you have cleared and on what difficulty, your best time for each, and the run you are
in the middle of. Finish a chapter and **Continue** on the menu takes the team into the next with the guns, ammo
and wounds they had. Nothing is kept anywhere else; there are no accounts.

## With friends

**Play with friends** opens a room. One player hosts and shares its four-letter code; up to three more join, before
the start or halfway through a chapter (they take over a bot). If someone drops out a bot plays on for them. The
host picks the campaign, chapter and difficulty, and the host's phone runs the fight: if the host leaves, or puts
the game in the background, it stops for everyone. Progress is saved on the host's phone.

The phones talk to each other directly (WebRTC, through [PeerJS](https://peerjs.com/)' free broker to find each
other), so everyone needs to be online, though not in the same place.

## How it is put together

| File | What is in it |
| --- | --- |
| `js/gen.js` | Builds a chapter's ground from a seed: fourteen kinds of place (streets, caves, mazes, swamps, ships…) chained together through gates |
| `js/maps.js` | The ten campaigns: each chapter's places, its troubles and the list of jobs |
| `js/sim.js` | The fight, thirty times a second: survivors, guns, the infected, the director, the jobs. No screen needed |
| `js/bot.js` | The computer's survivors |
| `js/wire.js` | What the host sends the other phones, and how they read it |
| `js/draw.js` | Painting it |
| `js/main.js` | Controls, menus, sound, rooms |
| `js/net.js` | Rooms over PeerJS (`?net=local` joins tabs of one browser instead, for testing) |

```sh
node Overrun/test/sim.test.mjs      # builds all fifty chapters and has bots play every one to the end
node Overrun/test/assets.test.mjs   # every file the page asks for exists
python3 -m http.server 8000 --directory Overrun   # then open http://localhost:8000
```
