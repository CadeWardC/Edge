# Whereabouts: stick a pin in the world

A map game to play alone or against friends. The game names a city; you spin the globe, find it, drop a pin and
lock it in. The closer the pin, the more points. Every game deals new cities. It runs in the browser, installs as an app and works offline.

![The menu, the globe, an answer, a round against a friend, and the end of a game](docs/screenshot.png)

Zoom in and the globe flattens into a flat map of wherever it faces. It has no borders on it. The land shows its forests, deserts and ice, and where the countries are is up to you.

## The games

| | |
| --- | --- |
| **Play solo** | Five new cities straight away, from wherever and however hard Free roam was last set to. |
| **Against a friend** | One player hosts and shares a 4-letter code; up to three more join. Everyone gets the same city on their own phone and pins it in secret; when all the pins are in, the map shows them all. Five cities, highest total wins, and the host can start another from the room. The host sets a clock for each city (20, 30 or 60 seconds, or none; 30 to begin with): at zero the pin on the map is locked in as it stands, and no pin scores nothing. |
| **Today's five** | The same five cities for everybody, new each day, from famous to obscure. Days in a row make a streak, and the last week's games can still be played under Scores. A game left half way carries on where it stopped. |
| **Free roam** | Five cities from the whole world, a continent or one of about 190 countries, at one of four difficulties. |
| **Capitals** | Five national capitals, from the world or a continent. |
| **Survival** | Three lives. A pin outside the margin costs one; the margin shrinks 7% a round (2,400 km down to 300 km on the world map) while the cities get more obscure. The score is the number of cities found. |
| **Rush** | 90 seconds, and every tap is final. The clock stops while the answer shows. |

After any game but the daily one, **Challenge a friend** makes a link that deals exactly the same cities.

## Scoring

Up to 1,000 points a city. A pin within the bullseye scores all of them; beyond it the points fall away evenly
with distance: `1000 × e^(−(distance − bullseye) / scale)`. On the world map the scale is 1,500 km and the
bullseye 50 km, so 500 km off scores 741 and 2,000 km off scores 273. Inside a continent or country the scale is
8% of the distance across it (never under 40 km), and the bullseye a thirtieth of that. A hint lights up the
country and halves the round.

## The data

`tools/build-data.mjs` writes three of the files in `data/` from open data, and `tools/make-land.py` the fourth:

- `cities.txt`: 46,566 places with at least 5,000 people (and every capital), most populous first, from
  [GeoNames](https://www.geonames.org/) (CC BY 4.0) by way of the `all-the-cities` package.
- `world.json`: country shapes from [Natural Earth](https://www.naturalearthdata.com/) 1:50m (public domain) by
  way of `world-atlas`.
- `land.jpg`: the colours of the land, from NASA's [Blue Marble](https://visibleearth.nasa.gov/collection/1484/blue-marble)
  (public domain), brightened, with the sea painted over in the colour of the nearest land.
- `countries.json`: names, continents and flags from [mledoze/countries](https://github.com/mledoze/countries) (ODbL).

To rebuild: `npm i all-the-cities world-atlas world-countries` in an empty folder, then
`node Whereabouts/tools/build-data.mjs <that folder>`. New data changes which cities a seed deals, so the daily
game changes with it.

## The code

- `js/game.js`: the rules, with no browser in it: the database, the pools of cities, scoring, the four kinds of game, days and links.
- `js/geo.js`: distances, the turn of the globe and decoding the country shapes.
- `js/map.js`: the globe: spin, pinch, wheel, the pin and the answer. The coastline is drawn from the country shapes on a
  2D canvas (all as one shape, so no borders); a small WebGL program wraps `land.jpg` round the ball to colour it.
  Without WebGL the land is one plain colour.
- `js/main.js`: screens, buttons, the room for a game against friends, and what is saved (in `localStorage`, on the device only).
- `js/net.js`: the connection between players.

```sh
node Whereabouts/test/sim.test.mjs      # plays every kind of game headless against the real database
node Whereabouts/test/assets.test.mjs   # every file the page asks for exists
```

Players connect to the host directly (WebRTC through PeerJS, as in the other games); every phone deals the same
cities from the room's seed and scores them itself, so only the pins travel. With `?net=local` in the address,
tabs of one browser play each other without the internet.

To play locally, see [Arcade](../Arcade/README.md).
