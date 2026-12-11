# Whereabouts: stick a pin in the world

A map game to play alone or against friends. The game names a city; you spin the globe, find it, drop a pin and
lock it in. The closer the pin, the more points. Every game deals new cities. It runs in the browser, installs as an app and works offline.

![The menu, the globe, the flat map it becomes zoomed in, an answer, and the end of a game](docs/screenshot.png)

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

Every pin scores a percentage. Inside the bullseye it is 100%; beyond it the score fades slowly and evenly, then
drops steeply for a pin very far off: `100 × e^(−d/a − (d/b)^10)`. On the world map the bullseye is 50 km, `a` is
4,625 km and `b` 5,325 km, so 208 km off scores 96%, 1,189 km 77%, 3,129 km 51% and 5,000 km 20%. Inside a
continent or country all three shrink with the region: its scale is 8% of the distance across it (never under
40 km), against the world's 1,500 km. A new game opens on countries that have not come up in your last thirty
cities. The map shows no borders unless the
player switches them on with the button under the zoom buttons (off by default, remembered). Once a pin is
locked in, the country it landed in and the right country are each drawn round, and the card names the first. A hint lights up the country
and halves the round.

A game of five is out of 1,000 points, and the later cities count for more: the first two are worth their
percentage once, the third twice, the fourth and fifth three times. The result is shown as those points as one
percentage. Rush adds the percentages up as points; Survival counts cities.

## The data

`tools/build-data.mjs` writes three of the files in `data/` from open data, and `tools/make-land.py` the pictures:

- `cities.txt`: 46,566 places with at least 5,000 people (and every capital), most populous first, from
  [GeoNames](https://www.geonames.org/) (CC BY 4.0) by way of the `all-the-cities` package.
- `world.json`: country shapes from [Natural Earth](https://www.naturalearthdata.com/) 1:50m (public domain) by
  way of `world-atlas`.
- `land-w.jpg`, `land-e.jpg`, `land-s.jpg`: the colours of the land, from NASA's
  [Blue Marble: Next Generation](https://visibleearth.nasa.gov/collection/1484/blue-marble) (public domain; July 2004,
  5400×2700), brightened, with the sea painted over in the colour of the nearest land. The west and east halves
  are full size; the small one is the whole world, shown first and while the globe is small.
- `sea.jpg`: the colours of the sea, from the same picture (dark over the deeps, pale over the shelves),
  lightened, with the land painted over in the colour of the nearest sea.
- `countries.json`: names, continents and flags from [mledoze/countries](https://github.com/mledoze/countries) (ODbL).

To rebuild: `npm i all-the-cities world-atlas world-countries` in an empty folder, then
`node Whereabouts/tools/build-data.mjs <that folder>`. New data changes which cities a seed deals, so the daily
game changes with it.

## The code

- `js/game.js`: the rules, with no browser in it: the database, the pools of cities, scoring, the four kinds of game, days and links.
- `js/geo.js`: distances, the turn of the globe and decoding the country shapes.
- `js/map.js`: the globe: spin, pinch, wheel, the pin and the answer. The coastline is drawn from the country shapes on a
  2D canvas (all as one shape, so no borders); a small WebGL program wraps the pictures of the land round the ball to colour it, and adds fine grain once
  you are closer than the picture has detail for.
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
