# Warcamp

A real-time strategy game for 1 to 4 players that runs in the browser and installs as an app (PWA).
Gather crystal and wood, build a base and raise an army. To knock a player out, destroy all their Keeps, kill all
their workers and kill their hero.

![Warcamp on a phone](docs/screenshot.png)

- **Single player** against 1 to 3 computers (easy, normal or hard).
- Pick one of three **heroes** (Warden, Ranger, Sage) and one of eight **colours** before each game. Heroes level up
  from kills and unlock two more spells.
- Eight kinds of troops (Soldier, Archer, Guard, Rider, Mage, Cleric, Catapult, plus Workers) from two buildings, up to
  60 units, walls, and extra Keeps on a large map where the starting spots change every game.
- **Multiplayer** for 2 to 4 people on their own devices. Every mode also plays alone: free for all; everyone against
  the computers (which can fill empty seats, plus up to four more); **Survival**, everyone on one side, their Keeps
  together in the middle of the map, against endless, growing waves from its edges with a Warlord every fifth wave;
  and **Nomad**, no base at all: lead a hero and a small party as far from the start as you can, past camps that lie
  in wait or patrol, with waves hunting you the further you push.
- Four **maps**, each generated afresh every game: Open fields, an Island ringed by sea (bays, coves, narrow
  peninsulas), a Deep forest (winding clearings and narrow paths) and Rivers and bridges (four rivers, crossed only
  by bridges). Nothing sails yet, so water is a wall.
- **Touch first**, and it also plays with mouse and keyboard.
- The controls float over a full-screen map by default; two other layouts (Dock, Light) are in the game menu, a button to put the controls away,
  and a left-handed option. In Dock the controls never cover the battlefield; in the others the map fills the screen
  and the camera can travel past its edge so nothing is stuck behind the controls. Hits, heals and damaged buildings are shown to every player.
- **Offline**: after the first visit the game is cached and single player works with no connection.

The roadmap towards a full campaign game with three worlds and six factions is in [PLAN.md](PLAN.md).

## Play it

Locally, from the repository root:

```sh
python3 -m http.server 8000 --directory Warcamp
# open http://localhost:8000
```

On a phone it has to be served over HTTPS. `.github/workflows/games-pages.yml` publishes the site with GitHub
Pages whenever a game changes on `main`: the menu of games ([Arcade](../Arcade/README.md)) at the top and Warcamp
at `https://<user>.github.io/<repo>/Warcamp/`. To switch it on: repository Settings › Pages › Source:
**GitHub Actions**. "Add to Home Screen" (iPhone: Share menu; Android: the Install button in the menu) makes it an
app.

Warcamp used to be at the top of the site. Anyone who installed it from there now opens the menu of games first
and taps Warcamp; saved games and settings are kept. To open straight into Warcamp again, remove it from the Home
Screen and add it again from the new address.

## iPhone and iPad

Warcamp is built for iOS Safari first.

- **Install it:** open the link in Safari, tap Share, then "Add to Home Screen". From the Home Screen it runs
  full screen with no address bar, in portrait or landscape, and works offline. (Safari on iPhone has no
  full-screen mode for a page in a tab, so installing is the way to get the whole screen.)
- The layout keeps clear of the notch, the Dynamic Island and the Home indicator in both orientations.
- Text fields do not zoom the page, the page does not pinch-zoom or bounce under the game, and long presses do
  not bring up the copy menu.
- The screen stays on during a game (iOS 16.4 and later).
- Written for iOS 15 and later. Multiplayer uses WebRTC, which Safari and installed web apps both support.
- iOS pauses a web app as soon as it leaves the screen. If the host switches apps, the game freezes for everyone
  until they come back, and a long absence drops the connection. The host should stay in the game.

## Multiplayer

One player taps **Host a multiplayer game** and gets a 4-letter code. The others type the code and tap **Join**.
The host's device runs the game and the other devices connect straight to it (WebRTC, through
[PeerJS](https://peerjs.com)), so there is no game server to run.

- Everyone needs an internet connection to find each other, even in the same room.
- The room is found through the free public PeerJS service. It is fine for games with friends and comes with no
  guarantee; on some mobile networks a direct connection cannot be made. Running our own relay is in the roadmap.
- The host should keep the game on screen: phones pause web pages in the background.
- If a player's connection drops or they swipe out of the app, a computer holds their base and the game lets them
  back in on its own when they return. If the app was closed completely, opening it again shows **Rejoin game**.
- If the host swipes away, the game freezes for everyone and carries on when the host returns.
- A game you host, or play alone, is saved every few seconds. If the app is closed or the page reloaded, the menu
  shows **Continue your game**; for a hosted game it reopens the same room so the others get back in.
- If the host is knocked out or leaves, the game is passed to another player's device, which becomes the host; the
  others rejoin it on their own. Leaving a game you play alone ends it.
- The menu also has **Give up**: you are out, the others play on, and you can stay to watch.

## Controls

| | Touch | Mouse and keyboard |
| --- | --- | --- |
| Select | Tap. Double-tap a unit for all of its kind on screen | Click, Shift-click to add |
| Select many | Hold, then drag a box (or tap Box first) | Drag a box |
| Order (move, attack, gather, help build) | Tap the target | Right-click the target |
| Scroll | Drag | Arrow keys, WASD, middle-drag |
| Zoom | Pinch | Wheel |
| Whole army / idle worker | Army / Idle | Q / . |
| Cancel | Clear | Esc |

## How it is built

No build step and no dependencies to install: plain ES modules and a canvas.

| File | What it does |
| --- | --- |
| `js/data.js` | Every unit and building number, and the numbers of Survival and Nomad. Balance changes happen here. |
| `js/maps.js` | The maps. Each is generated from the seed, one quarter mirrored four ways. A new map is one more entry in `MAPS` and `STYLES`. |
| `js/sim.js` | The simulation: pathfinding, gathering, building, combat, Survival waves, win check. No DOM, no network. |
| `js/nomad.js` | Nomad mode: the parties, the camps, the waves and the distance. Called by the simulation. |
| `js/ai.js` | The computer player. It gives the same commands a person does. |
| `js/render.js` | What a screen knows (rebuilt from snapshots), fog of war, drawing, minimap. |
| `js/net.js` | Room codes and connections. |
| `js/main.js` | Menus, lobby, controls, game loop. |
| `sw.js`, `manifest.webmanifest` | Offline cache and install. Add new files to the list in `sw.js`. |
| `../Arcade/tools/stamp.sh` | Run by the publish workflow: gives each release its own file addresses (`main.js?v=…`), so a browser never mixes two releases. |

The host steps the simulation ten times a second and sends every screen a snapshot. Other players send only
their orders. The host draws from the same snapshots, so single player and multiplayer run the same code.

## Tests

```sh
node Warcamp/test/sim.test.mjs
```

Plays complete computer-versus-computer games without a browser and checks that every map is fair and connected,
that water cannot be crossed except by bridge, that every game ends, that workers never stand idle, that Survival
starts in the middle with the gates at the edges, that a Nomad run counts distance, sends waves and ends properly,
and that bad input from the network is ignored.
Adding `?net=local` to the URL connects tabs of one browser to each other without the internet, and
`?speed=8` fast-forwards a hosted game; both are for testing.

`lib/peerjs.min.js` is PeerJS 1.5.4 (MIT licence).
