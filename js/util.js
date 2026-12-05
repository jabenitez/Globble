// Small helpers: HTML escaping, icons, answer matching, sound, speech, confetti.
import { getLang } from "./i18n.js";
import { store } from "./store.js";

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export const sample = (arr, n) => shuffle(arr).slice(0, n);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// ---------- Icons (inline SVG, stroke-based) ----------
const P = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M4.2 6.2l2.1 2.1M17.7 15.7l2.1 2.1M2.5 12h3M18.5 12h3M4.2 17.8l2.1-2.1M17.7 8.3l2.1-2.1"/>',
  flame: '<path d="M12 21c-4 0-6.5-2.7-6.5-6.2 0-3.3 2.3-5.4 3.6-7.6.4 1.6 1.4 2.6 2.4 3.1C11.2 7 12.6 4.6 14.8 3c-.2 2.6.9 4.2 2.2 5.9 1.1 1.5 1.9 3.3 1.9 5.6C18.9 18.3 16 21 12 21z"/>',
  bolt: '<path d="M13 2L4.5 13.5H11L10 22l8.5-11.5H12z"/>',
  speaker: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 8.5a5 5 0 010 7M18 6a8.5 8.5 0 010 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M7 7l10 10M17 7L7 17"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/>',
  trap: '<path d="M4 18h16M6 18l2-9h8l2 9M9 9V6.5a3 3 0 016 0V9"/>',
  twin: '<circle cx="8.5" cy="12" r="5"/><circle cx="15.5" cy="12" r="5"/>',
  island: '<path d="M3 19c3-2 6-2 9 0s6 2 9 0"/><path d="M12 16V8M12 8c-1.5-2.5-4-3-6-2M12 8c1.5-2.5 4-3 6-2M12 8c-2.2-.2-4 .8-5 2.5M12 8c2.2-.2 4 .8 5 2.5"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 018 0v2.5"/>',
  giant: '<path d="M3 20l6-12 4 7 3-4 5 9z"/>',
  tiny: '<circle cx="12" cy="12" r="2.5"/><circle cx="12" cy="12" r="8" stroke-dasharray="2 3"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  pencil: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>',
  cards: '<rect x="4" y="6" width="12" height="15" rx="2"/><path d="M8 3h10a2 2 0 012 2v13"/>',
  pin: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0113 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  quiz: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 114 2c-1 .6-1.5 1.2-1.5 2.3M12 17h.01"/>',
  replay: '<path d="M4 12a8 8 0 108-8H8M8 1.5L5 4.5l3 3"/>',
};
export function icon(name, cls = "") {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ""}</svg>`;
}
export const starIcon = (on) =>
  `<svg class="${on ? "on" : "off"}" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"/></svg>`;
export const starsHTML = (n, total = 3) => `<span class="stars" aria-label="${n}/${total}">${Array.from({ length: total }, (_, i) => starIcon(i < n)).join("")}</span>`;

// ---------- Answer matching ----------
export function normalize(s) {
  return String(s)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[ʻ’'`´.,\-()]/g, " ")
    .replace(/\bst\b/g, "saint")
    .replace(/\s+/g, " ")
    .trim();
}
function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}
const allowance = (len) => (len <= 4 ? 0 : len <= 7 ? 1 : len <= 12 ? 2 : 3);

// Returns "exact", "close" (accepted with spelling note), or null.
export function matchAnswer(input, accepted) {
  const x = normalize(input);
  if (!x) return null;
  let best = null;
  for (const a of accepted) {
    const y = normalize(a);
    if (!y) continue;
    if (x === y || x.replace(/ /g, "") === y.replace(/ /g, "")) return "exact";
    const d = levenshtein(x, y);
    if (d <= allowance(y.length)) best = "close";
  }
  return best;
}

// ---------- Sound (tiny synth, no audio files) ----------
let ctx;
function tone(freq, start, dur, type = "sine", gain = 0.12) {
  ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  const t0 = ctx.currentTime + start;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}
export const sfx = {
  enabled: () => store.get().profile?.sound !== false,
  right() {
    if (!this.enabled()) return;
    try { tone(660, 0, 0.12, "triangle"); tone(990, 0.08, 0.18, "triangle"); } catch (e) {}
    navigator.vibrate?.(15);
  },
  wrong() {
    if (!this.enabled()) return;
    try { tone(180, 0, 0.22, "square", 0.06); tone(140, 0.1, 0.25, "square", 0.05); } catch (e) {}
    navigator.vibrate?.([30, 40, 30]);
  },
  win() {
    if (!this.enabled()) return;
    try { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22, "triangle", 0.1)); } catch (e) {}
  },
  tick() {
    if (!this.enabled()) return;
    try { tone(1200, 0, 0.04, "square", 0.03); } catch (e) {}
  },
};

// ---------- Speech ----------
export function speak(text, langOverride) {
  if (!("speechSynthesis" in window) || !text) return;
  const lang = langOverride || getLang();
  const u = new SpeechSynthesisUtterance(text);
  const voices = speechSynthesis.getVoices();
  const prefs = lang === "es" ? ["es-MX", "es-US", "es-419", "es-ES", "es"] : ["en-CA", "en-US", "en-GB", "en"];
  for (const p of prefs) {
    const v = voices.find((v) => v.lang?.replace("_", "-").startsWith(p));
    if (v) { u.voice = v; break; }
  }
  u.lang = u.voice?.lang || prefs[0];
  u.rate = 0.9;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}
export const canSpeak = () => "speechSynthesis" in window;

// ---------- Confetti ----------
export function confetti() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = document.createElement("canvas");
  c.className = "confetti";
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = innerWidth * dpr;
  c.height = innerHeight * dpr;
  document.body.appendChild(c);
  const g = c.getContext("2d");
  g.scale(dpr, dpr);
  const colors = ["#ffb21e", "#ff5d8f", "#8e6cff", "#3ddc84", "#ff7f2a", "#22d3c5", "#ffffff"];
  const bits = Array.from({ length: 110 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 80,
    y: innerHeight * 0.32,
    vx: (Math.random() - 0.5) * 11,
    vy: -Math.random() * 12 - 4,
    s: 6 + Math.random() * 7,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    c: pick(colors),
  }));
  let frame = 0;
  (function step() {
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const b of bits) {
      b.vy += 0.32; b.vx *= 0.99; b.x += b.vx; b.y += b.vy; b.r += b.vr;
      g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.fillStyle = b.c;
      g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); g.restore();
    }
    if (++frame < 150) requestAnimationFrame(step);
    else c.remove();
  })();
}
