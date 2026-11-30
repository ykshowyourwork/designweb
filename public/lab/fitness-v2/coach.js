// Coach dashboard. Only reachable at #coach-demo, on made-up members, until accounts are on.
// It talks to a source with the same calls as coachApi in backend/supabase-adapter.js:
//   members(), replies(m), edits(m), reply(m, { id, body }), editPlan(m, { id, target, change, reason })
// Replies and plan edits are their own records. A coach never writes in a member's own data.
let M = null, SEL = -1, K = null, SRC = null, LOADING = false, ERR = "";
const newId = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random()}`);
const COLS = ["profile", "intake", "tests", "program", "sessions", "sets", "checkins", "weighins", "foods", "notes"];
export function demoSource(docs) { // in memory, gone on reload
  const rep = new Map(), ed = new Map(), push = (map, m, r) => { const l = map.get(m) || []; if (!l.some((x) => x.id === r.id)) l.push({ ...r, created_at: new Date().toISOString() }); map.set(m, l); };
  return {
    demo: true, members: async () => docs.map((d, i) => ({ member_id: `demo-${i}`, display_name: d.profile[0].name })), load: async (m) => docs[+m.slice(5)],
    replies: async (m) => [...(rep.get(m) || [])], edits: async (m) => [...(ed.get(m) || [])],
    reply: async (m, r) => push(rep, m, r), editPlan: async (m, r) => push(ed, m, { active: true, ...r }),
  };
}
// The real thing: pass coachApi({ supabase, coachId }).
export function liveSource(api) {
  const all = async (m, c) => { const out = []; for (let page = 0; page < 40; page++) { const r = await api.records(m, c, { page }); out.push(...r); if (r.length < 500) break; } return out; };
  return { members: api.members, replies: api.replies, edits: api.edits, reply: api.reply, editPlan: api.editPlan, load: async (m) => Object.fromEntries(await Promise.all(COLS.map(async (c) => [c, await all(m, c)]))) };
}
async function loadMembers() {
  const list = await SRC.members(), out = [];
  for (const m of list) { const [docs, replies, edits] = await Promise.all([SRC.load(m.member_id), SRC.replies(m.member_id), SRC.edits(m.member_id)]); out.push({ ...docs, id: m.member_id, replies, edits }); }
  return out.filter((d) => d.profile.length && d.intake.length && d.program.length); // hasn't finished sign-up yet
}
const nice = (s) => String(s).replace(/_/g, " ");
const btn = (act, label, cls = "btn", style = "", attr = "") => `<button class="${cls}" type="button" data-do="coach:${act}" ${style ? `style="${style}"` : ""} ${attr}>${label}</button>`;
function info(d) {
  const { E, EX, BY, today } = K, intake = d.intake[0], test = [...d.tests].sort((a, b) => (a.date < b.date ? -1 : 1)).pop();
  const laid = E.applyPlanEdits({ EX, profile: d.profile[0], intake, test, program: d.program[0] }, d.edits), profile = laid.profile, program = laid.program, ctx = E.makeContext({ EX, profile, intake, test, program });
  const flags = E.coachFlags({ profile, intake, program, sessions: d.sessions, sets: d.sets, notes: d.notes, weighins: d.weighins, checkins: d.checkins, BY, today }), ad = E.adherence({ sessions: d.sessions, program, from: E.addDays(today, -13), to: today }), last = E.sessionDates(d.sessions).pop();
  const t = E.foodTargets({ goal: profile.goal, sex: profile.sex, kg: profile.foodKg || E.KG(profile.weightLb), cm: profile.heightIn * 2.54, age: E.ageOn(profile.dob, today), job: profile.job, status: profile.status, goalWeightLb: profile.goalWeightLb, adj: profile.foodAdj || 0, coachKcal: profile.coachFood?.kcal || 0, coachProtein: profile.coachFood?.protein || null });
  return { profile, intake, program, test, ctx, flags, ad, last, t, skipped: laid.skipped };
}
const ago = (n) => (n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`);
export function coachScreen(k) {
  K = k; SRC ||= k.source();
  if (ERR) return `<div class="card"><div class="empty"><b>That didn't load</b><p class="small muted">${k.esc(ERR)}</p>${btn("retry", "Try again", "btn gold block")}</div></div>`;
  if (!M) { if (!LOADING) { LOADING = true; loadMembers().then((m) => { M = m; }, (e) => { ERR = e?.message || "Try again."; }).finally(() => { LOADING = false; k.render(); }); } return `<p class="muted">Loading members…</p>`; }
  return SEL < 0 ? listScreen() : detailScreen(M[SEL]);
}
function listScreen() {
  const { E, esc, today } = K, rows = M.map((d, i) => ({ d, i, ...info(d) })).sort((a, b) => b.flags.length - a.flags.length);
  return `<div class="top"><div><div class="eyebrow">Coach Q's dashboard</div><h1 class="title">Members</h1></div><span class="pill">Sample</span></div>
    <p class="small muted" style="margin-bottom:12px">These people are made up. This is what Coach Q will see when accounts are on.</p>
    <div class="stack"><section class="card"><div class="grid3">${K.stat("Members", rows.length)}${K.stat("Need a look", rows.filter((r) => r.flags.length).length)}${K.stat("On track", rows.filter((r) => r.ad.pct >= 0.8 && !r.flags.length).length)}</div></section>
    <section class="card" style="padding:4px 16px"><div class="list">${rows.map((r) => `<button class="item" type="button" data-do="coach:open ${r.i}"><span class="avatar">${esc(r.profile.name[0])}</span><span class="grow"><span class="name">${esc(r.profile.name)}</span><br><span class="sub">${esc(E.GOALS[r.profile.goal].label)} · ${r.program.phase === "foundation" ? "Foundation" : `Block ${r.program.block.n}`}, week ${r.program.pos.week} · last workout ${r.last ? ago(E.daysBetween(r.last, today)) : "none"}</span></span>${r.flags.length ? `<span class="pill heat">${r.flags.length} flag${r.flags.length > 1 ? "s" : ""}</span>` : '<span class="pill ok">OK</span>'}</button>`).join("")}</div></section></div>`;
}
function detailScreen(d) {
  const { E, esc, BY, today, line, stat } = K, x = info(d), p = x.profile, ws = [...d.weighins].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-40), prs = E.records(d.sets, BY), replies = [...d.replies].sort((a, b) => (a.created_at < b.created_at ? -1 : 1)), pains = d.notes.filter((n) => n.type === "pain");
  const lifts = [...new Set(d.sets.filter((s) => s.w > 0 && !s.circuit).map((s) => s.exId))].map((id) => ({ id, s: E.liftSeries(id, d.sets) })).filter((l) => l.s.length > 2).sort((a, b) => b.s.length - a.s.length).slice(0, 5);
  const ck = [...d.checkins].filter((c) => c.kind === "daily").sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 7), day = x.program.pending || x.program.done ? null : E.currentDay(x.program, x.ctx);
  const A = x.intake;
  return `${btn("back", "‹ All members", "linkbtn")}<div class="top"><div><div class="eyebrow">Sample member</div><h1 class="title">${esc(p.name)}</h1></div><span class="pill">${esc(E.GOALS[p.goal].label)}</span></div><div class="stack">
    ${x.flags.length ? `<section class="card alertcard"><b>Flags</b><div class="chips" style="margin-top:8px">${x.flags.map((f) => `<span class="pill heat">${esc(f.t)}</span>`).join("")}</div>${pains.map((n) => `<p class="tiny muted" style="margin-top:6px">${nice(n.area)} pain, ${n.sharp ? "sharp" : "dull"}, ${E.showDate(n.date).toLocaleDateString()}</p>`).join("")}</section>` : ""}
    <section class="card"><div class="grid3">${stat("2 weeks", x.ad.pct === null ? "–" : `${Math.round(x.ad.pct * 100)}%`, "of workouts")}${stat("Records", prs.length)}${stat("Streak", E.weekStreak(d.sessions, today), "weeks")}</div></section>
    <section class="card"><b>Reply to ${esc(p.name)}</b>${replies.map((r) => `<div class="msg me" style="margin-top:8px">${esc(r.body)}</div>`).join("")}<label class="field" style="margin-top:10px"><span class="sr">Reply</span><textarea id="co-reply" rows="3" placeholder="Write a reply"></textarea></label>${btn("reply", SRC.demo ? "Send reply (demo)" : "Send reply", "btn gold block", "margin-top:8px")}</section>
    <details class="card more" open><summary>Edit plan</summary><div class="stack" style="margin-top:10px">
      <div class="field"><span>Days a week</span><div class="chips">${[2, 3, 4, 5, 6].map((n) => btn(`days ${n}`, n, `chip ${p.days === n ? "on" : ""}`)).join("")}</div></div>
      <div class="field"><span>Minutes</span><div class="chips">${[30, 45, 60, 75].map((n) => btn(`min ${n}`, n, `chip ${p.minutes === n ? "on" : ""}`)).join("")}</div></div>
      <div class="field"><span>Calories (${x.t.kcal.toLocaleString()} a day, ${x.t.protein} g protein)</span><div class="chips">${btn("kcal -100", "−100", "chip")}${btn("kcal 100", "+100", "chip")}</div></div>
      ${day ? `<div><b class="small">Next workout: ${esc(day.name)}${day.deload ? " (easy week)" : ""}</b><div class="list">${day.items.map((it) => `<div class="item"><span class="grow"><span class="name">${esc(BY[it.id].name)}</span><br><span class="sub">${it.sets} × ${it.range[0]}–${it.range[1]} ${it.unit === "sec" ? "seconds" : "reps"}</span></span>${btn(`swap ${it.id}`, "Swap", "chip")}</div>`).join("") || `<p class="small muted">Cardio day.</p>`}</div></div>` : `<p class="small muted">Waiting on a recheck.</p>`}${d.edits.length ? `<p class="tiny muted">${d.edits.length} change${d.edits.length > 1 ? "s" : ""} made.</p>` : ""}${x.skipped.length ? `<p class="tiny" style="color:var(--heat)">Not used: ${esc(x.skipped.map((q) => q.why).join(". "))}</p>` : ""}</div></details>
    <details class="card more"><summary>Progress</summary>${ws.length > 2 ? line(ws.map((w) => w.lb), { label: "Weight", first: "", last: "" }) : ""}<div class="list">${lifts.map((l) => `<div class="item"><span class="grow">${esc(BY[l.id].name)}</span><span class="num small muted">${l.s[0].e1} → ${l.s[l.s.length - 1].e1} lb max</span></div>`).join("") || `<p class="small muted">Not enough workouts yet.</p>`}</div></details>
    <details class="card more"><summary>Check-ins</summary><div class="list">${ck.map((c) => `<div class="item"><span class="grow small">${E.showDate(c.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span><span class="num small muted">${c.sleep} h · energy ${c.energy} · sore ${c.soreness} · ${(+c.steps).toLocaleString()} steps</span></div>`).join("") || `<p class="small muted" style="margin-top:8px">None.</p>`}</div></details>
    <details class="card more"><summary>Intake and health</summary><div class="list">${[["Goal", A.outcome], ["Why", A.why], ["Barriers", A.barriers], ["Joints", A.joints], ["Knows what to do", A.conf_know && `${A.conf_know} / 10`], ["Will do it", A.conf_will && `${A.conf_will} / 10`], ["Reach by", A.comm], ["PAR-Q", A.parq.some(Boolean) ? `YES on ${A.parq.map((v, i) => (v ? i + 1 : 0)).filter(Boolean).join(", ")}${p.doctorCleared ? ` · cleared ${p.doctorCleared}` : " · not cleared"}` : "All no"], ["Test", x.ctx.blocked ? "Skipped until cleared" : `Push-ups ${x.test.push} · plank ${x.test.core} s · pull-ups ${x.test.pull}`], ["Pain map", (p.painMap || []).map((m) => nice(m.area)).join(", ") || "None"]].filter(([, v]) => v).map(([l, v]) => `<div class="item" style="align-items:flex-start"><span class="small muted" style="flex:0 0 36%">${l}</span><span class="small" style="flex:1">${esc(v)}</span></div>`).join("")}</div></details>
  </div>`;
}
export async function coachAction(v, b, { render, toast, $ }) {
  const i = v.indexOf(" "), k = i < 0 ? v : v.slice(0, i), a = i < 0 ? "" : v.slice(i + 1), { E } = K;
  if (k === "retry") { ERR = ""; return render(); }
  if (k === "open") { SEL = +a; return render(); }
  if (k === "back") { SEL = -1; return render(); }
  const d = M[SEL], y = window.scrollY, again = (t) => { render(); window.scrollTo({ top: y }); toast(t); };
  if (k === "reply") {
    const body = $("#co-reply").value.trim(); if (!body) return $("#co-reply").focus();
    await SRC.reply(d.id, { id: newId(), body: body.slice(0, 8000) }); d.replies = await SRC.replies(d.id);
    return again(SRC.demo ? "Demo only. Nothing was sent." : "Sent.");
  }
  let target = "program", change = null;
  if (k === "kcal") { target = "food_targets"; change = { kcalAdj: +a }; }
  if (k === "days") change = { days: +a };
  if (k === "min") change = { minutes: +a };
  if (k === "swap") { const x = info(d), day = E.currentDay(x.program, x.ctx), alt = E.swapOptions(a, { ...x.ctx, phase: x.program.phase }, day.items.map((q) => q.id))[0]; if (!alt) return toast("Nothing else fits their equipment and level."); change = { swap: [{ from: a, to: alt.id, key: day.key }] }; }
  if (!change) return;
  await SRC.editPlan(d.id, { id: newId(), target, change, reason: "" }); d.edits = await SRC.edits(d.id);
  again(SRC.demo ? "Changed in this demo." : "Saved.");
}
