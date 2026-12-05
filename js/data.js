// Loads the base data, packs and hand-written content, and merges them into
// one item per country / province / state.

const LEARN_FILES = ["africa", "asia", "europe", "north-america", "south-america", "oceania", "canada", "usa"];

export const db = {
  items: new Map(), // id -> item
  groups: [], // from packs.json, with resolved items
  groupById: new Map(),
  packById: new Map(),
  themes: [],
};

async function getJSON(url, optional = false) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) {
    if (optional) return {};
    throw new Error(`Could not load ${url}`);
  }
  return res.json();
}

export async function loadData() {
  const [base, packs, capitals, ...learn] = await Promise.all([
    getJSON("data/base.json"),
    getJSON("data/packs.json"),
    getJSON("data/content/capitals.json"),
    ...LEARN_FILES.map((f) => getJSON(`data/content/learn-${f}.json`, true)),
  ]);
  const learnAll = Object.assign({}, ...learn);

  const make = (b, kind) => {
    const cap = capitals[b.id] || {};
    const extra = learnAll[b.id] || {};
    return {
      id: b.id,
      kind,
      groupId: b.continent,
      name: cap.name || b.name,
      cap: { en: cap.en, es: cap.es || cap.en },
      alt: cap.alt || [],
      trap: cap.trap ? { en: cap.trap, es: cap.trapEs || cap.trap } : null,
      note: cap.note || null,
      say: extra.say || null,
      mn: extra.mn || null,
      fact: extra.fact || null,
      flag: kind === "country" ? `assets/flags/${b.id.toLowerCase()}.svg` : null,
      latlng: b.latlng,
      capLatLng: b.capLatLng,
      landlocked: !!b.landlocked,
      island: !!b.island,
      area: b.area || 0,
    };
  };
  for (const b of base.countries) db.items.set(b.id, make(b, "country"));
  for (const b of base.subdivisions) db.items.set(b.id, make(b, "subdivision"));

  for (const g of packs.groups) {
    const group = { ...g, items: [], packs: [] };
    for (const p of g.packs) {
      const pack = { ...p, groupId: g.id, items: p.items.map((id) => db.items.get(id)) };
      pack.items.forEach((it) => (it.packId = p.id));
      group.packs.push(pack);
      group.items.push(...pack.items);
      db.packById.set(p.id, pack);
    }
    db.groups.push(group);
    db.groupById.set(g.id, group);
  }

  const countries = [...db.items.values()].filter((i) => i.kind === "country");
  db.themes = packs.themes.map((th) => {
    let items;
    if (th.items) items = th.items.map((id) => db.items.get(id));
    else if (th.rule === "island") items = countries.filter((c) => c.island);
    else if (th.rule === "landlocked") items = countries.filter((c) => c.landlocked);
    else if (th.rule === "largest") items = [...countries].sort((a, b) => b.area - a.area).slice(0, th.count);
    else if (th.rule === "smallest") items = [...countries].sort((a, b) => a.area - b.area).slice(0, th.count);
    else items = countries; // random: sampled when the game starts
    return { ...th, items };
  });
  return db;
}

export const allCountries = () => [...db.items.values()].filter((i) => i.kind === "country");

// Resolve a scope string ("pack:af-north", "group:africa", "theme:tricky", "review") to items.
export function scopeItems(scope) {
  const [kind, id] = scope.split(":");
  if (kind === "pack") return db.packById.get(id)?.items || [];
  if (kind === "group") return db.groupById.get(id)?.items || [];
  if (kind === "theme") return db.themes.find((t) => t.id === id)?.items || [];
  return [];
}

export function scopeGroupId(scope) {
  const [kind, id] = scope.split(":");
  if (kind === "pack") return db.packById.get(id)?.groupId;
  if (kind === "group") return id;
  return null;
}
