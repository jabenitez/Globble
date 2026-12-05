// Interactive "candy atlas" maps built with d3-geo. One view per group
// (continent, Canada, USA), cached so learn cards and games render fast.
import { db } from "./data.js";
import { t, L } from "./i18n.js";
import { icon } from "./util.js";

const W = 1000;
const PAD = 18;
const SMALL_AREA = 110; // projected px² (at W=1000) below which a country gets a tap marker
const PALETTE = ["#ffb21e", "#ff5d8f", "#8e6cff", "#3ddc84", "#22d3c5", "#ff7f2a"];

// Centre point and lon/lat box each world view is fitted to.
const VIEWS = {
  africa: { center: [17, 2], box: [[-26, -36], [60, 38]] },
  asia: { center: [88, 27], box: [[26, -11], [146, 54]] },
  europe: { center: [14, 52], box: [[-25, 34], [44, 71]] },
  "north-america": { center: [-98, 38], box: [[-168, 7], [-52, 72]] },
  "south-america": { center: [-60, -20], box: [[-82, -56], [-34, 13]] },
  oceania: { center: [165, -12], box: [[112, -48], [196, 10]] },
  canada: { center: [-96, 62], box: [[-141, 42], [-52, 76]] },
};

const geoCache = new Map();
const viewCache = new Map();

async function loadGeo(file) {
  if (!geoCache.has(file)) {
    geoCache.set(
      file,
      fetch(`data/geo/${file}.json`)
        .then((r) => r.json())
        .then((topo) => {
          const key = Object.keys(topo.objects)[0];
          const obj = topo.objects[key];
          const fc = topojson.feature(topo, obj);
          const neighbors = topojson.neighbors(obj.geometries);
          return { features: fc.features, neighbors };
        })
    );
  }
  return geoCache.get(file);
}

const geoFileFor = (groupId) => (groupId === "canada" ? "canada" : groupId === "usa" ? "usa" : "world");

function boxPoints([[x0, y0], [x1, y1]]) {
  const pts = [];
  for (let x = x0; x <= x1; x += 2) pts.push([x, y0], [x, y1]);
  for (let y = y0; y <= y1; y += 2) pts.push([x0, y], [x1, y]);
  return { type: "MultiPoint", coordinates: pts };
}

function mainPolygon(f) {
  const g = f.geometry;
  if (!g || g.type !== "MultiPolygon") return f;
  let best = null, bestA = -1;
  for (const coords of g.coordinates) {
    const poly = { type: "Polygon", coordinates: coords };
    let a = d3.geoArea(poly);
    if (a > 2 * Math.PI) a = 4 * Math.PI - a;
    if (a > bestA) { bestA = a; best = poly; }
  }
  return { type: "Feature", properties: f.properties, geometry: best };
}

async function getView(groupId) {
  if (viewCache.has(groupId)) return viewCache.get(groupId);
  const { features, neighbors } = await loadGeo(geoFileFor(groupId));
  let projection, H;

  if (groupId === "usa") {
    H = Math.round(W * 0.62);
    projection = d3.geoAlbersUsa().fitExtent([[PAD, PAD], [W - PAD, H - PAD]], { type: "FeatureCollection", features });
  } else {
    const v = VIEWS[groupId];
    const box = boxPoints(v.box);
    projection = d3.geoAzimuthalEqualArea().rotate([-v.center[0], -v.center[1]]).clipAngle(100);
    projection.fitWidth(W - 2 * PAD, box);
    const [[, by0], [, by1]] = d3.geoPath(projection).bounds(box);
    H = Math.round(Math.min(W * 1.25, Math.max(W * 0.6, by1 - by0 + 2 * PAD)));
    projection.fitExtent([[PAD, PAD], [W - PAD, H - PAD]], box);
  }
  const path = d3.geoPath(projection);

  const members = [];
  const context = [];
  const memberIdx = [];
  features.forEach((f, i) => {
    const id = f.properties.id;
    const item = id ? db.items.get(id) : null;
    const d = path(f);
    if (item && item.groupId === groupId) {
      const main = mainPolygon(f);
      const area = path.area(main);
      let centroid = path.centroid(main);
      let bounds = path.bounds(main);
      if (!isFinite(centroid[0]) || !isFinite(bounds[0][0])) {
        // Tiny islands can collapse to nothing after simplification: use the country's coordinates.
        const p = projection([item.latlng[1], item.latlng[0]]) || [0, 0];
        centroid = p;
        bounds = [p, p];
      }
      const small = !(area >= SMALL_AREA);
      if (small) {
        // Put the tap marker on the capital: for scattered island nations the biggest island can be far away.
        const ll = item.capLatLng || item.latlng;
        const p = projection([ll[1], ll[0]]);
        if (p) { centroid = p; bounds = [p, p]; }
      }
      members.push({ id, d, i, small, centroid, bounds });
      memberIdx.push(i);
    } else if (d) {
      context.push(d);
    }
  });

  // Items with no shape at this scale (e.g. Tuvalu) become markers at their coordinates.
  const group = db.groupById.get(groupId);
  for (const item of group.items) {
    if (!members.find((m) => m.id === item.id)) {
      const p = projection([item.latlng[1], item.latlng[0]]);
      if (p) members.push({ id: item.id, d: null, small: true, centroid: p, bounds: [p, p] });
    }
  }

  // Atlas colouring: neighbours never share a colour.
  // Among the colours no neighbour uses, take the least used so islands get variety too.
  const colorOf = new Map();
  const usage = PALETTE.map(() => 0);
  const choose = (used) => {
    let best = -1;
    for (let c = 0; c < PALETTE.length; c++) if (!used.has(c) && (best < 0 || usage[c] < usage[best])) best = c;
    if (best < 0) best = usage.indexOf(Math.min(...usage));
    usage[best]++;
    return best;
  };
  const order = [...memberIdx].sort((a, b) => neighbors[b].length - neighbors[a].length);
  for (const i of order) colorOf.set(i, choose(new Set(neighbors[i].map((n) => colorOf.get(n)).filter((c) => c != null))));
  for (const m of members) m.fill = PALETTE[m.i != null ? colorOf.get(m.i) : choose(new Set())];

  const view = { W, H, projection, path, members, context, byId: new Map(members.map((m) => [m.id, m])) };
  viewCache.set(groupId, view);
  return view;
}

// Silhouette of a group's land for the home-screen tiles.
export async function silhouette(groupId) {
  const v = await getView(groupId);
  const d = v.members.filter((m) => m.d).map((m) => m.d).join("");
  return `<svg viewBox="0 0 ${v.W} ${v.H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><path d="${d}"/></svg>`;
}

/**
 * Render a map into `el`.
 * opts: { groupId, interactive, onTap(id), focus: [ids], zoomTo: [ids], maxZoom, tools }
 */
export async function createMap(el, opts) {
  const v = await getView(opts.groupId);
  const interactive = opts.interactive !== false;
  el.innerHTML = "";
  if (!el.clientHeight) el.style.aspectRatio = `${v.W} / ${v.H}`;
  const wrap = d3.select(el);
  const svg = wrap
    .append("svg")
    .attr("class", "map-svg")
    .attr("viewBox", `0 0 ${v.W} ${v.H}`)
    .attr("preserveAspectRatio", "xMidYMid meet")
    .attr("role", "img")
    .attr("aria-label", L(db.groupById.get(opts.groupId).name));
  const g = svg.append("g");
  g.append("g").selectAll("path").data(v.context).join("path").attr("class", "land context").attr("d", (d) => d);
  const mem = g
    .append("g")
    .selectAll("path")
    .data(v.members.filter((m) => m.d))
    .join("path")
    .attr("class", "land member")
    .attr("data-id", (m) => m.id)
    .attr("fill", (m) => m.fill)
    .attr("d", (m) => m.d);
  const smalls = v.members.filter((m) => m.small);
  const mk = g.append("g");
  const rings = mk.selectAll("circle.marker-ring").data(smalls).join("circle").attr("class", "marker-ring").attr("data-id", (m) => m.id).attr("cx", (m) => m.centroid[0]).attr("cy", (m) => m.centroid[1]);
  const hits = mk.selectAll("circle.marker-hit").data(smalls).join("circle").attr("class", "marker-hit").attr("data-id", (m) => m.id).attr("cx", (m) => m.centroid[0]).attr("cy", (m) => m.centroid[1]);
  const caps = g.append("g");

  let k = 1;
  const unitPx = () => {
    const r = svg.node().getBoundingClientRect();
    return Math.min(r.width / v.W, r.height / v.H) || 0.4;
  };
  function resize() {
    const u = unitPx();
    rings.attr("r", 8 / u / Math.sqrt(k));
    hits.attr("r", interactive ? 20 / u / k : 0);
    caps.selectAll(".cap-star").attr("r", 5.5 / u / Math.sqrt(k));
    caps.selectAll(".cap-label").attr("font-size", 14 / u / k).attr("dx", 9 / u / k).attr("dy", 4.5 / u / k);
  }

  // The part of the drawing actually on screen (in viewBox units). With "meet", a tall phone
  // screen shows extra space above and below the viewBox; zooming should use all of it.
  function visible() {
    const r = svg.node().getBoundingClientRect();
    if (!r.width || !r.height) return [[0, 0], [v.W, v.H]];
    const u = Math.min(r.width / v.W, r.height / v.H);
    const w = r.width / u, h = r.height / u;
    const x0 = (v.W - w) / 2, y0 = (v.H - h) / 2;
    return [[x0, y0], [x0 + w, y0 + h]];
  }
  function fitExtents() {
    const [[x0, y0], [x1, y1]] = visible();
    zoom.extent([[x0, y0], [x1, y1]]).translateExtent([[Math.min(0, x0), Math.min(0, y0)], [Math.max(v.W, x1), Math.max(v.H, y1)]]);
  }
  const zoom = d3
    .zoom()
    .scaleExtent([1, opts.maxZoom || 18])
    .on("zoom", (e) => {
      k = e.transform.k;
      g.attr("transform", e.transform);
      resize();
    });
  if (interactive) {
    svg.call(zoom).on("dblclick.zoom", null);
    const tap = (e) => {
      const id = e.currentTarget.getAttribute("data-id");
      if (id && opts.onTap) opts.onTap(id);
    };
    mem.on("click", tap);
    hits.on("click", tap);
  } else {
    svg.style("pointer-events", "none");
  }

  if (opts.tools && interactive) {
    const tools = document.createElement("div");
    tools.className = "map-tools";
    tools.innerHTML = `<button type="button" data-z="in" aria-label="${t("zoomIn")}">${icon("plus")}</button><button type="button" data-z="out" aria-label="${t("zoomOut")}">${icon("minus")}</button><button type="button" data-z="reset" aria-label="${t("resetView")}">${icon("target")}</button>`;
    tools.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.z === "in") svg.transition().duration(250).call(zoom.scaleBy, 1.8);
      else if (b.dataset.z === "out") svg.transition().duration(250).call(zoom.scaleBy, 1 / 1.8);
      else ctl.zoomTo(home, { duration: 350 });
    });
    el.appendChild(tools);
  }

  const sel = (id) => [mem.filter((m) => m.id === id), rings.filter((m) => m.id === id)];
  let home = opts.zoomTo || null;

  const ctl = {
    focus(ids) {
      const s = new Set(ids || []);
      mem.classed("faded", (m) => ids && !s.has(m.id));
      rings.style("opacity", (m) => (ids && !s.has(m.id) ? 0.45 : 1));
    },
    mark(id, cls) {
      for (const s of sel(id)) s.classed(cls, true);
    },
    unmark(cls) {
      mem.classed(cls, false);
      rings.classed(cls, false);
    },
    showCapital(item, label = true) {
      if (!item.capLatLng) return;
      const p = v.projection([item.capLatLng[1], item.capLatLng[0]]);
      if (!p) return;
      caps.append("circle").attr("class", "cap-star").attr("cx", p[0]).attr("cy", p[1]);
      if (label) caps.append("text").attr("class", "cap-label").attr("x", p[0]).attr("y", p[1]).text(L(item.cap));
      resize();
    },
    clearCapitals() {
      caps.selectAll("*").remove();
    },
    zoomTo(ids, { maxK = 6, duration = 0 } = {}) {
      if (!ids || !ids.length) {
        const tr = d3.zoomIdentity;
        (duration ? svg.transition().duration(duration) : svg).call(zoom.transform, tr);
        return;
      }
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const id of ids) {
        const m = v.byId.get(id);
        if (!m) continue;
        x0 = Math.min(x0, m.bounds[0][0]); y0 = Math.min(y0, m.bounds[0][1]);
        x1 = Math.max(x1, m.bounds[1][0]); y1 = Math.max(y1, m.bounds[1][1]);
      }
      if (!isFinite(x0)) return;
      const padX = Math.max(30, (x1 - x0) * 0.25), padY = Math.max(30, (y1 - y0) * 0.25);
      x0 -= padX; x1 += padX; y0 -= padY; y1 += padY;
      fitExtents();
      const [[vx0, vy0], [vx1, vy1]] = visible();
      const kk = Math.max(1, Math.min(maxK, Math.min((vx1 - vx0) / (x1 - x0), (vy1 - vy0) / (y1 - y0))));
      const tr = d3.zoomIdentity.translate((vx0 + vx1) / 2, (vy0 + vy1) / 2).scale(kk).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
      (duration ? svg.transition().duration(duration) : svg).call(zoom.transform, tr);
    },
    setHome(ids) {
      home = ids;
    },
    resize,
  };

  fitExtents();
  if (opts.focus) ctl.focus(opts.focus);
  // Wait a frame so the SVG has its on-screen size before computing marker sizes.
  await new Promise((r) => requestAnimationFrame(r));
  if (opts.zoomTo) ctl.zoomTo(opts.zoomTo, { maxK: opts.maxZoomTo || 6 });
  resize();
  const ro = new ResizeObserver(() => { fitExtents(); resize(); });
  ro.observe(svg.node());
  return ctl;
}
