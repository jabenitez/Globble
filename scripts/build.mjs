// Generates the static data the game loads: base country list, map shapes,
// flags, fonts and vendored libraries. Hand-written content (capitals,
// mnemonics, facts, packs) lives in data/content and data/packs.json and is
// never touched by this script.
//
// Run: npm install && npm run build

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import * as topojsonClient from "topojson-client";
import * as topojsonServer from "topojson-server";
import * as topojsonSimplify from "topojson-simplify";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const out = (...p) => path.join(root, ...p);
const writeJSON = (file, obj) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj));
  console.log(`${path.relative(root, file)}  ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
};

// ---------- Countries ----------
const worldCountries = require("world-countries");
const playable = worldCountries.filter((c) => c.unMember || ["VAT", "PSE"].includes(c.cca3));

// Continents as kids learn them (the dataset groups the Americas together).
function continentOf(c) {
  if (c.region === "Americas") return c.subregion === "South America" ? "south-america" : "north-america";
  return c.region.toLowerCase(); // africa, asia, europe, oceania
}

const countries = playable.map((c) => ({
  id: c.cca2,
  iso3: c.cca3,
  num: c.ccn3,
  name: { en: c.name.common, es: c.translations.spa.common },
  continent: continentOf(c),
  latlng: c.latlng,
  landlocked: !!c.landlocked,
  island: !c.landlocked && c.borders.length === 0,
  area: c.area,
}));

// ---------- World map ----------
const worldTopo = JSON.parse(JSON.stringify(require("world-atlas/countries-50m.json")));
const byNum = new Map(countries.map((c) => [c.num, c]));
// Shapes Natural Earth draws separately but that belong to a UN member's territory.
const MERGE_INTO = { Somaliland: "Somalia", "N. Cyprus": "Cyprus", "Ashmore and Cartier Is.": "Australia" };
for (const [partName, wholeName] of Object.entries(MERGE_INTO)) {
  const list = worldTopo.objects.countries.geometries;
  const part = list.find((g) => g.properties.name === partName);
  const whole = list.find((g) => g.properties.name === wholeName);
  const merged = topojsonClient.mergeArcs(worldTopo, [part, whole]);
  Object.assign(whole, { type: merged.type, arcs: merged.arcs });
  list.splice(list.indexOf(part), 1);
}
const geoms = worldTopo.objects.countries.geometries.filter((g) => g.id !== "010"); // drop Antarctica
for (const g of geoms) {
  const c = byNum.get(g.id);
  g.properties = c ? { id: c.id } : { n: g.properties.name };
  delete g.id;
}
worldTopo.objects.countries.geometries = geoms;
const worldPre = topojsonSimplify.presimplify(worldTopo);
const worldSimple = topojsonSimplify.simplify(worldPre, topojsonSimplify.quantile(worldPre, 0.35));
// Remove the per-point weights presimplify adds (they bloat the file).
const worldFinal = topojsonClient.quantize(stripWeights(worldSimple), 1e5);
writeJSON(out("data/geo/world.json"), worldFinal);

// ---------- Canada provinces and US states ----------
const neFile = out(".cache/ne_admin1_50m.geojson");
if (!fs.existsSync(neFile)) {
  console.log("Downloading Natural Earth admin-1 (50m)...");
  const res = await fetch(
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_1_states_provinces.geojson"
  );
  fs.mkdirSync(path.dirname(neFile), { recursive: true });
  fs.writeFileSync(neFile, Buffer.from(await res.arrayBuffer()));
}
const ne = JSON.parse(fs.readFileSync(neFile, "utf8"));

function subdivisionSet(admin, skip = []) {
  const feats = ne.features
    .filter((f) => f.properties.admin === admin && !skip.includes(f.properties.iso_3166_2))
    .map((f) => ({
      type: "Feature",
      properties: { id: f.properties.iso_3166_2 },
      geometry: f.geometry,
      _meta: {
        id: f.properties.iso_3166_2,
        name: { en: f.properties.name.replace("Québec", "Quebec"), es: f.properties.name_es },
        latlng: [f.properties.latitude, f.properties.longitude],
      },
    }));
  const topo = topojsonServer.topology({ regions: { type: "FeatureCollection", features: feats.map(({ _meta, ...f }) => f) } }, 1e5);
  const pre = topojsonSimplify.presimplify(topo);
  const simple = topojsonClient.quantize(stripWeights(topojsonSimplify.simplify(pre, topojsonSimplify.quantile(pre, 0.5))), 1e5);
  return { topo: simple, meta: feats.map((f) => f._meta) };
}

const canada = subdivisionSet("Canada");
writeJSON(out("data/geo/canada.json"), canada.topo);
const usa = subdivisionSet("United States of America", ["US-DC"]);
writeJSON(out("data/geo/usa.json"), usa.topo);

const subdivisions = [
  ...canada.meta.map((m) => ({ ...m, continent: "canada" })),
  ...usa.meta.map((m) => ({ ...m, continent: "usa" })),
];

// ---------- Capital coordinates (GeoNames via all-the-cities) ----------
// PPLC = national capital, PPLA = state/province capital.
const cities = require("all-the-cities");
const round = (n) => Math.round(n * 1000) / 1000;
const toLatLng = (city) => [round(city.loc.coordinates[1]), round(city.loc.coordinates[0])];
const nationalCapitals = new Map();
for (const city of cities) if (city.featureCode === "PPLC") nationalCapitals.set(city.country, city);
// GeoNames has no PPLC entry for these two; use the city the game names as capital.
for (const [cc, name] of [["IL", "Jerusalem"], ["PS", "Ramallah"]]) {
  const city = cities.filter((c) => c.country === cc && c.name === name).sort((a, b) => b.population - a.population)[0];
  if (city) nationalCapitals.set(cc, city);
}
for (const c of countries) {
  const city = nationalCapitals.get(c.id);
  if (!city) throw new Error(`No capital coordinates for ${c.id}`);
  c.capLatLng = toLatLng(city);
}
const caAdmin = { AB: "01", BC: "02", MB: "03", NB: "04", NL: "05", NS: "07", ON: "08", PE: "09", QC: "10", SK: "11", YT: "12", NT: "13", NU: "14" };
for (const s of subdivisions) {
  const [cc, code] = s.id.split("-");
  const admin = cc === "CA" ? caAdmin[code] : code;
  const city = cities.find((c) => c.featureCode === "PPLA" && c.country === cc && c.adminCode === admin);
  if (!city) throw new Error(`No capital coordinates for ${s.id}`);
  s.capLatLng = toLatLng(city);
}

writeJSON(out("data/base.json"), { countries, subdivisions });

// ---------- Flags ----------
const flagSrc = path.dirname(require.resolve("flag-icons/package.json"));
fs.mkdirSync(out("assets/flags"), { recursive: true });
let flagBytes = 0;
for (const c of countries) {
  const cc = c.id.toLowerCase();
  const svg = fs.readFileSync(path.join(flagSrc, "flags/4x3", `${cc}.svg`));
  fs.writeFileSync(out("assets/flags", `${cc}.svg`), svg);
  flagBytes += svg.length;
}
console.log(`assets/flags  ${countries.length} flags, ${(flagBytes / 1024).toFixed(0)} KB`);

// ---------- Fonts ----------
const fontFiles = [
  ["@fontsource/unbounded", "unbounded", [600, 800]],
  ["@fontsource/rubik", "rubik", [400, 500, 700]],
];
for (const [pkg, name, weights] of fontFiles) {
  const dir = path.join(path.dirname(require.resolve(`${pkg}/package.json`)), "files");
  for (const w of weights) {
    for (const subset of ["latin", "latin-ext"]) {
      const f = `${name}-${subset}-${w}-normal.woff2`;
      fs.copyFileSync(path.join(dir, f), out("assets/fonts", f));
    }
  }
}
{
  const LATIN = "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD";
  const LATIN_EXT = "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF";
  const families = { unbounded: "Unbounded", rubik: "Rubik" };
  const css = ["/* Self-hosted so the game works offline and loads no third-party trackers. Generated by scripts/build.mjs. */"];
  for (const [, name, weights] of fontFiles) {
    for (const w of weights) {
      for (const [subset, range] of [["latin-ext", LATIN_EXT], ["latin", LATIN]]) {
        css.push(`@font-face {\n  font-family: "${families[name]}";\n  font-style: normal;\n  font-weight: ${w};\n  font-display: swap;\n  src: url("../assets/fonts/${name}-${subset}-${w}-normal.woff2") format("woff2");\n  unicode-range: ${range};\n}`);
      }
    }
  }
  fs.writeFileSync(out("css/fonts.css"), css.join("\n") + "\n");
}
console.log("assets/fonts  copied, css/fonts.css written");

// ---------- Vendored libraries ----------
fs.copyFileSync(path.join(root, "node_modules/d3/dist/d3.min.js"), out("vendor/d3.min.js"));
fs.copyFileSync(path.join(root, "node_modules/topojson-client/dist/topojson-client.min.js"), out("vendor/topojson-client.min.js"));
console.log("vendor  copied");

function stripWeights(topo) {
  // presimplify stores [x, y, weight]; keep only x, y.
  topo.arcs = topo.arcs.map((arc) => arc.map((p) => [p[0], p[1]]));
  return topo;
}
