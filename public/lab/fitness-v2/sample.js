// Made-up members for "See a sample member" and #coach-demo. Never mixed with real data.
// Their history is produced by running the real engine day by day, so every number on screen adds up.
import * as E from "./engine.js";
const NO7 = Array(7).fill(false), NO9 = Array(9).fill(false);
const rng = (seed) => { let s = E.hash(seed) || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const FOODS = [[8, "Greek yogurt, plain, 1 cup", 130, 23, 9, 0], [8, "Banana, medium", 105, 1, 27, 0], [8, "Granola, 1/4 cup", 140, 3, 20, 5], [12, "Chicken breast, grilled, 6 oz", 280, 53, 0, 6], [12, "White rice, cooked, 1 cup", 205, 4, 45, 0], [12, "Broccoli, 1 cup", 31, 3, 6, 0], [15, "Protein bar", 200, 20, 22, 7], [19, "Salmon, baked, 4 oz", 233, 25, 0, 14], [19, "Sweet potato, baked, medium", 103, 2, 24, 0], [19, "Avocado, half", 120, 2, 6, 11], [20, "Pasta, cooked, 1 cup", 221, 8, 43, 1]];
const MAYA = { name: "Maya", sex: "female", age: 29, heightIn: 65, weightLb: 145, goal: "muscle_gain", days: 4, minutes: 60, equip: "full_gym", status: "6_to_24_months", job: "mixed",
  test: { push: 12, pull: 3, core: 70, squat: ["knees_cave"], meas: { waist: 28, hip: 38, chest: 34, arm: 11.5, thigh: 21 } }, trend: 0.05, show: 0.93, food: 0.86, strong: 0.62,
  intake: { outcome: "Build muscle and get my glutes and back stronger", why: "I want to feel strong and keep up with my nephews", barriers: "Long work days", held_back: "No plan, I'd wander the gym", dislikes: "Running on a treadmill", joints: "Left knee gets tight", conf_know: 4, conf_will: 7, support: "Yes", support_who: "My sister", comm: "Text", serious: 4, frequency: "1–2" },
  lists: { Glutes: ["barbell-hip-thrust", "glute-bridge", "bulgarian-split-squat", "dumbbell-romanian-deadlift"], "Hotel room": ["push-up", "reverse-lunge", "front-plank", "glute-bridge"] } };
const OTHERS = [
  { name: "Darius", sex: "male", age: 41, heightIn: 71, weightLb: 232, goalWeightLb: 200, goal: "weight_loss", days: 3, minutes: 45, equip: "home", status: "under_6_months", job: "sedentary", test: { push: 7, pull: 0, core: 35, squat: ["heels_lift", "forward_lean"], meas: { waist: 42 } }, trend: -0.04, show: 0.78, food: 0.8, strong: 0.7, days_ago: 38, intake: { outcome: "Lose 30 pounds", why: "My blood pressure and my kids", barriers: "Eating out", conf_know: 3, conf_will: 6, comm: "Phone", frequency: "0" }, parq: [false, true, false, false, false, false, false], cleared: true },
  { name: "Tanya", sex: "female", age: 56, heightIn: 63, weightLb: 168, goal: "general_health", days: 2, minutes: 30, equip: "bodyweight", status: "never", job: "mixed", test: { push: 2, pull: 0, core: 22, squat: ["knees_cave", "arms_fall"], meas: {} }, trend: 0, show: 0.9, food: 0.4, strong: 0.45, days_ago: 13, intake: { outcome: "Move without pain", why: "Grandkids", barriers: "Sore knee", joints: "Right knee", conf_know: 2, conf_will: 8, comm: "Email", frequency: "0" }, parq: [true, false, false, false, false, false, false], pain: ["knee"] },
  { name: "Leo", sex: "male", age: 19, heightIn: 72, weightLb: 176, goal: "performance", season: "pre", sport: "Basketball", days: 4, minutes: 60, equip: "full_gym", status: "over_2_years", job: "physical", test: { push: 34, pull: 11, core: 125, squat: [], meas: {} }, trend: 0.01, show: 0.97, food: 0.7, strong: 1.1, days_ago: 45, intake: { outcome: "Jump higher, get quicker", why: "Making the team", barriers: "School", conf_know: 6, conf_will: 9, comm: "Text", frequency: "5+" } },
  { name: "Simone", sex: "female", age: 34, heightIn: 66, weightLb: 154, goal: "weight_loss", goalWeightLb: 140, days: 4, minutes: 45, equip: "full_gym", status: "6_to_24_months", job: "sedentary", test: { push: 16, pull: 1, core: 80, squat: [], meas: { waist: 31 } }, trend: -0.16, show: 0.95, food: 0.95, strong: 0.62, days_ago: 30, quitDays: 8, intake: { outcome: "Lean out for a trip", why: "Feel confident", barriers: "Weekends", conf_know: 7, conf_will: 7, comm: "Text", frequency: "3–4" } },
];
const TRUE_MAX = { barbell: 185, dumbbell: 55, kettlebell: 60, machine: 160, cable: 70 };

export function buildMember(P, EX, today) {
  const R = rng(P.name), BY = Object.fromEntries(EX.map((e) => [e.id, e])), ago = P.days_ago ?? 40, start = E.addDays(today, -ago);
  const d = { profile: [], intake: [], tests: [], program: [], sessions: [], sets: [], checkins: [], weighins: [], foods: [], playlists: [], photos: [], notes: [] };
  const profile = { id: "me", sample: true, name: P.name, sex: P.sex, dob: `${+today.slice(0, 4) - P.age}-01-15`, heightIn: P.heightIn, weightLb: P.weightLb, foodKg: E.KG(P.weightLb), foodAdj: 0, phone: "", email: "", comm: P.intake.comm, occupation: "", job: P.job, goal: P.goal, days: P.days, minutes: P.minutes, equip: P.equip, equipList: [], status: P.status, season: P.season || "off", sport: P.sport || "", goalWeightLb: P.goalWeightLb || null, targetDate: null, prefPlan: "both", prefStress: "both", prefEquipment: "both", hidden: [], painMap: (P.pain || []).map((area) => ({ area, since: start, last: start, reports: 1 })), doctorCleared: P.cleared ? E.addDays(start, 3) : null, createdAt: start };
  const intake = { ...P.intake, id: "me", parq: P.parq || NO7, history: NO9, ackDate: start };
  const t0 = { id: "start", kind: "start", date: start, ...P.test }; d.tests.push(t0);
  let test = { ...t0 }, ctx = E.makeContext({ EX, profile, intake, test }), program = E.createProgram(ctx, { today: start, weeks: 12 }), done = [];
  if ((P.pain || []).length) d.notes.push({ id: "pain-1", type: "pain", area: P.pain[0], date: E.addDays(today, -2), sharp: false, exName: "Glute Bridge" });
  for (let day = start, n = 0; day < today; day = E.addDays(day, 1), n++) {
    const quit = P.quitDays && E.daysBetween(day, today) <= P.quitDays;
    if (quit) continue;
    if (R() < 0.85) d.weighins.push({ id: day, date: day, lb: Math.round((P.weightLb + P.trend * n + (R() - 0.5) * 0.9) * 10) / 10 });
    if (R() < 0.75) d.checkins.push({ id: day, kind: "daily", date: day, sleep: Math.round((6.4 + R() * 1.8) * 2) / 2, energy: 3 + Math.round(R()), soreness: 1 + Math.round(R() * 2), steps: Math.round((5200 + R() * 3800) / 100) * 100, runDown: false });
    if (R() < P.food) FOODS.forEach((f, i) => { if (R() < (i < 8 ? 0.92 : 0.6)) d.foods.push({ id: `${day}-${i}`, date: day, h: f[0], n: f[1], k: f[2], p: f[3], c: f[4], f: f[5] }); });
    ctx = E.makeContext({ EX, profile, intake, test, program });
    if (program.pending) { test = { ...test, id: day, kind: "recheck", date: day, push: test.push + 4, pull: test.pull + 1, core: test.core + 12, squat: [], meas: Object.fromEntries(Object.entries(test.meas || {}).map(([k, v]) => [k, v - 0.25])) }; d.tests.push(test); ctx = E.makeContext({ EX, profile, intake, test, program }); program = E.resolvePending(program, ctx, { test, date: day, sets: d.sets }); ctx = E.makeContext({ EX, profile, intake, test, program }); }
    const next = E.planDates({ keys: program.block.keys, idx: program.pos.idx, days: program.days, weekStart: program.pos.weekStart, done, today: day }).list[0];
    if (!next || next.date !== day || R() > P.show) continue;
    const w = E.currentDay(program, ctx), sid = `s-${day}`, at = E.showDate(day).getTime() + 6 * 36e5; let k = 0;
    for (const it of w.items) {
      const ex = BY[it.id], nx = E.nextFor(ex, E.exHistory(it.id, d.sets), { range: it.range, unit: it.unit, rir: it.rir, deload: w.deload, loadPct: w.loadPct }, ctx), tries = [];
      const max = (TRUE_MAX[nx.type] || 0) * (["squat", "hinge"].includes(ex.pattern) ? 1.35 : ex.pattern === "isolation" ? 0.45 : 1) * P.strong * (0.86 + (E.hash(it.id) % 30) / 100) * (1 + n * 0.004);
      let cur = nx.weight || { barbell: 45, dumbbell: 10, kettlebell: 15, machine: 40, cable: 15 }[nx.type] || 0;
      for (let s = 0; s < it.sets; s++) {
        let reps, effort;
        if (nx.type && it.unit === "reps") { const can = Math.floor((max / cur - 1) * 30) - s, aim = Math.max(1, Math.min(it.range[1], can - it.rir[0])); reps = aim; const left = can - aim; effort = left >= 4 ? "easy" : left >= 2 ? "good" : left >= 1 ? "hard" : "all"; }
        else { const can = it.range[0] + Math.round((E.hash(it.id) % 5) + n / 6) - s; reps = Math.max(it.range[0] - 1, Math.min(it.range[1], can)); effort = can - reps > 1 ? "good" : "hard"; }
        d.sets.push({ id: `${sid}-${it.id}-${s}`, sessionId: sid, exId: it.id, date: day, at: at + ++k * 12e4, n: s, w: it.circuit ? 0 : nx.type ? cur : 0, reps: it.circuit ? 40 : reps, effort, of: it.sets, range: it.range, unit: it.circuit ? "sec" : it.unit, targetRir: it.rir, deload: w.deload, find: nx.mode === "find", circuit: !!it.circuit, block: w.block, programNo: 1 });
        if (nx.mode === "find") { tries.push({ w: cur, reps, effort }); cur = E.findNext(ex, tries, it.range, nx.type).w || cur; }
      }
    }
    const minutes = Math.round(P.minutes * (0.85 + R() * 0.2));
    d.sessions.push({ id: sid, kind: "program", date: day, programNo: 1, block: w.block, week: w.week, key: w.key, name: w.name, status: "done", minutes, effort: 6 + Math.round(R() * 2), stars: 4 + Math.round(R()), cardioMin: w.cardio ? (w.cardio.minutes || w.cardio.rounds * 2) : 0, at });
    done.push({ date: day, key: w.key });
    const a = E.afterSession(program, ctx, d.sets, w.items.map((i) => i.id), day); program = E.advance(a.program, day);
  }
  d.profile.push(profile); d.intake.push(intake); d.program.push(program);
  d.playlists.push({ id: "saved", type: "list", name: "Saved", ids: ["barbell-hip-thrust", "bulgarian-split-squat", "face-pull"], createdAt: start });
  Object.entries(P.lists || {}).forEach(([name, ids], i) => d.playlists.push({ id: `l${i}`, type: "list", name, ids, createdAt: start }));
  if (P === MAYA) FOODS.slice(0, 4).forEach((f, i) => d.foods.push({ id: `${today}-${i}`, date: today, h: f[0], n: f[1], k: f[2], p: f[3], c: f[4], f: f[5] }));
  return d;
}
export const sampleMember = (EX, today) => buildMember(MAYA, EX, today);
export const sampleMembers = (EX, today) => [MAYA, ...OTHERS].map((p) => buildMember(p, EX, today));
