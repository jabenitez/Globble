# Globble

A family geography game for learning the world's capitals, flags and maps, one small pack at a time. English and Spanish.

**Play:** https://jabenitez.github.io/Globble/

## What's in it

- **All 195 countries** (193 UN members plus Vatican City and Palestine), grouped by continent into packs of 3 to 8.
- **Canada's 13 provinces and territories** and **the 50 US states**, with their capitals.
- Each pack has four steps that move from recognition to recall:
  1. **Learn**: cards with the map, flag, capital, pronunciation, a mnemonic and a fun fact.
  2. **Quiz**: multiple choice (capital of X, X is the capital of, whose flag).
  3. **Map**: tap the country on a zoomable map.
  4. **Type**: spell the capital (close spellings count).
- **Spaced repetition**: every answer moves an item through 5 boxes (1, 2, 4, 8, 16 days). Missed items come back in **Review** on the home screen.
- **Challenges**: speed round, flags, world mix, trick capitals (the capital isn't the famous city), same-name capitals, island nations, landlocked, giants and tiny countries.
- Stars per pack, XP, daily streak. Progress is stored on the device (`localStorage`).

## How it's built

A static site with no build step to run it: plain HTML, CSS and ES modules, plus vendored [d3](https://d3js.org) and [topojson-client](https://github.com/topojson/topojson-client) for the maps. GitHub Pages serves it straight from `main`.

```
index.html            app shell
css/                  design tokens and styles (fonts.css is generated)
js/app.js             routing and browse screens (home, continent, pack, settings)
js/game.js            quiz / flags / type / map / speed / review sessions
js/learn.js           learn cards
js/map.js             candy-atlas maps (projection, colouring, zoom, tap targets)
js/store.js           progress, spaced repetition, streaks (swap persist() for a backend later)
js/i18n.js            UI strings in English and Spanish
data/base.json        generated: names, regions, coordinates, capital coordinates
data/geo/*.json       generated: TopoJSON for the world, Canada and the US
data/packs.json       hand-written: groups, packs and themed challenges
data/content/capitals.json        hand-written: capitals (en/es), accepted alternatives, trap cities, notes
data/content/learn-<group>.json   hand-written: pronunciation, mnemonics and fun facts (en/es)
scripts/build.mjs     regenerates the generated files
```

### Editing content

Capitals, mnemonics and facts are plain JSON in `data/content/`. Edit, commit, push: the site updates.

### Regenerating data

Only needed if you change the map sources or the country list:

```
npm install
npm run build
```

Sources: [world-countries](https://github.com/mledoze/countries) (names, regions), [Natural Earth](https://www.naturalearthdata.com) via [world-atlas](https://github.com/topojson/world-atlas) and admin-1 shapes, [GeoNames](https://www.geonames.org) via [all-the-cities](https://github.com/zeke/all-the-cities) (capital coordinates), [flag-icons](https://github.com/lipis/flag-icons) (flags), Unbounded and Rubik fonts via Fontsource.

## Ideas for next

- Family profiles and a shared leaderboard (Firebase, free tier).
- More packs: landmarks, languages, currencies, country shapes, rivers and mountains.
- Find-the-capital mode (drop a pin on the city).
- Province and state flags.
