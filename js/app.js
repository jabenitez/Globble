// Globble: app shell, routing and the browse screens (home, continent, pack, settings).
import { loadData, db } from "./data.js";
import { store, MASTERED_BOX } from "./store.js";
import { t, L, setLang, getLang } from "./i18n.js";
import { esc, icon, starsHTML } from "./util.js";
import { silhouette, createMap } from "./map.js";
import { startGame } from "./game.js";
import { startLearn } from "./learn.js";

const app = document.getElementById("app");
let teardown = null;

const go = (hash) => {
  if (location.hash === hash) route();
  else location.hash = hash;
};
const wordmark = () => `<span class="wordmark" role="img" aria-label="Globble"><span aria-hidden="true">Gl</span><span class="wordmark-o" aria-hidden="true"></span><span aria-hidden="true">bble</span></span>`;
const mastered = (items) => items.filter((it) => store.item(it.id).b >= MASTERED_BOX).length;
const flagOrBadge = (it, cls = "") => (it.flag ? `<img class="${cls}" src="${it.flag}" alt="" loading="lazy">` : `<span class="sub-badge">${it.id.split("-")[1]}</span>`);

// ---------- Router ----------
async function route() {
  teardown?.();
  teardown = null;
  app.style.removeProperty("--accent");
  const profile = store.get().profile;
  if (!profile) return onboarding();
  setLang(profile.lang || "en");
  const parts = (location.hash.slice(2) || "").split("/").filter(Boolean);
  const [view, a, b] = parts;
  window.scrollTo({ top: 0 });
  try {
    if (!view) return home();
    if (view === "g") return groupView(a);
    if (view === "p") return packView(a);
    if (view === "learn") return learnView(a, Number(b) || 0);
    if (view === "play") return playView(a, decodeURIComponent(b || ""));
    if (view === "settings") return settings();
    return home();
  } catch (e) {
    console.error(e);
    home();
  }
}

// ---------- Onboarding ----------
function onboarding() {
  let lang = navigator.language?.startsWith("es") ? "es" : "en";
  setLang(lang);
  const render = () => {
    app.innerHTML = `
      <section class="onboard">
        ${wordmark()}
        <p class="lede">${t("onboardLede")}</p>
        <form class="panel">
          <div class="seg" role="group" aria-label="${t("language")}">
            <button type="button" data-lang="en" aria-pressed="${lang === "en"}">English</button>
            <button type="button" data-lang="es" aria-pressed="${lang === "es"}">Español</button>
          </div>
          <div class="field">
            <label for="name">${t("onboardName")}</label>
            <input id="name" class="text-input" maxlength="24" autocomplete="given-name" placeholder="${t("namePlaceholder")}">
          </div>
          <button class="btn ink block" type="submit" style="margin-top:18px">${t("letsGo")}</button>
        </form>
      </section>`;
    app.querySelectorAll("[data-lang]").forEach((b) => (b.onclick = () => {
      const name = app.querySelector("#name").value;
      lang = b.dataset.lang;
      setLang(lang);
      render();
      app.querySelector("#name").value = name;
    }));
    app.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      store.setProfile({ name: app.querySelector("#name").value.trim(), lang, sound: true, voice: false });
      go("#/");
    };
  };
  render();
}

// ---------- Home ----------
function home() {
  const s = store.get();
  const due = store.dueItems(999).length;
  const world = db.groups.filter((g) => g.kind === "world");
  const deep = db.groups.filter((g) => g.kind === "subdivision");
  const tile = (g, wide = false) => {
    const m = mastered(g.items);
    const unit = g.kind === "world" ? t("countries", g.items.length) : `${g.items.length} ${L(g.unit)}`;
    return `<button class="tile ${wide ? "wide" : ""}" style="--c: var(--${g.color})" data-go="#/g/${g.id}">
      <div class="shape" data-shape="${g.id}"></div>
      <h3>${esc(L(g.name))}</h3>
      <div class="meta"><span>${unit}</span><span>${m ? `${Math.round((m / g.items.length) * 100)}%` : ""}</span></div>
      <div class="meter"><i style="width:${(m / g.items.length) * 100}%"></i></div>
    </button>`;
  };
  const chipColors = ["aqua", "mango", "coral", "lime", "grape", "tangerine", "sky", "cherry", "aqua"];
  const chips = [
    { href: "#/play/speed/theme:world-mix", ico: "timer", name: t("speed"), desc: t("speedSub") },
    { href: "#/play/flags/theme:world-mix", ico: "flag", name: t("flags"), desc: t("flagsSub") },
    ...db.themes.map((th) => ({ href: `#/play/quiz/theme:${th.id}`, ico: th.icon, name: L(th.name), desc: L(th.desc) })),
  ];

  app.innerHTML = `
    <div class="topbar">
      <div class="grow">${wordmark()}</div>
      <span class="stat" title="Streak">${icon("flame")} ${store.currentStreak()}</span>
      <span class="stat" title="XP">${icon("bolt")} ${s.xp}</span>
      <button class="icon-btn" data-go="#/settings" aria-label="${t("settings")}">${icon("gear")}</button>
    </div>
    <p class="hello">${esc(t("hello", s.profile.name))}</p>
    ${
      due
        ? `<button class="review" data-go="#/play/review/all"><div class="grow"><strong>${t("reviewTitle", due)}</strong><span>${t("reviewSub")}</span></div><span class="go">${t("start")}</span></button>`
        : `<div class="review done"><div class="grow"><strong>${t("reviewDone")}</strong><span>${t("reviewDoneSub")}</span></div></div>`
    }
    <h2 class="section-h">${t("world")}</h2>
    <div class="tiles">${world.map((g) => tile(g)).join("")}</div>
    <h2 class="section-h">${t("deepDive")}</h2>
    <div class="tiles">${deep.map((g) => tile(g)).join("")}</div>
    <h2 class="section-h">${t("challenges")}</h2>
    <div class="chips">${chips
      .map((c, i) => `<button class="chip" style="--c: var(--${chipColors[i % chipColors.length]})" data-go="${c.href}"><span class="ico">${icon(c.ico)}</span><strong>${esc(c.name)}</strong><span>${esc(c.desc)}</span></button>`)
      .join("")}</div>
    <p class="footnote">${t("progressNote")}</p>`;
  bindGo();
  app.querySelectorAll("[data-shape]").forEach(async (el) => {
    el.innerHTML = await silhouette(el.dataset.shape);
  });
}

// ---------- Continent / group ----------
function groupView(id) {
  const g = db.groupById.get(id);
  if (!g) return go("#/");
  app.style.setProperty("--accent", `var(--${g.color})`);
  const m = mastered(g.items);
  const unit = g.kind === "world" ? t("countries", g.items.length) : `${g.items.length} ${L(g.unit)}`;
  const hasFlags = g.items.some((i) => i.flag);
  const all = [
    { mode: "quiz", ico: "quiz", name: t("quizAll"), sub: t("quizAllSub") },
    { mode: "map", ico: "pin", name: t("mapAll"), sub: t("mapAllSub") },
    { mode: "type", ico: "pencil", name: t("typeAll"), sub: t("typeAllSub") },
    ...(hasFlags ? [{ mode: "flags", ico: "flag", name: t("flags"), sub: t("flagsSub") }] : []),
    { mode: "speed", ico: "timer", name: t("speed"), sub: t("speedSub") },
  ];
  app.innerHTML = `
    <header class="band">
      <div class="topbar"><button class="icon-btn" data-go="#/" aria-label="${t("back")}">${icon("back")}</button></div>
      <h1>${esc(L(g.name))}</h1>
      <div class="sub">${unit} · ${t("mastered", m, g.items.length)}</div>
      <div class="meter"><i style="width:${(m / g.items.length) * 100}%"></i></div>
      <div class="preview-map"><div class="map-wrap inline" style="background:transparent"></div></div>
    </header>
    <h2 class="section-h">${t("packs")}</h2>
    <div class="rows">${g.packs
      .map(
        (p) => `<button class="row" data-go="#/p/${p.id}">
          <div class="grow"><strong>${esc(L(p.name))}</strong>
            <div class="flags">${p.items.filter((i) => i.flag).map((i) => `<img src="${i.flag}" alt="" loading="lazy">`).join("")}</div>
            ${g.kind === "subdivision" ? `<span class="count">${p.items.map((i) => L(i.name)).join(", ")}</span>` : ""}
          </div>
          ${starsHTML(store.packStars(p.id))}
        </button>`
      )
      .join("")}</div>
    <h2 class="section-h">${esc(t("groupChallenges", L(g.name)))}</h2>
    <div class="rows">${all
      .map((a) => `<button class="row dark" data-go="#/play/${a.mode}/group:${g.id}"><span class="ico">${icon(a.ico)}</span><div class="grow"><strong>${a.name}</strong><span class="count">${a.sub}</span></div></button>`)
      .join("")}</div>`;
  bindGo();
  createMap(app.querySelector(".preview-map .map-wrap"), { groupId: g.id, interactive: false });
}

// ---------- Pack ----------
function packView(id) {
  const p = db.packById.get(id);
  if (!p) return go("#/");
  const g = db.groupById.get(p.groupId);
  app.style.setProperty("--accent", `var(--${g.color})`);
  const st = store.packStage(id);
  const steps = [
    { key: "learn", name: t("learn"), sub: t("learnSub", p.items.length), href: `#/learn/${id}` },
    { key: "quiz", name: t("quiz"), sub: t("quizSub"), href: `#/play/quiz/pack:${id}` },
    { key: "map", name: t("map"), sub: t("mapSub"), href: `#/play/map/pack:${id}` },
    { key: "type", name: t("type"), sub: t("typeSub"), href: `#/play/type/pack:${id}` },
  ];
  const nextKey = steps.find((s) => !st[s.key])?.key;
  app.innerHTML = `
    <header class="band">
      <div class="topbar"><button class="icon-btn" data-go="#/g/${g.id}" aria-label="${t("back")}">${icon("back")}</button><div class="grow back-title">${esc(L(g.name))}</div></div>
      <h1>${esc(L(p.name))}</h1>
      <div class="sub" style="display:flex;align-items:center;gap:10px">${g.kind === "world" ? t("countries", p.items.length) : `${p.items.length} ${L(g.unit)}`} ${starsHTML(store.packStars(id))}</div>
    </header>
    <div class="steps">${steps
      .map(
        (s, i) => `<button class="step ${st[s.key] ? "done" : ""} ${s.key === nextKey ? "next" : ""}" data-go="${s.href}">
          <span class="num">${i + 1}</span>
          <div><strong>${s.name}</strong><span>${s.sub}</span></div>
          <span class="badge">${s.key === "learn" ? (st.learn ? `<span class="stars">${icon("check")}</span>` : "") : starsHTML(st[s.key] ? 1 : 0, 1)}</span>
        </button>`
      )
      .join("")}</div>
    <h2 class="section-h">${t("inThisPack")}</h2>
    <div class="map-wrap inline" style="height:240px"></div>
    <div class="item-list">${p.items
      .map(
        (it, i) => `<button class="item-row" data-go="#/learn/${id}/${i}">
          ${flagOrBadge(it)}
          <div class="grow"><strong>${esc(L(it.name))}</strong><div class="cap">${esc(L(it.cap))}</div></div>
          <span class="dot b${store.item(it.id).b}"></span>
        </button>`
      )
      .join("")}</div>`;
  bindGo();
  createMap(app.querySelector(".map-wrap"), { groupId: g.id, interactive: false, focus: p.items.map((i) => i.id), zoomTo: p.items.map((i) => i.id), maxZoomTo: 4 }).then((m) =>
    p.items.forEach((it) => m.showCapital(it, false))
  );
}

// ---------- Learn / play ----------
function learnView(packId, index) {
  if (!db.packById.get(packId)) return go("#/");
  teardown = startLearn(app, {
    packId,
    index,
    nav: { exit: () => go(`#/p/${packId}`), toQuiz: () => go(`#/play/quiz/pack:${packId}`) },
  });
}

function playView(mode, scope) {
  const packId = scope.startsWith("pack:") ? scope.slice(5) : null;
  const groupId = scope.startsWith("group:") ? scope.slice(6) : null;
  const back = packId ? `#/p/${packId}` : groupId ? `#/g/${groupId}` : "#/";
  const order = ["learn", "quiz", "map", "type"];
  startGame(app, {
    mode,
    scope,
    nav: {
      exit: () => go(back),
      again: () => route(),
      nextStep: () => {
        const st = store.packStage(packId);
        const next = order.find((k) => !st[k] && k !== mode) || order[order.indexOf(mode) + 1];
        if (!next) return go(back);
        go(next === "learn" ? `#/learn/${packId}` : `#/play/${next}/pack:${packId}`);
      },
      setTeardown: (fn) => (teardown = fn),
    },
  });
}

// ---------- Settings ----------
function settings() {
  const p = store.get().profile;
  let armed = false;
  app.innerHTML = `
    <div class="topbar"><button class="icon-btn" data-go="#/" aria-label="${t("back")}">${icon("back")}</button><div class="grow back-title">${t("settings")}</div></div>
    <form class="panel">
      <div class="field" style="margin-top:0">
        <label for="name">${t("yourName")}</label>
        <input id="name" class="text-input" maxlength="24" value="${esc(p.name || "")}" placeholder="${t("namePlaceholder")}">
      </div>
      <div class="field">
        <label>${t("language")}</label>
        <div class="seg" role="group" aria-label="${t("language")}">
          <button type="button" data-lang="en" aria-pressed="${getLang() === "en"}">English</button>
          <button type="button" data-lang="es" aria-pressed="${getLang() === "es"}">Español</button>
        </div>
      </div>
      <div class="toggle-row"><span>${t("sound")}</span><button type="button" class="switch" role="switch" data-k="sound" aria-checked="${p.sound !== false}" aria-label="${t("sound")}"></button></div>
      <div class="toggle-row"><span>${t("voice")}</span><button type="button" class="switch" role="switch" data-k="voice" aria-checked="${!!p.voice}" aria-label="${t("voice")}"></button></div>
      <button class="btn ink block" type="submit" style="margin-top:20px">${t("save")}</button>
    </form>
    <button class="btn ghost block" data-act="reset" style="margin-top:22px">${t("resetProgress")}</button>
    <p class="footnote">${t("progressNote")}<br>Globble · <a href="https://github.com/jabenitez/Globble" target="_blank" rel="noopener">GitHub</a></p>`;
  bindGo();
  const form = app.querySelector("form");
  form.querySelectorAll("[data-lang]").forEach((b) => (b.onclick = () => {
    store.setProfile({ name: form.querySelector("#name").value.trim(), lang: b.dataset.lang });
    setLang(b.dataset.lang);
    settings();
  }));
  form.querySelectorAll(".switch").forEach((sw) => (sw.onclick = () => {
    const on = sw.getAttribute("aria-checked") !== "true";
    sw.setAttribute("aria-checked", on);
    store.setProfile({ [sw.dataset.k]: on });
  }));
  form.onsubmit = (e) => {
    e.preventDefault();
    store.setProfile({ name: form.querySelector("#name").value.trim() });
    go("#/");
  };
  const reset = app.querySelector('[data-act="reset"]');
  reset.onclick = () => {
    if (!armed) {
      armed = true;
      reset.textContent = t("resetConfirm");
      reset.style.boxShadow = "inset 0 0 0 2px var(--wrong)";
      return;
    }
    store.reset();
    reset.textContent = t("resetDone");
    reset.disabled = true;
  };
}

function bindGo() {
  app.querySelectorAll("[data-go]").forEach((el) => {
    el.addEventListener("click", () => go(el.dataset.go));
  });
}

// ---------- Boot ----------
async function boot() {
  // d3/topojson load with `defer`; module scripts also defer, but be safe.
  if (!window.d3 || !window.topojson) await new Promise((r) => window.addEventListener("load", r, { once: true }));
  try {
    await loadData();
  } catch (e) {
    app.innerHTML = `<p class="hello">Couldn't load the game data. Check your connection and reload.</p>`;
    return;
  }
  window.addEventListener("hashchange", route);
  route();
}
boot();
