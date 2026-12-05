// Game sessions: quiz, flags, type, map, speed and review.
import { db, scopeItems, scopeGroupId, allCountries } from "./data.js";
import { store } from "./store.js";
import { t, L } from "./i18n.js";
import { esc, icon, shuffle, sample, pick, matchAnswer, sfx, confetti, starIcon } from "./util.js";
import { createMap } from "./map.js";

const ROUND_SIZE = 15;
const SPEED_SECONDS = 60;
const PASS = 0.8;

const KINDS = {
  quiz: (it) => (it.kind === "country" ? ["capOf", "countryOf", "flagOf"] : ["capOf", "countryOf"]),
  flags: () => ["flagOf", "flagPick"],
  type: () => ["typeCap"],
  map: () => ["mapTap"],
  speed: (it) => (it.kind === "country" ? ["capOf", "countryOf", "flagOf"] : ["capOf", "countryOf"]),
  review: (it) => (store.item(it.id).b >= 2 ? ["typeCap", "capOf", "countryOf"] : ["capOf", "countryOf"]),
};
const XP = { capOf: 10, countryOf: 10, flagOf: 10, flagPick: 10, typeCap: 15, mapTap: 12 };

function pickItems(mode, scope) {
  if (mode === "review") return store.dueItems(20).map((id) => db.items.get(id)).filter(Boolean);
  let items = scopeItems(scope);
  if (mode === "flags") items = items.filter((i) => i.flag);
  const [kind, id] = scope.split(":");
  if (kind === "pack" || mode === "speed") return shuffle(items);
  if (kind === "theme") {
    const theme = db.themes.find((th) => th.id === id);
    return sample(items, theme?.rule === "random" ? theme.count : 20);
  }
  return sample(items, ROUND_SIZE);
}

// Distractors come from the same pack, then the same group, then anywhere.
function pool(item) {
  const pack = db.packById.get(item.packId);
  const group = db.groupById.get(item.groupId);
  const near = (pack?.items || []).filter((i) => i !== item);
  const mid = (group?.items || []).filter((i) => i !== item && !near.includes(i));
  return [...shuffle(near), ...shuffle(mid), ...shuffle(item.kind === "country" ? allCountries() : [])];
}

function optionsFor(item, kind) {
  const others = pool(item);
  if (kind === "capOf") {
    const right = L(item.cap);
    const opts = [right];
    if (item.trap) opts.push(L(item.trap));
    for (const o of others) {
      if (opts.length >= 4) break;
      const c = L(o.cap);
      if (!opts.includes(c)) opts.push(c);
    }
    return { right, opts: shuffle(opts).map((label) => ({ label, ok: label === right })) };
  }
  // countryOf / flagOf / flagPick: options are items
  const chosen = [item];
  for (const o of others) {
    if (chosen.length >= 4) break;
    if ((kind === "flagOf" || kind === "flagPick") && !o.flag) continue;
    if (!chosen.find((c) => L(c.name) === L(o.name))) chosen.push(o);
  }
  return { right: L(item.name), opts: shuffle(chosen).map((o) => ({ label: L(o.name), flag: o.flag, ok: o === item, item: o })) };
}

export async function startGame(app, { mode, scope, nav }) {
  const items = pickItems(mode, scope);
  const groupId = scopeGroupId(scope);
  const packId = scope.startsWith("pack:") ? scope.slice(5) : null;
  if (!items.length) {
    app.innerHTML = `<div class="topbar"><button class="icon-btn" data-act="exit" aria-label="${t("close")}">${icon("close")}</button></div><p class="hello">${t("nothingDue")}</p>`;
    app.querySelector('[data-act="exit"]').onclick = () => nav.exit();
    return;
  }

  const S = {
    queue: items.map((it) => ({ item: it, kind: pick(KINDS[mode](it)), retry: false })),
    total: items.length,
    firstTry: new Map(), // id -> correct?
    missed: [],
    xp: 0,
    combo: 0,
    done: 0,
    speedRight: 0,
    timeLeft: SPEED_SECONDS,
    timer: null,
    ended: false,
  };
  if (mode === "speed") {
    // Endless: keep refilling with shuffled items.
    S.queue = [];
    const refill = () => shuffle(items).forEach((it) => S.queue.push({ item: it, kind: pick(KINDS.speed(it)), retry: false }));
    refill();
    S.refill = refill;
  }

  const accent = groupId ? `var(--${db.groupById.get(groupId).color})` : "var(--aqua)";
  app.style.setProperty("--accent", accent);

  app.innerHTML = `
    <section class="game">
      <div class="game-top">
        <button class="icon-btn" data-act="exit" aria-label="${t("close")}">${icon("close")}</button>
        <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${S.total}"><i></i></div>
        ${mode === "speed" ? `<div class="timer" aria-live="off">${SPEED_SECONDS}</div>` : `<div class="combo" aria-live="off"></div>`}
      </div>
      <div class="stage" style="display:flex;flex-direction:column;flex:1"></div>
    </section>
    <div class="sheet" role="status"></div>`;
  const stage = app.querySelector(".stage");
  const sheet = app.querySelector(".sheet");
  const bar = app.querySelector(".progress i");
  const comboEl = app.querySelector(".combo");
  const timerEl = app.querySelector(".timer");
  app.querySelector('[data-act="exit"]').onclick = () => {
    cleanup();
    nav.exit();
  };

  let mapCtl = null;
  let mapReady = null;
  if (mode === "map") {
    // One persistent map for the whole session.
    stage.innerHTML = `<div class="map-ask" aria-live="polite"></div><div class="map-wrap"></div>`;
    const homeIds = packId ? db.packById.get(packId).items.map((i) => i.id) : null;
    mapReady = createMap(stage.querySelector(".map-wrap"), {
      groupId,
      tools: true,
      focus: homeIds,
      zoomTo: homeIds,
      onTap: (id) => S.onMapTap?.(id),
    }).then((c) => (mapCtl = c));
  }

  function cleanup() {
    clearInterval(S.timer);
    S.ended = true;
    sheet.classList.remove("show");
  }
  nav.setTeardown?.(cleanup);

  function updateTop() {
    const pct = mode === "speed" ? (SPEED_SECONDS - S.timeLeft) / SPEED_SECONDS : S.done / S.total;
    bar.style.width = `${Math.min(100, pct * 100)}%`;
    if (comboEl) comboEl.textContent = S.combo >= 3 ? `×${S.combo}` : "";
  }

  if (mode === "speed") {
    S.timer = setInterval(() => {
      S.timeLeft--;
      timerEl.textContent = S.timeLeft;
      timerEl.classList.toggle("low", S.timeLeft <= 10);
      if (S.timeLeft <= 5 && S.timeLeft > 0) sfx.tick();
      updateTop();
      if (S.timeLeft <= 0) finish();
    }, 1000);
  }

  function record(item, correct, kind) {
    if (!S.firstTry.has(item.id)) {
      S.firstTry.set(item.id, correct);
      store.grade(item.id, correct);
      if (!correct) S.missed.push(item);
    }
    if (correct) {
      S.combo++;
      const gain = (XP[kind] || 10) + Math.min(S.combo, 5) * 2;
      S.xp += gain;
      if (mode === "speed") S.speedRight++;
      sfx.right();
    } else {
      S.combo = 0;
      sfx.wrong();
    }
  }

  function showSheet({ ok, verdict, answer, item, onNext, auto }) {
    const memo = !ok && item?.mn ? `<div class="memo"><span class="lbl">${t("rememberIt")}</span>${esc(L(item.mn))}</div>` : "";
    sheet.className = `sheet ${ok ? "right" : "wrong"}`;
    sheet.innerHTML = `
      <div class="verdict">${icon(ok ? "check" : "x")} ${esc(verdict)}</div>
      ${answer ? `<div class="answer">${answer}</div>` : ""}
      ${memo}
      <button class="btn block" type="button">${t("continue")}</button>`;
    requestAnimationFrame(() => sheet.classList.add("show"));
    let timer;
    const go = () => {
      clearTimeout(timer);
      sheet.classList.remove("show");
      document.removeEventListener("keydown", onKey);
      onNext();
    };
    const onKey = (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); }
    };
    sheet.querySelector("button").onclick = go;
    setTimeout(() => {
      sheet.querySelector("button")?.focus({ preventScroll: true });
      document.addEventListener("keydown", onKey);
    }, 50);
    if (auto) timer = setTimeout(go, auto);
  }

  function next() {
    if (S.ended) return;
    if (mode === "speed" && S.queue.length < 2) S.refill();
    const q = S.queue.shift();
    if (!q) return finish();
    updateTop();
    render(q);
  }

  function advance(q, correct) {
    if (!q.retry) S.done++;
    if (!correct && !q.retry && mode !== "speed") {
      // Ask missed ones again at the end (not scored) so the round ends on a right answer.
      S.queue.push({ item: q.item, kind: q.kind === "mapTap" ? "mapTap" : pick(KINDS[mode](q.item)), retry: true });
    }
    updateTop();
    next();
  }

  // ---------- Renderers ----------
  function render(q) {
    if (q.kind === "mapTap") return renderMap(q);
    if (q.kind === "typeCap") return renderType(q);
    return renderChoice(q);
  }

  function promptHTML(q) {
    const it = q.item;
    const name = L(it.name);
    const long = (s) => (s.length > 16 ? " long" : "");
    if (q.kind === "capOf") {
      return `${it.flag ? `<img class="flag-sm" src="${it.flag}" alt="">` : ""}<div class="ask">${t("capitalOf")}</div><div class="big${long(name)}">${esc(name)}?</div>`;
    }
    if (q.kind === "countryOf") {
      const cap = L(it.cap);
      return `<div class="big${long(cap)}">${esc(cap)}</div><div class="ask" style="margin-top:8px">${esc(t("isCapitalOfTail"))}</div>`;
    }
    if (q.kind === "flagOf") return `<div class="ask">${t("whoseFlag")}</div><img class="flag-hero" src="${it.flag}" alt="">`;
    if (q.kind === "flagPick") return `<div class="ask">${t("whichFlag")}</div><div class="big${long(name)}">${esc(name)}?</div>`;
    return "";
  }

  function renderChoice(q) {
    const it = q.item;
    const { right, opts } = optionsFor(it, q.kind);
    const flagGrid = q.kind === "flagPick";
    stage.innerHTML = `
      <div class="prompt">${promptHTML(q)}</div>
      <div class="options ${flagGrid ? "flags" : ""}">
        ${opts
          .map(
            (o, i) => `<button class="opt ${flagGrid ? "flag-opt" : ""}" type="button" data-i="${i}" ${flagGrid ? `aria-label="${esc(o.label)}"` : ""}>
              ${flagGrid ? `<img src="${o.flag}" alt="">` : `${q.kind === "countryOf" && o.flag ? `<img src="${o.flag}" alt="">` : ""}<span>${esc(o.label)}</span>`}
            </button>`
          )
          .join("")}
      </div>`;
    const buttons = [...stage.querySelectorAll(".opt")];
    let answered = false;
    const choose = (i) => {
      if (answered || S.ended) return;
      answered = true;
      const o = opts[i];
      const ok = o.ok;
      record(it, ok, q.kind);
      buttons.forEach((b, j) => {
        if (opts[j].ok) b.classList.add("right");
        else if (j === i) b.classList.add("wrong");
        else b.classList.add("dim");
      });
      if (mode === "speed") {
        setTimeout(() => advance(q, ok), ok ? 260 : 700);
        return;
      }
      const answerLine = answerText(it, q.kind, ok, o);
      showSheet({
        ok,
        verdict: ok ? pick(t("nice")) : t("notQuite"),
        answer: answerLine,
        item: it,
        auto: ok ? 1100 : 0,
        onNext: () => advance(q, ok),
      });
    };
    buttons.forEach((b, i) => (b.onclick = () => choose(i)));
    const onKey = (e) => {
      const n = Number(e.key);
      if (n >= 1 && n <= opts.length) { document.removeEventListener("keydown", onKey); choose(n - 1); }
    };
    document.addEventListener("keydown", onKey);
    stage.addEventListener("click", () => document.removeEventListener("keydown", onKey), { once: true });
  }

  function answerText(it, kind, ok, chosen) {
    const name = esc(L(it.name));
    const cap = esc(L(it.cap));
    if (kind === "capOf") {
      if (!ok && it.trap && chosen && chosen.label === L(it.trap)) return t("trapMsg", esc(L(it.trap)), cap);
      return ok ? `${cap}, ${name}` : t("itsActually", cap);
    }
    if (kind === "countryOf") return ok ? `${cap}, ${name}` : t("itsActually", name);
    if (kind === "flagOf" || kind === "flagPick") return ok ? `${name} · ${cap}` : t("itsActually", name);
    return "";
  }

  function renderType(q) {
    const it = q.item;
    const name = L(it.name);
    stage.innerHTML = `
      <div class="prompt">
        ${it.flag ? `<img class="flag-sm" src="${it.flag}" alt="">` : ""}
        <div class="ask">${t("typeCapital")}</div>
        <div class="big${name.length > 16 ? " long" : ""}">${esc(name)}</div>
      </div>
      <form class="type-box" autocomplete="off">
        <div class="hint-line" aria-live="polite"></div>
        <input class="type-input" type="text" inputmode="text" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="${t("typePlaceholder")}" aria-label="${t("typePlaceholder")}">
        <div class="btn-row" style="margin-top:0">
          <button class="btn ghost" type="button" data-act="hint">${t("hint")}</button>
          <button class="btn primary" type="submit">${t("check")}</button>
        </div>
        <button class="btn ghost block" type="button" data-act="skip" style="box-shadow:none;min-height:44px">${t("skip")}</button>
      </form>`;
    const form = stage.querySelector("form");
    const input = stage.querySelector("input");
    const hintLine = stage.querySelector(".hint-line");
    let hinted = 0;
    let answered = false;
    setTimeout(() => input.focus({ preventScroll: true }), 60);
    stage.querySelector('[data-act="hint"]').onclick = () => {
      const capName = L(it.cap);
      hinted++;
      hintLine.textContent = hinted === 1 ? t("hintFirst", capName[0]) : `${capName.slice(0, Math.min(capName.length - 1, hinted + 1))}…`;
      input.focus({ preventScroll: true });
    };
    const finishQ = (ok, msg) => {
      answered = true;
      input.blur();
      input.classList.add(ok ? "right" : "wrong");
      record(it, ok, "typeCap");
      showSheet({ ok, verdict: ok ? pick(t("nice")) : t("notQuite"), answer: msg, item: it, auto: ok ? 1300 : 0, onNext: () => advance(q, ok) });
    };
    stage.querySelector('[data-act="skip"]').onclick = () => {
      if (answered) return;
      finishQ(false, t("itsActually", esc(L(it.cap))));
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      if (answered) return;
      const val = input.value.trim();
      if (!val) return input.focus();
      const accepted = [it.cap.en, it.cap.es, ...it.alt];
      const m = matchAnswer(val, accepted);
      const cap = esc(L(it.cap));
      if (m === "exact") return finishQ(true, `${cap}, ${esc(name)}`);
      if (m === "close") return finishQ(true, t("closeEnough", cap));
      if (it.trap && matchAnswer(val, [it.trap.en, it.trap.es])) return finishQ(false, t("trapMsg", esc(L(it.trap)), cap));
      finishQ(false, t("itsActually", cap));
    };
  }

  async function renderMap(q) {
    await mapReady;
    const it = q.item;
    const ask = stage.querySelector(".map-ask");
    ask.innerHTML = `<div class="ask muted small">${t("tapOn")}</div><div class="big">${it.flag ? `<img src="${it.flag}" alt="">` : ""}${esc(L(it.name))}</div>`;
    let answered = false;
    S.onMapTap = (id) => {
      if (answered || S.ended) return;
      answered = true;
      const ok = id === it.id;
      record(it, ok, "mapTap");
      if (ok) {
        mapCtl.mark(id, "hit-right");
        mapCtl.showCapital(it);
        showSheet({
          ok: true,
          verdict: pick(t("nice")),
          answer: `${esc(L(it.name))}: ${esc(L(it.cap))}`,
          item: it,
          auto: 1200,
          onNext: () => {
            mapCtl.unmark("hit-right");
            mapCtl.mark(id, "solved");
            mapCtl.clearCapitals();
            advance(q, true);
          },
        });
      } else {
        const tapped = db.items.get(id);
        mapCtl.mark(id, "hit-wrong");
        mapCtl.mark(it.id, "target");
        mapCtl.showCapital(it);
        mapCtl.zoomTo([it.id, id], { maxK: 5, duration: 450 });
        showSheet({
          ok: false,
          verdict: t("notQuite"),
          answer: `${esc(t("thatsX", L(tapped?.name)))} ${t("itsActually", esc(L(it.name)))}`,
          item: it,
          onNext: () => {
            mapCtl.unmark("hit-wrong");
            mapCtl.unmark("target");
            mapCtl.clearCapitals();
            const home = packId ? db.packById.get(packId).items.map((i) => i.id) : null;
            mapCtl.zoomTo(home, { duration: 350 });
            advance(q, false);
          },
        });
      }
    };
  }

  // ---------- Results ----------
  function finish() {
    if (S.ended) return;
    cleanup();
    const right = [...S.firstTry.values()].filter(Boolean).length;
    const total = mode === "speed" ? S.speedRight : S.firstTry.size || S.total;
    const pct = mode === "speed" ? 1 : right / Math.max(1, total);
    store.addXP(S.xp);
    const streakUp = store.touchStreak();

    let starStage = null;
    if (packId && ["quiz", "map", "type"].includes(mode) && pct >= PASS) {
      if (!store.packStage(packId)[mode]) starStage = mode;
      store.setPackStage(packId, mode);
    }
    let newBest = false;
    if (mode === "speed") {
      if (S.speedRight > (store.get().best.speed || 0)) {
        store.get().best.speed = S.speedRight;
        newBest = S.speedRight > 0;
      }
    }
    store.save();

    const verdict =
      mode === "speed" ? (newBest ? t("newBest") : t("timeUp")) :
      pct === 1 ? t("results").perfect : pct >= PASS ? t("results").great : pct >= 0.5 ? t("results").good : t("results").keep;

    const missed = [...new Set(S.missed)];
    app.innerHTML = `
      <section class="results">
        <div class="topbar"><button class="icon-btn" data-act="exit" aria-label="${t("close")}">${icon("close")}</button></div>
        ${starStage ? `<div class="star-burst">${starIcon(true)}</div>` : ""}
        <div class="score">${mode === "speed" ? S.speedRight : right}${mode === "speed" ? "" : `<small>/${total}</small>`}</div>
        <div class="verdict-line">${esc(verdict)}</div>
        <div class="earned">
          ${starStage ? `<span class="stat">${esc(t("starEarned", t(starStage)))}</span>` : ""}
          <span class="stat">${icon("bolt")} ${t("xp", S.xp)}</span>
          ${streakUp || store.currentStreak() > 1 ? `<span class="stat">${icon("flame")} ${t("streak", store.currentStreak())}</span>` : ""}
          ${mode === "speed" ? `<span class="stat">${t("best", store.get().best.speed)}</span>` : ""}
        </div>
        <div class="btn-row">
          <button class="btn ghost" data-act="again">${icon("replay")} ${t("playAgain")}</button>
          <button class="btn primary" data-act="next">${packId ? t("nextStep") : t("done")}</button>
        </div>
        ${
          missed.length
            ? `<div class="missed"><h2 class="section-h">${t("missedTitle")}</h2><div class="item-list">${missed
                .map(
                  (it) => `<div class="item-row">${it.flag ? `<img src="${it.flag}" alt="">` : `<span class="sub-badge">${it.id.split("-")[1]}</span>`}
                  <div class="grow"><strong>${esc(L(it.name))}</strong> <span class="cap">· ${esc(L(it.cap))}</span>${it.mn ? `<span class="mn">${esc(L(it.mn))}</span>` : ""}</div></div>`
                )
                .join("")}</div></div>`
            : ""
        }
      </section>`;
    if (pct >= PASS || newBest) { confetti(); sfx.win(); }
    app.querySelector('[data-act="exit"]').onclick = () => nav.exit();
    app.querySelector('[data-act="again"]').onclick = () => nav.again();
    app.querySelector('[data-act="next"]').onclick = () => (packId ? nav.nextStep() : nav.exit());
  }

  if (mode === "map") await mapReady;
  next();
}
