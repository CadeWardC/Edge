# Belay

A climbing game for 1 to 4 players that runs in the browser and installs as an app (PWA). The climbers are tied
together with rope on a wall that never ends, and a storm climbs after them. The score is how high the team gets.

![Belay on a phone](docs/screenshot.png)

- **Alone** you climb beside a **computer partner**: you have one climber and the whole screen, and the partner
  holds the rope while you are in the air, climbs when you are on a hold, waits on the ledge so the team can camp,
  comes back towards you when the rope leaves you no move, and picks its own gear. Or pick **two thumbs** on the
  menu and climb with two climbers yourself: the left half of the screen moves one, the right half the other.
- **Together**, 2 to 4 people on their own phones get one climber each on the same rope. The host can fill empty
  places with computer climbers.
- **Swipe** to leap from a hold, **press a thumb down** in the air to catch the next one, **tap** to let go and hang
  on the rope, and swipe while hanging to kick off the wall and swing.
- **Clean catches** are the skill of it: press just before the hold (within a fifth of a second), not long before.
  A clean catch gives strength back and adds a spark of **flow**; each spark, up to five, makes that climber's jumps
  harder. A late catch costs strength and puts the flow out, and a press that catches nothing spoils the next.
- Whoever is holding on catches whoever falls. Holding a partner's weight uses up strength; hanging on the rope, or
  everyone being on a hold, brings it back.
- **Gems** sit away from the easy line of holds. Every 40 m there is a ledge: get the whole team onto it and the
  storm waits while each player picks one piece of **gear** for nothing (longer rope, chalk, spring legs, helmets
  and so on) and the team's gems buy more. A run is a new wall every time.
- **Things to pick up** besides gems: a ruby is three gems, a chalk ball gives everyone their strength back, and
  a flare beats the storm back and holds it still for six seconds.
- **Updrafts** are columns of rising air that carry anyone in the air up through them.
- **Goals**: the team always has three (clean catches, falls caught on the rope, updrafts ridden and so on).
  Each one done pays gems, and a new, bigger one takes its place at the next camp. The end of a climb lists what
  the team did.
- Holds: cracked ones crumble, icy shards wear you out, green **springs** launch a jump a third harder, and purple
  ones **slide** from side to side with whoever is on them. Higher up there are falling rocks and gusts of wind.
- **Today's wall** is one wall for everybody, new each day, with a best of its own.
- **Offline**: after the first visit the game is cached and climbing alone needs no connection.

## Play it

It is published with the other games (see [Arcade](../Arcade/README.md)) at `https://<user>.github.io/<repo>/Belay/`.
Locally, from the repository root:

```sh
python3 -m http.server 8000 --directory Belay
# open http://localhost:8000
```

Multiplayer works like Warcamp's: one player hosts and shares a 4-letter code, and the other phones connect straight
to the host's (WebRTC through [PeerJS](https://peerjs.com), free public service, no server of ours). The host's phone
runs the climb, so the host should keep the game on screen. A player who leaves is cut from the rope and the others
climb on; there is no rejoining a climb yet.

## How it is built

No build step and no dependencies: plain ES modules and a canvas.

| File | What it does |
| --- | --- |
| `js/sim.js` | The wall (made row by row from a seed), the rope, strength, the storm, rocks, wind, camps and gear. No DOM, no network. Every number that sets the difficulty is here. |
| `js/bot.js` | The computer climber: a person's partner, a spare place on a rope team, and the whole team in the picture behind the menu and in the tests. How it decides is written at the top of the file. |
| `js/render.js` | Drawing. |
| `js/net.js` | Room codes and connections (the same as Warcamp's). |
| `js/main.js` | Menus, touch controls, the game loop, and sending the climb to the other phones 30 times a second. |
| `sw.js`, `manifest.webmanifest` | Offline cache and install. Add new files to the list in `sw.js`. |

## Tests

```sh
node Belay/test/sim.test.mjs
```

Climbs without a browser: every row of the wall can be reached from the one below, teams of 1 to 4 computer climbers
get past the second camp, the same seed gives the same climb, the storm ends a run, clean and late catches, gems and
the camp shop work as described, and bad input from the network is ignored. A stand-in for a person (slow, and wrong
one jump in eight) climbs six walls beside the computer partner, which must never jump while the person is in the
air; updrafts, pickups, catches and goals are checked; and the drawing code is run through a climb against a canvas
that draws nothing. Adding `?net=local` to the URL connects tabs of one browser to each other without the internet,
`?bot` lets the computer climb for you (`?bot=climb` leaves the gear to you) and `?seed=7` picks the wall; all three are for testing.

The difficulty has only been tuned against the computer climber and short test sessions, and the computer partner
has only climbed beside that stand-in, not yet beside a person. The numbers to change after
playing it for real are the storm's speed (`step` in `js/sim.js`) and the strength drains beside it.

`lib/peerjs.min.js` is PeerJS 1.5.4 (MIT licence).
