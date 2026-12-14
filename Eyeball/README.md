# Eyeball

Six minigames of judging by eye, each about ten seconds long. It runs in the browser, installs as an app (PWA)
and works offline. Alone, or with up to three friends in a room, each on their own phone.

![The menu, a shape cut in two, a glass poured and a circle drawn](docs/screenshot.png)

## The six tests

| | What you do | What is measured |
| --- | --- | --- |
| **Halve it** | Swipe one straight cut through a shape: a key, a fish, a moon, a boot, a blob (19 kinds, turned any way up). Three of them have holes, which count for nothing. One round in five asks for a third instead of a half, and in one round in five the shape turns while you aim. | How far the two pieces are from 50 / 50 (or 33 / 67) by area. |
| **Dead centre** | Tap the shape's balance point, drag anywhere to nudge the mark, lock it in. | The distance from the true centre of area, against the shape's size. |
| **Stop the clock** | Start the clock, which hides after a second or so, and stop it on the time asked for (3 to 8 seconds). | Seconds early or late. |
| **Square up** | Drag to turn a line until it is level, upright, at a right angle to a tilted line, or alongside one. The faint stripes behind it are a few degrees off, to pull the eye. | Degrees off. |
| **Pour** | Hold to pour up to a line that hides as you start. One go. Three glasses: straight, widening and narrowing, and a narrow part fills faster. | How far the level is from the line. A glass that overflows scores nothing. |
| **Freehand** | Draw a circle, or a straight line between two dots, in one stroke. | How much the stroke wobbles off the best-fitting circle (or the true line), whether the circle is closed, and whether the line reaches both dots. |

Every round is marked out of 100: 100 for dead on, falling in a straight line to nothing at that test's tolerance
(`TOLERANCE` in `js/games.js`; for Halve it, 70 / 30 or worse scores nothing). An answer that is no attempt at all,
such as a cut that misses the shape, is handed back to take again.

## The games

- **Play six rounds:** one round of each test in a new order, out of 600. The best total is kept.
- **Today's six:** the same six rounds for everybody, new each day. The first go is the one that counts.
- **Practise one:** round after round of a single test, with the best average over ten kept for each.

A finished game can be shared as a line of coloured squares.

## With friends

![A room: everyone's pour, everyone's cut, and the result](docs/room.png)

**Play with friends** opens a room. One player hosts and shares its four-letter code; up to three more join.
Everyone gets the same six rounds and answers in secret, with 30 seconds a round. When all the answers are in,
they are shown together on the same board, each in its player's colour, with the round's scores and the running
totals. The host moves everybody on, and after the sixth round takes everybody back to the room for another.

- When the 30 seconds run out, a mark or a line already on the board is locked in as it stands, and a clock or a
  pour that is running is stopped. Nothing on the board scores nothing.
- A player who leaves is dropped from the round; if the host leaves, the room closes.
- Phones connect to each other directly (WebRTC through PeerJS), so a room needs a connection but no server of
  the game's own. Every phone deals the rounds from the same seed and marks every answer itself; only names and
  answers travel. With `?net=local` in the address, tabs of one browser make a room without the internet.

## How it is put together

| File | What is in it |
| --- | --- |
| `js/games.js` | The rules, with nothing about the screen: dealing a round from a seed, the shapes, how water rises in each glass, and marking an answer. |
| `js/main.js` | The screen: drawing a round on a canvas, thumbs, the reveal, menus, rooms and what is kept on the phone (`localStorage`, key `eyeball.v1`). |
| `js/net.js` | Rooms: the same transport as [Whereabouts](../Whereabouts/README.md). The messages are listed above Rooms in `main.js`. |
| `sw.js` | Offline support, the same way as the other games (see [Arcade](../Arcade/README.md)). |

```sh
node Eyeball/test/sim.test.mjs      # plays every minigame headless
node Eyeball/test/assets.test.mjs   # every file the page asks for is there
```

To add a minigame: give it a name in `KINDS` and `TITLES`, a branch in `makeRound` and in `scoreRound`, and in
`main.js` a prompt, a detail line, thumb handling in `TOUCH` and a drawing in `DRAW` (which also draws everybody's answers when `everyone()` has them).
