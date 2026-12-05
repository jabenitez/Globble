// Player progress. v1 keeps it in localStorage; the same shape can later be
// synced to a backend (e.g. Firebase) by swapping persist()/restore().

const KEY = "globble.v1";
const DAY = 24 * 60 * 60 * 1000;
// Leitner boxes: how long until an item comes back for review, by box.
const INTERVAL_DAYS = [0, 1, 2, 4, 8, 16];
export const MASTERED_BOX = 3;

const fresh = () => ({
  profile: null, // { name, lang, sound, voice }
  xp: 0,
  streak: { count: 0, last: null },
  best: { speed: 0 },
  items: {}, // id -> { b: box, d: dueTimestamp, r: right, w: wrong }
  packs: {}, // packId -> { learn, quiz, map, type }
});

let state = restore();

function restore() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...fresh(), ...JSON.parse(raw) };
  } catch (e) {
    /* storage unavailable or corrupt: start fresh */
  }
  return fresh();
}

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    /* private mode or quota: progress lives for this visit only */
  }
}

export const store = {
  get: () => state,
  save: persist,
  reset() {
    const profile = state.profile;
    state = fresh();
    state.profile = profile;
    persist();
  },
  setProfile(p) {
    state.profile = { sound: true, voice: true, ...state.profile, ...p };
    persist();
  },

  item(id) {
    return state.items[id] || { b: 0, d: 0, r: 0, w: 0 };
  },

  // Record an answer. Right answers move the item up a box; wrong ones send it back to box 1.
  grade(id, correct) {
    const it = { ...this.item(id) };
    const now = Date.now();
    if (correct) {
      it.r++;
      it.b = Math.min(5, it.b + 1);
      it.d = startOfDay(now) + INTERVAL_DAYS[it.b] * DAY;
    } else {
      it.w++;
      it.b = 1;
      it.d = now; // due again right away
    }
    state.items[id] = it;
  },

  // Seen on a learn card: enters the system so it shows up in tomorrow's review.
  seen(id) {
    const it = this.item(id);
    if (it.b === 0) state.items[id] = { ...it, b: 1, d: startOfDay(Date.now()) + DAY };
  },

  dueItems(limit = 20) {
    const now = Date.now();
    return Object.entries(state.items)
      .filter(([, v]) => v.b >= 1 && v.d <= now)
      .sort((a, b) => a[1].b - b[1].b || a[1].d - b[1].d)
      .slice(0, limit)
      .map(([id]) => id);
  },

  packStage(packId) {
    return state.packs[packId] || { learn: false, quiz: false, map: false, type: false };
  },
  setPackStage(packId, stage) {
    state.packs[packId] = { ...this.packStage(packId), [stage]: true };
  },
  packStars(packId) {
    const s = this.packStage(packId);
    return (s.quiz ? 1 : 0) + (s.map ? 1 : 0) + (s.type ? 1 : 0);
  },

  addXP(n) {
    state.xp += n;
  },

  // Call once per finished session.
  touchStreak() {
    const today = dayKey(Date.now());
    const s = state.streak;
    if (s.last === today) return false;
    const yesterday = dayKey(Date.now() - DAY);
    s.count = s.last === yesterday ? s.count + 1 : 1;
    s.last = today;
    return true;
  },
  currentStreak() {
    const s = state.streak;
    const today = dayKey(Date.now());
    const yesterday = dayKey(Date.now() - DAY);
    return s.last === today || s.last === yesterday ? s.count : 0;
  },
};

function startOfDay(ts) {
  const d = new Date(ts);
  d.setHours(4, 0, 0, 0); // a "day" rolls over at 4am, so late-night play counts for today
  if (d.getTime() > ts) d.setDate(d.getDate() - 1);
  return d.getTime();
}
function dayKey(ts) {
  const d = new Date(startOfDay(ts));
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}
