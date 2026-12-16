# Arcade: the menu of games

The page at the top of the games site. It shows a card for each game; tapping one opens that game.

| Address | What is there | Folder |
| --- | --- | --- |
| `https://<user>.github.io/<repo>/` | The menu | `Arcade/` |
| `https://<user>.github.io/<repo>/Warcamp/` | [Warcamp](../Warcamp/README.md), real-time strategy | `Warcamp/` |
| `https://<user>.github.io/<repo>/Belay/` | [Belay](../Belay/README.md), roped climbing | `Belay/` |
| `https://<user>.github.io/<repo>/Whereabouts/` | [Whereabouts](../Whereabouts/README.md), find the city on the map | `Whereabouts/` |
| `https://<user>.github.io/<repo>/Eyeball/` | [Eyeball](../Eyeball/README.md), six minigames of judging by eye | `Eyeball/` |
| `https://<user>.github.io/<repo>/FullLock/` | [Full Lock](../FullLock/README.md), racing and parking with a steering wheel | `FullLock/` |
| `https://<user>.github.io/<repo>/Salvo/` | [Salvo](../Salvo/README.md), a turn-by-turn tank duel | `Salvo/` |
| `https://<user>.github.io/<repo>/Overrun/` | [Overrun](../Overrun/README.md), a co-op shooter against the horde | `Overrun/` |

`.github/workflows/games-pages.yml` publishes all of it with GitHub Pages whenever one of these folders changes on
`main` (repository Settings › Pages › Source: **GitHub Actions**).

## See it locally

```sh
Arcade/tools/build.sh /tmp/site
python3 -m http.server 8000 --directory /tmp/site
# open http://localhost:8000
```

`tools/build.sh` puts the site together the same way the workflow does. `tools/stamp.sh` gives each game's files
addresses that carry the release (`main.js?v=…`), so a phone never mixes two releases.

## Add a game

1. Put it in a folder of its own at the top of the repository, with an `index.html`, a `sw.js` whose cache name
   starts with the game's own name (all the games share one cache store, so each clears only its own), and a link
   back to `../`.
2. Add the folder to the list in `tools/build.sh` and to the `paths` in the workflow.
3. Add a card to `index.html` and the game's icon to the list in `sw.js`.

`node Arcade/test/site.test.mjs` builds the site and checks that every card leads to a game and that everything the
offline lists name is there.

## Moving from the old address

Warcamp used to be the whole site. The menu's `sw.js` takes over from the service worker Warcamp left at the top, so
a phone that had Warcamp open or installed gets the menu on its next visit and finds Warcamp one tap away, with its
saved games and settings kept.
