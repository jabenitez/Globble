// Learn cards: one country at a time with map, flag, capital, pronunciation,
// mnemonic and a fun fact.
import { db } from "./data.js";
import { store } from "./store.js";
import { t, L, getLang } from "./i18n.js";
import { esc, icon, speak, canSpeak } from "./util.js";
import { createMap } from "./map.js";

export function startLearn(app, { packId, index = 0, nav }) {
  const pack = db.packById.get(packId);
  const group = db.groupById.get(pack.groupId);
  const items = pack.items;
  let i = Math.max(0, Math.min(items.length - 1, index));
  let dir = 1;
  app.style.setProperty("--accent", `var(--${group.color})`);

  app.innerHTML = `
    <section class="learn">
      <div class="topbar">
        <button class="icon-btn" data-act="exit" aria-label="${t("close")}">${icon("close")}</button>
        <div class="grow back-title">${esc(L(pack.name))}</div>
        <div class="learn-count" aria-live="polite"></div>
      </div>
      <div class="card-slot"></div>
      <div class="learn-nav">
        <button class="btn ghost" data-act="prev">${t("prev")}</button>
        <button class="btn primary" data-act="next">${t("next")}</button>
      </div>
    </section>`;
  const slot = app.querySelector(".card-slot");
  const count = app.querySelector(".learn-count");
  const prevBtn = app.querySelector('[data-act="prev"]');
  const nextBtn = app.querySelector('[data-act="next"]');
  app.querySelector('[data-act="exit"]').onclick = () => { cleanup(); nav.exit(); };

  function card() {
    const it = items[i];
    store.seen(it.id);
    store.save();
    const capName = L(it.cap);
    const say = getLang() === "en" && it.say ? `<div class="say">${esc(it.say)}</div>` : "";
    slot.innerHTML = `
      <article class="card ${dir < 0 ? "back-in" : ""}">
        <div class="card-map"><div class="map-wrap inline"></div></div>
        <div class="card-body">
          <div class="card-head">
            ${it.flag ? `<img src="${it.flag}" alt="">` : `<span class="sub-badge">${it.id.split("-")[1]}</span>`}
            <div class="country">${esc(L(it.name))}</div>
          </div>
          <div class="capital-lbl">${t("capital")}</div>
          <div class="capital${capName.length > 16 ? " long" : ""}">
            <span>${esc(capName)}</span>
            ${canSpeak() ? `<button class="say-btn" type="button" data-act="say" aria-label="${t("sayIt")}">${icon("speaker")}</button>` : ""}
          </div>
          ${say}
          ${it.mn ? `<div class="memo"><span class="lbl">${t("rememberIt")}</span>${esc(L(it.mn))}</div>` : ""}
          ${it.fact ? `<div class="fact"><span class="lbl">${t("funFact")}</span>${esc(L(it.fact))}</div>` : ""}
          ${it.note ? `<div class="note"><strong>${t("multiCap")}:</strong> ${esc(L(it.note))}</div>` : ""}
        </div>
      </article>`;
    count.textContent = `${i + 1}/${items.length}`;
    prevBtn.disabled = i === 0;
    nextBtn.textContent = i === items.length - 1 ? t("finishLearn") : t("next");
    slot.querySelector('[data-act="say"]')?.addEventListener("click", () => speak(capName));
    if (store.get().profile?.voice) speak(capName);
    createMap(slot.querySelector(".map-wrap"), {
      groupId: pack.groupId,
      interactive: false,
      focus: pack.items.map((x) => x.id),
      zoomTo: [it.id],
      maxZoomTo: it.kind === "country" ? 5 : 3,
    }).then((m) => {
      m.mark(it.id, "target");
      m.showCapital(it);
    });
    window.scrollTo({ top: 0 });
  }

  const go = (d) => {
    if (d > 0 && i === items.length - 1) {
      store.setPackStage(packId, "learn");
      store.save();
      cleanup();
      return nav.toQuiz();
    }
    const ni = i + d;
    if (ni < 0 || ni >= items.length) return;
    dir = d;
    i = ni;
    card();
  };
  prevBtn.onclick = () => go(-1);
  nextBtn.onclick = () => go(1);

  const onKey = (e) => {
    if (e.key === "ArrowRight") go(1);
    if (e.key === "ArrowLeft") go(-1);
  };
  document.addEventListener("keydown", onKey);

  // Swipe left/right on the card.
  let sx = null, sy = null;
  slot.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  slot.addEventListener("touchend", (e) => {
    if (sx == null) return;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
    sx = null;
  });

  function cleanup() {
    document.removeEventListener("keydown", onKey);
    if ("speechSynthesis" in window) speechSynthesis.cancel();
  }
  card();
  return cleanup;
}
