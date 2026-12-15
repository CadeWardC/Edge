# Full Lock

A driving game with a steering wheel you turn round and round, a gas and a brake pedal, and a gearbox. Race, or
park. It runs in the browser, installs as an app (PWA) and works offline. Alone, or with up to three friends in a
room, each on their own phone.

![A race from above and from the driver's seat, a parking scenario and its marks](docs/screenshot.png)

## The controls

| | |
| --- | --- |
| **Wheel** | In the middle. Put a finger on the rim and turn it: a turn and a quarter from straight to full lock, two and a half from lock to lock. Let go while the car is moving and it straightens itself, quicker the faster you go; standing still it stays where you left it. |
| **Pedals** | Gas on the right, brake beside it. Hold them down. |
| **Gearbox** | D and R, on the left. The car has to be all but stopped to change. |
| **View** | The button at the top right swaps between **from above** (the whole track or car park) and the **driver's seat** (with a small map). It works in every mode, at any time. |
| **Keyboard** | Arrow keys steer, go and brake. Space changes gear, V changes the view. |

## Racing

Four tracks, three laps. From above you see the whole track at once. Alone, you start last behind three computer
drivers. The faster the car goes the less the front wheels can turn it, so a corner taken too fast runs wide: brake
first. Grass is slow. Cars pass through each other. The best time on each track is kept.

## Parking

Twenty scenarios: nose in, backing in, parallel parking on either kerb (roomy, tight and nose-first), slanted bays,
a garage, a three-point turn, a cone alley, reversing the length of an alley, and more. Get the whole car inside
the gold bay, facing the way its arrow points, and stop. Touching anything stops the car dead.

Marks out of 100: up to 40 for how square and central the car is, up to 40 for time (all of them at the scenario's
par, none at two and a half times par) and 20 for touching nothing, less 10 a touch. 85 is three stars, 65 two.

## With friends

**Play with friends** opens a room. One player hosts and shares its four-letter code; up to three more join. The
host picks the game:

- **Race:** the same track for everyone, each car driven on its own phone. Once the first driver is home the rest
  have 30 seconds.
- **Parking:** five scenarios, the same for everyone, 90 seconds each. You see the others' cars as they park.
  Highest total wins.

Other players' cars are shown but cannot be hit. Phones connect to each other directly (WebRTC through PeerJS),
the same way as [Whereabouts](../Whereabouts/README.md). Each phone sends where its car is a dozen times a second
and its time or score at the end. With `?net=local` in the address, tabs of one browser make a room without the
internet.

## How it is put together

| File | What is in it |
| --- | --- |
| `js/sim.js` | The driving, with nothing about the screen: how a car moves (`drive`), the tracks, the computer's drivers, the parking scenarios (`SCENARIOS`) and marking. |
| `js/draw.js` | The two views. `top` draws from above; `inside` draws the driver's view, putting the ground and everything on it in perspective by hand on a 2D canvas. |
| `js/main.js` | The wheel, pedals and gearbox, a race or a parking job from start to finish, menus, rooms (the messages are listed above Rooms) and what is kept on the phone (`localStorage`, key `fulllock.v1`). |
| `js/net.js`, `sw.js` | Rooms and offline support, as in the other games (see [Arcade](../Arcade/README.md)). |

```sh
node FullLock/test/sim.test.mjs      # the computer races every track; every parking scenario is checked
node FullLock/test/assets.test.mjs   # every file the page asks for is there
```

To add a track, add a ring of points to `TRACKS`; to add a parking scenario, add a line to `SCENARIOS`, using
`row`, `street`, `slant` or `garage`, or a layout of its own wrapped in `fenced`.
