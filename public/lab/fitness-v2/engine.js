// Elite Fitness engine: every training and food rule from spec/program-rules.md, as pure functions.
// No DOM, no storage, no clock: dates come in as "YYYY-MM-DD" strings. Works in the browser and in node.

// ---------- Dates (local calendar days, never a time zone) ----------
export const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parts = (iso) => { const [y, m, d] = String(iso).split("-").map(Number); return Date.UTC(y, m - 1, d); };
export const isISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
export const addDays = (iso, n) => new Date(parts(iso) + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((parts(b) - parts(a)) / 864e5);
export const dow = (iso) => (new Date(parts(iso)).getUTCDay() + 6) % 7; // Monday = 0
export const mondayOf = (iso) => addDays(iso, -dow(iso));
// A Date at local noon, only for showing a day's name. Noon never slips into another day.
export const showDate = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d, 12); };
export function ageOn(dob, today) {
  if (!isISO(dob)) return null;
  const a = +today.slice(0, 4) - +dob.slice(0, 4) - (today.slice(5) < dob.slice(5) ? 1 : 0);
  return a >= 0 && a < 120 ? a : null;
}
export const hash = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const sum = (a) => a.reduce((x, y) => x + y, 0);
const avg = (a) => (a.length ? sum(a) / a.length : null);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---------- Section 2: levels ----------
export const LEVELS = { push: [[0, 1], [5, 2], [15, 3], [30, 4]], pull: [[0, 1], [1, 2], [4, 3], [10, 4]], core: [[0, 1], [30, 2], [60, 3], [120, 4]] };
export const levelFor = (k, v) => LEVELS[k].reduce((lv, [min, l]) => ((+v || 0) >= min ? l : lv), 1);
export function legsLevel(status, squat = []) {
  const base = { never: 1, under_6_months: 2, "6_to_24_months": 3, over_2_years: 4 }[status] || 1;
  return Math.max(1, base - ((squat || []).length >= 2 ? 1 : 0));
}
// PAR-Q: any YES and no "My doctor cleared me" = blocked (light Foundation, level 1, no plyos, no intervals, no tests).
export const parqBlocked = (profile, intake) => (intake?.parq || []).some(Boolean) && !profile?.doctorCleared;
export const parqExpired = (intake, today) => !!intake?.ackDate && daysBetween(intake.ackDate, today) > 365;
export function levelsFor(profile, intake, test) {
  if (parqBlocked(profile, intake) || !test) return { push: 1, pull: 1, legs: 1, core: 1 };
  return { push: levelFor("push", test.push), pull: levelFor("pull", test.pull), legs: legsLevel(profile.status, test.squat), core: levelFor("core", test.core) };
}
export function needsFoundation(profile, intake, test) {
  return (intake?.parq || []).some(Boolean) || ["never", "under_6_months"].includes(profile.status) || !test || Object.values(levelsFor(profile, intake, test)).includes(1);
}
export const foundationPassed = (test) => !!test && +test.push >= 10 && +test.core >= 60 && (test.squat || []).length === 0;

// ---------- Section 3: goal tables ----------
export const GOALS = {
  foundation: { label: "Foundation", sets: [1, 3], reps: [12, 20], rir: [3, 4], tempo: "4-2-1", rest: [0, 90], weekly: [6, 10] },
  muscle_gain: { label: "Muscle gain", sets: [3, 5], reps: [6, 12], small: [10, 20], rir: [1, 3], tempo: "2-0-2", rest: [60, 120], restBig: [120, 180], weekly: [10, 20], repBlocks: [[8, 12], [6, 10], [10, 15]], pace: "+1 to 2 lb a month" },
  strength: { label: "Strength", sets: [3, 6], reps: [1, 6], rir: [1, 3], tempo: "2-1-X", rest: [120, 300], weekly: [6, 12], pace: "Max up 2 to 5% each block" },
  performance: { label: "Performance", sets: [3, 6], reps: [1, 5], plyo: [3, 6], rir: [1, 3], tempo: "X (fast)", rest: [120, 300], weekly: [0, 12], pace: "Test scores up each block" },
  weight_loss: { label: "Weight loss", sets: [2, 4], reps: [8, 15], rir: [2, 3], tempo: "2-0-2", rest: [30, 90], weekly: [8, 14], pace: "1 to 2 lb down a week" },
  general_health: { label: "General health", sets: [2, 3], reps: [8, 15], rir: [2, 4], tempo: "2-0-2", rest: [60, 90], weekly: [6, 10], pace: "Test scores up each block" },
};

// ---------- Section 4: splits ----------
const LIFT = { 2: ["full_a", "full_b"], 3: ["full_a", "full_b", "full_c"], 4: ["upper_a", "lower_a", "upper_b", "lower_b"], 5: ["upper_a", "lower_a", "push", "pull", "legs"], 6: ["push", "pull", "legs", "push", "pull", "legs"] };
const FIT = { 2: ["full_a", "full_b"], 3: ["full_a", "full_b", "full_c"], 4: ["full_a", "conditioning", "full_b", "conditioning"], 5: ["upper_a", "lower_a", "conditioning", "full_a", "cardio"], 6: ["upper_a", "lower_a", "conditioning", "upper_b", "lower_b", "cardio"] };
const PERF = { 2: ["full_a+speed", "full_b+speed"], 3: ["full_a", "speed_agility", "full_b"], 4: ["lower_a+power", "upper_a", "speed_agility", "full_a"], 5: ["lower_a+power", "upper_a", "speed_agility", "full_a", "conditioning"], 6: ["upper_a", "lower_a", "push", "pull", "legs", "speed_agility"] };
export const SPLITS = { muscle_gain: LIFT, strength: LIFT, weight_loss: FIT, general_health: FIT, performance: PERF };
const PERF_IN = { 2: ["full_a", "full_b"], 3: ["full_a", "speed_agility", "full_b"], 4: ["full_a", "speed_agility", "full_b", "speed_agility"], 5: ["full_a", "speed_agility", "full_b", "speed_agility", "recovery"], 6: ["full_a", "speed_agility", "recovery", "full_b", "speed_agility", "recovery"] };
const PERF_POST = { 2: ["full_a", "full_b"], 3: ["full_a", "recovery", "full_b"], 4: ["full_a", "recovery", "full_b", "recovery"], 5: ["full_a", "recovery", "full_b", "recovery", "cardio"], 6: ["full_a", "recovery", "cardio", "full_b", "recovery", "cardio"] };
// Preferred training days (Monday = 0). Six days is Monday to Saturday, Sunday off.
export const TRAIN_DOWS = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5] };
export function splitFor({ goal, days, season = "off", phase = goal, blocked = false, stress = "both" }) {
  let keys = goal === "performance" && season === "in" ? PERF_IN[days] : goal === "performance" && season === "post" ? PERF_POST[days] : SPLITS[goal][days];
  if (goal === "performance" && season === "pre") keys = keys.map((k) => (k === "full_a" || k === "full_b" ? `${k}+speed` : k));
  return keys.map((k) => {
    if (phase === "foundation" || blocked) { // form, core, balance only: no circuits, plyos or speed work yet
      if (k === "conditioning") return "cardio";
      if (k === "speed_agility") return "recovery";
      return k.split("+")[0];
    }
    if (k === "conditioning" && stress === "calm" && goal !== "performance") return "cardio"; // "practical and calm" = steady cardio
    return k;
  });
}
export const NAMES = { full_a: "Full Body A", full_b: "Full Body B", full_c: "Full Body C", upper_a: "Upper A", upper_b: "Upper B", lower_a: "Lower A", lower_b: "Lower B", push: "Push", pull: "Pull", legs: "Legs", speed_agility: "Speed + Agility", conditioning: "Conditioning", cardio: "Cardio", recovery: "Mobility + Core" };
export const nameOf = (key) => { const [k, add] = key.split("+"); return NAMES[k] + (add ? ` + ${add[0].toUpperCase()}${add.slice(1)}` : ""); };
export const isLift = (key) => !["cardio", "conditioning", "recovery", "speed_agility"].includes(key.split("+")[0]);

export const PLAYLISTS = {
  full_a: ["squat", "push_horizontal", "pull_vertical", "hinge", "core:anti_extension", "carry"],
  full_b: ["hinge", "push_vertical", "pull_horizontal", "lunge", "core:anti_rotation", "isolation:arms"],
  full_c: ["lunge", "push_horizontal:alt", "pull_horizontal:alt", "squat:unilateral", "core:flexion", "conditioning_finisher"],
  upper_a: ["push_horizontal", "pull_horizontal", "push_vertical", "pull_vertical", "isolation:biceps", "isolation:triceps", "core"],
  upper_b: ["push_vertical", "pull_vertical", "push_horizontal:incline", "pull_horizontal:unilateral", "isolation:lateral_raise", "isolation:rear_delt", "core"],
  lower_a: ["squat", "hinge", "lunge", "isolation:leg_curl", "isolation:calves", "core"],
  lower_b: ["hinge", "squat:unilateral", "isolation:glute", "isolation:leg_extension", "isolation:calves", "core"],
  push: ["push_horizontal", "push_vertical", "push_horizontal:incline", "isolation:lateral_raise", "isolation:triceps", "isolation:triceps_overhead"],
  pull: ["pull_vertical", "pull_horizontal", "pull_horizontal:unilateral", "isolation:rear_delt", "isolation:biceps", "isolation:biceps_hammer"],
  legs: ["squat", "hinge", "lunge", "isolation:leg_extension", "isolation:leg_curl", "isolation:calves"],
  speed_agility: ["warmup_mobility:reactive", "plyo_agility:jump", "plyo_agility:lateral", "plyo_agility:agility", "plyo_agility:sprint", "core:anti_rotation"],
  conditioning: ["squat", "push_horizontal", "pull_horizontal", "lunge", "conditioning_finisher", "core"],
  recovery: ["warmup_mobility", "core:anti_extension", "warmup_mobility", "core:anti_rotation", "warmup_mobility", "core"],
  cardio: [],
};
export const SLOTS_FOR_MINUTES = { 30: 4, 45: 6, 60: 99, 75: 99 };
export const CIRCUIT = { moves: [4, 6], work: [30, 45], rest: 15, rounds: [3, 5] };

// ---------- Equipment ----------
export const ALL_EQUIPMENT = ["bodyweight", "dumbbell", "barbell", "kettlebell", "band", "cable", "machine", "suspension", "medicine_ball", "bench", "box", "pullup_bar", "foam_roller"];
// "bench" and "box" in the small kits mean any sturdy chair, couch or step.
export const KITS = {
  full_gym: ALL_EQUIPMENT,
  home: ["bodyweight", "dumbbell", "band", "bench", "box", "foam_roller", "kettlebell"],
  bodyweight: ["bodyweight", "box"],
  band: ["bodyweight", "box", "band"],
  dumbbell: ["bodyweight", "box", "bench", "dumbbell"],
  kettlebell: ["bodyweight", "box", "kettlebell"],
  suspension: ["bodyweight", "box", "suspension"],
  barbell: ["bodyweight", "box", "bench", "barbell"],
  cable: ["bodyweight", "box", "cable"],
  machine: ["bodyweight", "box", "machine"],
};
// For these the list means "any one of these", not "all of these".
const ANY_OF = new Set(["pallof-press", "lat-pulldown", "standing-calf-raise"]);
export const equipmentOf = (profile) => (profile.equip === "custom" ? [...new Set(["bodyweight", ...(profile.equipList || [])])] : KITS[profile.equip] || KITS.full_gym);
export const hasEquipment = (ex, list) => (ANY_OF.has(ex.id) ? ex.equipment.some((q) => list.includes(q)) : ex.equipment.every((q) => list.includes(q)));
const LOAD = ["barbell", "dumbbell", "kettlebell", "machine", "cable"];
// Lifted with a weight the app tracks (bodyweight, band, suspension and med-ball moves climb their chain instead).
export const loadType = (ex, list = ALL_EQUIPMENT) => (ex.pattern === "plyo_agility" || ex.id === "pallof-press" ? null : LOAD.find((q) => ex.equipment.includes(q) && list.includes(q)) || null);

// ---------- Pain map: moves to skip while an area hurts ----------
export const PAIN_AREAS = ["neck", "shoulder", "elbow", "wrist", "low_back", "hip", "knee", "ankle"];
const ids = (s) => s.split(" ");
export const PAIN_AVOID = {
  neck: ids("barbell-overhead-press standing-dumbbell-shoulder-press seated-dumbbell-shoulder-press machine-shoulder-press overhead-carry barbell-back-squat crunch pike-push-up hollow-body-hold farmer-carry suitcase-carry barbell-deadlift foam-roll-upper-back dead-bug burpee medicine-ball-slam"),
  shoulder: ids("machine-shoulder-press seated-dumbbell-shoulder-press standing-dumbbell-shoulder-press barbell-overhead-press pike-push-up barbell-bench-press decline-push-up push-up chin-up pull-up band-assisted-pull-up hanging-knee-raise hanging-leg-raise ab-wheel-rollout overhead-carry bear-crawl burpee mountain-climber medicine-ball-slam medicine-ball-rotational-throw dumbbell-lateral-raise overhead-dumbbell-triceps-extension inchworm kettlebell-swing barbell-back-squat side-plank doorway-chest-stretch"),
  elbow: ids("overhead-dumbbell-triceps-extension cable-triceps-pushdown dumbbell-biceps-curl chin-up pull-up band-assisted-pull-up barbell-bench-press decline-push-up push-up pike-push-up barbell-overhead-press ab-wheel-rollout medicine-ball-slam medicine-ball-rotational-throw burpee"),
  wrist: ids("wall-push-up incline-push-up knee-push-up push-up decline-push-up pike-push-up bear-crawl mountain-climber burpee inchworm bird-dog cat-cow ab-wheel-rollout kettlebell-swing overhead-carry barbell-bench-press barbell-overhead-press goblet-squat worlds-greatest-stretch"),
  low_back: ids("barbell-deadlift barbell-romanian-deadlift dumbbell-romanian-deadlift single-leg-romanian-deadlift kettlebell-deadlift kettlebell-swing barbell-back-squat barbell-bent-over-row barbell-overhead-press hanging-leg-raise hanging-knee-raise hollow-body-hold ab-wheel-rollout crunch cable-woodchop medicine-ball-rotational-throw medicine-ball-slam depth-jump box-jump squat-jump burpee overhead-carry seated-hamstring-stretch"),
  hip: ids("bulgarian-split-squat lateral-lunge dumbbell-walking-lunge dumbbell-step-up barbell-back-squat barbell-deadlift single-leg-romanian-deadlift kettlebell-swing depth-jump box-jump squat-jump skater-jump pro-agility-shuttle agility-ladder-quick-feet burpee mountain-climber banded-lateral-walk pigeon-stretch hip-90-90 hanging-leg-raise hanging-knee-raise"),
  knee: ids("bulgarian-split-squat dumbbell-walking-lunge lateral-lunge split-squat dumbbell-step-up dumbbell-front-squat barbell-back-squat squat-jump box-jump depth-jump skater-jump pogo-hops pro-agility-shuttle agility-ladder-quick-feet burpee mountain-climber leg-extension bear-crawl standing-quad-stretch half-kneeling-hip-flexor-stretch knee-push-up bird-dog cat-cow ab-wheel-rollout"),
  ankle: ids("pogo-hops squat-jump box-jump depth-jump skater-jump pro-agility-shuttle agility-ladder-quick-feet burpee mountain-climber standing-calf-raise dumbbell-walking-lunge bulgarian-split-squat lateral-lunge dumbbell-step-up single-leg-romanian-deadlift bear-crawl inchworm barbell-back-squat"),
};
export const painBlocked = (exId, areas = []) => areas.some((a) => (PAIN_AVOID[a] || []).includes(exId));
export function painFromText(text) {
  const t = String(text || "").toLowerCase(), out = [];
  for (const [a, re] of [["neck", /neck/], ["shoulder", /shoulder|rotator/], ["elbow", /elbow/], ["wrist", /wrist|carpal/], ["low_back", /back|sciatic|spine|disc/], ["hip", /hip\b|hips\b/], ["knee", /knee|acl|mcl|meniscus/], ["ankle", /ankle|achilles/]]) if (re.test(t)) out.push(a);
  return out;
}
// What a person typed that they don't like, in their own words, to the moves it means.
// Handles plurals, short names (RDL, pushups), typos, gear ("no kettlebells"), kinds ("jumping", "abs"),
// "I love squats but hate lunges", and "all squats except goblet squats".
const DIS_ALIAS = [
  [/\brdls?\b/g, "romanian deadlift"], [/\bohp\b/g, "overhead press"], [/\bdbs?\b/g, "dumbbell"], [/\bbbs?\b/g, "barbell"], [/\bkbs?\b/g, "kettlebell"], [/\bbss\b/g, "bulgarian split squat"],
  [/\bpush ?ups?\b/g, "push up"], [/\bpull ?ups?\b/g, "pull up"], [/\bchin ?ups?\b/g, "chin up"], [/\bstep ?ups?\b/g, "step up"], [/\bsit ?ups?\b/g, "crunch"], [/\bdead ?lift(s|ing)?\b/g, "deadlift"],
  [/\bpull ?downs?\b/g, "pulldown"], [/\bpush ?downs?\b/g, "pushdown"], [/\bkettle ?bells?\b/g, "kettlebell"], [/\bdumb ?bells?\b/g, "dumbbell"], [/\bbar ?bells?\b/g, "barbell"], [/\bbenching\b/g, "bench press"],
  [/\bmed(icine)? ?balls?\b/g, "medicine ball"], [/\btrx\b/g, "suspension"], [/\bfarmers? (carry|carries|walks?)\b/g, "farmer carry"], [/\bab (roller|wheel)s?\b/g, "ab wheel"], [/\bthrusts\b/g, "thrust"], [/\browing machines?\b|\bergs?\b/g, "rower"], [/\bstair ?(masters?|climbers?|machines?)\b/g, "stairmaster"],
];
const DIS_KIND = {
  jump: (e) => e.pattern === "plyo_agility" && /jump|hop/i.test(e.name), plyo: (e) => e.pattern === "plyo_agility" && /jump|hop|slam|throw/i.test(e.name), hop: (e) => /jump|hop/i.test(e.name) && e.pattern === "plyo_agility",
  plyometric: (e) => e.pattern === "plyo_agility", sprint: (e) => e.id === "pro-agility-shuttle", agility: (e) => /agility/.test(e.id), ab: (e) => e.pattern === "core", core: (e) => e.pattern === "core", carry: (e) => e.pattern === "carry" && /carry/.test(e.id),
  curl: (e) => /biceps-curl/.test(e.id), "foam roll": (e) => e.pattern === "foam_roll", "foam rolling": (e) => e.pattern === "foam_roll", stretch: (e) => e.pattern === "stretch", row: (e) => e.pattern === "pull_horizontal", crawl: (e) => e.id === "bear-crawl",
  overhead: (e) => e.pattern === "push_vertical" || /overhead/.test(e.id), hiit: (e) => e.pattern === "cardio", "shoulder press": (e) => e.pattern === "push_vertical" && /press/.test(e.id), "overhead press": (e) => e.pattern === "push_vertical" && /press/.test(e.id), "bench press": (e) => /bench-press/.test(e.id), "chest press": (e) => /bench-press|chest-press/.test(e.id),
};
const DIS_GEAR = { kettlebell: "kettlebell", barbell: "barbell", dumbbell: "dumbbell", machine: "machine", cable: "cable", band: "band", suspension: "suspension", "medicine ball": "medicine_ball", "foam roller": "foam_roller" };
// One of these words alone is enough to name a move. Words like "press" or "standing" alone are too vague.
const DIS_HEAD = new Set("squat lunge deadlift burpee plank crunch thrust swing pulldown pushdown pallof woodchop inchworm pigeon shuttle ladder slam rollout bridge climber skater pogo hollow suitcase bulgarian".split(" "));
const DIS_STOP = new Set("i a an the any all of and or to do doing that my me it is are at in on for with really very much too just no not never hate dislike avoid skip like love want dont doesnt cant dislikes exercise exercises equipment move moves workout workouts stuff things thing anything everything none nothing nope na n using use when they them hurt hurts boring weights weight lifting training kind type types some heavy please prefer rather mostly sure idk um ones one because scare scares scared bad hard everyone gym stand make makes feel feels day days my".split(" "));
const singular = (w) => (/(ss|us|is|press)$/.test(w) || w.length < 4 ? w : /(sh|ch|ss|x)es$/.test(w) ? w.slice(0, -2) : /ies$/.test(w) ? `${w.slice(0, -3)}y` : /s$/.test(w) ? w.slice(0, -1) : w);
const stem = (w) => { const s = singular(w); return { squatting: "squat", lunging: "lunge", planking: "plank", jumping: "jump", jumps: "jump", rowing: "row", swinging: "swing", sprinting: "sprint", stretching: "stretch", curling: "curl", hopping: "hop", presses: "press" }[w] || s; };
const disNorm = (s) => { let t = String(s || "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " "); for (const [re, to] of DIS_ALIAS) t = t.replace(re, to); return t.trim().split(/\s+/).filter(Boolean).map(stem); };
const near = (a, b) => { // one typo: a letter added, dropped, changed or two swapped
  if (a === b) return true; if (Math.abs(a.length - b.length) > 1 || a.length < 5 || b.length < 5 || a[0] !== b[0]) return false;
  let i = 0; while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
};
function disMatch(words, EX) { // every move these words name, and the words that named nothing
  const names = EX.map((e) => ({ e, w: disNorm(e.name) })), vocab = new Set([...names.flatMap((n) => n.w), ...Object.keys(DIS_KIND).flatMap((k) => k.split(" ")), ...Object.keys(DIS_GEAR).flatMap((k) => k.split(" "))]);
  const t = words.map((w) => (vocab.has(w) || DIS_STOP.has(w) || w.length < 5 ? w : [...vocab].find((v) => near(w, v) || near(w, `${v}s`)) || w)), ids = new Set(), unknown = [];
  for (let i = 0; i < t.length; ) {
    let used = 0;
    for (let n = Math.min(5, t.length - i); n > 0 && !used; n--) {
      const ph = t.slice(i, i + n), s = ph.join(" ");
      if (ph.every((w) => DIS_STOP.has(w))) continue;
      let hit = names.filter((x) => x.w.join(" ") === s).map((x) => x.e); // the full name, unless it is also a family ("push up")
      if (n === 1 || !hit.length) {
        const fam = names.filter((x) => ` ${x.w.join(" ")} `.includes(` ${s} `)).map((x) => x.e);
        if (DIS_GEAR[s]) hit = EX.filter((e) => e.equipment.includes(DIS_GEAR[s]) && !hasEquipment(e, ALL_EQUIPMENT.filter((q) => q !== DIS_GEAR[s])));
        else if (DIS_KIND[s]) hit = EX.filter(DIS_KIND[s]);
        else if (fam.length && (n > 1 || DIS_HEAD.has(s))) hit = fam;
      } else if (["push up", "pull up"].includes(s)) hit = names.filter((x) => ` ${x.w.join(" ")} `.includes(` ${s} `)).map((x) => x.e);
      if (hit.length) { hit.forEach((e) => ids.add(e.id)); used = n; }
    }
    if (!used) { if (!DIS_STOP.has(t[i]) && !vocab.has(t[i]) && t[i].length > 2) unknown.push(t[i]); used = 1; }
    i += used;
  }
  if (!ids.size) unknown.push(...t.filter((w) => !DIS_STOP.has(w) && w.length > 2 && !unknown.includes(w))); // too vague to act on: say so, never drop it silently
  return { ids, unknown };
}
export function dislikesDetail(text, EX) {
  const out = new Set(), keep = new Set(), unknown = [];
  for (const part of String(text || "").toLowerCase().replace(/['’]/g, "").split(/[.;!?\n]+|,|\bbut\b|\bthough\b/)) {
    const [main, ...but] = part.split(/\bexcept(?: for)?\b|\bother than\b|\bunless its\b/);
    const likes = /\b(love|enjoy|like|fine with|ok with|okay with|dont mind|do not mind|good with|prefer)\b/.test(main) && !/\b(dont|do not|doesnt|didnt|never|not) (really |much )?(like|love|enjoy)\b|\bhate\b|\bdislike\b/.test(main);
    const m = disMatch(disNorm(main), EX);
    if (likes) m.ids.forEach((id) => keep.add(id)); else { m.ids.forEach((id) => out.add(id)); unknown.push(...m.unknown); }
    for (const b of but) disMatch(disNorm(b), EX).ids.forEach((id) => keep.add(id));
  }
  return { ids: EX.filter((e) => out.has(e.id) && !keep.has(e.id)).map((e) => e.id), unknown: [...new Set(unknown)] };
}
export const dislikesFromText = (text, EX) => dislikesDetail(text, EX).ids;

// ---------- Slot filling ----------
const TAG = {
  "core:anti_extension": ids("dead-bug front-plank hollow-body-hold ab-wheel-rollout bird-dog"),
  "core:anti_rotation": ids("pallof-press cable-woodchop side-plank bird-dog"),
  "core:flexion": ids("crunch hanging-knee-raise hanging-leg-raise hollow-body-hold"),
  "push_horizontal:incline": ids("incline-push-up decline-push-up dumbbell-bench-press"),
  "isolation:biceps": ids("dumbbell-biceps-curl"), "isolation:biceps_hammer": ids("dumbbell-biceps-curl"),
  "isolation:triceps": ids("cable-triceps-pushdown overhead-dumbbell-triceps-extension"), "isolation:triceps_overhead": ids("overhead-dumbbell-triceps-extension"),
  "isolation:arms": ids("dumbbell-biceps-curl cable-triceps-pushdown overhead-dumbbell-triceps-extension"),
  "isolation:lateral_raise": ids("dumbbell-lateral-raise"), "isolation:rear_delt": ids("face-pull band-pull-apart"),
  "isolation:calves": ids("standing-calf-raise"), "isolation:leg_curl": ids("seated-leg-curl"), "isolation:leg_extension": ids("leg-extension"),
  "isolation:glute": ids("barbell-hip-thrust glute-bridge banded-lateral-walk"),
  "plyo_agility:jump": ids("pogo-hops squat-jump box-jump depth-jump"), "plyo_agility:lateral": ids("skater-jump medicine-ball-rotational-throw"),
  "plyo_agility:agility": ids("agility-ladder-quick-feet pro-agility-shuttle"), "plyo_agility:sprint": ids("pro-agility-shuttle medicine-ball-slam agility-ladder-quick-feet"),
  conditioning_finisher: ids("mountain-climber burpee kettlebell-swing medicine-ball-slam"),
};
// What to try, in order, when nothing fits the slot itself (gear, level, pain or dislikes ruled it out).
const FALL = {
  squat: ["squat", "lunge", "hinge"], lunge: ["lunge", "squat", "hinge"], hinge: ["hinge", "isolation:glute", "squat"],
  push_horizontal: ["push_horizontal", "push_vertical", "isolation:triceps"], push_vertical: ["push_vertical", "isolation:lateral_raise", "push_horizontal"],
  pull_horizontal: ["pull_horizontal", "pull_vertical", "isolation:rear_delt", "hinge"], pull_vertical: ["pull_vertical", "pull_horizontal", "isolation:rear_delt", "hinge"],
  carry: ["carry", "core:anti_rotation"], core: ["core"], isolation: [], cardio: ["cardio"],
  plyo_agility: ["plyo_agility", "lunge"], warmup_mobility: ["warmup_mobility", "stretch"], conditioning_finisher: ["cardio", "carry"],
  "isolation:biceps": ["pull_horizontal", "pull_vertical"], "isolation:biceps_hammer": ["isolation:biceps", "pull_horizontal", "pull_vertical"], "isolation:arms": ["push_horizontal"],
  "isolation:triceps": ["push_horizontal"], "isolation:triceps_overhead": ["isolation:triceps", "push_horizontal"], "isolation:lateral_raise": ["push_vertical", "push_horizontal"],
  "isolation:rear_delt": ["pull_horizontal"], "isolation:calves": ["lunge"], "isolation:leg_curl": ["hinge"], "isolation:leg_extension": ["squat", "lunge"], "isolation:glute": ["hinge"],
  "squat:unilateral": ["lunge", "squat"], "plyo_agility:sprint": ["plyo_agility", "cardio"],
};
export const groupOf = (p) => (p.startsWith("push") ? "push" : p.startsWith("pull") ? "pull" : ["core", "carry", "cardio"].includes(p) ? "core" : "legs");
const slotPool = (slot, EX) => {
  if (TAG[slot]) return EX.filter((e) => TAG[slot].includes(e.id));
  const [p, mod] = slot.split(":"), pool = EX.filter((e) => e.pattern === p);
  if (mod === "unilateral") return p === "squat" ? EX.filter((e) => e.pattern === "lunge" && e.unilateral) : pool.filter((e) => e.unilateral);
  return pool;
};
export function slotChain(slot) {
  const base = slot.split(":")[0], chain = [slot, ...(FALL[slot] || []), ...(FALL[base] || []), "core", "warmup_mobility"];
  return [...new Set(chain)];
}
// Can this person do this move at all? Equipment, dislikes, pain map, and the doctor hold.
export function fits(ex, ctx) {
  if (!hasEquipment(ex, ctx.equipment)) return false;
  if (ctx.hidden?.includes(ex.id) || painBlocked(ex.id, ctx.pain)) return false;
  if (ctx.blocked && (ex.category === "saq" || ex.category === "metabolic" || ex.level > 1)) return false;
  if (ctx.phase === "foundation" && ex.pattern === "plyo_agility") return false;
  return true;
}
const CONV = ["barbell", "dumbbell", "machine", "cable"], NEWER = ["kettlebell", "suspension", "medicine_ball", "band"];
export function levelCap(ex, ctx) {
  if (ctx.blocked) return 1;
  if (["isolation", "stretch", "foam_roll", "warmup_mobility"].includes(ex.pattern)) return 5;
  return Math.min(5, (ctx.levels[groupOf(ex.pattern)] || 1) + Math.max(0, (ctx.blockNo || 1) - 1)); // a little harder each block
}
function reach(ex, ctx) { // how far over their level a move may be when nothing easier fits
  if (ctx.blocked) return 0;
  return ex.pattern === "pull_horizontal" ? 2 : 1;
}
function score(ex, ctx, slot) {
  const cap = levelCap(ex, ctx), iso = cap === 5 && ex.pattern === "isolation";
  let s = ex.level <= cap ? 10 - (iso ? 0 : cap - ex.level) : 2 - 4 * (ex.level - cap);
  if (ctx.saved?.includes(ex.id)) s += 2;
  if (ctx.prefEquipment === "conventional" && ex.equipment.some((q) => CONV.includes(q))) s += 1.5;
  if (ctx.prefEquipment === "new" && ex.equipment.some((q) => NEWER.includes(q))) s += 1.5;
  if (ctx.weekUsed?.has(ex.id)) s -= 1.6; // a different version on a different day
  return s + (hash(`${slot}${ex.id}${ctx.blockNo}`) % 7) / 10;
}
// used: ids already in this day. avoid: ids this slot had last block (skipped when something else fits).
export function pickExercise(slot, ctx, used = new Set(), avoid = new Set()) {
  for (const s of slotChain(slot)) {
    const pool = slotPool(s, ctx.EX).filter((e) => !used.has(e.id) && fits(e, ctx) && e.level <= levelCap(e, ctx) + reach(e, ctx));
    if (!pool.length) continue;
    const fresh = pool.filter((e) => !avoid.has(e.id));
    return (fresh.length ? fresh : pool).map((e) => ({ e, v: score(e, ctx, slot) })).sort((a, b) => b.v - a.v || (a.e.id < b.e.id ? -1 : 1))[0].e;
  }
  return null;
}
export function swapOptions(exId, ctx, inDay = []) {
  const e = ctx.BY[exId], used = new Set([...inDay, exId]);
  const same = (x) => x.pattern === e.pattern && (e.pattern !== "isolation" || x.muscles_primary.some((m) => e.muscles_primary.includes(m)));
  return ctx.EX.filter((x) => !used.has(x.id) && same(x) && fits(x, ctx) && x.level <= levelCap(x, ctx) + 1)
    .sort((a, b) => score(b, ctx, "swap") - score(a, ctx, "swap"));
}
// Sharp pain: the easier version if it's safe for that area, else another pattern that is.
export function painSwap(exId, ctx, inDay = []) {
  const used = new Set([...inDay, exId]); let e = ctx.BY[exId];
  for (let n = 0; n < 6 && e?.easier; n++) { e = ctx.BY[e.easier]; if (e && !used.has(e.id) && fits(e, ctx)) return e; }
  const p = ctx.BY[exId].pattern;
  const other = { push: ["pull_horizontal", "core", "hinge"], pull: ["push_horizontal", "core", "hinge"], legs: ["hinge", "core", "pull_horizontal"], core: ["core", "hinge"] }[groupOf(p)];
  for (const slot of other) { const x = slotPool(slot, ctx.EX).filter((y) => y.pattern !== p || slot === "core").filter((y) => !used.has(y.id) && fits(y, ctx) && y.level <= levelCap(y, ctx)).sort((a, b) => a.level - b.level)[0]; if (x) return x; }
  return null;
}

export const MAIN_PATTERNS = ["squat", "hinge", "lunge", "push_horizontal", "push_vertical", "pull_horizontal", "pull_vertical"];
const MODS = {
  squat: ["Pause 2 s at the bottom", "Slow 4 s on the way down", "Heels a little wider"], hinge: ["Pause 1 s at the bottom", "Slow 3 s on the way down", "Squeeze 2 s at the top"],
  lunge: ["Pause 1 s at the bottom", "Step a little longer", "Slow 3 s on the way down"], push_horizontal: ["Hands a little closer", "Pause 1 s at the bottom", "Slow 3 s on the way down"],
  push_vertical: ["Palms facing in", "Slow 3 s on the way down", "Pause 1 s at the top"], pull_horizontal: ["Squeeze 2 s at the back", "Palms facing up", "Slow 3 s on the way back"],
  pull_vertical: ["Hands closer, palms in", "Squeeze 2 s at the bottom", "Slow 3 s on the way up"], core: ["Breathe out hard each rep", "Slow it down", "Pause 2 s each rep"],
  carry: ["Smaller steps", "Slow, tall steps", "Switch hands halfway"], isolation: ["Pause 1 s at the top", "Slow 3 s on the way down", "Turn your grip"],
};

// ---------- Context: everything the picker needs, from a person's saved data ----------
export function makeContext({ EX, profile, intake, test, program = null, saved = [] }) {
  const BY = Object.fromEntries(EX.map((e) => [e.id, e])), blocked = parqBlocked(profile, intake);
  const phase = program?.phase || (needsFoundation(profile, intake, test) ? "foundation" : profile.goal);
  return { EX, BY, profile, intake, test, blocked, phase, goal: profile.goal, season: profile.season || "off", levels: levelsFor(profile, intake, test), equipment: equipmentOf(profile), hidden: profile.hidden || [],
    pain: (profile.painMap || []).map((p) => p.area), prefEquipment: profile.prefEquipment || "both", stress: profile.prefStress || "both", saved, blockNo: program?.block?.n ?? (phase === "foundation" ? 0 : 1) };
}

// ---------- Build one block: the exercises for every workout in the week ----------
export function buildBlock(ctx, { n, phase, prev = null, stalled = new Set(), progressing = null, days }) {
  const c = { ...ctx, blockNo: n, phase, weekUsed: new Set() };
  const keys = splitFor({ goal: ctx.goal, days: days || ctx.profile.days, season: ctx.season, phase, blocked: ctx.blocked, stress: ctx.stress });
  const plan = {}, seenMain = new Set(), slotsOf = (key) => {
    const [base, add] = key.split("+");
    let slots = base === "conditioning" ? PLAYLISTS.conditioning.slice(0, { 30: 4, 45: 5 }[ctx.profile.minutes] || 6) : PLAYLISTS[base].slice(0, SLOTS_FOR_MINUTES[ctx.profile.minutes] || 99);
    if (phase === "foundation" || ctx.blocked) { slots = slots.map((s) => (s === "conditioning_finisher" ? "core" : s)); slots = [...slots.filter((s) => s.startsWith("core")), ...slots.filter((s) => !s.startsWith("core"))]; }
    else if (ctx.stress === "calm") slots = slots.map((s) => (s === "conditioning_finisher" && base !== "conditioning" ? "carry" : s));
    if (add) slots = [...(add === "power" ? ["plyo_agility:jump", "plyo_agility:lateral"] : ["plyo_agility:agility", "plyo_agility:jump"]), ...slots];
    return slots;
  };
  const uniq = [...new Set(keys)];
  // Section 8, new playlists: keep main lifts that are still moving, swap 50 to 70% of the rest.
  const tagged = (list, get) => { const seen = {}; return list.map((x) => { const s = get(x); seen[s] = (seen[s] || 0) + 1; return `${s}#${seen[s]}`; }); };
  const kept = {}, prevAt = {};
  if (prev) {
    const others = [];
    for (const key of uniq) {
      const items = prev.plan[key] || [], pt = tagged(items, (x) => x.slot), now = new Set(tagged(slotsOf(key), (x) => x));
      prevAt[key] = Object.fromEntries(items.map((it, i) => [pt[i], it]));
      items.forEach((it, i) => {
        const e = ctx.BY[it.id];
        if (!e || !fits(e, c) || !now.has(pt[i])) return;
        if (it.main) { if (!stalled.has(it.id) && (!progressing || progressing.has(it.id))) (kept[key] ||= {})[pt[i]] = it.id; }
        else others.push({ key, t: pt[i], it });
      });
    }
    const swapN = Math.round(others.length * 0.6);
    const canSwap = (o) => slotPool(o.it.slot, ctx.EX).some((e) => e.id !== o.it.id && fits(e, c) && e.level <= levelCap(e, c) + reach(e, c) && !prev.plan[o.key].some((x) => x.id === e.id));
    others.sort((a, b) => (stalled.has(b.it.id) - stalled.has(a.it.id)) || (canSwap(b) - canSwap(a)) || (hash(a.key + a.t + n) % 97) - (hash(b.key + b.t + n) % 97));
    others.slice(swapN).forEach((o) => { if (!stalled.has(o.it.id)) (kept[o.key] ||= {})[o.t] = o.it.id; });
  }
  for (const key of uniq) {
    const slots = slotsOf(key), tags = tagged(slots, (x) => x), used = new Set(Object.values(kept[key] || {})), items = [];
    slots.forEach((slot, i) => {
      const was = prevAt[key]?.[tags[i]], keep = kept[key]?.[tags[i]];
      const e = keep ? ctx.BY[keep] : pickExercise(slot, c, used, new Set(was ? [was.id] : []));
      if (!e) return;
      used.add(e.id); c.weekUsed.add(e.id);
      const main = !!e.compound && MAIN_PATTERNS.includes(e.pattern) && isLift(key) && (!seenMain.has(e.pattern) || (was?.main && was.id === e.id));
      if (main) seenMain.add(e.pattern);
      const it = { slot, id: e.id, main };
      if (!main && n > 1 && was?.id === e.id && MODS[e.pattern]) it.mod = MODS[e.pattern][(n + i) % MODS[e.pattern].length]; // same move, new grip, stance or tempo
      items.push(it);
    });
    plan[key] = items;
  }
  return { n, phase, keys, plan, partner: {} };
}
// Something changed (pain, dislike, equipment): replace only what no longer fits.
export function refitBlock(block, ctx) {
  const c = { ...ctx, blockNo: block.n, phase: block.phase }, plan = {};
  for (const [key, items] of Object.entries(block.plan)) {
    const used = new Set(items.filter((it) => fits(ctx.BY[it.id], c)).map((it) => it.id));
    plan[key] = items.map((it) => { if (fits(ctx.BY[it.id], c)) return it; const e = pickExercise(it.slot, c, used); if (!e) return null; used.add(e.id); return { ...it, id: e.id, mod: undefined }; }).filter(Boolean);
  }
  return { ...block, plan };
}
export function replaceInBlock(block, fromId, toId, key = null) {
  const plan = {};
  for (const [k, items] of Object.entries(block.plan)) plan[k] = (key && k !== key) || items.some((x) => x.id === toId) ? items : items.map((it) => (it.id === fromId ? { ...it, id: toId, mod: undefined } : it));
  return { ...block, plan };
}

// ---------- Sets, reps, effort for one exercise this week ----------
const HOLDS = ids("front-plank side-plank hollow-body-hold"), TIMED = ids("farmer-carry suitcase-carry overhead-carry bear-crawl mountain-climber burpee agility-ladder-quick-feet pro-agility-shuttle");
export const unitOf = (ex) => (HOLDS.includes(ex.id) || TIMED.includes(ex.id) ? "sec" : "reps");
export function repRange(ex, { goal, phase, blockNo = 1, season = "off", main = false }) {
  const f = phase === "foundation";
  if (HOLDS.includes(ex.id)) return f ? [20, 40] : [30, 60];
  if (["agility-ladder-quick-feet", "pro-agility-shuttle"].includes(ex.id)) return [10, 20];
  if (TIMED.includes(ex.id)) return f ? [20, 30] : [30, 45];
  if (ex.pattern === "plyo_agility") return GOALS.performance.plyo;
  if (ex.pattern === "warmup_mobility") return ex.id === "band-pull-apart" ? [12, 20] : [6, 10];
  if (f) return GOALS.foundation.reps;
  if (ex.pattern === "core") return goal === "muscle_gain" ? [10, 15] : [8, 15];
  if (goal === "muscle_gain") return ex.pattern === "isolation" ? [[10, 15], [12, 20], [15, 20]][(blockNo - 1) % 3] : GOALS.muscle_gain.repBlocks[(blockNo - 1) % 3];
  if (goal === "strength") return main ? [3, 6] : ex.pattern === "isolation" ? [8, 12] : [4, 6];
  if (goal === "performance") {
    if (season === "post") return [8, 15];
    if (season === "off") return main ? [4, 6] : [8, 12]; // off-season: build muscle and strength
    return main ? [3, 5] : [6, 10];
  }
  return GOALS[goal].reps; // weight loss, general health
}
// Stall partner (8 to 12 becomes 6 to 10). Never below 3 reps.
export function partnerRange([lo, hi], unit = "reps") {
  if (unit === "sec") return [lo + 10, hi + 15];
  if (lo === 6 && hi === 10) return [8, 12];
  return lo >= 8 ? [lo - 2, hi - 2] : [lo + 2, hi + 2];
}
export function rirFor({ goal, phase, week, season = "off", easy = false, blocked = false }) {
  if (blocked) return [4, 4];
  if (easy) return [4, 4];
  if (phase === "foundation") return week === 1 ? [4, 4] : [3, 3];
  if (goal === "performance" && season === "in") return [3, 3];
  if (week >= 4) return [4, 4];
  const [lo, hi] = [[3, 3], [2, 2], [1, 2]][week - 1], g = GOALS[goal].rir;
  return [clamp(lo, g[0], g[1]), clamp(hi, g[0], g[1])];
}
export const isDeloadWeek = (phase, week) => phase !== "foundation" && week === 4;
export function restFor(ex, { goal, phase, main }) {
  if (phase === "foundation") return 60;
  if (goal === "strength" || goal === "performance") return ex.compound ? 180 : 120;
  if (goal === "muscle_gain") return ex.compound ? (main ? 150 : 120) : 75;
  if (goal === "weight_loss") return 45;
  return 75;
}
const minorPattern = (p) => ["core", "carry", "warmup_mobility", "plyo_agility"].includes(p);
export function baseSets(ex, { goal, phase, week, main, easy = false, season = "off", blocked = false, bump = 0 }) {
  if (phase === "foundation") { const s = blocked || week <= 2 ? 2 : 3; return easy ? 1 : s; }
  const [lo, hi] = GOALS[goal].sets;
  if (ex.pattern === "plyo_agility") return easy || week >= 4 ? 2 : 3;
  if (ex.pattern === "warmup_mobility") return 2;
  let s = lo + bump;
  if (!(goal === "performance" && season === "in")) { // in-season stays low volume
    if (week === 2 && main) s += 1;
    if (week === 3) s += goal === "muscle_gain" && main ? 2 : 1;
  }
  s = Math.min(s, hi);
  if (minorPattern(ex.pattern)) s = Math.min(s, 3);
  if (easy || week >= 4) s = Math.max(1, Math.ceil((lo + bump + (main ? 1 : 0)) / 2)); // half the sets
  return s;
}
export const MUSCLE_GROUPS = { Chest: ["chest", "upper chest"], Back: ["lats", "upper back", "traps"], Shoulders: ["shoulders", "side delts", "rear delts"], Arms: ["biceps", "triceps"], Quads: ["quads"], Hamstrings: ["hamstrings"], Glutes: ["glutes"], Calves: ["calves"], Core: ["abs", "obliques", "core"] };
export const groupsOf = (ex) => Object.entries(MUSCLE_GROUPS).filter(([, ms]) => ex.muscles_primary.some((m) => ms.includes(m))).map(([g]) => g);

// One week of workouts with sets and reps filled in, inside the weekly sets-per-muscle range where the time allows.
export function weekPlan(block, ctx, week, { easy = false } = {}) {
  const base = { goal: ctx.goal, phase: block.phase, season: ctx.season, blocked: ctx.blocked };
  const build = (bump) => block.keys.map((key) => {
    const items = (block.plan[key] || []).map((it) => {
      const ex = ctx.BY[it.id], circuit = key.startsWith("conditioning"), unit = unitOf(ex);
      let range = repRange(ex, { ...base, blockNo: block.n, main: it.main });
      if (block.partner?.[it.id]) range = partnerRange(range, unit);
      return { ...it, key, unit, range, rir: rirFor({ ...base, week, easy }), rest: restFor(ex, { ...base, main: it.main }), tempo: ["warmup_mobility", "plyo_agility"].includes(ex.pattern) ? "" : GOALS[block.phase === "foundation" ? "foundation" : ctx.goal].tempo,
        sets: circuit ? circuitRounds(week, easy) : baseSets(ex, { ...base, week, main: it.main, easy, bump: bump[key + it.id] || 0 }), circuit };
    });
    return { key, name: nameOf(key), items, deload: easy || isDeloadWeek(block.phase, week) };
  });
  const g = GOALS[block.phase === "foundation" ? "foundation" : ctx.goal], bump = {};
  let days = build(bump);
  if (g.weekly[0] && !easy && !isDeloadWeek(block.phase, week) && block.phase !== "foundation") {
    const counts = weeklySets(days, ctx);
    for (const [grp, n] of Object.entries(counts)) { // one extra set on the lifts for a muscle that's under its range
      if (n > 0 && n < g.weekly[0]) for (const d of days) for (const it of d.items) if (!it.circuit && it.sets < g.sets[1] && !minorPattern(ctx.BY[it.id].pattern) && groupsOf(ctx.BY[it.id]).includes(grp)) bump[it.key + it.id] = 1;
    }
    days = build(bump);
    for (let guard = 0; guard < 60; guard++) { // and never over the top of the range
      const c = weeklySets(days, ctx), over = Object.entries(c).filter(([grp, n]) => n > g.weekly[1] && grp !== "Core").map(([grp]) => grp);
      const it = days.flatMap((d) => d.items).filter((x) => !x.circuit && groupsOf(ctx.BY[x.id]).some((m) => over.includes(m)) && x.sets > g.sets[0]).sort((a, b) => a.main - b.main || b.sets - a.sets)[0];
      if (!it) break;
      it.sets -= 1;
    }
  }
  return days;
}
export function weeklySets(days, ctx) {
  const c = Object.fromEntries(Object.keys(MUSCLE_GROUPS).map((k) => [k, 0]));
  for (const d of days) for (const it of d.items) if (!it.circuit && ctx.BY[it.id].pattern !== "warmup_mobility") for (const g of groupsOf(ctx.BY[it.id])) c[g] += it.sets;
  return c;
}
export const circuitRounds = (week, easy = false) => (easy || week >= 4 ? 2 : clamp(2 + week, CIRCUIT.rounds[0], CIRCUIT.rounds[1]));

// ---------- Section 6: cardio ----------
export function hrZones(age) {
  const max = 208 - 0.7 * age, z = (a, b) => [Math.round(max * a), Math.round(max * b)];
  return { max: Math.round(max), 1: z(0.5, 0.6), 2: z(0.6, 0.7), 3: z(0.7, 0.8), 4: z(0.8, 0.9), 5: z(0.9, 1) };
}
export const TALK = { 1: "Very easy", 2: "You can talk in full sentences", 3: "You can talk in short sentences", 4: "A few words at a time", 5: "You can't talk" };
export const intervalRounds = (weekNo) => Math.min(10, 6 + Math.max(0, weekNo - 1));
export function cardioWeek({ goal, phase, weekNo = 1, frequency = "0", stress = "both", blocked = false }) {
  const start = { 0: 60, "1–2": 90, "1-2": 90, "3–4": 120, "3-4": 120, "5+": 150 }[frequency] ?? 60;
  const grow = (from, cap) => { let m = from; for (let i = 1; i < weekNo; i++) m = Math.min(cap, Math.floor(m * 1.1)); return Math.min(cap, m); };
  if (blocked || phase === "foundation") return { minutes: grow(40, 60), goalMinutes: 60, zone: [1, 2], intervals: 0, rounds: 0, note: "2 to 3 easy sessions, about 20 minutes each" };
  const hard = stress === "calm" ? 0 : stress === "loud" ? 2 : 1;
  if (goal === "general_health") return { minutes: grow(start, 150), goalMinutes: 150, zone: [2, 3], intervals: hard === 2 ? 1 : 0, rounds: intervalRounds(weekNo), note: "Walk, bike, swim, dance. Anything you like." };
  if (goal === "weight_loss") return { minutes: grow(start, 300), goalMinutes: 300, zone: [2, 3], intervals: Math.max(1, hard), rounds: intervalRounds(weekNo), note: "Plus your daily steps" };
  if (goal === "performance") return { minutes: grow(40, 60), goalMinutes: 60, zone: [2, 3], intervals: Math.max(1, hard), rounds: intervalRounds(weekNo), note: "Match your sport" };
  return { minutes: grow(40, 60), goalMinutes: 60, zone: [2, 2], intervals: 0, rounds: 0, note: "2 easy sessions, 20 to 30 minutes each" };
}
// The "Cardio" workout itself: steady, or intervals when the plan and the person allow them.
export function cardioSession({ goal, phase, weekNo, frequency, stress, blocked, minutes = 45, easy = false }) {
  const w = cardioWeek({ goal, phase, weekNo, frequency, stress, blocked });
  if (w.intervals && stress !== "calm" && !easy && !blocked && phase !== "foundation" && (stress === "loud" || weekNo % 2 === 0)) return { type: "interval", rounds: w.rounds, work: 30, rest: 90, zone: [4, 5] };
  const cap = phase === "foundation" || blocked ? 20 : Math.max(20, minutes - 10);
  return { type: "steady", minutes: Math.round(Math.min(cap, w.minutes) * (easy ? 0.6 : 1)), zone: w.zone };
}
export function stepGoal(checkins, today) {
  const days = checkins.filter((c) => c.steps > 0 && c.date <= today).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (days.length < 3) return null;
  const start = avg(days.slice(0, 7).map((c) => +c.steps)) + 1000, weeks = Math.floor(daysBetween(days[0].date, today) / 7);
  return Math.round(Math.min(10000, Math.max(start, start + weeks * 500)) / 100) * 100;
}

// ---------- Section 5: the steps of one workout ----------
export const SQUAT_FIX = { knees_cave: ["banded-lateral-walk", "glute-bridge"], heels_lift: ["foam-roll-calves", "standing-calf-raise"], arms_fall: ["foam-roll-upper-back", "band-pull-apart"], forward_lean: ["half-kneeling-hip-flexor-stretch", "front-plank"], low_back_arch: ["dead-bug", "half-kneeling-hip-flexor-stretch"] };
const warmOk = (e, ctx) => hasEquipment(e, ctx.equipment) && !ctx.hidden.includes(e.id) && !painBlocked(e.id, ctx.pain);
export function warmupFor(day, ctx) {
  const fix = [...new Set((ctx.test?.squat || []).flatMap((k) => SQUAT_FIX[k] || []))].map((id) => ctx.BY[id]).filter((e) => e && warmOk(e, ctx));
  const dyn = ctx.EX.filter((e) => e.pattern === "warmup_mobility" && warmOk(e, ctx) && !fix.includes(e) && !day.items.some((i) => i.id === e.id));
  return [...dyn.slice(0, fix.length >= 2 ? 2 : 3), ...fix].slice(0, 5);
}
export function cooldownFor(day, ctx) {
  const worked = new Set(day.items.flatMap((i) => [...ctx.BY[i.id].muscles_primary, ...ctx.BY[i.id].muscles_secondary.slice(0, 1)]));
  const roll = [...new Set((ctx.test?.squat || []).flatMap((k) => SQUAT_FIX[k] || []))].map((id) => ctx.BY[id]).filter((e) => e?.pattern === "foam_roll" && warmOk(e, ctx));
  const hit = (e) => e.muscles_primary.filter((m) => worked.has(m)).length * 2 + e.muscles_secondary.filter((m) => worked.has(m)).length;
  const rest = ctx.EX.filter((e) => ["stretch", "foam_roll"].includes(e.pattern) && warmOk(e, ctx) && !roll.includes(e)).sort((a, b) => hit(b) - hit(a) || (a.pattern < b.pattern ? 1 : -1));
  return [...roll, ...rest].slice(0, 4);
}
export function rampSets(weight, step = 5) { // 1 to 2 light sets of the first lift
  if (!(weight >= 20)) return [];
  const r = (v) => Math.max(step, Math.round(v / step) * step), a = { w: r(weight * 0.5), reps: 8 }, b = { w: r(weight * 0.7), reps: 5 };
  return b.w > a.w && b.w < weight ? [a, b] : [a];
}
export function sessionSteps(day, ctx, { warmup = [], cooldown = [], weights = {} } = {}) {
  const steps = [{ kind: "timed", name: "Easy cardio", sub: "Bike, walk or row. Get warm.", secs: 300, block: "Warm-up" }];
  warmup.forEach((e) => steps.push({ kind: "timed", id: e.id, secs: 40, block: "Warm-up" }));
  const main = day.items;
  if (main.length && main[0].circuit) {
    for (let r = 0; r < main[0].sets; r++) main.forEach((it, i) => steps.push({ kind: "circuit", id: it.id, secs: 40, rest: CIRCUIT.rest, round: r, rounds: main[0].sets, n: r, i, it, block: "Circuit" }));
  } else {
    const firstLift = main.find((it) => loadType(ctx.BY[it.id], ctx.equipment) && weights[it.id] > 0);
    if (firstLift) rampSets(weights[firstLift.id]).forEach((s, k) => steps.push({ kind: "ramp", id: firstLift.id, w: s.w, reps: s.reps, n: k, block: "Warm-up" }));
    const superset = ctx.goal === "weight_loss" && ctx.phase !== "foundation" && !ctx.blocked;
    for (let i = 0; i < main.length; i += superset ? 2 : 1) {
      const pair = superset && main[i + 1] ? [i, i + 1] : [i], rounds = Math.max(...pair.map((p) => main[p].sets));
      for (let n = 0; n < rounds; n++) for (const p of pair) if (n < main[p].sets) steps.push({ kind: "set", id: main[p].id, n, i: p, it: main[p], block: "Main", superset: pair.length > 1, rest: pair.length > 1 && p === pair[0] ? 15 : main[p].rest });
    }
  }
  if (day.cardio?.type === "interval") for (let r = 0; r < day.cardio.rounds; r++) { steps.push({ kind: "timed", name: "Go hard", sub: "Zone 4 to 5. A few words at a time.", secs: day.cardio.work, block: `Round ${r + 1} of ${day.cardio.rounds}`, cardio: true }); steps.push({ kind: "timed", name: "Go easy", sub: "Slow down. Catch your breath.", secs: day.cardio.rest, block: `Round ${r + 1} of ${day.cardio.rounds}`, cardio: true }); }
  if (day.cardio?.type === "steady") steps.push({ kind: "timed", name: "Steady cardio", sub: TALK[day.cardio.zone[1]], secs: day.cardio.minutes * 60, block: "Cardio", cardio: true });
  cooldown.forEach((e) => steps.push({ kind: "timed", id: e.id, secs: 30, block: "Cool-down" }));
  return steps;
}

// ---------- Section 8: double progression ----------
export const EFFORT = { easy: { label: "Easy", lo: 4, hi: 5 }, good: { label: "Good", lo: 2, hi: 3 }, hard: { label: "Hard", lo: 1, hi: 1 }, all: { label: "All out", lo: 0, hi: 0 } };
export const e1rm = (w, reps) => w * (1 + reps / 30);
const isLower = (ex) => ["squat", "hinge", "lunge"].includes(ex.pattern);
export function stepFor(ex, w, type = loadType(ex)) {
  if (type === "dumbbell" || type === "kettlebell") return w < 20 ? 2.5 : 5;
  if (type === "cable" || (type === "machine" && !isLower(ex))) return w < 30 ? 2.5 : 5;
  if (ex.pattern === "isolation") return 2.5;
  return 5;
}
export const roundTo = (v, step) => Math.round(v / step) * step;
export function addWeight(ex, w, type = loadType(ex)) {
  const st = stepFor(ex, w, type), raw = roundTo(w * 0.05, st);
  return w + (isLower(ex) && type !== "dumbbell" && type !== "kettlebell" ? clamp(raw, 5, 10) : clamp(raw, 2.5, 5) < st ? st : clamp(raw, 2.5, 5));
}
export function dropWeight(ex, w, pct = 7.5, type = loadType(ex)) {
  const st = stepFor(ex, w, type), d = roundTo(w * (1 - pct / 100), st);
  return Math.max(st, d < w ? d : w - st);
}
// Sessions of one exercise, oldest first, from saved sets.
export function exHistory(exId, sets) {
  const by = new Map();
  for (const s of sets) { if (s.exId !== exId || s.circuit || s.ramp) continue; if (!by.has(s.sessionId)) by.set(s.sessionId, { sessionId: s.sessionId, date: s.date, at: s.at || 0, range: s.range, unit: s.unit, rir: s.targetRir, deload: !!s.deload, find: !!s.find, imported: !!s.imported, planned: s.of || 0, sets: [] }); const g = by.get(s.sessionId); g.at = Math.min(g.at || s.at || 0, s.at || 0); g.sets.push({ n: s.n, w: +s.w || 0, reps: +s.reps || 0, effort: s.effort }); }
  return [...by.values()].map((g) => ({ ...g, sets: g.sets.sort((a, b) => a.n - b.n) })).sort((a, b) => (a.date === b.date ? a.at - b.at : a.date < b.date ? -1 : 1));
}
// First session: start light, go up until a set leaves 2 to 3 in the tank, 3 tries at most.
export const START_HINT = { barbell: "an empty bar (45 lb)", dumbbell: "a light pair (5 to 10 lb)", kettlebell: "a light one (10 to 15 lb)", machine: "the lightest plate or two", cable: "the lightest plate or two" };
export function findNext(ex, tries, range, type = loadType(ex)) {
  const last = tries[tries.length - 1];
  if (!last) return { w: null, done: false, text: `Start light: ${START_HINT[type] || "something easy"}. Stop when you could do 2 or 3 more.` };
  const st = stepFor(ex, last.w, type);
  if (last.effort === "good" || (last.effort === "hard" && last.reps >= range[1])) return { w: last.w, done: true, text: `${last.w} lb is your starting weight.` };
  if (last.effort === "easy") { if (tries.length >= 3) return { w: last.w, done: true, text: `Stay at ${last.w} lb today. Next time starts a little heavier.` }; const w = Math.max(last.w + st, roundTo(last.w * 1.2, st)); return { w, done: false, text: `Too easy. Try ${w} lb.` }; }
  return { w: dropWeight(ex, last.w, 10, type), done: tries.length >= 3, text: `Too heavy. Try ${dropWeight(ex, last.w, 10, type)} lb.` };
}
export function workingWeight(ex, session) {
  const ws = session.sets.filter((s) => s.w > 0);
  if (!ws.length) return 0;
  if (session.find) {
    const good = ws.filter((s) => s.effort === "good" || s.effort === "hard");
    if (good.length) return Math.max(...good.filter((s) => s.effort === "good").map((s) => s.w), ...(good.some((s) => s.effort === "good") ? [] : good.map((s) => s.w)));
    const easy = ws.filter((s) => s.effort === "easy"); // never found it: one step up from easy, or one drop from too heavy
    return easy.length ? addWeight(ex, Math.max(...easy.map((s) => s.w))) : dropWeight(ex, Math.min(...ws.map((s) => s.w)), 10);
  }
  const top = Math.max(...ws.map((s) => s.w));
  return top;
}
export const bestE1 = (session) => Math.max(0, ...session.sets.map((s) => (s.w > 0 ? e1rm(s.w, s.reps) : 0)));
const sameRange = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
export function judge(ex, session) { // what happened in one session: "top" | "in" | "below" | "part"
  const r = session.range, ww = workingWeight(ex, session), sets = session.find ? session.sets.filter((s) => s.w === ww) : session.sets;
  if (!sets.length) return "in";
  const low = session.rir?.[0] ?? 2, full = !session.planned || session.sets.length >= session.planned;
  if (sets.some((s) => s.reps < r[0])) return "below";
  if (full && sets.every((s) => s.reps >= r[1] && (EFFORT[s.effort]?.hi ?? 2) >= low && (!ww || s.w >= ww))) return "top";
  return "in";
}
// Next session for one exercise. ctx: { BY, equipment, hidden, pain, blocked }, rx: { range, unit, rir, deload, loadPct }.
export function nextFor(ex, hist, rx, ctx) {
  const type = loadType(ex, ctx.equipment), real = hist.filter((h) => !h.imported), normal = real.filter((h) => !h.deload);
  const last = real[real.length - 1] || null, lastN = normal[normal.length - 1] || null;
  const easy = rx.deload ? 0.9 : 1, pct = easy * (rx.loadPct || 1), aimLo = rx.range[0], aimHi = rx.range[1];
  const out = (o) => ({ last, type, ...o });
  if (type) {
    const base = lastN || last, ww = base ? workingWeight(ex, base) : 0;
    if (!ww) return out({ mode: "find", weight: null, reps: aimLo, text: findNext(ex, [], rx.range, type).text });
    const scale = (w) => (pct < 1 ? Math.max(stepFor(ex, w, type), roundTo(w * pct, stepFor(ex, w, type))) : w);
    if (!lastN) return out({ mode: "hold", weight: scale(ww), reps: aimLo, text: "Same weight as last time." });
    if (!sameRange(lastN.range, rx.range)) { // new rep range: work the weight out from their best set
      const e = Math.max(...lastN.sets.filter((s) => s.w > 0).map((s) => e1rm(s.w, s.reps + (EFFORT[s.effort]?.lo ?? 2)))), t = Math.round((aimLo + aimHi) / 2);
      const st = stepFor(ex, ww, type), w = Math.max(st, Math.min(Math.floor(e / (1 + (t + rx.rir[1]) / 30) / st) * st, Math.max(Math.floor((ww * 1.15) / st) * st, ww)));
      return out({ mode: "convert", weight: scale(w), reps: aimLo, text: `New rep range. Start at ${scale(w)} lb.` });
    }
    const j = judge(ex, lastN), prev = normal[normal.length - 2], prevBelow = prev && sameRange(prev.range, lastN.range) && judge(ex, prev) === "below" && workingWeight(ex, prev) <= ww;
    let mode = "hold", w = ww, reps = Math.min(aimHi, Math.max(aimLo, Math.min(...lastN.sets.filter((s) => s.w >= ww).map((s) => s.reps)) + 1)), text = lastN.sets.every((s) => s.reps >= aimHi) ? `Same weight. Leave ${rx.rir[0]} in the tank this time and you go up.` : `Same weight, aim for 1 more rep.`;
    if (j === "top") { w = addWeight(ex, ww, type); mode = "add"; reps = aimLo; text = `You hit the top last time. Go up to ${w} lb.`; }
    else if (j === "below" && prevBelow) { w = dropWeight(ex, ww, 7.5, type); mode = "drop"; reps = aimLo; text = `Two sessions under ${aimLo}. Drop to ${w} lb.`;
      if (w >= ww && ex.easier) return out({ mode: "easier", weight: null, reps: aimLo, move: chainMove(ex, -1, ctx), text: "Let's use an easier version." }); }
    else if (j === "below") { reps = aimLo; text = `Same weight. Get every set to ${aimLo}.`; }
    if (pct < 1) { w = scale(mode === "drop" ? w : ww); mode = "deload"; reps = aimLo; text = rx.deload ? "Easy week. Lighter on purpose." : "Welcome back. 10% lighter this week."; }
    return out({ mode, weight: w, reps, text });
  }
  // Bodyweight, bands and holds: climb or come down the chain.
  if (!lastN) return out({ mode: "start", weight: null, reps: aimLo, text: `Stop when you could do ${rx.rir[1]} more.` });
  const n = sameRange(lastN.range, rx.range), top = (s) => s && sameRange(s.range, rx.range) && s.sets.length >= (s.planned || 1) && s.sets.every((x) => x.reps >= aimHi && (EFFORT[x.effort]?.hi ?? 2) >= 2);
  const prev = normal[normal.length - 2], bestReps = Math.max(0, ...lastN.sets.map((s) => s.reps));
  if (n && !rx.deload && top(lastN) && top(prev)) { const m = chainMove(ex, 1, ctx); if (m) return out({ mode: "harder", weight: null, reps: aimLo, move: m, text: `Top of the range twice. Moving up to ${ctx.BY[m].name}.` }); return out({ mode: "hold", weight: null, reps: aimHi, text: "Top of the range. Slow it down to make it harder." }); }
  if (n && bestReps < aimLo) { const m = chainMove(ex, -1, ctx); if (m) return out({ mode: "easier", weight: null, reps: aimLo, move: m, text: `Moving to ${ctx.BY[m].name} so you can get every rep.` }); }
  const least = Math.min(...lastN.sets.map((s) => s.reps)), inc = rx.unit === "sec" ? 5 : 1;
  return out({ mode: rx.deload ? "deload" : "hold", weight: null, reps: rx.deload ? aimLo : clamp(least + inc, aimLo, aimHi), text: rx.deload ? "Easy week. Stop early on purpose." : `Aim for ${rx.unit === "sec" ? "5 more seconds" : "1 more rep"} per set.` });
}
export function chainMove(ex, dir, ctx) {
  let e = ex; const seen = new Set([ex.id]);
  for (let n = 0; n < 6; n++) { e = ctx.BY[dir > 0 ? e.harder : e.easier]; if (!e || seen.has(e.id)) return null; seen.add(e.id); if (fits(e, ctx)) return e.id; }
  return null;
}
// No rep or weight gain for 3 sessions (easy weeks don't count).
export function isStalled(ex, hist) {
  const real = hist.filter((h) => !h.imported && !h.deload && !h.find);
  if (real.length < 4) return false;
  const last = real[real.length - 1], run = []; // only sessions in the same rep range can be compared
  for (let i = real.length - 1; i >= 0 && sameRange(real[i].range, last.range); i--) run.unshift(real[i]);
  if (run.length < 4) return false;
  const better = (a, b) => { const wa = workingWeight(ex, a), wb = workingWeight(ex, b); if (wb !== wa) return wb > wa; return sum(b.sets.map((s) => s.reps)) / b.sets.length > sum(a.sets.map((s) => s.reps)) / a.sets.length; };
  const t = run.slice(-4);
  return !better(t[0], t[1]) && !better(t[0], t[2]) && !better(t[0], t[3]) && !better(t[1], t[2]) && !better(t[2], t[3]);
}
export const isProgressing = (ex, hist) => !isStalled(ex, hist);

// ---------- Automatic deload: any 2 of these within a week ----------
export function repDrops(exIds, sets, from, today) { // reps down more than 10% at the same weight
  return exIds.filter((id) => {
    const h = exHistory(id, sets).filter((x) => !x.imported && !x.deload && !x.find), b = h[h.length - 1], a = h[h.length - 2];
    if (!a || !b || b.date < from || b.date > today) return false;
    const wa = Math.max(...a.sets.map((s) => s.w)), wb = Math.max(...b.sets.map((s) => s.w));
    return wa > 0 && wa === wb && avg(b.sets.map((s) => s.reps)) < avg(a.sets.map((s) => s.reps)) * 0.9;
  });
}
export function deloadTriggers({ checkins, sets, today, since = null }) {
  const from = since && since >= addDays(today, -6) ? addDays(since, 1) : addDays(today, -6);
  const wk = checkins.filter((c) => c.date >= from && c.date <= today), t = [];
  if (wk.filter((c) => c.sleep > 0 && c.sleep < 6).length >= 3) t.push("sleep");
  if (wk.filter((c) => c.soreness >= 4).length >= 3) t.push("soreness");
  if (repDrops([...new Set(sets.map((s) => s.exId))], sets, from, today).length >= 2) t.push("reps");
  if (wk.some((c) => c.runDown)) t.push("run_down");
  return t;
}
export const DELOAD_TEXT = { sleep: "Short sleep 3 nights", soreness: "Very sore 3 days", reps: "Reps dropped on 2 lifts", run_down: "You said you're run down" };

// ---------- Program length and position ----------
export function weeksFromTarget(target, today) {
  if (!isISO(target)) return 12;
  const w = Math.ceil(daysBetween(today, target) / 7);
  return w <= 3 ? 2 : w <= 5 ? 4 : w <= 7 ? 6 : w <= 10 ? 8 : 12;
}
export const LENGTH_TEXT = { 2: "Starter: Foundation, then a recheck", 4: "1 block", 6: "1 block + 2 building weeks", 8: "2 blocks", 12: "3 blocks" };
export function createProgram(ctx, { today, weeks = 12, no = 1, prev = null, pos = null }) {
  // A finished program already covered Foundation, so the next one starts with the goal (unless a doctor hold is on).
  const phase = weeks === 2 || ctx.blocked || (!prev?.done && needsFoundation(ctx.profile, ctx.intake, ctx.test)) ? "foundation" : ctx.goal;
  const n = phase === "foundation" ? 0 : (prev?.block?.n || 0) + 1;
  const block = { ...buildBlock(ctx, { n, phase, prev: prev?.block || null }), startDate: today };
  return { id: "current", no, startDate: today, weeks, goal: ctx.goal, season: ctx.season, days: ctx.profile.days, phase, block, pastBlocks: prev ? [...(prev.pastBlocks || []), slimBlock(prev.block)] : [],
    pos: { week: 1, idx: 0, programWeek: 1, easy: false, skipDeload: false, loadPct: 1, weekStart: today, lastEasyEnd: null, ...(pos || {}) }, pending: null, done: false, breakHandled: null, events: [{ date: today, type: "start" }] };
}
const slimBlock = (b) => ({ n: b.n, phase: b.phase, keys: b.keys, plan: b.plan, startDate: b.startDate });
export const trainDows = (program) => TRAIN_DOWS[program.days];
// Today's place in the program: the next workout nobody has done yet.
export function currentDay(program, ctx) {
  const c = { ...ctx, phase: program.phase, blockNo: program.block.n }, days = weekPlan(program.block, c, program.pos.week, { easy: program.pos.easy });
  const d = days[Math.min(program.pos.idx, days.length - 1)];
  return { ...d, week: program.pos.week, block: program.block.n, idx: program.pos.idx, easy: program.pos.easy || d.deload, loadPct: program.pos.loadPct || 1,
    cardio: d.key === "cardio" ? cardioSession({ goal: ctx.goal, phase: program.phase, weekNo: program.pos.programWeek, frequency: ctx.intake?.frequency, stress: ctx.stress, blocked: ctx.blocked, minutes: ctx.profile.minutes, easy: program.pos.easy }) : null };
}
// A workout counted (done or partly): move to the next one, and handle week and block ends.
export function advance(program, date) {
  const p = structuredClone(program), N = p.block.keys.length;
  p.pos.idx += 1;
  if (p.pos.idx < N) return p;
  p.pos.idx = 0; p.pos.loadPct = 1; p.pos.weekStart = addDays(date, 1);
  if (p.pos.easy) { p.pos.easy = false; p.pos.lastEasyEnd = date; p.events.push({ date, type: "easy_end" }); return p; } // back to the week they were on
  p.pos.programWeek += 1;
  if (p.pos.programWeek > p.weeks) { p.pending = "final"; return p; }
  if (p.phase === "foundation") { p.pos.week += 1; if (p.pos.week > 2) p.pending = "foundation"; return p; }
  p.pos.week += 1;
  if (p.pos.week > 4 || (p.pos.week === 4 && p.pos.skipDeload)) p.pending = "block";
  return p;
}
export function startEasyWeek(program, date, why = []) {
  const p = structuredClone(program);
  p.pos.easy = true; p.pos.idx = 0; p.pos.weekStart = date; p.pos.skipDeload = p.pos.week >= 3;
  p.events.push({ date, type: "auto_deload", why });
  return p;
}
// Recheck finished or skipped (test = null): Foundation ends or repeats a week, a block rolls over, or the program is complete.
export function resolvePending(program, ctx, { test = null, date, sets = [] }) {
  const p = structuredClone(program), kind = p.pending; p.pending = null;
  const c = test ? { ...ctx, test, levels: levelsFor(ctx.profile, ctx.intake, test) } : ctx;
  if (kind === "final") { p.done = true; p.events.push({ date, type: "complete" }); return p; }
  if (kind === "foundation") {
    const passed = foundationPassed(test || ctx.test) && !ctx.blocked, max = p.pos.week > 4;
    if (!passed && !(max && !ctx.blocked)) { if (max) p.pos.week = 4; p.events.push({ date, type: "foundation_more" }); return p; }
    return rollBlock(p, c, date, sets, c.goal);
  }
  return rollBlock(p, c, date, sets, c.goal);
}
export function rollBlock(program, ctx, date, sets, phase) {
  const p = structuredClone(program), c = { ...ctx, phase };
  const idsIn = [...new Set(Object.values(p.block.plan).flat().map((i) => i.id))];
  const stalled = new Set(idsIn.filter((id) => ctx.BY[id] && isStalled(ctx.BY[id], exHistory(id, sets)) || p.block.partner?.[id] && !recovered(ctx.BY[id], exHistory(id, sets))));
  p.pastBlocks.push(slimBlock(p.block));
  p.block = { ...buildBlock(c, { n: p.block.n + 1, phase, prev: p.block, stalled, days: p.days }), startDate: date };
  p.phase = phase; p.season = ctx.season;
  p.pos = { ...p.pos, week: 1, idx: 0, skipDeload: false, loadPct: 1, weekStart: date };
  p.events.push({ date, type: "block", n: p.block.n });
  return p;
}
// After a rep-range switch: did it get moving again?
function recovered(ex, hist) { const h = hist.filter((x) => !x.deload && !x.imported); if (h.length < 2) return true; const a = h[h.length - 2], b = h[h.length - 1]; return bestE1(b) > bestE1(a) || avg(b.sets.map((s) => s.reps)) > avg(a.sets.map((s) => s.reps)); }
// Right after a workout: stalled lifts switch rep range, bodyweight moves climb or come down.
export function afterSession(program, ctx, sets, exIds, date) {
  let p = structuredClone(program); const notes = [];
  for (const id of exIds) {
    const ex = ctx.BY[id]; if (!ex) continue;
    const item = Object.values(p.block.plan).flat().find((i) => i.id === id); if (!item) continue;
    const h = exHistory(id, sets), unit = unitOf(ex);
    let range = repRange(ex, { goal: ctx.goal, phase: p.phase, blockNo: p.block.n, season: ctx.season, main: item.main }); if (p.block.partner[id]) range = partnerRange(range, unit);
    const nx = nextFor(ex, h, { range, unit, rir: rirFor({ goal: ctx.goal, phase: p.phase, week: p.pos.week, season: ctx.season, blocked: ctx.blocked }), deload: p.pos.easy || isDeloadWeek(p.phase, p.pos.week) }, { ...ctx, phase: p.phase });
    if ((nx.mode === "harder" || nx.mode === "easier") && nx.move) {
      const keysWith = Object.entries(p.block.plan).filter(([, items]) => items.some((i) => i.id === id)), clash = keysWith.some(([, items]) => items.some((i) => i.id === nx.move));
      if (!clash) { p.block = replaceInBlock(p.block, id, nx.move); notes.push({ type: nx.mode, from: id, to: nx.move, text: nx.text }); p.events.push({ date, type: nx.mode, from: id, to: nx.move }); continue; }
    }
    if (p.phase !== "foundation" && !p.block.partner[id] && isStalled(ex, h)) { p.block.partner[id] = true; const r = partnerRange(range, unit); notes.push({ type: "stall", from: id, text: `${ex.name}: stuck for 3 workouts. Switching to ${r[0]}–${r[1]} ${unit === "sec" ? "seconds" : "reps"}.` }); p.events.push({ date, type: "stall", id }); }
  }
  return { program: p, notes };
}

// ---------- Missed workouts ----------
export function breakCheck(program, lastDate, today) {
  if (!lastDate || program.breakHandled === lastDate || program.pending) return null;
  const gap = daysBetween(lastDate, today);
  if (gap > 21) return { type: "restart", gap };
  if (gap > 7) return { type: "repeat", gap };
  return null;
}
export function applyBreak(program, lastDate, today) {
  const b = breakCheck(program, lastDate, today); if (!b) return program;
  const p = structuredClone(program); p.breakHandled = lastDate; p.pos.easy = false;
  if (b.type === "restart") { p.pos.programWeek = Math.max(1, p.pos.programWeek - (p.pos.week - 1)); p.pos.week = 1; p.pos.loadPct = 0.9; }
  else { if (p.pos.week > 1) { p.pos.week -= 1; p.pos.programWeek -= 1; } p.pos.loadPct = 0.9; }
  p.pos.idx = 0; p.pos.weekStart = today; p.events.push({ date: today, type: b.type === "restart" ? "break_restart" : "break_repeat", gap: b.gap });
  return p;
}
const bodyParts = (key) => { const k = key.split("+")[0]; return k.startsWith("full") ? ["push", "pull", "legs"] : k.startsWith("upper") ? ["push", "pull"] : k.startsWith("lower") || k === "legs" ? ["legs"] : k === "push" ? ["push"] : k === "pull" ? ["pull"] : []; };
// Dates for the workouts left this week. Missed days shift, they never double up.
// done: [{ date, key }] already trained. Rules: a rest day in every 7, 48 hours per muscle.
export function planDates({ keys, idx, days, weekStart, done = [], today }) {
  const dows = TRAIN_DOWS[days], span = weekStart < today ? Math.min(14, daysBetween(weekStart, today)) : 0;
  const expected = Array.from({ length: span }, (_, i) => addDays(weekStart, i)).filter((d) => dows.includes(dow(d))).length;
  const log = new Map(done.map((d) => [d.date, d.key])), out = [];
  let behind = expected > idx, d = log.has(today) ? addDays(today, 1) : today;
  for (let i = idx; i < keys.length; i++) {
    for (let guard = 0; guard < 21; guard++, d = addDays(d, 1)) if (dateOk(d, keys[i], log) && (dows.includes(dow(d)) || (behind && i === idx))) break;
    out.push({ idx: i, key: keys[i], date: d }); log.set(d, keys[i]); d = addDays(d, 1);
  }
  return { list: out, behind, missed: Math.max(0, expected - idx) };
}
export function dateOk(d, key, log) {
  const at = (n) => log.get(addDays(d, -n));
  if ([1, 2, 3, 4, 5, 6].every((n) => at(n))) return false;
  const y = at(1);
  if (y && isLift(key) && isLift(y) && bodyParts(key).some((b) => bodyParts(y).includes(b))) return false;
  return true;
}

// ---------- Pain ----------
export function addPain(profile, area, date) {
  const map = structuredClone(profile.painMap || []), hit = map.find((p) => p.area === area);
  if (hit) { hit.reports = (hit.reports || 0) + 1; hit.last = date; } else map.push({ area, since: date, last: date, reports: 1 });
  return { profile: { ...profile, painMap: map }, seeDoctor: (map.find((p) => p.area === area).reports || 0) >= 2 };
}

// ---------- Section 7: food ----------
export const KG = (lb) => lb / 2.20462;
export const JOB_FACTOR = { sedentary: 1.375, mixed: 1.55, physical: 1.725 };
export const bmr = ({ sex, kg, cm, age }) => 10 * kg + 6.25 * cm - 5 * age + (sex === "male" ? 5 : -161);
const r10 = (v) => Math.round(v / 10) * 10;
export const FOOD = {
  weight_loss: { protein: [2.0, 2.2], fat: [25, 35] }, muscle_gain: { protein: [1.6, 2.0], fat: [20, 30] }, strength: { protein: [1.6, 2.0], fat: [20, 30] },
  performance: { protein: [1.6, 2.0], fat: [20, 30] }, general_health: { protein: [1.2, 1.6], fat: [25, 35] },
};
export const kcalFloor = (sex) => (sex === "male" ? 1500 : 1200);
export function kcalDelta({ goal, status, toLose = 0 }) {
  if (goal === "weight_loss") return toLose > 20 ? -500 : -400;
  if (goal === "muscle_gain") return ["never", "under_6_months"].includes(status) ? 400 : 250;
  return 0;
}
// hours = hard training hours that day (performance adds about 5 kcal per kg per hour).
export function foodTargets({ goal, sex, kg, cm, age, job, status, goalWeightLb = null, adj = 0, hours = 0, coachKcal = 0, coachProtein = null }) {
  const b = bmr({ sex, kg, cm, age }), tdee = b * (JOB_FACTOR[job] || 1.375), toLose = goalWeightLb ? kg * 2.20462 - goalWeightLb : 0;
  let kcal = tdee + kcalDelta({ goal, status, toLose }) + adj + coachKcal + (goal === "performance" ? 5 * kg * hours : 0);
  if (goal === "weight_loss") kcal = Math.max(kcal, kcalFloor(sex));
  kcal = r10(kcal);
  if (goal === "weight_loss" || coachKcal < 0) kcal = Math.max(kcal, kcalFloor(sex));
  const f = FOOD[goal], protein = coachProtein || Math.round(kg * avg(f.protein)), fat = Math.round(Math.max((kcal * avg(f.fat)) / 100 / 9, 0.6 * kg)), carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { bmr: Math.round(b), tdee: Math.round(tdee), kcal, protein, fat, carbs, fiber: Math.round((14 * kcal) / 1000), waterMl: Math.round(35 * kg), waterPerHourMl: [500, 1000] };
}
// The 7 days ending on `end`: average weight and how many weigh-ins made it.
export function weightWindow(weighins, end) { const from = addDays(end, -6), w = weighins.filter((x) => !x.imported && x.date >= from && x.date <= end); return { n: w.length, avg: avg(w.map((x) => +x.lb)) }; }
export const MIN_WEIGHINS = 3, MIN_FOOD_DAYS = 5;
export function weightChanges(weighins, today) {
  const w = [0, 7, 14].map((n) => weightWindow(weighins, addDays(today, -n)));
  const ok = w.map((x) => x.n >= MIN_WEIGHINS);
  return { now: w[0].avg, week1: ok[0] && ok[1] ? w[0].avg - w[1].avg : null, week2: ok[1] && ok[2] ? w[1].avg - w[2].avg : null, counts: w.map((x) => x.n) };
}
export const foodDays = (foods, end, n = 7) => new Set(foods.filter((f) => isISO(f.date) && f.date > addDays(end, -n) && f.date <= end).map((f) => f.date)).size;
export function weeklyAdjust({ goal, sex, weighins, foods, today, kcal }) {
  const logged = foodDays(foods, today), c = weightChanges(weighins, today);
  const no = (why) => ({ change: 0, why, logged, ...c });
  if (logged < MIN_FOOD_DAYS) return no(`Food was logged ${logged} of the last 7 days. It takes 5 to change your targets.`);
  if (c.week1 === null) return no(`It takes 3 weigh-ins a week for 2 weeks to change your targets.`);
  if (goal === "weight_loss") {
    if (c.week1 < -0.01 * c.now) return { change: 100, why: "You're losing more than 1% of your weight a week. That's too fast.", logged, ...c };
    if (c.week2 !== null && c.week1 > -0.5 && c.week2 > -0.5) { const next = Math.max(kcal - 120, kcalFloor(sex)); return { change: next - kcal, why: next === kcal ? "Weight is slow, but your calories are already as low as the app goes. Add steps." : "Less than half a pound a week for 2 weeks.", logged, ...c }; }
    return no("Your weight is moving at a good pace.");
  }
  if (goal === "muscle_gain") {
    if (c.week1 > 0.5) return { change: -100, why: "You're gaining more than half a pound a week.", logged, ...c };
    if (c.week2 !== null && c.week1 <= 0 && c.week2 <= 0) return { change: 120, why: "No gain for 2 weeks.", logged, ...c };
    return no("Your weight is moving at a good pace.");
  }
  return no("Your goal keeps calories steady.");
}
// What the body really burns, from food logged and the weight trend. Needs 5+ food days and enough weigh-ins.
export function estimatedBurn(weighins, foods, today) {
  const c = weightChanges(weighins, today); if (c.week1 === null || foodDays(foods, today) < MIN_FOOD_DAYS) return null;
  const from = addDays(today, -6), by = {};
  foods.filter((f) => f.date >= from && f.date <= today).forEach((f) => (by[f.date] = (by[f.date] || 0) + f.k));
  return r10(avg(Object.values(by)) - (c.week1 * 3500) / 7);
}

// ---------- Section 9: tracking ----------
export const sessionDates = (sessions) => [...new Set(sessions.filter((s) => ["done", "partly"].includes(s.status) && s.kind !== "cardio" && !s.imported).map((s) => s.date))].sort();
export function weekStreak(sessions, today) { // weeks in a row with a workout; this week counts once it has one
  const wks = new Set(sessionDates(sessions).map(mondayOf)); let w = mondayOf(today), n = 0;
  if (!wks.has(w)) w = addDays(w, -7);
  while (wks.has(w)) { n++; w = addDays(w, -7); }
  return n;
}
// Every new best, in order. The first time you do a move sets the mark; it isn't a record.
export function records(sets, BY) {
  const out = [], best = new Map(), seen = new Map();
  const list = sets.filter((s) => !s.circuit && !s.ramp && !s.imported && +s.reps > 0).sort((a, b) => (a.date === b.date ? (a.at || 0) - (b.at || 0) : a.date < b.date ? -1 : 1));
  for (const s of list) {
    const v = +s.w > 0 ? e1rm(+s.w, +s.reps) : +s.reps, key = `${s.exId}|${+s.w > 0 ? "w" : s.unit}`;
    if (!seen.has(key)) { seen.set(key, s.sessionId); best.set(key, v); continue; }
    if (v > best.get(key) + 1e-9) { best.set(key, v); if (seen.get(key) !== s.sessionId) { const i = out.findIndex((r) => r.sessionId === s.sessionId && r.exId === s.exId); const rec = { exId: s.exId, sessionId: s.sessionId, date: s.date, w: +s.w || 0, reps: +s.reps, unit: s.unit, value: v }; if (i >= 0) out[i] = rec; else out.push(rec); } }
  }
  return out.filter((r) => !BY || BY[r.exId]);
}
export function liftSeries(exId, sets) {
  return exHistory(exId, sets).filter((h) => h.sets.some((s) => s.w > 0) && !h.imported).map((h) => { const b = h.sets.filter((s) => s.w > 0).sort((x, y) => e1rm(y.w, y.reps) - e1rm(x.w, x.reps))[0]; return { date: h.date, w: b.w, reps: b.reps, e1: Math.round(e1rm(b.w, b.reps)), deload: h.deload }; });
}
export function muscleSets(sets, BY, from, to) {
  const c = Object.fromEntries(Object.keys(MUSCLE_GROUPS).map((k) => [k, 0]));
  sets.filter((s) => s.date >= from && s.date <= to && !s.ramp && !s.circuit && !s.imported && BY[s.exId] && BY[s.exId].pattern !== "warmup_mobility").forEach((s) => groupsOf(BY[s.exId]).forEach((g) => c[g]++));
  return c;
}
// Workouts planned and done between two dates (planned = training days since the program began).
export function adherence({ sessions, program, from, to }) {
  const start = program && program.startDate > from ? program.startDate : from, len = daysBetween(start, to) + 1;
  const planned = len <= 0 ? 0 : Math.min(Math.round((program.days * len) / 7) || (len > 0 ? 1 : 0), program.days * Math.ceil(len / 7));
  const done = sessions.filter((s) => s.kind === "program" && ["done", "partly"].includes(s.status) && !s.imported && s.date >= start && s.date <= to).length;
  return { planned, done, pct: planned ? Math.min(1, done / planned) : null };
}
export function weeklyReport({ sessions, sets, foods, weighins, program, targets, BY, end }) {
  const from = addDays(end, -6), a = adherence({ sessions, program, from, to: end });
  const by = {}; foods.filter((f) => f.date >= from && f.date <= end).forEach((f) => { const d = (by[f.date] ||= { k: 0, p: 0 }); d.k += f.k; d.p += f.p; });
  const days = Object.values(by), c = weightChanges(weighins, end);
  return { from, end, ...a, muscle: muscleSets(sets, BY, from, end), records: records(sets, BY).filter((r) => r.date >= from && r.date <= end), weight: c, foodDays: days.length,
    kcalDays: days.filter((d) => Math.abs(d.k - targets.kcal) <= targets.kcal * 0.1).length, proteinDays: days.filter((d) => d.p >= targets.protein * 0.9).length,
    cardioMin: sum(sessions.filter((s) => s.date >= from && s.date <= end && s.cardioMin > 0).map((s) => s.cardioMin)), minutes: sum(sessions.filter((s) => s.date >= from && s.date <= end && !s.imported).map((s) => s.minutes || 0)) };
}
export function blockReport({ program, blockN, sets, sessions, tests, BY, from, to }) {
  const inB = sets.filter((s) => s.block === blockN && s.programNo === program.no && !s.imported), lifts = [];
  for (const id of new Set(inB.filter((s) => +s.w > 0 && !s.circuit).map((s) => s.exId))) { const ser = liftSeries(id, inB).filter((x) => !x.deload); if (ser.length >= 2) lifts.push({ id, name: BY[id]?.name, from: ser[0].e1, to: ser[ser.length - 1].e1, pct: Math.round((ser[ser.length - 1].e1 / ser[0].e1 - 1) * 1000) / 10 }); }
  const t = [...tests].sort((a, b) => (a.date < b.date ? -1 : 1)), b = t[t.length - 1], a = t[t.length - 2];
  return { lifts: lifts.sort((x, y) => y.pct - x.pct), testBefore: a || null, testAfter: a ? b : null, sessions: sessions.filter((s) => s.block === blockN && s.programNo === program.no && ["done", "partly"].includes(s.status)).length, records: records(sets, BY).filter((r) => r.date >= from && r.date <= to).length };
}
export function onTrack({ goal, adherencePct, foodDays: fd, weight }) {
  const out = [{ k: "Workouts", ok: adherencePct === null ? null : adherencePct >= 0.8 }, { k: "Food logged", ok: fd === null ? null : fd >= 5 }];
  if (goal === "weight_loss") out.push({ k: "Weight", ok: weight === null ? null : weight <= -1 && weight >= -2 });
  if (goal === "muscle_gain") out.push({ k: "Weight", ok: weight === null ? null : weight > 0 && weight <= 0.5 });
  return out;
}
// Off track: low adherence first, then food, then volume or reps, then the coach.
export function offTrack({ pct, days, minutes, change, foodWhy, stalledCount }) {
  if (pct !== null && pct < 0.8) return { type: "adherence", days: days > 2 ? days - 1 : null, minutes: minutes > 30 ? { 45: 30, 60: 45, 75: 60 }[minutes] : null, text: "Life is busy. Want fewer days or shorter workouts?" };
  if (change) return { type: "food", text: foodWhy };
  if (stalledCount >= 2) return { type: "volume", text: "A few lifts are stuck. Their reps are changing so they move again." };
  return null;
}
export function coachFlags({ profile, intake, program, sessions, sets, notes, weighins, checkins, BY, today }) {
  const f = [], add = (k, t) => f.push({ k, t });
  if ((intake?.parq || []).some(Boolean)) add("parq_yes", profile.doctorCleared ? "PAR-Q: a YES. Doctor cleared." : "PAR-Q: a YES. Waiting on a doctor.");
  if ((intake?.history || []).some(Boolean)) add("history_yes", "Health history: a YES answer");
  const pain = notes.filter((n) => n.type === "pain" && daysBetween(n.date, today) <= 28); if (pain.length) add("pain_report", `Pain report: ${[...new Set(pain.map((p) => p.area.replace("_", " ")))].join(", ")}`);
  if (program && !program.done) {
    const done = sessionDates(sessions).map((date) => ({ date, key: "x" })), pd = planDates({ keys: program.block.keys, idx: program.pos.idx, days: program.days, weekStart: program.pos.weekStart, done, today });
    if (pd.missed >= 2) add("missed_2_in_row", "2 or more missed workouts in a row");
    const ids2 = [...new Set(Object.values(program.block.plan).flat().map((i) => i.id))].filter((id) => BY[id] && (program.block.partner?.[id] || isStalled(BY[id], exHistory(id, sets)))); if (ids2.length >= 2) add("stall_2_lifts", "Stuck on 2 or more lifts");
    if ((program.events || []).some((e) => e.type === "auto_deload" && daysBetween(e.date, today) <= 14)) add("auto_deload", "Automatic easy week");
    const act = [...sessions.map((s) => s.date), ...checkins.map((c) => c.date), ...weighins.map((w) => w.date), program.startDate].filter(isISO).sort().pop();
    if (daysBetween(act, today) >= 5) add("inactive_5_days", `Not active for ${daysBetween(act, today)} days`);
  }
  const c = weightChanges(weighins, today);
  if (c.week1 !== null && c.week2 !== null) {
    const off = profile.goal === "weight_loss" ? (d) => d > -0.5 || d < -0.01 * c.now : profile.goal === "muscle_gain" ? (d) => d <= 0 || d > 0.5 : () => false;
    if (off(c.week1) && off(c.week2)) add("weight_off_target_2_weeks", "Weight off target for 2 weeks");
  }
  return f;
}

// ---------- Coach plan edits (the plan_edits table) ----------
// Each edit: { id, target, change, active, created_at }. Applied once, oldest first, and undone if the coach turns it off.
//   program:       { days, minutes, swap: [{ from, to, key? }], hide: [exercise ids] }
//   food_targets:  { kcalAdj, protein }   kcalAdj adds up across active edits; the newest protein wins
//   playlists:     { id, name, ids }      a list from the coach
// Nothing unsafe gets through: a move must still fit the person's equipment, pain map, level hold and dislikes.
export function applyPlanEdits({ EX, profile, intake, test, program, playlists = [], saved = [] }, edits = []) {
  const BY = Object.fromEntries(EX.map((e) => [e.id, e])), list = [...edits].filter((e) => e && e.id && e.change && typeof e.change === "object").sort((a, b) => (String(a.created_at) < String(b.created_at) ? -1 : String(a.created_at) > String(b.created_at) ? 1 : 0));
  let p = structuredClone(profile), g = program ? structuredClone(program) : null, pl = playlists.map((x) => ({ ...x })); const skipped = [], applied = [], undone = [];
  p.coachEdits ||= [];
  const ctx = () => makeContext({ EX, profile: p, intake, test, program: g, saved });
  const redoBlock = (split) => { if (!g || g.done) return; g.days = p.days; g.block = { ...buildBlock({ ...ctx(), phase: g.phase }, { n: g.block.n, phase: g.phase, days: p.days }), startDate: g.block.startDate }; if (split) g.pos.idx = 0; else g.pos.idx = Math.min(g.pos.idx, g.block.keys.length - 1); };
  const swapIn = (from, to, key) => { if (!g) return false; const had = JSON.stringify(g.block.plan); g.block = replaceInBlock(g.block, from, to, key || null); return JSON.stringify(g.block.plan) !== had; };
  const on = new Set(list.filter((e) => e.active !== false).map((e) => e.id));
  // Turned off since last time: put back what this edit changed, unless the person changed it again.
  for (const r of p.coachEdits.filter((x) => !on.has(x.id))) {
    if (r.set?.days && p.days === r.set.days) { p.days = r.was.days; redoBlock(true); }
    if (r.set?.minutes && p.minutes === r.set.minutes) { p.minutes = r.was.minutes; redoBlock(false); }
    for (const w of [...(r.swaps || [])].reverse()) if (BY[w.from] && g && fits(BY[w.from], { ...ctx(), phase: g.phase })) swapIn(w.to, w.from, w.key);
    if (r.hide?.length) p.hidden = (p.hidden || []).filter((id) => !r.hide.includes(id));
    if (r.list) pl = pl.filter((x) => x.id !== r.list);
    undone.push(r.id);
  }
  p.coachEdits = p.coachEdits.filter((x) => on.has(x.id));
  const seen = new Set(p.coachEdits.map((x) => x.id));
  for (const e of list) {
    if (e.active === false || seen.has(e.id)) continue;
    const c = e.change, r = { id: e.id }, no = (why) => skipped.push({ id: e.id, why });
    if (e.target === "program") {
      r.set = {}; r.was = {}; r.swaps = []; r.hide = [];
      if (c.days !== undefined) { if ([2, 3, 4, 5, 6].includes(+c.days)) { if (+c.days !== p.days) { r.set.days = +c.days; r.was.days = p.days; p.days = +c.days; redoBlock(true); } } else no("days must be 2 to 6"); }
      if (c.minutes !== undefined) { if ([30, 45, 60, 75].includes(+c.minutes)) { if (+c.minutes !== p.minutes) { r.set.minutes = +c.minutes; r.was.minutes = p.minutes; p.minutes = +c.minutes; redoBlock(false); } } else no("minutes must be 30, 45, 60 or 75"); }
      for (const id of Array.isArray(c.hide) ? c.hide : []) if (BY[id] && !(p.hidden || []).includes(id)) { p.hidden = [...(p.hidden || []), id]; r.hide.push(id); }
      if (r.hide.length && g) g.block = refitBlock(g.block, ctx());
      for (const w of Array.isArray(c.swap) ? c.swap : []) {
        if (!BY[w?.from] || !BY[w?.to]) no("unknown move");
        else if (!g || !fits(BY[w.to], { ...ctx(), phase: g.phase })) no(`${BY[w.to].name} doesn't fit this person right now`);
        else if (swapIn(w.from, w.to, w.key)) r.swaps.push({ from: w.from, to: w.to, key: w.key || null }); else no(`${BY[w.from].name} isn't in the plan`);
      }
    } else if (e.target === "food_targets") { /* added up below */ }
    else if (e.target === "playlists") {
      const good = (Array.isArray(c.ids) ? c.ids : []).filter((id) => BY[id]);
      if (!good.length || !c.name) no("a list needs a name and moves"); else { r.list = `coach-${e.id}`; pl = [...pl.filter((x) => x.id !== r.list), { id: r.list, type: "list", name: String(c.name).slice(0, 40), ids: good, coach: true }]; }
    } else { no("unknown kind of change"); }
    p.coachEdits.push(r); applied.push(e.id);
  }
  const food = list.filter((e) => e.active !== false && e.target === "food_targets"), kcal = clamp(sum(food.map((e) => (Number.isFinite(+e.change.kcalAdj) ? +e.change.kcalAdj : 0))), -1000, 1000), protein = food.map((e) => +e.change.protein).filter((v) => v >= 30 && v <= 400).pop() || null;
  p.coachFood = kcal || protein ? { kcal, protein } : null;
  return { profile: p, program: g, playlists: pl, applied, undone, skipped, changed: applied.length > 0 || undone.length > 0 || JSON.stringify(p.coachFood) !== JSON.stringify(profile.coachFood || null) };
}
