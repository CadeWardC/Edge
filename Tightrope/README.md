# Tight Rope

A balancing race for 1 to 4 players that runs in the browser and installs as an app (PWA). Four ropes are strung
side by side; you keep your balance, walk forward and try to be first across.

![Tight Rope on a phone](docs/screenshot.png)

- **Hold a thumb down** to walk. **Slide it** left or right to shift your weight. **Lift it** to stop, bend your
  knees and straighten up, which is safe and costs time.
- The further you lean, the faster you tip and the slower you walk. Lean too far and you fall, then climb back up
  at the last post you passed (one every 25 m).
- **Wind** is announced by arrows just before each gust. **Birds** wait beside the rope and land on that end of
  your pole. **Slack** stretches, striped red and white, sway from side to side.
- **A show** is five acts: four of five places in a new order each time (the Big Top, Red Canyon, Rooftops, the
  Harbour, the Falls), then the Storm. Each place leans on different trouble, and each rope is longer and harder
  than the last. First across gets 5 points, then 3, 2 and 1; the last act counts double. Once the first walker is
  across, the others have 20 seconds.
- **Props:** after each act every walker chooses one of three to keep (long pole, light feet, umbrella, scarecrow
  hat, sea legs, safety line, fast ladder). Whoever is last on points gets a fourth to choose from.
- **Alone or together, it is the same show.** Every rope a person does not take is walked by the computer. Each
  show you win makes the computer's walkers a little better.
- **Versus or Together.** The host of a room chooses. Versus is a rope each. Together, everyone balances one
  walker against the computer's three: it walks while at least half the players hold a thumb down, leans by the
  average of their weight shifts, and keeps the prop most of them choose after each act.
- **Today's show** is the same five ropes for everybody, new each day.
- **Offline**: after the first visit the game is cached and playing alone needs no connection.

A whole show is about five minutes.

## Play it

It is published with the other games (see [Arcade](../Arcade/README.md)) at
`https://<user>.github.io/<repo>/Tightrope/`. Locally, from the repository root:

```sh
python3 -m http.server 8000 --directory Tightrope
# open http://localhost:8000
```

Multiplayer connects like Belay's: one player hosts and shares a 4-letter code, and the other phones connect
straight to the host's (WebRTC through [PeerJS](https://peerjs.com), free public service, no server of ours).
Unlike Belay, every phone walks its own walker, so your balance never waits for the network; the phones only tell
each other where their walkers are. The host's phone walks the computer's walkers, decides when an act is over and
keeps the points, so the host should keep the game on screen. If a player leaves, the computer walks their rope.
Together is the exception to each phone walking its own walker: the host's phone walks the shared one from
everybody's thumbs, so the other players feel the network's delay, and the shared walker tips a little more slowly
to make up for it.

## How it is built

No build step and no dependencies: plain ES modules and a canvas.

| File | What it does |
| --- | --- |
| `js/sim.js` | The ropes (made from a seed), balance, wind, birds, slack, props, points. No DOM, no network. Every number that sets the difficulty is here. |
| `js/bot.js` | The computer's walkers, for the empty ropes, the picture behind the menu and the tests. |
| `js/render.js` | Drawing. |
| `js/net.js` | Room codes and connections (the same as Belay's). |
| `js/main.js` | Menus, controls, the game loop, results and props, and the messages between phones. |
| `sw.js`, `manifest.webmanifest` | Offline cache and install. Add new files to the list in `sw.js`. |

## Tests

```sh
node Tightrope/test/sim.test.mjs
```

Walks the ropes without a browser: computer walkers of three skills cross every act of several shows and the
better ones are faster, the same seed gives the same show, walking without balancing ends in a fall, standing
still is safe, the props do what they say, and bad reports from the network are thrown away. Adding `?net=local`
to the URL connects tabs of one browser to each other without the internet, `?bot` lets the computer walk for you
(`?bot=.9` sets how well) and `?seed=7` picks the show; all three are for testing.

The balance has only been tuned against the computer's walkers and checked in a browser driven by a script, not by
thumbs on a phone. The numbers to change after playing it for real are at the top of `js/sim.js`: how fast a lean
grows (`TIP`), how hard a weight shift turns you (`PUSH`), and the strength of gusts, birds and slack in
`makeCourse`.

`lib/peerjs.min.js` is PeerJS 1.5.4 (MIT licence).
