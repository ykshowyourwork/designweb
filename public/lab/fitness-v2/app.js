// Elite Fitness: the screens. Rules live in engine.js, saved data in store.js. Everything shown comes from what was logged.
import * as E from "./engine.js";
import { openStore, exportAll, importAll, readBackup, migrateOld, COLLECTIONS, DB_REAL, DB_SAMPLE, OLD_KEY, OLD_BACKUP } from "./store.js";
import { sampleMember, sampleMembers } from "./sample.js";
import { BACKEND as CONFIG_BACKEND } from "./config.js";
import { accountScreen, accountAction } from "./account.js";
import { coachScreen, coachAction, demoSource } from "./coach.js";

// ---------- Small helpers ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const initials = (n) => String(n).split(/\s|-/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("");
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const ss = { get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } } };
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} }, del: (k) => { try { localStorage.removeItem(k); } catch {} } };
const BACKEND = CONFIG_BACKEND || (LOCAL && window.__efBackend) || null; // the second one is only for tests on a developer's own computer
const PRIVATE = BACKEND ? "Only you and your coach can see them." : "They stay on this device only.";
const today = () => (LOCAL && E.isISO(ss.get("ef-today")) ? ss.get("ef-today") : E.isoOf(new Date())); // test clock: developer's computer only
const uid = (p = "") => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const fmtDate = (iso, o = { weekday: "short", month: "short", day: "numeric" }) => E.showDate(iso).toLocaleDateString(undefined, o);
const fmtH = (h) => `${((h + 11) % 12) + 1} ${h < 12 ? "AM" : "PM"}`;
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, "0")}`;
const nice = (s) => String(s).replace(/_/g, " ");
const rangeText = (it) => `${it.range[0]}–${it.range[1]} ${it.unit === "sec" ? "seconds" : "reps"}`;
const rirText = (r) => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`);
const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const FLAME = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2c1 4-3 5.5-3 10a3 3 0 0 0 6 0c0-1.6-.8-2.6-1.5-3.6C16.6 9.6 19 12.4 19 15.5 19 19.6 15.9 22 12 22s-7-2.4-7-6.5C5 9.5 11 7 12 2z"/></svg>';
const LOGO = "logo.webp";
const EQUIP_LABEL = { full_gym: "Full gym", home: "Home gym", bodyweight: "Bodyweight only", custom: "My own list" };
const AREA = (a) => nice(a).replace(/^./, (c) => c.toUpperCase());
const NOTMED = "This app is for fitness. It isn't medical advice, and it doesn't replace your doctor. If you feel chest pain, get dizzy, or can't catch your breath, stop and call 911.";

// ---------- Saved data in memory, written through to the store ----------
let STORE = null, SYNCED = false, STALE = false, FEED = null; // accounts only (BACKEND): the signed-in store, and what the coach sent
let EX = [], BY = {}, DB = null, MODE = "real", D = null, tab = "today", onb = null, REV = 0, CTX = null, migratedNote = "", FD = null, CAL = null;
const emptyD = () => Object.fromEntries(COLLECTIONS.map((c) => [c, []]));
const one = (c) => D[c][0] || null;
const P = () => one("profile"), I = () => one("intake"), G = () => D.program.find((p) => p.id === "current") || null;
const WRITES = new Set(); // saves still on their way to the store
const track = (p) => { const q = Promise.resolve(p).catch(saveFailed).finally(() => WRITES.delete(q)); WRITES.add(q); };
async function loadAll() { // reads everything, and starts over if something was saved meanwhile, so a save is never lost
  for (let n = 0; n < 5; n++) {
    await Promise.all(WRITES); if (!DB) return; const rev = REV, from = DB, next = emptyD();
    for (const c of COLLECTIONS) next[c] = await from.list(c);
    if (from !== DB) return loadAll();
    if ((rev === REV && !WRITES.size) || n === 4 || !D) { D = next; REV++; return; }
  }
}
function put(c, doc) {
  const i = D[c].findIndex((x) => x.id === doc.id); if (i >= 0) D[c][i] = doc; else D[c].push(doc);
  REV++; track(DB.put(c, doc)); return doc;
}
function del(c, id) { D[c] = D[c].filter((x) => x.id !== id); REV++; track(DB.delete(c, id)); }
let failed = false;
function saveFailed(e) { console.error(e); if (!failed) { failed = true; toast("That didn't save. Your phone may be out of space."); setTimeout(() => (failed = false), 8000); } }
const putProfile = (o) => put("profile", { ...P(), ...o });
const putProgram = (p) => put("program", p);
const putNote = (o) => put("notes", { id: uid("n"), date: today(), ...o });
const latestTest = () => D.tests.filter((t) => !t.skipped).sort((a, b) => (a.date === b.date ? (a.kind === "start" ? -1 : 1) : a.date < b.date ? -1 : 1)).pop() || null;
const lists = () => D.playlists.filter((p) => p.type === "list");
const savedIds = () => [...new Set(lists().flatMap((l) => l.ids))];
function ctx() { if (CTX?.rev === REV) return CTX.c; CTX = { rev: REV, c: E.makeContext({ EX, profile: P(), intake: I(), test: latestTest(), program: G(), saved: savedIds() }) }; return CTX.c; }
const daily = () => D.checkins.filter((c) => c.kind !== "weekly");
const liveSessions = () => D.sessions.filter((s) => !s.imported && s.status !== "active");
const doneLog = () => liveSessions().filter((s) => ["done", "partly"].includes(s.status) && s.kind === "program").map((s) => ({ date: s.date, key: s.key }));
const day = () => E.currentDay(G(), ctx());
const week = () => E.planDates({ keys: G().block.keys, idx: G().pos.idx, days: G().days, weekStart: G().pos.weekStart, done: doneLog(), today: today() });
const trainedOn = (d) => liveSessions().filter((s) => s.date === d && ["done", "partly"].includes(s.status));
const age = () => E.ageOn(P().dob, today()) ?? P().ageGuess ?? 30;
const weighIns = () => D.weighins.filter((w) => !w.imported).sort((a, b) => (a.date < b.date ? -1 : 1));
const nextFor = (it, dy, skip = null) => E.nextFor(BY[it.id], E.exHistory(it.id, skip ? D.sets.filter((s) => s.sessionId !== skip) : D.sets), { range: it.range, unit: it.unit, rir: it.rir, deload: dy.deload, loadPct: dy.loadPct }, ctx());
function targets(date = today()) {
  const p = P(), hard = p.goal === "performance" && (trainedOn(date).some((s) => s.kind === "program" && s.key !== "cardio" && s.key !== "recovery") || (date === today() && G() && !G().done && week().list[0]?.date === date && !["cardio", "recovery"].includes(week().list[0].key)));
  return E.foodTargets({ goal: p.goal, sex: p.sex, kg: p.foodKg || E.KG(p.weightLb), cm: p.heightIn * 2.54, age: age(), job: p.job, status: p.status, goalWeightLb: p.goalWeightLb, adj: p.foodAdj || 0, coachKcal: p.coachFood?.kcal || 0, coachProtein: p.coachFood?.protein || null, hours: hard ? p.minutes / 60 : 0 });
}
const foodsOn = (d) => D.foods.filter((f) => f.date === d).sort((a, b) => a.h - b.h || (a.id < b.id ? -1 : 1));
const totals = (l) => l.reduce((a, x) => ({ k: a.k + x.k, p: a.p + x.p, c: a.c + x.c, f: a.f + x.f }), { k: 0, p: 0, c: 0, f: 0 });
const flags = () => E.coachFlags({ profile: P(), intake: I(), program: G(), sessions: liveSessions(), sets: D.sets, notes: D.notes, weighins: D.weighins, checkins: daily(), BY, today: today() });
const equipOf = (dy) => [...new Set(dy.items.flatMap((x) => (E.loadType(BY[x.id], ctx().equipment) ? BY[x.id].equipment.filter((q) => ctx().equipment.includes(q)) : BY[x.id].equipment)))].filter((q) => q !== "bodyweight").map(nice);

// ---------- Shared pieces ----------
const B = (act, label, o = {}) => `<button class="${o.cls ?? "btn"}" type="button" data-do="${act}" ${o.style ? `style="${o.style}"` : ""} ${o.attr || ""}>${label}</button>`;
function topbar(eyebrow, title, right = "") { return `<div class="top"><div><div class="eyebrow">${eyebrow}</div><h1 class="title">${title}</h1></div>${right || `<button class="avatar" type="button" data-do="tab:more" aria-label="Settings">${esc((P()?.name || "?")[0].toUpperCase())}</button>`}</div>`; }
const empty = (title, text, btn = "") => `<div class="empty"><b>${title}</b><p class="small muted">${text}</p>${btn}</div>`;
function macroBar(label, val, target, color, add = 0) {
  const pct = Math.min(100, (val / Math.max(1, target)) * 100), pa = Math.min(100 - pct, (add / Math.max(1, target)) * 100);
  return `<div class="mbar"><div class="row between"><span><span class="mdot" style="background:${color}"></span><b>${label}</b></span><span class="num muted"><b style="color:var(--ink)">${Math.round(val + add).toLocaleString()}</b> / ${target.toLocaleString()}${label === "Calories" ? "" : " g"}</span></div><div class="mtrack"><i style="width:${pct}%;background:${color}"></i>${add ? `<i class="add" style="left:${pct}%;width:${pa}%;background:${color}"></i>` : ""}</div></div>`;
}
const stat = (l, v, sub = "") => `<div class="stat"><span class="eyebrow">${l}</span><span class="v num">${v}</span>${sub ? `<span class="tiny muted">${sub}</span>` : ""}</div>`;
function line(points, { w = 320, h = 120, label = "Chart", first = "", last = "", dots = null } = {}) {
  if (points.length < 2) return "";
  const all = [...points, ...(dots || [])].filter((v) => v != null), lo = Math.min(...all), hi = Math.max(...all), pad = Math.max(1, (hi - lo) * 0.15), min = lo - pad, max = hi + pad, small = w < 200;
  const x0 = small ? 4 : 32, x = (i) => x0 + (i * (w - x0 - 10)) / (points.length - 1), y = (v) => 8 + ((max - v) * (h - (small ? 16 : 28))) / (max - min);
  const grid = small ? "" : [lo, (lo + hi) / 2, hi].map((v) => `<line x1="${x0}" x2="${w - 8}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="0" y="${y(v) + 4}" font-size="10" fill="var(--muted)">${Math.round(v * 10) / 10}</text>`).join("");
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${grid}${(dots || []).map((v, i) => (v == null ? "" : `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.6" fill="var(--muted)" opacity=".55"/>`)).join("")}<path d="${points.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("")}" fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x(points.length - 1)}" cy="${y(points[points.length - 1])}" r="4" fill="var(--accent)"/>${small ? "" : `<text x="${x0}" y="${h - 4}" font-size="10" fill="var(--muted)">${first}</text><text x="${w - 8}" y="${h - 4}" font-size="10" text-anchor="end" fill="var(--muted)">${last}</text>`}</svg>`;
}
function weightChart() {
  const ws = weighIns().slice(-60); if (ws.length < 2) return "";
  let t = ws[0].lb; const tr = ws.map((w) => (t = t + 0.25 * (w.lb - t)));
  return line(tr, { label: "Scale weight dots and trend line", dots: ws.map((w) => w.lb), first: fmtDate(ws[0].date, { month: "short", day: "numeric" }), last: fmtDate(ws[ws.length - 1].date, { month: "short", day: "numeric" }) }) + `<p class="tiny muted">Dots = scale. Gold line = trend.</p>`;
}
// ---------- Videos ----------
const CAN_EMBED = /(^|\.)desiweb\.org$|^localhost$|^127\.0\.0\.1$/.test(location.hostname);
function vid(e) { const m = (e?.video?.url || "").match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/); return m ? m[1] : null; }
const thumbBg = (e) => { const id = vid(e); return CAN_EMBED && id && navigator.onLine !== false ? ` style="background-image:url(https://i.ytimg.com/vi/${id}/mqdefault.jpg)" data-img` : ""; };
const ytLink = (e) => `${esc(e.video.url)}${e.video.start ? `&t=${+e.video.start}s` : ""}`;
const credit = (e) => (e?.video ? `<p class="credit">Video: <a href="${esc(e.video.creator_url || e.video.url)}" target="_blank" rel="noopener">${esc(e.video.creator)}</a></p>` : "");
const embed = (e, auto) => `<iframe src="https://www.youtube-nocookie.com/embed/${vid(e)}?rel=0&modestbranding=1&playsinline=1${auto ? "&autoplay=1&mute=1" : ""}${e.video.start ? `&start=${+e.video.start}` : ""}" title="${esc(e.video.title)}" allow="autoplay; accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
function videoBlock(e) {
  if (!e.video) return "";
  if (navigator.onLine === false) return `<p class="small muted">Videos need the internet. The form tips below work offline.</p>`;
  if (CAN_EMBED && vid(e)) return `<div class="player ${/shorts\//.test(e.video.url) ? "tall" : ""}">${embed(e)}</div>${credit(e)}`;
  return `<a class="video" href="${ytLink(e)}" target="_blank" rel="noopener"><span class="play" aria-hidden="true"></span><span><span class="vt">${esc(e.video.title)}</span><br><span class="vc">Video: ${esc(e.video.creator)} · opens YouTube</span></span></a>`;
}

// ---------- Tabs and routing ----------
const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = { today: svg('<path d="M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11"/>'), coach: svg('<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.9-4 3.6-6 7-6s6.1 2 7 6"/>'), food: svg('<path d="M4 5v6M7 5v6M4 8h3M5.5 11v8M15 5c-2 0-3 2-3 5s1 4 3 4v5M15 5c1.5 0 2.5 2 2.5 5"/>'), journal: svg('<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>'), more: svg('<path d="M4 6h16M4 12h16M4 18h16"/>') };
const TABS = [["today", "Today"], ["coach", "Coach"], ["food", "Food"], ["journal", "Journal"], ["more", "More"]];
const VIEWS = ["today", "preview", "coach", "food", "journal", "more", "recheck", "results", "parq"];
const ACCOUNT = ["login", "signup", "forgot", "delete-account", "check-email", "new-password"];
const member = () => !!(D && P() && G());
function setHash(h) { history.replaceState(null, "", h ? `#${h}` : location.pathname + location.search); }
function go(t) { tab = t; setHash(t); render(); }
// Draw again without jumping to the top or closing open panels.
const label = (el) => el.textContent.replace(/[0-9]+/g, "");
function keep(fn = render) {
  const y = window.scrollY, open = $$("#app details[open] > summary").map(label), act = document.activeElement?.dataset?.do;
  fn(); $$("#app details").forEach((d) => { if (open.includes(label($("summary", d)))) d.open = true; });
  window.scrollTo({ top: y }); if (act) $$("[data-do]").find((x) => x.dataset.do === act)?.focus({ preventScroll: true });
}
function render() {
  const el = $("#app"), coachDemo = tab === "coach-demo", inApp = member() && !onb && !coachDemo && !ACCOUNT.includes(tab);
  $("#tabs .in").innerHTML = TABS.map(([k, l]) => `<button type="button" data-do="tab:${k}" class="${tab === k ? "on" : ""}" aria-current="${tab === k ? "page" : "false"}">${ICONS[k]}${l}</button>`).join("");
  $("#tabs").hidden = !inApp || ["preview", "recheck", "results", "parq"].includes(tab);
  $("#fabslot").innerHTML = "";
  const note = $("#modebar");
  note.hidden = !(MODE === "sample" || coachDemo || (DB?.kind === "memory" && !(BACKEND && !STORE)));
  note.innerHTML = coachDemo ? `<span><b>Coach demo</b> · sample members, made-up data</span>${B("exitcoach", "Exit", { cls: "linkbtn" })}` : MODE === "sample" ? `<span><b>Sample member</b> · made-up data</span>${B("exitsample", "Exit sample", { cls: "linkbtn" })}` : `<span><b>Heads up:</b> this browser is blocking storage, so nothing will be saved when you close it.</span>`;
  window.scrollTo({ top: 0 });
  if (coachDemo) { el.innerHTML = coachScreen({ E, EX, BY, esc, today: today(), source: () => demoSource(sampleMembers(EX, today())), line, stat, render }); return; }
  if (ACCOUNT.includes(tab)) { if (BACKEND) { el.innerHTML = accountScreen(tab, { esc, backend: BACKEND }); return; } tab = "today"; setHash(""); }
  if (BACKEND && !STORE && MODE === "real") { tab = "login"; el.innerHTML = accountScreen(tab, { esc, backend: BACKEND }); $("#tabs").hidden = true; return; }
  if (onb) return renderOnboarding();
  if (!member() && STORE && MODE === "real" && !SYNCED) { el.innerHTML = `<div class="card">${empty("Getting your data", "If this takes long, check your internet.", B("resync", "Try again", { cls: "btn gold block" }))}</div>`; return; } // never offer a new sign-up over data we haven't seen
  if (!member()) return renderWelcome();
  checkBreak();
  ({ today: renderToday, preview: renderPreview, coach: renderCoach, food: renderFood, journal: renderJournal, more: renderMore, recheck: renderRecheck, results: renderResults, parq: renderParq }[tab] || renderToday)();
}

// ---------- Welcome ----------
function renderWelcome() {
  const draft = D.notes.find((n) => n.id === "draft");
  $("#app").innerHTML = `<section class="hero" style="min-height:460px"><div class="mark" style="background-image:url(${LOGO})" aria-hidden="true"></div><div class="hero-in">
      <div class="eyebrow gold">Train with Q</div><h1 class="hero-title">Your plan.<br>Your pace.</h1>
      <p style="color:#d6d6d6;margin-bottom:16px">Answer some questions, take a short test, and get workouts built for you. Your weights go up as you get stronger.</p>
      ${B("start", draft ? "Keep going with sign-up" : "Start", { cls: "btn gold block big" })}
      <div style="height:10px"></div>${B("sample", "See a sample member", { cls: "btn ghost block big" })}
    </div></section>
    ${migratedNote ? `<div class="card" style="margin-top:12px"><p class="small">${esc(migratedNote)}</p></div>` : ""}
    <div class="stack" style="margin-top:14px"><section class="card"><b>How it works</b><ol class="cues small" style="margin-top:8px"><li>Health check and a few questions. About 10 minutes.</li><li>A push-up, plank, pull-up and squat test. You can do it later.</li><li>Your plan starts the same day.</li></ol></section>
    <p class="tiny muted" style="text-align:center">${BACKEND ? "" : "Everything you log stays on this device. "}${esc(NOTMED)}</p>
    ${STORE ? "" : `<label class="linkbtn" style="text-align:center;display:block;cursor:pointer">Have a backup file? Restore it<input type="file" accept="application/json,.json" data-restore class="sr"></label>`}</div>`;
}

// ---------- Today ----------
function cards() { // things that need an answer, most important first
  const out = [], p = P(), g = G(), t = today(), c = ctx();
  if (c.blocked) out.push(`<section class="card alertcard"><b>Waiting on your doctor</b><p class="small" style="margin:6px 0 10px">You answered YES on the health check. Talk to your doctor before testing or hard training. Until then your workouts are light.</p>${B("clearsheet", "My doctor cleared me", { cls: "btn block" })}</section>`);
  if (E.parqExpired(I(), t)) out.push(`<section class="card"><b>Time for a new health check</b><p class="small muted" style="margin:6px 0 10px">Your last one is over a year old.</p>${B("parq", "Do the health check", { cls: "btn gold block" })}</section>`);
  if (g.pending === "foundation") out.push(`<section class="card hl"><div class="eyebrow">Foundation check</div><b>${c.blocked ? "Keep it light for now" : "Ready to move up?"}</b><p class="small muted" style="margin:6px 0 10px">${c.blocked ? "Your doctor hasn't cleared you yet, so you stay in Foundation." : "Foundation ends at 10 push-ups, a 60-second plank and a clean squat check."}</p>${c.blocked ? B("skiprecheck", "Keep going", { cls: "btn gold block" }) : `<div class="grid2">${B("skiprecheck", "Not yet", {})}${B("recheck", "Test me", { cls: "btn gold" })}</div>`}</section>`);
  else if (g.pending) out.push(`<section class="card hl"><div class="eyebrow">${g.pending === "final" ? "You finished your program" : "Block done"}</div><b>${g.pending === "final" ? "See how far you came" : "Time to recheck"}</b><p class="small muted" style="margin:6px 0 10px">Redo your tests, measurements and photos${g.pending === "final" ? " to see your results." : ". Then you get new workouts."}</p><div class="grid2">${B("skiprecheck", "Skip", {})}${B("recheck", "Recheck", { cls: "btn gold" })}</div></section>`);
  else if (!latestTest() && !c.blocked) out.push(`<section class="card hl"><div class="eyebrow">Starting test</div><b>Take your test when you're ready</b><p class="small muted" style="margin:6px 0 10px">Push-ups, plank, pull-ups, squat check. Until then every move starts at level 1.</p>${B("recheck", "Take the test", { cls: "btn gold block" })}</section>`);
  if (g.done) out.push(`<section class="card hl"><div class="eyebrow">Program complete</div><b>Start your next 12 weeks</b><p class="small muted" style="margin:6px 0 10px">Your lifts and records carry over.</p>${B("results", "See results", { cls: "btn gold block" })}</section>`);
  const act = D.sessions.find((s) => s.status === "active");
  if (act) out.push(`<section class="card hl"><div class="eyebrow">Not finished</div><b>${esc(act.name)}</b><p class="small muted" style="margin:6px 0 10px">${plural(D.sets.filter((s) => s.sessionId === act.id).length, "set")} logged ${act.date === t ? "today" : fmtDate(act.date)}.</p><div class="grid2">${B(`endactive:${act.id}`, "End it", {})}${B(`resume:${act.id}`, "Keep going", { cls: "btn gold" })}</div></section>`);
  const last = [...(g.events || [])].reverse().find((e) => ["break_repeat", "break_restart", "auto_deload"].includes(e.type));
  if (last && E.daysBetween(last.date, t) <= 3) out.push(`<section class="card"><b>${last.type === "auto_deload" ? "Easy week" : "Welcome back"}</b><p class="small muted" style="margin-top:6px">${last.type === "auto_deload" ? `${(last.why || []).map((w) => E.DELOAD_TEXT[w]).join(" and ")}. So this week is lighter: half the sets, 10% less weight.` : last.type === "break_repeat" ? `It's been ${last.gap} days, so you're repeating your last week with 10% less weight.` : `It's been ${last.gap} days, so you're back at week 1 of this block, a little lighter.`}</p></section>`);
  return out.join("");
}
function checkBreak() {
  const g = G(); if (!g || g.done) return;
  const last = E.sessionDates(liveSessions().filter((s) => s.kind === "program" && s.programNo === g.no)).pop() || null, n = E.applyBreak(g, last, today());
  if (n !== g) putProgram(n);
}
const TIPS = {
  general_health: ["Go to bed at the same time tonight.", "Take 5 slow breaths before your next meal.", "Stand up and stretch once an hour.", "Walk 10 minutes after dinner.", "Put your phone away 30 minutes before bed.", "Roll your shoulders back. Chin level. Breathe."],
  weight_loss: ["Drink a glass of water before each meal.", "Aim for 7 to 9 hours of sleep. Short sleep makes you hungrier.", "Protein first on your plate.", "Stressed? Walk 10 minutes before you snack.", "Add 1,000 steps today.", "Plan tomorrow's lunch tonight."],
  muscle_gain: ["Muscle grows when you rest. Sleep 7 to 9 hours.", "Eat protein at every meal.", "Miss a rep? Same weight next time. It counts.", "Eat something with carbs 1 to 2 hours before you lift.", "Rest the full time between big lifts.", "A body check every 4 weeks tells the real story."],
  performance: ["Drink water before you're thirsty.", "Carbs fuel speed. Eat them on hard days.", "Plyos first, while you're fresh.", "Land soft. Knees over toes.", "Sleep is your best recovery tool.", "Easy days should feel easy."],
};
function renderToday() {
  const g = G(), p = P(), t = today(), c = ctx(), mon = E.mondayOf(t), wk = g.done || g.pending ? { list: [], missed: 0 } : week();
  const doneSet = new Set(liveSessions().filter((s) => ["done", "partly"].includes(s.status) && s.kind !== "cardio").map((s) => s.date)), plan = new Map(wk.list.map((x) => [x.date, x]));
  const thisWeek = liveSessions().filter((s) => s.kind === "program" && ["done", "partly"].includes(s.status) && s.date >= mon && s.date <= t).length, streak = E.weekStreak(liveSessions(), t), pct = Math.min(100, Math.round((thisWeek / g.days) * 100));
  const strip = `<div class="wstrip" role="list" aria-label="This week">${DAYS.map((d, i) => { const iso = E.addDays(mon, i), cls = doneSet.has(iso) ? "done" : iso === t ? "now" : plan.has(iso) ? "plan" : "rest"; return `<div class="wd ${cls}" role="listitem" aria-label="${d} ${+iso.slice(8)}${cls === "done" ? ", workout done" : cls === "plan" ? ", workout planned" : cls === "now" ? ", today" : ", rest"}"><span>${d[0]}</span><b>${+iso.slice(8)}</b><i>${cls === "done" ? CHECK : ""}</i></div>`; }).join("")}</div>`;
  let hero = "";
  if (!g.done && !g.pending) {
    const dy = day(), nx = wk.list[0], todayDone = doneSet.has(t), isToday = nx?.date === t;
    hero = `<section class="hero"><div class="mark" style="background-image:url(${LOGO})" aria-hidden="true"></div><div class="hero-in">
      <div class="eyebrow gold">${isToday ? "Today" : todayDone ? "Done for today. Next" : "Next"} · ${nx ? fmtDate(nx.date) : ""}</div>
      <h2 class="hero-title">${esc(dy.name)}</h2>
      <div class="hero-meta"><span>${dy.cardio ? (dy.cardio.type === "steady" ? dy.cardio.minutes : Math.round(dy.cardio.rounds * 2)) : p.minutes} min</span>${dy.items.length ? `<span>${plural(dy.items.length, "move")}</span>` : ""}<span>${g.phase === "foundation" ? "Foundation" : `Block ${g.block.n}`}, week ${g.pos.week}${dy.deload ? ", easy week" : ""}</span></div>
      <div class="hero-eq">${(dy.items.length ? equipOf(dy).length ? equipOf(dy) : ["No equipment"] : [dy.cardio?.type === "interval" ? "Intervals" : "Steady"]).slice(0, 5).map((x) => `<span>${esc(x)}</span>`).join("")}</div>
      ${!isToday ? `<p class="small" style="color:#cfcfcf;margin-bottom:10px">${todayDone ? "Rest up. You can start early if you feel good." : "Today is a rest day. You can start early if you feel good."}</p>` : wk.missed ? `<p class="small" style="color:#cfcfcf;margin-bottom:10px">You missed a day. No doubling up, your week just shifts.</p>` : ""}
      ${B("tab:preview", isToday ? "Start workout" : "Start early", { cls: `btn ${isToday ? "gold" : "ghost"} block big` })}
    </div></section>`;
  }
  const tg = targets(), eat = totals(foodsOn(t)), ck = daily().find((x) => x.date === t), cw = E.cardioWeek({ goal: p.goal, phase: g.phase, weekNo: g.pos.programWeek, frequency: I().frequency, stress: p.prefStress, blocked: c.blocked });
  const cardioMin = liveSessions().filter((s) => s.date >= mon && s.date <= t).reduce((a, s) => a + (s.cardioMin || 0), 0), sg = p.goal === "weight_loss" ? E.stepGoal(daily(), t) : null, tips = TIPS[p.goal] || TIPS.general_health;
  $("#app").innerHTML = `<h1 class="sr">Today</h1>${strip}${cards()}${hero}
    <div class="stack" style="margin-top:12px">
      <section class="card"><div class="row between"><div><div class="eyebrow">This week</div><b class="num">${thisWeek} of ${g.days} workouts</b></div><span class="flame" aria-label="${streak} week streak">${FLAME}<span class="num">${streak}</span></span></div>
        <div class="bar" style="margin-top:10px" role="progressbar" aria-label="Workouts this week" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>
        <p class="tiny muted" style="margin-top:6px">${streak ? `${plural(streak, "week")} in a row with a workout.` : "Finish one workout to start your streak."}</p></section>
      <button class="card" type="button" data-do="checkin" style="text-align:left;width:100%"><div class="row between"><span><span class="eyebrow">Daily check-in</span><br><b>${ck ? "Done for today" : "How are you today?"}</b></span><span class="pill ${ck ? "ok" : ""}">${ck ? "Edit" : "10 seconds"}</span></div>${ck ? `<p class="tiny muted num" style="margin-top:6px">${[ck.sleep ? `${ck.sleep} h sleep` : "", ck.energy ? `energy ${ck.energy}/5` : "", ck.soreness ? `soreness ${ck.soreness}/5` : "", ck.steps ? `${(+ck.steps).toLocaleString()} steps` : ""].filter(Boolean).join(" · ")}</p>` : ""}</button>
      ${weeklyDue() ? `<section class="card hl"><div class="eyebrow">Weekly check-in</div><b>See your week</b><p class="small muted" style="margin:6px 0 10px">Workouts, records, weight and food.</p>${B("weekly", "Start check-in", { cls: "btn gold block" })}</section>` : ""}
      <button class="card" type="button" data-do="tab:food" style="text-align:left;width:100%"><div class="row between"><span class="eyebrow">Food today</span><span class="tiny muted">Tap to log</span></div><div class="bignum num" style="font-size:30px">${Math.abs(tg.kcal - eat.k).toLocaleString()}<small>kcal ${eat.k > tg.kcal ? "over" : "left"}</small></div>${macroBar("Protein", eat.p, tg.protein, "var(--c-p)")}${macroBar("Fat", eat.f, tg.fat, "var(--c-f)")}${macroBar("Carbs", eat.c, tg.carbs, "var(--c-c)")}</button>
      <section class="card"><div class="row between"><b>Cardio this week</b><span class="num small muted">${Math.round(cardioMin)} of ${cw.minutes} min</span></div><div class="bar" style="margin-top:8px"><i style="width:${Math.min(100, (cardioMin / cw.minutes) * 100)}%"></i></div><p class="tiny muted" style="margin-top:6px">Zone ${cw.zone[0] === cw.zone[1] ? cw.zone[0] : cw.zone.join("–")}: ${E.TALK[cw.zone[0]].toLowerCase()}. ${cw.intervals ? `${plural(cw.intervals, "interval day")}: ${cw.rounds} rounds of 30 s hard, 90 s easy. ` : ""}${esc(cw.note)}.</p>${sg ? `<p class="small" style="margin-top:6px"><b>Step goal: ${sg.toLocaleString()} a day</b></p>` : p.goal === "weight_loss" ? `<p class="tiny muted" style="margin-top:6px">Log your steps in 3 check-ins and you get a step goal.</p>` : ""}${B("cardio", "Log cardio", { cls: "btn block", style: "margin-top:10px" })}</section>
      ${wk.list.length > 1 ? `<section class="card"><div class="eyebrow">Coming up</div><div class="list" style="margin-top:4px">${wk.list.slice(1).map((x) => `<div class="item"><span class="grow"><span class="name">${esc(E.nameOf(x.key))}</span><br><span class="sub">${fmtDate(x.date)}</span></span></div>`).join("")}</div></section>` : ""}
      <section class="card"><div class="eyebrow">Tip</div><p class="small" style="margin-top:4px">${tips[E.hash(t) % tips.length]}</p></section>
    </div>`;
}

// ---------- Workout preview ----------
let CUSTOM = null; // a person's own list being run as a workout
function previewDay() { return CUSTOM || day(); }
function lastLine(it, dy) { const n = nextFor(it, dy), h = E.exHistory(it.id, D.sets), old = h.length && !n.last; if (it.circuit) return ""; if (n.weight) return ` · <b>${n.weight} lb</b>`; if (n.type) return old ? ` · find your weight (old app: ${Math.max(...h[h.length - 1].sets.map((s) => s.w))} lb)` : " · find your weight"; return n.last ? ` · last ${Math.max(...n.last.sets.map((s) => s.reps))}${it.unit === "sec" ? " s" : ""}` : ""; }
function renderPreview() {
  const g = G(); if (!CUSTOM && (g.done || g.pending)) return go("today");
  const dy = previewDay(), c = ctx(), wu = E.warmupFor(dy, c), cd = E.cooldownFor(dy, c), circuit = dy.items[0]?.circuit, when = CUSTOM ? null : week().list[0];
  const mv = (e, sub, swap) => `<div class="mv"><button class="thumb" type="button" data-do="ex:${e.id}" aria-label="Watch ${esc(e.name)}"${thumbBg(e) || ' style="border:0"'}>${esc(initials(e.name))}</button><button class="grow" type="button" data-do="ex:${e.id}"><span class="name">${esc(e.name)}</span><span class="sub">${sub}</span></button>${swap && !CUSTOM && P().prefPlan !== "structure" ? B(`swap:${e.id}`, "Swap", { cls: "chip" }) : ""}</div>`;
  const easyWarn = when && when.date !== today() && !CUSTOM;
  $("#app").innerHTML = `<section class="pv-hero"><div class="row between">${B("backtoday", "‹ Back", { cls: "backbtn" })}${dy.items[0] ? B(`save:${dy.items[0].id}`, "Save a move", { cls: "backbtn" }) : ""}</div>
      <div class="eyebrow gold" style="margin-top:18px">${CUSTOM ? "Your list" : `${g.phase === "foundation" ? "Foundation" : `Block ${g.block.n}`}, week ${g.pos.week}${dy.deload ? " · Easy week" : ""}`}</div>
      <h1 class="hero-title">${esc(dy.name)}</h1>
      <div class="hero-meta">${dy.items.length ? `<span>${plural(dy.items.length, "move")}</span>` : ""}${circuit ? `<span>${dy.items[0].sets} rounds</span>` : dy.items.length ? `<span>Rest ${Math.min(...dy.items.map((i) => i.rest))}–${Math.max(...dy.items.map((i) => i.rest))} s</span>` : ""}${dy.cardio ? `<span>${dy.cardio.type === "steady" ? `${dy.cardio.minutes} min steady` : `${dy.cardio.rounds} rounds`}</span>` : ""}</div>
      ${dy.items.length && !circuit ? `<p class="small" style="color:#cfcfcf;margin-top:10px">Stop each set with ${rirText(dy.items.find((i) => i.main)?.rir || dy.items[0].rir)} reps left in the tank. Tempo ${dy.items.find((i) => i.tempo)?.tempo || "smooth"}.</p>` : ""}
      ${circuit ? `<p class="small" style="color:#cfcfcf;margin-top:10px">40 s work, 15 s rest, move to move.</p>` : ""}
      ${c.goal === "weight_loss" && !circuit && dy.items.length > 1 && g.phase !== "foundation" ? `<p class="small" style="color:#cfcfcf">Supersets: moves go back to back in pairs.</p>` : ""}
      ${dy.loadPct < 1 ? `<p class="small" style="color:#cfcfcf">10% lighter this week to ease back in.</p>` : ""}
      ${easyWarn ? `<p class="small" style="color:#cfcfcf">Planned for ${fmtDate(when.date)}.</p>` : ""}</section>
    <div class="block-h"><b>Warm-up</b><span class="tiny muted">${plural(wu.length + 1, "move")}</span></div>
    <div class="card" style="padding:4px 14px"><div class="mv"><span class="thumb" aria-hidden="true">5:00</span><span class="grow"><span class="name">Easy cardio</span><span class="sub">Bike, walk or row. Get warm.</span></span></div>${wu.map((e) => mv(e, "40 s", false)).join("")}</div>
    ${dy.items.length ? `<div class="block-h"><b>${circuit ? "Circuit" : "Main"}</b><span class="tiny muted">${circuit ? `${dy.items[0].sets} rounds` : plural(dy.items.reduce((a, x) => a + x.sets, 0), "set")}</span></div>
    <div class="card" style="padding:4px 14px">${dy.items.map((it) => mv(BY[it.id], `${circuit ? "40 s each round" : `${it.sets} × ${rangeText(it)}${BY[it.id].unilateral ? " each side" : ""}`}${lastLine(it, dy)}${it.mod ? `<br><b>This block:</b> ${esc(it.mod)}` : ""}`, true)).join("")}</div>` : ""}
    ${dy.cardio ? `<div class="block-h"><b>Cardio</b></div><div class="card"><b>${dy.cardio.type === "steady" ? `${dy.cardio.minutes} minutes, steady` : `${dy.cardio.rounds} rounds: 30 s hard, 90 s easy`}</b><p class="small muted" style="margin-top:4px">${dy.cardio.type === "steady" ? `Zone ${dy.cardio.zone.join("–")}. ${E.TALK[dy.cardio.zone[1]]}.` : "Zone 4 to 5 on the hard parts. Any machine, hill or sprint you like."}</p></div>` : ""}
    <div class="block-h"><b>Cool-down</b><span class="tiny muted">${plural(cd.length, "move")} · 30 s each</span></div>
    <div class="card" style="padding:4px 14px">${cd.map((e) => mv(e, "30 s", false)).join("")}</div>
    <p class="tiny muted" style="margin-top:12px">Sharp pain is never part of the plan. Stop, and tap "Something hurts."</p>
    <div class="sticky-go"><div>${B("play", "Start workout", { cls: "btn gold block big" })}</div></div>`;
}
function swapSheet(id) {
  const dy = previewDay(), c = { ...ctx(), phase: G().phase, blockNo: G().block.n }, e = BY[id], alts = E.swapOptions(id, c, dy.items.map((x) => x.id));
  const row = (x, coach) => `<button class="item" type="button" data-do="swapto:${id}|${x.id}"><span class="thumb"${thumbBg(x)}>${esc(initials(x.name))}</span><span class="grow"><span class="name">${esc(x.name)}</span><br><span class="sub">Level ${x.level} · ${esc(x.equipment.map(nice).join(", "))}</span></span>${coach ? '<span class="pill">Best match</span>' : ""}</button>`;
  sheet(`<div class="eyebrow">Swap move</div><h2 class="title sm">${esc(e.name)}</h2><p class="small muted" style="margin:4px 0 8px">Same muscles, same spot in your workout. Stays for this block.</p>${alts.length ? `<div class="list">${alts.slice(0, 8).map((x, i) => row(x, i === 0)).join("")}</div>` : `<p class="small muted">Nothing else fits your equipment and level here.</p>`}`);
}

// ---------- Full-screen workout player ----------
let PL = null, AC = null, WL = null;
function beep(f = 880, d = 0.12) { try { AC ||= new (window.AudioContext || window.webkitAudioContext)(); const o = AC.createOscillator(), g = AC.createGain(); o.frequency.value = f; g.gain.value = 0.08; o.connect(g); g.connect(AC.destination); o.start(); o.stop(AC.currentTime + d); } catch {} }
async function keepAwake(on) { try { if (on) WL = await navigator.wakeLock?.request("screen"); else { await WL?.release(); WL = null; } } catch {} }
function startPlayer(resumeId = null) {
  const g = G(), old = resumeId ? D.sessions.find((s) => s.id === resumeId) : null, dy = old ? old.day : structuredClone(previewDay()), c = ctx();
  if (!dy) return;
  const nx = Object.fromEntries(dy.items.map((it) => [it.id, nextFor(it, dy, resumeId)])), weights = Object.fromEntries(Object.entries(nx).map(([id, n]) => [id, n.weight || 0]));
  const steps = E.sessionSteps(dy, c, { warmup: E.warmupFor(dy, c), cooldown: E.cooldownFor(dy, c), weights });
  const s = old || { id: uid("s"), kind: CUSTOM ? "playlist" : "program", date: today(), at: Date.now(), programNo: g.no, block: g.block.n, week: g.pos.week, programWeek: g.pos.programWeek, key: dy.key, name: dy.name, status: "active", day: dy, minutes: 0, cardioMin: 0 };
  if (!old) put("sessions", s);
  PL = { s, dy, nx, steps, k: 0, phase: "work", t0: Date.now() - (old?.elapsed || 0) * 1000, left: 0, paused: false, vid: null, tip: null, stars: 0, effort: 0, notes: [], cardioSec: (old?.cardioMin || 0) * 60, swaps: {} };
  if (old) { const k = steps.findIndex((st) => (st.kind === "set" || st.kind === "circuit") && !D.sets.some((x) => x.id === setId(st))); PL.k = k < 0 ? steps.findIndex((st) => st.block === "Cool-down") : k; if (PL.k < 0) PL.k = 0; }
  beep(660, 0.05); loadStep();
  $("#player").innerHTML = `<div class="pv" role="dialog" aria-modal="true" aria-label="Workout player"><div class="pv-wrap"><div class="pv-top"><div class="pv-seg" id="pv-seg" aria-hidden="true"></div><div class="pv-bar"><button class="pv-x" type="button" data-do="pv:exit" aria-label="End workout">×</button><span class="num" id="pv-clock">0:00</span><span class="num" id="pv-count"></span></div></div><div class="pv-video" id="pv-video"></div><div id="pv-credit" class="pv-credit"></div><div class="pv-body" id="pv-body"></div></div></div>`;
  document.body.style.overflow = "hidden"; $("#shell").inert = true;
  PL.timer = setInterval(tick, 250); PL.last = Date.now(); keepAwake(true); drawPlayer(); $(".pv-x").focus();
}
const setId = (st) => `${PL.s.id}-${st.id}-${st.n}`;
const logged = (st) => D.sets.find((x) => x.id === setId(st));
const triesOf = (id) => D.sets.filter((x) => x.sessionId === PL.s.id && x.exId === id).sort((a, b) => a.n - b.n);
function loadStep() {
  const st = PL.steps[PL.k]; if (!st) return;
  if (st.kind !== "set") { PL.left = st.secs || 0; return; }
  const n = PL.nx[st.id], done = logged(st), prev = triesOf(st.id).filter((x) => x.n < st.n).pop(), e = BY[st.id];
  if (done) { PL.w = done.w || ""; PL.r = String(done.reps); PL.eff = done.effort; PL.hint = ""; return; }
  PL.eff = ""; PL.r = String(prev ? prev.reps : n.reps);
  if (n.type && n.mode === "find") { const f = E.findNext(e, triesOf(st.id), st.it.range, n.type); PL.w = f.w || ""; PL.hint = f.text; if (!prev) PL.r = String(st.it.range[0]); }
  else { PL.w = prev ? prev.w || "" : n.weight || ""; PL.hint = st.n === 0 ? n.text : ""; }
}
function tick() {
  if (!PL) return;
  const now = Date.now(), dt = (now - PL.last) / 1000; PL.last = now;
  const c = $("#pv-clock"); if (c && PL.phase !== "done") c.textContent = mmss((now - PL.t0) / 1000);
  const s = PL.steps[PL.k], timed = PL.phase === "rest" || (PL.phase === "work" && (s?.kind === "timed" || s?.kind === "circuit"));
  if (!timed || PL.paused) return;
  const before = Math.ceil(PL.left); if (PL.phase === "work" && s.cardio) PL.cardioSec += Math.min(dt, Math.max(0, PL.left)); PL.left -= dt; const after = Math.ceil(PL.left);
  if (after !== before && after <= 3 && after > 0) { beep(880, 0.08); navigator.vibrate?.(30); }
  if (PL.left <= 0) { beep(1320, 0.2); if (PL.phase === "rest") { PL.phase = "work"; loadStep(); } else { if (s.kind === "circuit") logCircuit(s); next(s.kind === "circuit"); } return drawPlayer(); }
  if (after !== before) drawClock();
}
const stepSecs = () => (PL.phase === "rest" ? PL.restTotal : PL.steps[PL.k].secs);
function drawClock() { const el = $("#pv-ring"), tx = $("#pv-left"); if (!el) return; const C = 2 * Math.PI * 84; el.setAttribute("stroke-dasharray", `${(C * Math.max(0, PL.left) / stepSecs()).toFixed(1)} ${C.toFixed(1)}`); tx.textContent = mmss(Math.ceil(Math.max(0, PL.left))); }
const setDoc = (st, o) => ({ id: setId(st), sessionId: PL.s.id, exId: st.id, date: PL.s.date, at: Date.now(), n: st.n, of: st.it.sets, range: st.it.range, unit: st.it.unit, targetRir: st.it.rir, deload: !!PL.dy.deload, block: PL.s.block, programNo: PL.s.programNo, key: PL.s.key, ...o });
function logCircuit(st) { put("sets", setDoc(st, { w: 0, reps: 40, unit: "sec", circuit: true, effort: null })); }
function saveProgress() { put("sessions", { ...PL.s, elapsed: Math.round((Date.now() - PL.t0) / 1000), cardioMin: Math.round(PL.cardioSec / 60) }); PL.s = D.sessions.find((x) => x.id === PL.s.id); }
function next(afterLog) {
  const was = PL.steps[PL.k]; PL.k++; PL.tip = null;
  if (PL.k >= PL.steps.length) return finishSteps();
  const nx = PL.steps[PL.k];
  if (afterLog) {
    if (was.kind === "set" && !PL.steps.slice(PL.k).some((s) => s.kind === "set" && s.id === was.id)) PL.tip = tipFor(was);
    const rest = was.kind === "circuit" ? (nx.kind === "circuit" ? 15 : 20) : nx.kind === "timed" ? 20 : was.rest;
    PL.phase = "rest"; PL.restTotal = PL.left = rest; const keep = PL.left; loadStep(); PL.left = keep;
  } else { PL.phase = "work"; loadStep(); }
}
function tipFor(st) {
  const e = BY[st.id], n = nextFor(st.it, { deload: false, loadPct: 1 }), j = { add: ["", `All sets at the top. Next time: ${n.weight} lb.`], drop: ["drop", `Two workouts under ${st.it.range[0]}. Next time: ${n.weight} lb.`], harder: ["", n.text], easier: ["drop", n.text] }[n.mode];
  if (PL.dy.deload) return { cls: "hold", t: "Easy week. Right on plan." };
  if (PL.nx[st.id].mode === "find") return { cls: "", t: `Starting weight for ${e.name}: ${E.workingWeight(e, E.exHistory(st.id, D.sets).pop())} lb.` };
  if (j) return { cls: j[0], t: j[1] };
  return { cls: "hold", t: n.weight ? `Next time: ${n.weight} lb. ${n.text}` : `Next time: ${n.text}` };
}
function setVideo(e) {
  const key = e ? e.id : "none"; if (PL.vid === key) return; PL.vid = key;
  const box = $("#pv-video"), cr = $("#pv-credit");
  if (!e) { box.innerHTML = `<div class="pv-novid"><div class="big">${CHECK.replace("<svg", '<svg width="64" height="64"')}</div></div>`; cr.innerHTML = ""; return; }
  if (CAN_EMBED && vid(e) && navigator.onLine !== false) box.innerHTML = embed(e, true);
  else box.innerHTML = `<div class="pv-novid"><div><div class="big">${esc(initials(e.name))}</div>${e.video && navigator.onLine !== false ? `<a href="${ytLink(e)}" target="_blank" rel="noopener">Watch on YouTube</a>` : `<p class="small" style="color:#cfcfcf">${esc(e.cues[0] || "")}</p>`}</div></div>`;
  cr.innerHTML = credit(e);
}
const dark = "background:#1d1d1d;color:#fff;border-color:#333";
function drawPlayer() {
  if (!PL) return;
  const { steps, k } = PL, s = steps[Math.min(k, steps.length - 1)], e = BY[s.id];
  $("#pv-seg").innerHTML = steps.map((_, i) => `<i class="${i < k || PL.phase === "done" ? "d" : i === k ? "c" : ""}"></i>`).join("");
  $("#pv-count").textContent = PL.phase === "done" ? "Done" : `${Math.min(k + 1, steps.length)} / ${steps.length}`;
  const body = $("#pv-body"), hurts = e ? B("hurt", "Something hurts", { cls: "btn block", style: `${dark};color:#ff9a84` }) : "";
  const ctrl = (mid) => `<div class="pv-ctrl"><button type="button" data-do="pv:prev" ${k === 0 ? "disabled" : ""}>‹ Back</button>${mid}<button type="button" data-do="pv:skip">Skip ›</button></div>`;
  const ring = (label) => { const C = 2 * Math.PI * 84; return `<div class="clock"><svg viewBox="0 0 190 190" aria-hidden="true"><circle cx="95" cy="95" r="84" fill="none" stroke="#262626" stroke-width="10"/><circle id="pv-ring" cx="95" cy="95" r="84" fill="none" stroke="var(--accent)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${(C * Math.max(0, PL.left) / Math.max(1, stepSecs())).toFixed(1)} ${C.toFixed(1)}"/></svg><div class="t"><div><small>${label}</small><span id="pv-left" class="num">${mmss(Math.ceil(Math.max(0, PL.left)))}</span></div></div></div>`; };
  const pause = `<button class="round" type="button" data-do="pv:pause" aria-label="${PL.paused ? "Play" : "Pause"}">${PL.paused ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>' : '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>'}</button>`;
  if (PL.phase === "exit") {
    const n = D.sets.filter((x) => x.sessionId === PL.s.id).length;
    body.innerHTML = `<div class="pv-done"><h2 class="pv-name">End workout?</h2><p class="small" style="color:#cfcfcf">${n ? `${plural(n, "set")} logged. They're saved.` : "Nothing logged yet."}</p>${B("pv:resume", "Keep going", { cls: "btn gold block big" })}${B("pv:quit", "End workout", { cls: "btn block", style: dark })}</div>`; return;
  }
  if (PL.phase === "done") return drawDone(body);
  $("#pv-video").style.display = ""; setVideo(e);
  if (PL.phase === "rest") {
    const nx = steps[k], ne = BY[nx.id];
    body.innerHTML = `${PL.tip ? `<div class="coachtip ${PL.tip.cls}" role="status">${esc(PL.tip.t)}</div>` : ""}${ring("Rest")}<div class="row" style="justify-content:center">${B("pv:more", "+15 s", { cls: "chip", style: dark })}${B("pv:skiprest", "Skip rest", { cls: "chip", style: "background:#fff;color:#000;border-color:#fff" })}</div>
      <div class="upnext"><span class="thumb"${ne ? thumbBg(ne) || ' style="border:0"' : ""}>${esc(initials(ne ? ne.name : nx.name))}</span><span><span class="pv-eyebrow">Up next</span><br><b>${esc(ne ? ne.name : nx.name)}</b><br><span class="small" style="color:#cfcfcf">${nx.kind === "set" ? `Set ${nx.n + 1} of ${nx.it.sets} · ${rangeText(nx.it)}${PL.w ? ` · ${PL.w} lb` : ""}` : nx.kind === "circuit" ? `Round ${nx.round + 1} of ${nx.rounds} · ${nx.secs} s` : `${nx.block} · ${nx.secs >= 90 ? `${Math.round(nx.secs / 60)} min` : `${nx.secs} s`}`}</span></span></div>`;
    return;
  }
  if (s.kind === "ramp") { body.innerHTML = `<div><div class="pv-eyebrow">Warm-up set</div><h2 class="pv-name" style="margin-top:6px">${esc(e.name)}</h2></div><div class="bignum num" style="color:#fff">${s.w} lb<small>× ${s.reps} easy reps</small></div>${B("pv:skip", "Done", { cls: "btn gold block big" })}${ctrl("<span></span>")}`; return; }
  if (s.kind === "timed" || s.kind === "circuit") { body.innerHTML = `<div><div class="pv-eyebrow">${s.kind === "circuit" ? `Round ${s.round + 1} of ${s.rounds} · Move ${s.i + 1}` : s.block}</div><h2 class="pv-name" style="margin-top:6px">${esc(e ? e.name : s.name)}</h2>${s.sub ? `<p class="small" style="color:#cfcfcf;margin-top:4px">${esc(s.sub)}</p>` : ""}</div>${ring("Time left")}${ctrl(pause)}${e ? B(`ex:${e.id}`, "Form tips", { cls: "btn block", style: dark }) : ""}${s.kind === "circuit" ? hurts : ""}`; return; }
  const n = PL.nx[s.id], secs = s.it.unit === "sec", last = n.last ? n.last.sets.map((x) => `${x.w ? `${x.w} × ` : ""}${x.reps}${secs ? " s" : ""}`).join(", ") : "";
  body.innerHTML = `<div><div class="pv-eyebrow">${s.superset ? "Superset · " : ""}Move ${s.i + 1} of ${PL.dy.items.length}</div><h2 class="pv-name" style="margin-top:6px">${esc(e.name)}</h2></div>
    <div class="pv-setline"><b>Set ${s.n + 1} of ${s.it.sets}</b> · ${rangeText(s.it)}${e.unilateral ? " each side" : ""} · leave ${rirText(s.it.rir)} in the tank</div>
    <div class="pv-last num">${last ? `Last time (${fmtDate(n.last.date, { month: "short", day: "numeric" })}): ${esc(last)}` : n.type ? "First time. Find your weight." : "First time. Find your number."}</div>
    ${PL.hint ? `<div class="coachtip ${n.mode === "add" || n.mode === "harder" ? "" : n.mode === "drop" ? "drop" : "hold"}">${esc(PL.hint)}</div>` : ""}${s.it.mod ? `<div class="pv-last">This block: ${esc(s.it.mod)}</div>` : ""}
    <div class="pv-steppers" ${n.type ? "" : 'style="grid-template-columns:1fr"'}>
      ${n.type ? `<div class="stepper"><span>Weight (lb)</span><div><button type="button" data-do="pv:w-" aria-label="Less weight">−</button><input id="pv-w" class="num" inputmode="decimal" value="${esc(PL.w)}" placeholder="0" aria-label="Weight in pounds"><button type="button" data-do="pv:w+" aria-label="More weight">+</button></div></div>` : ""}
      <div class="stepper"><span>${secs ? "Seconds" : "Reps"}</span><div><button type="button" data-do="pv:r-" aria-label="Less">−</button><input id="pv-r" class="num" inputmode="numeric" value="${esc(PL.r)}" aria-label="${secs ? "Seconds" : "Reps"}"><button type="button" data-do="pv:r+" aria-label="More">+</button></div></div>
    </div>
    <div><div class="pv-eyebrow" style="margin-bottom:6px;color:#a6a6a6" id="feel-l">How did it feel?</div><div class="feel" role="group" aria-labelledby="feel-l">${[["easy", "Easy", "4+ left"], ["good", "Good", "2–3 left"], ["hard", "Hard", "1 left"], ["all", "All out", "0 left"]].map(([kk, l, sub]) => `<button type="button" class="${PL.eff === kk ? "on" : ""}" aria-pressed="${PL.eff === kk}" data-do="pv:eff ${kk}">${l}<br><small>${sub}</small></button>`).join("")}</div></div>
    ${B("pv:log", logged(s) ? "Save set" : "Log set", { cls: "btn gold block big" })}${hurts}${ctrl(B(`ex:${e.id}`, "Form tips", { cls: "" }))}`;
}
function finishSteps() { PL.phase = "done"; PL.end = Date.now(); beep(990, 0.25); keepAwake(false); }
function drawDone(body) {
  $("#pv-video").innerHTML = ""; $("#pv-credit").innerHTML = ""; PL.vid = null; $("#pv-video").style.display = "none";
  const rows = D.sets.filter((x) => x.sessionId === PL.s.id), vol = rows.filter((r) => !r.circuit && r.unit !== "sec").reduce((a, r) => a + r.w * r.reps, 0), prs = E.records(D.sets, BY).filter((r) => r.sessionId === PL.s.id), list = [...liveSessions(), { ...PL.s, status: "done" }], streak = E.weekStreak(list, today());
  body.innerHTML = `<div class="pv-done"><div class="okcheck">${CHECK}</div><div class="pv-eyebrow">Workout complete</div><h2 class="pv-name">${esc(PL.s.name)}</h2>
    <div class="pv-stats"><div><b class="num">${mmss((PL.end - PL.t0) / 1000)}</b><span>Time</span></div><div><b class="num">${rows.length}</b><span>Sets</span></div><div><b class="num">${PL.cardioSec >= 60 ? Math.round(PL.cardioSec / 60) : vol.toLocaleString()}</b><span>${PL.cardioSec >= 60 ? "Cardio min" : "lb lifted"}</span></div></div>
    ${prs.length ? `<div class="pill" style="background:#2e2005;color:var(--accent)">${plural(prs.length, "new record")}: ${esc(prs.slice(0, 3).map((r) => BY[r.exId].name).join(", "))}</div>` : ""}
    <div style="width:100%;background:#151515;border:1px solid #2b2b2b;border-radius:16px;padding:14px"><div class="pv-eyebrow" style="margin-bottom:10px">Weekly streak</div><div class="streakdots" aria-hidden="true">${Array.from({ length: Math.min(8, streak) }, () => `<i class="on">${CHECK}</i>`).join("")}</div><p class="small" style="margin-top:8px;color:#cfcfcf">${plural(streak, "week")} in a row.</p></div>
    <div style="width:100%"><div class="pv-eyebrow" style="margin-bottom:6px" id="eff-l">How hard was it? (1–10)</div><div class="ten" role="group" aria-labelledby="eff-l">${Array.from({ length: 10 }, (_, i) => i + 1).map((n) => `<button type="button" class="${PL.effort === n ? "on" : ""}" aria-pressed="${PL.effort === n}" data-do="pv:effort ${n}">${n}</button>`).join("")}</div></div>
    <div><div class="pv-eyebrow" style="margin-bottom:6px">Did you like it?</div><div class="stars" role="group" aria-label="Rate this workout">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="${PL.stars >= n ? "on" : ""}" data-do="pv:star ${n}" aria-label="${plural(n, "star")}"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5l2.9 6 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.2 1.3-6.6L2.5 9.3l6.6-.8z"/></svg></button>`).join("")}</div></div>
    ${rows.length || PL.cardioSec > 0 ? B("pv:finish", "Save workout", { cls: "btn gold block big" }) : `<p class="small" style="color:#cfcfcf">You skipped every set, so there's nothing to save.</p>${B("pv:quit", "Close", { cls: "btn gold block big" })}`}</div>`;
}
function readPV() { const w = $("#pv-w"), r = $("#pv-r"); if (w) PL.w = w.value; if (r) PL.r = r.value; }
function pv(a) {
  if (!PL) return;
  const [k, v] = a.split(" "), st = PL.steps[PL.k];
  if (PL.phase === "work" && st?.kind === "set") readPV();
  if (k === "w-" || k === "w+") { const s = E.stepFor(BY[st.id], num(PL.w) || 10, PL.nx[st.id].type); PL.w = String(Math.max(0, num(PL.w) + (k === "w+" ? s : -s))); $("#pv-w").value = PL.w; return; }
  if (k === "r-" || k === "r+") { const s = st.it.unit === "sec" ? 5 : 1; PL.r = String(Math.max(0, num(PL.r) + (k === "r+" ? s : -s))); $("#pv-r").value = PL.r; return; }
  if (k === "eff") { PL.eff = v; return drawPlayer(); }
  if (k === "log") {
    const n = PL.nx[st.id], w = num(PL.w), r = Math.round(num(PL.r));
    if (n.type && !(w > 0 && w < 2000)) { toast("Type the weight you used."); return $("#pv-w")?.focus(); }
    if (!(r >= 0 && r < 1000) || PL.r === "") { toast(st.it.unit === "sec" ? "Type your seconds." : "Type your reps."); return; }
    if (!PL.eff) return toast("Tap how it felt.");
    put("sets", setDoc(st, { w: n.type ? w : 0, reps: r, effort: PL.eff, find: n.mode === "find" })); saveProgress(); beep(990, 0.07);
    if (n.mode === "find") { const tries = triesOf(st.id), f = E.findNext(BY[st.id], tries, st.it.range, n.type), more = PL.steps.slice(PL.k + 1).some((x) => x.kind === "set" && x.id === st.id); if (!f.done && !more && tries.length < 3) PL.steps.splice(PL.k + 1, 0, { ...st, n: st.n + 1, it: { ...st.it, sets: st.it.sets + 1 } }); }
    next(true); return drawPlayer();
  }
  if (k === "skip") { if (PL.phase === "rest") { PL.phase = "work"; loadStep(); } else next(false); return drawPlayer(); }
  if (k === "skiprest") { PL.phase = "work"; loadStep(); return drawPlayer(); }
  if (k === "more") { PL.left += 15; PL.restTotal += 15; return drawClock(); }
  if (k === "prev") { PL.k = Math.max(0, PL.k - 1); PL.phase = "work"; PL.tip = null; loadStep(); return drawPlayer(); }
  if (k === "pause") { PL.paused = !PL.paused; return drawPlayer(); }
  if (k === "exit" && PL.phase === "done") return pv(D.sets.some((x) => x.sessionId === PL.s.id) || PL.cardioSec ? "finish" : "quit");
  if (k === "exit") { if (PL.phase !== "exit") PL.before = PL.phase; PL.phase = "exit"; return drawPlayer(); }
  if (k === "resume") { PL.phase = PL.before; return drawPlayer(); }
  if (k === "quit") return endSession(true);
  if (k === "star") { PL.stars = +v; return drawPlayer(); }
  if (k === "effort") { PL.effort = +v; return drawPlayer(); }
  if (k === "finish") return endSession(false);
}
function closePlayer() { if (PL) clearInterval(PL.timer); PL = null; CUSTOM = null; keepAwake(false); $("#player").innerHTML = ""; document.body.style.overflow = ""; $("#shell").inert = false; }
// Saves the workout, then lets the engine set up the next one.
function endSession(early) {
  const s = PL.s, planned = PL.dy.items.reduce((a, x) => a + x.sets, 0), mine = D.sets.filter((x) => x.sessionId === s.id), secs = ((PL.end || Date.now()) - PL.t0) / 1000, extra = { minutes: Math.max(1, Math.round(secs / 60)), cardioMin: Math.round(PL.cardioSec / 60), effort: PL.effort || null, stars: PL.stars || null, elapsed: undefined, day: undefined, items: PL.dy.items.map((i) => ({ id: i.id, sets: i.sets })) };
  const want = PL.dy.cardio ? (PL.dy.cardio.type === "steady" ? PL.dy.cardio.minutes * 60 : PL.dy.cardio.rounds * 120) : 0, part = planned ? mine.length / planned : want ? PL.cardioSec / want : 0;
  closePlayer(); tab = "today"; setHash("today");
  if (!mine.length && !(extra.cardioMin > 0)) { del("sessions", s.id); render(); return toast("Workout closed. Nothing was logged."); }
  finishSession(s, mine, part, extra, early);
}
function finishSession(s, mine, part, extra, early) {
  const counts = part >= 0.5, status = part >= 0.9 ? "done" : "partly";
  put("sessions", { ...s, ...extra, status });
  if (s.kind === "program" && counts) {
    const g = G(), c = ctx(), a = E.afterSession(g, c, D.sets, [...new Set(mine.filter((x) => !x.circuit).map((x) => x.exId))], s.date), n = E.advance(a.program, s.date);
    putProgram(n); a.notes.forEach((x) => putNote({ type: "progress", text: x.text, kind: x.type })); checkDeload();
    render();
    if (a.notes.length) sheet(`<div class="eyebrow">What changed</div><h2 class="title sm">Next time</h2><ul class="cues small" style="margin:10px 0">${a.notes.map((x) => `<li>${esc(x.text)}</li>`).join("")}</ul>${B("close", "Got it", { cls: "btn gold block" })}`);
    return toast(status === "done" ? "Workout saved." : "Saved as partly done.");
  }
  render(); toast(s.kind === "program" ? "Saved what you did. This workout is still next." : "Workout saved.");
}
function checkDeload() {
  const g = G(); if (!g || g.done || g.pending || g.pos.easy || E.isDeloadWeek(g.phase, g.pos.week)) return false;
  const why = E.deloadTriggers({ checkins: daily(), sets: D.sets.filter((s) => !s.imported), today: today(), since: g.pos.lastEasyEnd });
  if (why.length < 2) return false;
  putProgram(E.startEasyWeek(g, today(), why)); putNote({ type: "auto_deload", why }); return true;
}
// ---------- Pain ----------
let HURT = null;
function hurtSheet() {
  HURT ||= { area: "", sharp: null };
  sheet(`<h2 class="title sm">Something hurts</h2><div class="alert" style="margin:8px 0 12px">Sharp pain? Stop this move now. Chest pain, dizzy, or can't breathe? Stop everything and call 911.</div>
    <div class="field"><span>Where?</span><div class="chips">${E.PAIN_AREAS.map((a) => B(`hurtarea:${a}`, AREA(a), { cls: `chip ${HURT.area === a ? "on" : ""}` })).join("")}</div></div>
    <div class="field" style="margin-top:12px"><span>What kind?</span><div class="chips">${B("hurtsharp:1", "Sharp pain", { cls: `chip ${HURT.sharp === true ? "on" : ""}` })}${B("hurtsharp:0", "Dull or achy", { cls: `chip ${HURT.sharp === false ? "on" : ""}` })}</div></div>
    ${B("hurtsave", "Stop and swap this move", { cls: "btn gold block", style: "margin-top:14px", attr: HURT.area && HURT.sharp !== null ? "" : "disabled" })}`);
}
function saveHurt() {
  const st = PL?.steps[Math.min(PL.k, PL.steps.length - 1)], { area, sharp } = HURT, r = E.addPain(P(), area, today()); HURT = null;
  put("profile", r.profile); putNote({ type: "pain", area, sharp, exId: st?.id || null, exName: st?.id ? BY[st.id].name : null });
  const g = G(); let msg = `${AREA(area)} is on your pain map. Moves that bother it are out of your plan.`;
  if (st?.id && PL) {
    const c = { ...ctx(), phase: g.phase, blockNo: g.block.n }, sub = E.painSwap(st.id, c, PL.dy.items.map((i) => i.id));
    const at = PL.steps.slice(0, PL.k + (PL.phase === "rest" ? 0 : 0)), left = PL.steps.slice(PL.k);
    // Every move left today that stresses this area comes out. The one that hurt is swapped right away.
    const swapOne = (id) => { const it = PL.dy.items.find((i) => i.id === id); if (!it) return null; const s2 = id === st.id ? sub : E.painSwap(id, c, PL.dy.items.map((i) => i.id)); return s2 ? { it, s2 } : { it, s2: null }; };
    const bad = new Set(left.filter((s) => s.id && ["set", "circuit", "ramp"].includes(s.kind) && (s.id === st.id || E.painBlocked(s.id, [area]))).map((s) => s.id)), map = {};
    for (const id of bad) { const x = swapOne(id); map[id] = x?.s2 ? { ...x.it, id: x.s2.id, unit: E.unitOf(x.s2), range: E.repRange(x.s2, { goal: P().goal, phase: g.phase, blockNo: g.block.n, season: P().season, main: false }), main: false, mod: undefined } : null; PL.dy.items = PL.dy.items.map((i) => (i.id === id ? map[id] : i)).filter(Boolean); }
    const counts = {}; PL.steps = [...at, ...left.filter((s) => !(s.kind === "timed" && s.id && E.painBlocked(s.id, [area]))).flatMap((s) => { if (!bad.has(s.id) || s.kind === "timed") return [s]; const m = map[s.id]; if (!m || s.kind === "ramp") return []; counts[m.id] = (counts[m.id] ?? -1) + 1; return [{ ...s, id: m.id, it: m, n: counts[m.id] }]; })];
    Object.values(map).filter(Boolean).forEach((m) => { m.sets = PL.steps.filter((s) => s.id === m.id && s.kind !== "timed").length; PL.nx[m.id] = nextFor(m, PL.dy); });
    if (map[st.id]) msg = `Stopped ${BY[st.id].name}. Swapped in ${BY[map[st.id].id].name}.`; else msg = `Stopped ${BY[st.id].name}. Skip it today.`;
    PL.phase = "work"; PL.tip = null; put("sessions", { ...PL.s, day: PL.dy }); PL.s = D.sessions.find((x) => x.id === PL.s.id);
    if (PL.k >= PL.steps.length) finishSteps(); else loadStep();
  }
  if (g) putProgram({ ...G(), block: E.refitBlock(G().block, ctx()) });
  closeSheet();
  sheet(`<h2 class="title sm">Saved</h2><p class="small" style="margin:8px 0">${esc(msg)}</p>${r.seeDoctor ? `<div class="alert">This is the second time for your ${nice(area)}. Please see a doctor or physical therapist.</div>` : ""}${sharp ? `<p class="small muted" style="margin-top:8px">Sharp pain means stop. If the new move hurts too, end the workout.</p>` : ""}${B("close", "OK", { cls: "btn gold block", style: "margin-top:12px" })}`);
  if (PL) drawPlayer(); else render();
}

// ---------- Coach tab ----------
const PROGRAMS = [["muscle_gain", "Build Muscle", "Get bigger and stronger. Sets of 6 to 15."], ["weight_loss", "Lose Fat", "Lift to keep your muscle. Burn more with supersets and cardio."], ["performance", "Get Athletic", "Power, speed and agility. Fewer reps, more rest."], ["general_health", "Feel Better", "Move well, get fit, build habits that stick."]];
const TIERS = [["Check-in", "Coach Q reads your weekly check-in and writes back. A form-video review each month."], ["Coached", "Coach Q can change your program and food. Form checks each week and a video call each month."], ["Live", "One or two live sessions a week, full food coaching, direct messages."]];
function intakeList() {
  const a = I() || {}; const rows = [["Goal", a.outcome], ["Why it matters", a.why], ["Life when you get there", a.life_yes], ["Life if you don't", a.life_no], ["Motivation", a.motivation], ["Biggest barriers", a.barriers], ["What held you back", a.held_back], ["Why today", a.why_today], ["Wants to try", a.interests], ["Doesn't want", a.dislikes], ["Joints or pain", a.joints], ["Last 3 months", a.last3], ["How long wanting this", a.how_long], ["Exercises now", a.frequency ? `${a.frequency} a week` : ""], ["How serious", a.serious ? `${a.serious} / 5` : ""], ["Knows what to do", a.conf_know ? `${a.conf_know} / 10` : ""], ["Sure they will", a.conf_will ? `${a.conf_will} / 10` : ""], ["How Coach Q can help", a.help], ["Support", a.support === "Yes" ? a.support_who || "Yes" : a.support], ["Reach by", a.comm]].filter(([, v]) => v);
  return `<div class="list" style="margin-top:4px">${rows.map(([k, v]) => `<div class="item" style="align-items:flex-start"><span class="small muted" style="flex:0 0 40%">${k}</span><span class="small" style="flex:1">${esc(v)}</span></div>`).join("")}</div>`;
}
function feedHtml() { // what the coach sent (accounts only)
  if (!STORE || !FEED) return "";
  const items = [...FEED.replies.map((r) => ({ ...r, k: "Reply" })), ...FEED.notes.map((r) => ({ ...r, k: "Note" }))].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  return `<section class="card"><b>From Coach Q</b>${items.length ? items.slice(0, 20).map((r) => `<div class="msg" style="margin-top:8px"><div class="tiny muted">${r.k} · ${fmtDate(E.isoOf(new Date(r.created_at)))}${r.k === "Reply" && !r.read_at ? ' · <b style="color:var(--accent-ink)">New</b>' : ""}</div>${esc(r.body)}</div>`).join("") : `<p class="small muted" style="margin-top:6px">Nothing yet.</p>`}${FEED.edits.length ? `<p class="tiny muted" style="margin-top:8px">Coach Q changed your plan: ${esc(FEED.edits.map((e) => e.reason).filter(Boolean).join(". ") || plural(FEED.edits.length, "change"))}</p>` : ""}</section>`;
}
function markRead() { FEED?.replies.filter((r) => !r.read_at).forEach((r) => { r.read_at = "now"; STORE.markReplyRead(r.id).catch(() => { r.read_at = null; }); }); }
function renderCoach() {
  const g = G(), p = P(), prog = PROGRAMS.find((x) => x[0] === p.goal), cur = Math.min(g.pos.programWeek, g.weeks), wk = g.done || g.pending ? null : week(), fl = flags(), mon = E.mondayOf(today());
  const done = liveSessions().filter((s) => s.kind === "program" && s.date >= mon && s.date <= today() && ["done", "partly"].includes(s.status));
  const deloads = new Set(g.phase === "foundation" ? [] : [0, 4, 8].map((n) => cur + 4 - g.pos.week + n));
  $("#app").innerHTML = `${topbar("Your plan", "Coach")}<div class="stack">
    <section class="teamcard"><div class="row"><span class="coachface" style="background-image:url(${LOGO})" aria-hidden="true"></span><div><div class="eyebrow">Coach Q's program</div><h2 class="title" style="color:#fff;font-size:26px">${esc(prog[1])}</h2></div></div><p class="small" style="color:#d6d6d6;margin-top:10px">${g.phase === "foundation" ? "You're in Foundation: form, core and balance first." : esc(prog[2])}</p>
      <div class="phase" style="margin-top:14px;grid-template-columns:repeat(${g.weeks},1fr)" role="img" aria-label="Week ${cur} of ${g.weeks}">${Array.from({ length: g.weeks }, (_, i) => `<span class="${i + 1 < cur || g.done ? "done" : i + 1 === cur ? "now" : ""} ${deloads.has(i + 1) ? "deload" : ""}"></span>`).join("")}</div>
      <div class="row between tiny" style="margin-top:6px;color:#bdbdbd"><span>Week ${cur} of ${g.weeks}</span><span>${g.phase === "foundation" ? "Foundation, 2 to 4 weeks" : `Block ${g.block.n}, week ${g.pos.week} of 4`}</span></div></section>
    <section class="card"><div class="row between"><b>This week's plan</b><span class="tiny muted">${g.days} days</span></div>${!wk && !done.length ? `<p class="small muted" style="margin-top:8px">${g.done ? "Your program is done. Start the next one from Today." : "Finish your recheck on Today to get next week."}</p>` : `<div class="list" style="margin-top:4px">${done.map((s) => `<div class="item"><span class="grow"><span class="name">${esc(s.name)}</span><br><span class="sub">${fmtDate(s.date)}</span></span><span class="pill ok">${s.status === "done" ? "Done" : "Partly"}</span></div>`).join("")}${(wk?.list || []).map((x) => `<div class="item"><span class="grow"><span class="name">${esc(E.nameOf(x.key))}</span><br><span class="sub">${fmtDate(x.date)}</span></span>${x.date === today() ? '<span class="pill">Today</span>' : ""}</div>`).join("")}</div>`}</section>
    <section class="card"><b>Flags for your coach</b>${fl.length ? `<div class="chips" style="margin-top:8px">${fl.map((f) => `<span class="pill heat">${esc(f.t)}</span>`).join("")}</div>` : `<p class="small muted" style="margin-top:6px">Nothing flagged.</p>`}${STORE ? "" : `<p class="tiny muted" style="margin-top:8px">Coach Q can't see your phone yet. Live coaching is coming. Until then, show Coach Q this screen.</p>`}</section>${feedHtml()}
    <details class="card more"><summary>Your answers on file</summary>${intakeList()}${ctx().blocked || (I().history || []).some(Boolean) ? `<div class="alert" style="margin-top:8px">A YES on the health check or health history. Get a doctor's OK before testing or hard training.</div>` : ""}</details>
    <div class="sec-h"><h2>Programs</h2><span class="tiny muted">Switch any time</span></div>
    <div class="prog">${PROGRAMS.map(([k, n, d]) => `<button class="tier ${p.goal === k ? "on" : ""}" type="button" data-do="program:${k}" aria-pressed="${p.goal === k}"><b>${n}</b>${p.goal === k ? '<span class="pill">Yours</span>' : '<span class="chip" style="pointer-events:none">Switch</span>'}<span class="small muted" style="grid-column:1/-1">${d}</span></button>`).join("")}</div>
    <div class="sec-h"><h2>Coaching</h2><span class="pill">Coming soon</span></div>
    ${TIERS.map(([n, d]) => `<div class="tier"><div class="row between"><b>${n}</b><span class="tiny muted">Coming soon</span></div><span class="small muted">${d}</span></div>`).join("")}
  </div>`;
  markRead();
}

// ---------- Journal ----------
const bestStreakOf = (S, t) => Math.max(0, ...E.sessionDates(S).map((d) => E.weekStreak(S.filter((x) => x.date <= d), d)), E.weekStreak(S, t)); // a badge stays earned
function renderJournal() {
  const t = today(), S = liveSessions(), prs = E.records(D.sets, BY), done = S.filter((s) => ["done", "partly"].includes(s.status) && s.kind !== "cardio"), streak = E.weekStreak(S, t), mon = E.mondayOf(t);
  CAL ||= t.slice(0, 7);
  const first = `${CAL}-01`, [yy, mm] = CAL.split("-").map(Number), dim = E.daysBetween(first, mm === 12 ? `${yy + 1}-01-01` : `${yy}-${String(mm + 1).padStart(2, "0")}-01`), lead = E.dow(first), doneD = new Set(E.sessionDates(S)), cardioD = new Set(S.filter((s) => s.kind === "cardio").map((s) => s.date));
  const sort = renderJournal.sort || "max", lifts = [...new Set(D.sets.filter((s) => +s.w > 0 && !s.imported && !s.circuit).map((s) => s.exId))].map((id) => ({ e: BY[id], ser: E.liftSeries(id, D.sets) })).filter((x) => x.e && x.ser.length).map((x) => ({ ...x, best: [...x.ser].sort((a, b) => b.e1 - a.e1)[0] }));
  lifts.sort((a, b) => (sort === "max" ? b.best.e1 - a.best.e1 : a.e.name.localeCompare(b.e.name)));
  const badge = (txt, on, n) => `<div class="badge ${on ? "" : "off"}"><svg viewBox="0 0 64 70" aria-hidden="true"><path d="M32 3l25 9v20c0 16-11 28-25 35C18 60 7 48 7 32V12z" fill="${on ? "var(--accent)" : "var(--line)"}"/><text x="32" y="40" text-anchor="middle" font-family="Montserrat, sans-serif" font-weight="900" font-size="17" fill="#0d0d0d">${n}</text></svg>${txt}<span class="sr">${on ? " earned" : " not yet"}</span></div>`;
  const ms = E.muscleSets(D.sets, BY, mon, t), g = G(), range = E.GOALS[g.phase === "foundation" ? "foundation" : P().goal].weekly, tests = D.tests.filter((x) => !x.skipped).sort((a, b) => (a.date < b.date ? -1 : 1)), t0 = tests[0], t1 = tests.length > 1 ? tests[tests.length - 1] : null, z = E.hrZones(age()), reports = D.notes.filter((n) => n.type === "block_report").sort((a, b) => (a.date < b.date ? 1 : -1)), weeklies = D.checkins.filter((c) => c.kind === "weekly").sort((a, b) => (a.date < b.date ? 1 : -1));
  const testRow = (l, a, b, unit = "") => (a || b ? `<div class="item"><span class="grow">${l}</span><span class="num muted">${a || "–"}${unit}</span>${t1 ? `<span aria-hidden="true">→</span><b class="num">${b || "–"}${unit}</b>` : ""}</div>` : "");
  const phs = [...new Set(D.photos.map((p) => p.date))].sort();
  $("#app").innerHTML = `${topbar("Your progress", "Journal")}<div class="stack">
    <section class="card"><div class="grid4">${stat("Workouts", done.length)}${stat("Minutes", done.reduce((a, s) => a + (s.minutes || 0), 0).toLocaleString())}${stat("Streak", streak, streak === 1 ? "week" : "weeks")}${stat("Records", prs.length)}</div>${done.length ? "" : `<p class="small muted" style="margin-top:10px">All zeros for now. Your first workout changes that.</p>`}</section>
    <section class="card"><div class="row between">${B("cal:-1", "‹", { cls: "calbtn", attr: 'aria-label="Month before"' })}<b>${fmtDate(first, { month: "long", year: "numeric" })}</b>${B("cal:1", "›", { cls: "calbtn", attr: `aria-label="Next month" ${CAL >= t.slice(0, 7) ? "disabled" : ""}` })}</div>
      <div class="cal" style="margin-top:10px">${["M", "T", "W", "T", "F", "S", "S"].map((d) => `<div class="h" aria-hidden="true">${d}</div>`).join("")}${"<div></div>".repeat(lead)}${Array.from({ length: dim }, (_, i) => { const iso = E.addDays(first, i), d = doneD.has(iso); return d || cardioD.has(iso) ? `<button type="button" class="${d ? "done" : "cardio"} ${iso === t ? "today" : ""}" data-do="dayview:${iso}" aria-label="${fmtDate(iso)}, ${d ? "workout" : "cardio"}">${i + 1}</button>` : `<span class="${iso === t ? "today" : ""}">${i + 1}</span>`; }).join("")}</div><p class="tiny muted" style="margin-top:8px"><span class="dot"></span>Workout. Tap a day to see it.</p></section>
    <section class="card"><b>Badges</b><div class="badges" style="margin-top:10px">${badge("First workout", done.length >= 1, "1")}${badge("10 workouts", done.length >= 10, "10")}${badge("25 workouts", done.length >= 25, "25")}${badge("First record", prs.length >= 1, "PR")}${badge("4-week streak", bestStreakOf(S, t) >= 4, "4w")}${badge("12-week streak", bestStreakOf(S, t) >= 12, "12w")}${badge("First block", D.notes.some((n) => n.type === "block_report"), "B1")}${badge("7 check-ins", daily().length >= 7, "7")}</div></section>
    <div class="sec-h"><h2>Your lifts</h2>${lifts.length > 1 ? `<div class="seg" role="group" aria-label="Sort">${B("jsort:max", "Max", { cls: sort === "max" ? "on" : "" })}${B("jsort:az", "A to Z", { cls: sort === "az" ? "on" : "" })}</div>` : ""}</div>
    <section class="card" style="padding:4px 16px">${lifts.map(({ e, ser, best }) => `<button class="lift" type="button" data-do="liftview:${e.id}"><span><b>${esc(e.name)}</b><span class="big num">${best.w} lb</span> <span class="small muted num">× ${best.reps}</span><br><span class="tiny muted num">Estimated max ${best.e1} lb${ser.length > 1 ? ` · ${ser.length} workouts` : ""}</span></span>${ser.length > 1 ? line(ser.map((x) => x.e1), { w: 108, h: 56, label: `${e.name} estimated max over time` }) : '<span class="tiny muted">One more for a chart</span>'}</button>`).join("") || empty("No lifts yet", "Log a set with a weight and your lift shows up here.")}</section>
    <section class="card"><b>Sets per muscle this week</b>${Object.values(ms).some(Boolean) ? `<div class="stack" style="margin-top:10px;gap:8px">${Object.entries(ms).map(([m, n]) => `<div><div class="row between small"><span>${m}</span><span class="num muted">${n}${range[0] ? ` / ${range[0]}–${range[1]}` : ""}</span></div><div class="bar" style="height:8px"><i style="width:${Math.min(100, (n / Math.max(1, range[1])) * 100)}%;background:${n >= range[0] ? "var(--ok)" : "var(--warn)"}"></i></div></div>`).join("")}</div>` : `<p class="small muted" style="margin-top:8px">No sets yet this week.</p>`}</section>
    <section class="card"><div class="row between"><b>Weight</b>${B("weighin", "Weigh in", { cls: "chip" })}</div>${weighIns().length > 1 ? weightChart() : weighIns().length ? `<p class="small muted" style="margin-top:8px">${weighIns()[0].lb} lb on ${fmtDate(weighIns()[0].date)}. One more weigh-in starts your chart.</p>` : `<p class="small muted" style="margin-top:8px">No weigh-ins yet.</p>`}</section>
    <details class="card more"><summary>Tests and measurements</summary>${t0 ? `<div class="list" style="margin-top:4px">${testRow("Push-ups", t0.push, t1?.push)}${testRow("Plank", t0.core, t1?.core, " s")}${testRow("Pull-ups", t0.pull, t1?.pull)}${["waist", "hip", "chest", "arm", "thigh"].map((k) => testRow(k[0].toUpperCase() + k.slice(1), t0.meas?.[k], t1?.meas?.[k], " in")).join("")}</div><p class="tiny muted">${fmtDate(t0.date)}${t1 ? ` to ${fmtDate(t1.date)}` : ". Recheck every 4 weeks."}</p>` : `<p class="small muted" style="margin:8px 0">No test yet.</p>`}${B("recheck", "Test or measure now", { cls: "btn block", style: "margin-top:8px" })}</details>
    <details class="card more"><summary>Progress photos</summary>${phs.length ? photoCompare(phs) : `<p class="small muted" style="margin:8px 0">Front, back and side, every 4 weeks. ${PRIVATE}</p>`}<div class="grid3" style="margin-top:10px">${["front", "back", "side"].map((k) => `<label class="photo-in"><input type="file" accept="image/*" data-photonow="${k}" class="sr"><span>+ ${k}</span></label>`).join("")}</div></details>
    <details class="card more"><summary>Weekly check-ins</summary>${weeklies.length ? `<div class="list">${weeklies.slice(0, 12).map((w) => `<div class="item"><span class="grow"><span class="name">${fmtDate(w.date)}</span><br><span class="sub num">${w.done} of ${w.planned} workouts · ${plural(w.records, "record")} · ${w.cardioMin} min cardio${w.change ? ` · ${w.change > 0 ? "+" : "−"}${Math.abs(w.change)} kcal` : ""}</span></span></div>`).join("")}</div>` : `<p class="small muted" style="margin-top:8px">Your first one opens after your first week.</p>`}</details>
    <details class="card more"><summary>Block reports</summary>${reports.length ? reports.map(reportHtml).join("") : `<p class="small muted" style="margin-top:8px">You get one at the end of each block.</p>`}</details>
    <details class="card more"><summary>Heart-rate zones</summary><p class="small muted" style="margin:6px 0 8px">From your age (${age()}). Max ${z.max} beats a minute. No monitor? Use the talk test.</p><div class="list">${[1, 2, 3, 4, 5].map((n) => `<div class="item"><span class="grow"><span class="name">Zone ${n}</span><br><span class="sub">${E.TALK[n]}</span></span><b class="num">${z[n][0]}–${z[n][1]}</b></div>`).join("")}</div></details>
  </div>`;
  paintPhotos();
}
function reportHtml(n) { const r = n.report; return `<div style="padding:10px 0;border-top:1px solid var(--line)"><b>${n.title}</b><p class="tiny muted">${fmtDate(n.date)} · ${plural(r.sessions, "workout")} · ${plural(r.records, "record")}</p>${r.lifts.length ? `<div class="list">${r.lifts.slice(0, 6).map((l) => `<div class="item" style="padding:6px 0"><span class="grow small">${esc(l.name)}</span><span class="num small muted">${l.from} → ${l.to} lb</span><b class="num small" style="color:${l.pct >= 0 ? "var(--ok)" : "var(--heat)"}">${l.pct >= 0 ? "+" : ""}${l.pct}%</b></div>`).join("")}</div>` : ""}${r.testAfter ? `<p class="small muted">Push-ups ${r.testBefore.push} → ${r.testAfter.push} · Plank ${r.testBefore.core} → ${r.testAfter.core} s · Pull-ups ${r.testBefore.pull} → ${r.testAfter.pull}</p>` : ""}</div>`; }
const urls = new Map();
const photoUrl = (p) => { if (!urls.has(p.id)) urls.set(p.id, URL.createObjectURL(p.blob)); return urls.get(p.id); };
function photoCompare(ds) { const v = renderJournal.view || "front", a = D.photos.filter((p) => p.view === v).sort((x, y) => (x.date < y.date ? -1 : 1)); return `<div class="chips" style="margin-top:8px">${["front", "back", "side"].map((k) => B(`pview:${k}`, k[0].toUpperCase() + k.slice(1), { cls: `chip ${v === k ? "on" : ""}` })).join("")}</div>${a.length > 1 ? `<div class="ba" style="margin-top:10px"><img data-pid="${a[0].id}" alt="${v} on ${fmtDate(a[0].date)}"><img data-pid="${a[a.length - 1].id}" class="top" alt="${v} on ${fmtDate(a[a.length - 1].date)}"><input type="range" min="0" max="100" value="50" data-ba aria-label="Slide to compare before and after"></div><div class="row between tiny muted"><span>${fmtDate(a[0].date)}</span><span>${fmtDate(a[a.length - 1].date)}</span></div>` : a.length ? `<div class="ba one" style="margin-top:10px"><img data-pid="${a[0].id}" alt="${v} on ${fmtDate(a[0].date)}"></div><p class="tiny muted">${fmtDate(a[0].date)}. Add another in 4 weeks to compare.</p>` : `<p class="small muted" style="margin-top:8px">No ${v} photo yet.</p>`}`; }
function paintPhotos() { $$("img[data-pid]").forEach((i) => { const p = D.photos.find((x) => x.id === i.dataset.pid); if (p?.blob) i.src = photoUrl(p); }); }
async function shrink(file) { // keeps photos small enough for a phone; falls back to the original
  try { const bmp = await createImageBitmap(file), k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height); return (await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.85))) || file; } catch { return file; }
}
async function savePhoto(view, file) { const blob = await shrink(file), id = `${today()}-${view}`; if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); } put("photos", { id, date: today(), view, blob }); }
function dayView(iso) {
  const ss = liveSessions().filter((s) => s.date === iso);
  sheet(`<div class="eyebrow">${fmtDate(iso)}</div>${ss.map((s) => { const sets = D.sets.filter((x) => x.sessionId === s.id), by = [...new Set(sets.map((x) => x.exId))]; return `<h2 class="title sm" style="margin-top:6px">${esc(s.name)}</h2><p class="small muted">${s.minutes} min${s.effort ? ` · effort ${s.effort}/10` : ""}${s.cardioMin ? ` · ${s.cardioMin} min cardio` : ""}${s.status === "partly" ? " · partly done" : ""}</p><div class="list">${by.map((id) => `<div class="item"><span class="grow"><span class="name">${esc(BY[id]?.name || id)}</span><br><span class="sub num">${sets.filter((x) => x.exId === id).sort((a, b) => a.n - b.n).map((x) => (x.circuit ? "40 s" : `${x.w ? `${x.w} × ` : ""}${x.reps}${x.unit === "sec" ? " s" : ""}`)).join(", ")}</span></span></div>`).join("")}</div>`; }).join("") || `<p class="small muted">Nothing logged.</p>`}`);
}
function liftView(id) { const ser = E.liftSeries(id, D.sets), e = BY[id]; sheet(`<div class="eyebrow">Lift</div><h2 class="title sm">${esc(e.name)}</h2>${ser.length > 1 ? `<p class="small muted" style="margin:6px 0">Estimated max, each workout</p>${line(ser.map((x) => x.e1), { label: `${e.name} estimated max`, first: fmtDate(ser[0].date, { month: "short", day: "numeric" }), last: fmtDate(ser[ser.length - 1].date, { month: "short", day: "numeric" }) })}` : ""}<div class="list">${[...ser].reverse().map((x) => `<div class="item"><span class="grow">${fmtDate(x.date)}${x.deload ? " · easy week" : ""}</span><b class="num">${x.w} × ${x.reps}</b></div>`).join("")}</div>${B(`ex:${id}`, "Form tips and video", { cls: "btn block", style: "margin-top:10px" })}`); }

// ---------- Daily check-in, weigh-in, cardio ----------
let CK = null;
function checkinSheet(fresh = true) {
  if (fresh) { const c = daily().find((x) => x.date === today()), w = D.weighins.find((x) => x.date === today() && !x.imported); CK = { sleep: "", energy: 0, soreness: 0, steps: "", rhr: "", runDown: false, ...(c || {}), lb: w ? w.lb : "" }; }
  const scale = (k, lo, hi) => `<div class="chips five">${[1, 2, 3, 4, 5].map((n) => B(`ck:${k}:${n}`, n, { cls: `chip ${CK[k] === n ? "on" : ""}`, attr: `aria-label="${k} ${n} of 5" aria-pressed="${CK[k] === n}"` })).join("")}</div><div class="row between tiny muted"><span>${lo}</span><span>${hi}</span></div>`;
  sheet(`<h2 class="title sm">Daily check-in</h2><p class="small muted" style="margin:4px 0 10px">Fill in what you know.</p><div class="stack">
    <div class="grid2"><label class="field"><span>Weight (lb)</span><input data-ck="lb" inputmode="decimal" value="${esc(CK.lb)}"></label><label class="field"><span>Sleep (hours)</span><input data-ck="sleep" inputmode="decimal" value="${esc(CK.sleep)}"></label><label class="field"><span>Steps yesterday</span><input data-ck="steps" inputmode="numeric" value="${esc(CK.steps)}"></label><label class="field"><span>Resting heart rate</span><input data-ck="rhr" inputmode="numeric" value="${esc(CK.rhr)}"></label></div>
    <div class="field"><span>Energy</span>${scale("energy", "Low", "High")}</div><div class="field"><span>Soreness</span>${scale("soreness", "None", "Very sore")}</div>
    ${B("ck:runDown:" + (CK.runDown ? 0 : 1), CK.runDown ? "I'm run down ✓" : "I'm run down", { cls: `chip ${CK.runDown ? "on" : ""}`, attr: `aria-pressed="${CK.runDown}"` })}
    ${B("cksave", "Save", { cls: "btn gold block" })}</div>`);
}
const readCK = () => $$("[data-ck]").forEach((el) => (CK[el.dataset.ck] = el.value));
function saveCheckin() {
  readCK();
  const lb = num(CK.lb), sleep = num(CK.sleep), steps = Math.round(num(String(CK.steps).replace(/,/g, ""))), rhr = num(CK.rhr);
  if (CK.lb !== "" && !(lb >= 60 && lb <= 800)) return toast("Check your weight."); if (CK.sleep !== "" && !(sleep >= 0 && sleep <= 24)) return toast("Check your sleep hours."); if (steps < 0 || steps > 150000) return toast("Check your steps."); if (rhr && (rhr < 25 || rhr > 200)) return toast("Check your heart rate.");
  if (!lb && !sleep && !steps && !rhr && !CK.energy && !CK.soreness && !CK.runDown) return toast("Fill in at least one thing.");
  put("checkins", { id: today(), kind: "daily", date: today(), sleep: sleep || null, energy: CK.energy || null, soreness: CK.soreness || null, steps: steps || null, rhr: rhr || null, runDown: !!CK.runDown });
  if (lb) put("weighins", { id: today(), date: today(), lb });
  const easy = checkDeload(); closeSheet(); render();
  if (easy) sheet(`<div class="eyebrow">Easy week</div><h2 class="title sm">Let's back off</h2><p class="small" style="margin:8px 0">${(G().events.at(-1).why || []).map((w) => E.DELOAD_TEXT[w]).join(" and ")}. Your next ${plural(G().days, "workout")} are lighter: half the sets, 10% less weight. Then you pick up where you left off.</p>${B("close", "Got it", { cls: "btn gold block" })}`); else toast("Checked in.");
}
function weighSheet() { const w = weighIns(), l = w[w.length - 1]; sheet(`<h2 class="title sm">Weigh in</h2><p class="small muted" style="margin:4px 0 10px">Morning, before you eat. Daily is best.</p><label class="field"><span>Weight (lb)</span><input id="wi" inputmode="decimal" value="${l?.date === today() ? l.lb : ""}" placeholder="${l ? l.lb : ""}"></label>${B("saveweight", "Save", { cls: "btn gold block", style: "margin-top:12px" })}`); }
let CAR = null;
function cardioSheet() { CAR ||= { zone: 2, kind: "Walk" }; sheet(`<h2 class="title sm">Log cardio</h2><div class="stack" style="margin-top:10px"><label class="field"><span>Minutes</span><input id="cm" inputmode="numeric" value="${esc(CAR.min || "")}"></label><div class="field"><span>What</span><div class="chips">${["Walk", "Run", "Bike", "Row", "Swim", "Sport", "Dance", "Other"].map((k) => B(`cark:${k}`, k, { cls: `chip ${CAR.kind === k ? "on" : ""}` })).join("")}</div></div><div class="field"><span>How it felt</span><div class="list">${[1, 2, 3, 4].map((z) => `<button type="button" class="item" data-do="carz:${z}" aria-pressed="${CAR.zone === z}"><span class="grow"><span class="name">Zone ${z}</span><br><span class="sub">${E.TALK[z]}</span></span>${CAR.zone === z ? `<span class="pill ok">Picked</span>` : ""}</button>`).join("")}</div></div>${B("carsave", "Save", { cls: "btn gold block" })}</div>`); }

// ---------- Weekly check-in ----------
let CI = 0, WKLY = null;
const lastWeekly = () => D.checkins.filter((c) => c.kind === "weekly").map((c) => c.date).sort().pop() || null;
function weeklyDue() { const g = G(); if (!g || g.done) return false; return E.daysBetween(lastWeekly() || P().createdAt, today()) >= 7; }
function weeklyCalc() {
  const t = targets(), r = E.weeklyReport({ sessions: liveSessions(), sets: D.sets, foods: D.foods, weighins: D.weighins, program: G(), targets: t, BY, end: today() }), due = weeklyDue(), adj = E.weeklyAdjust({ goal: P().goal, sex: P().sex, weighins: D.weighins, foods: D.foods, today: today(), kcal: t.kcal });
  const wk2 = E.adherence({ sessions: liveSessions(), program: G(), from: E.addDays(today(), -13), to: today() }), stalled = Object.values(G().block.partner || {}).filter(Boolean).length;
  return { t, r, adj: due ? adj : { ...adj, change: 0, why: `Targets can change once a week. Next: ${fmtDate(E.addDays(lastWeekly() || P().createdAt, 7))}.` }, burn: E.estimatedBurn(D.weighins, D.foods, today()), due, off: E.offTrack({ pct: E.daysBetween(G().startDate, today()) >= 13 ? wk2.pct : null, days: G().days, minutes: P().minutes, change: adj.change, foodWhy: adj.why, stalledCount: stalled }), on: E.onTrack({ goal: P().goal, adherencePct: r.pct, foodDays: r.foodDays, weight: adj.week1 }) };
}
function weeklySheet() {
  const c = (WKLY ||= weeklyCalc()), { r, adj, t } = c, tick = (ok) => (ok === null ? '<span class="pill">Not enough yet</span>' : ok ? '<span class="pill ok">On track</span>' : '<span class="pill heat">Off track</span>');
  let body = "";
  if (CI === 0) body = `<div class="eyebrow">Step 1 of 3 · Training</div><h2 class="title sm">Your last 7 days</h2><div class="grid3" style="margin:12px 0">${stat("Workouts", `${r.done}/${r.planned}`)}${stat("Records", r.records.length)}${stat("Cardio", `${r.cardioMin}`, "min")}</div>${r.records.length ? `<p class="small">New: ${esc([...new Set(r.records.map((x) => BY[x.exId].name))].slice(0, 4).join(", "))}</p>` : ""}<div class="list" style="margin-top:6px">${c.on.map((x) => `<div class="item"><span class="grow">${x.k}</span>${tick(x.ok)}</div>`).join("")}</div>${Object.values(r.muscle).some(Boolean) ? `<p class="tiny muted">Sets: ${Object.entries(r.muscle).filter(([, n]) => n).map(([m, n]) => `${m} ${n}`).join(" · ")}</p>` : ""}${c.off?.type === "adherence" ? `<div class="card" style="margin-top:10px"><b class="small">${c.off.text}</b><div class="chips" style="margin-top:8px">${c.off.days ? B(`setdays:${c.off.days}`, `${c.off.days} days a week`, { cls: "chip" }) : ""}${c.off.minutes ? B(`setmin:${c.off.minutes}`, `${c.off.minutes}-minute workouts`, { cls: "chip" }) : ""}</div></div>` : c.off?.type === "volume" ? `<p class="small" style="margin-top:8px">${c.off.text}</p>` : ""}`;
  if (CI === 1) body = `<div class="eyebrow">Step 2 of 3 · Weight and food</div><h2 class="title sm">Your trend</h2>${r.weight.now ? `<div class="bignum num">${r.weight.now.toFixed(1)}<small>lb, 7-day average</small></div><p class="small muted">${r.weight.week1 === null ? `${r.weight.counts[0]} weigh-ins this week, ${r.weight.counts[1]} the week before. It takes 3 each week to see a trend.` : `${r.weight.week1 >= 0 ? "Up" : "Down"} ${Math.abs(r.weight.week1).toFixed(1)} lb from last week. Goal: ${E.GOALS[P().goal].pace}.`}</p>${weightChart()}` : `<p class="small muted" style="margin:8px 0">No weigh-ins this week.</p>`}<div class="grid3" style="margin-top:12px">${stat("Food logged", `${r.foodDays}/7`, "days")}${stat("Calories hit", r.kcalDays, "days")}${stat("Protein hit", r.proteinDays, "days")}</div>${c.burn ? `<p class="small" style="margin-top:10px">From what you ate and your weight, you burn about <b class="num">${c.burn.toLocaleString()}</b> a day.</p>` : ""}`;
  if (CI === 2) { const nt = adj.change ? E.foodTargets({ goal: P().goal, sex: P().sex, kg: P().foodKg || E.KG(P().weightLb), cm: P().heightIn * 2.54, age: age(), job: P().job, status: P().status, goalWeightLb: P().goalWeightLb, adj: (P().foodAdj || 0) + adj.change, coachKcal: P().coachFood?.kcal || 0, coachProtein: P().coachFood?.protein || null }) : null; body = `<div class="eyebrow">Step 3 of 3 · Targets</div><h2 class="title sm">${adj.change ? "Your new targets" : "Keep your targets"}</h2><p class="small muted" style="margin:6px 0 12px">${esc(adj.why)}</p>${nt ? `<div class="cmp"><span class="h"></span><span class="h">Now</span><span class="h"></span><span class="h">New</span>${[["Calories", t.kcal, nt.kcal, "var(--c-kcal)"], ["Protein (g)", t.protein, nt.protein, "var(--c-p)"], ["Fat (g)", t.fat, nt.fat, "var(--c-f)"], ["Carbs (g)", t.carbs, nt.carbs, "var(--c-c)"]].map(([l, a, b, col]) => `<span><span class="mdot" style="background:${col}"></span>${l}</span><span class="num muted">${a.toLocaleString()}</span><span aria-hidden="true">→</span><b class="num">${b.toLocaleString()}</b>`).join("")}</div>` : ""}`; }
  sheet(`<div class="steps">${[0, 1, 2].map((i) => `<span class="${i <= CI ? "on" : ""}"></span>`).join("")}</div>${body}<div class="row" style="margin-top:16px">${CI ? B("wk:back", "Back", { cls: "btn ghost" }) : ""}${CI < 2 ? B("wk:next", "Next", { cls: "btn gold", style: "flex:1" }) : adj.change ? B("wk:keep", "Keep mine") + B("wk:use", "Use these", { cls: "btn gold", style: "flex:1" }) : B("wk:keep", "Done", { cls: "btn gold", style: "flex:1" })}</div>`);
}
function saveWeekly(use) {
  const { r, adj, due } = WKLY, change = use ? adj.change : 0;
  if (due) { put("checkins", { id: `week-${today()}`, kind: "weekly", date: today(), done: r.done, planned: r.planned, records: r.records.length, cardioMin: r.cardioMin, foodDays: r.foodDays, kcalDays: r.kcalDays, proteinDays: r.proteinDays, weight: r.weight.now, week1: r.weight.week1, change, why: adj.why }); putProfile({ foodAdj: (P().foodAdj || 0) + change, foodKg: r.weight.now && r.weight.counts[0] >= 3 ? E.KG(r.weight.now) : P().foodKg }); }
  WKLY = null; closeSheet(); render(); toast(change ? "New targets set." : "Check-in saved.");
}

// ---------- Food ----------
let HAT = 0, HATMODE = "left";
function renderFood() {
  FD ||= today();
  const t = targets(FD), log = foodsOn(FD), eat = totals(log), mon = E.mondayOf(FD), isToday = FD === today(), wkd = DAYS.map((_, i) => E.addDays(mon, i)), per = wkd.map((d) => ({ d, n: foodsOn(d).length, ...totals(foodsOn(d)) })), logged = per.filter((x) => x.n), wc = E.weightChanges(D.weighins, today());
  const maxK = Math.max(t.kcal * 1.15, ...per.map((x) => x.k)), nowH = new Date().getHours(), v = (e, g) => (HATMODE === "left" ? g - e : e), water = `${(t.waterMl / 1000).toFixed(1)} L`;
  const hours = Array.from({ length: 19 }, (_, i) => i + 5);
  $("#app").innerHTML = `${topbar("Food log", "Food", B("weekly", `${weeklyDue() ? '<span class="dot"></span>' : ""}Check-in`, { cls: "chip" }))}
    <div class="row between" style="margin-bottom:4px">${B("fd:-7", "‹", { cls: "calbtn", attr: 'aria-label="Week before"' })}<b class="small">${isToday ? "Today" : fmtDate(FD)}</b>${B("fd:7", "›", { cls: "calbtn", attr: `aria-label="Next week" ${E.addDays(mon, 7) > today() ? "disabled" : ""}` })}</div>
    <div class="datebar">${wkd.map((d, i) => `<button type="button" class="${d === FD ? "on" : ""}" ${d === FD ? 'aria-current="date"' : ""} data-do="fday:${d}" ${d > today() ? "disabled" : ""} aria-label="${fmtDate(d)}${foodsOn(d).length ? ", food logged" : ""}"><span>${DAYS[i][0]}</span><b>${+d.slice(8)}</b><em class="${foodsOn(d).length ? "has" : ""}"></em></button>`).join("")}</div>
    <div class="hat" id="hat" tabindex="0" aria-label="Swipe for weekly view and weight trend">
      <section class="card"><div class="row between"><b>${isToday ? "Today" : fmtDate(FD)}</b><div class="seg" role="group" aria-label="Show">${B("hatmode:left", "Left", { cls: HATMODE === "left" ? "on" : "" })}${B("hatmode:eaten", "Eaten", { cls: HATMODE === "eaten" ? "on" : "" })}</div></div><div class="bignum num">${v(eat.k, t.kcal).toLocaleString()}<small>kcal ${HATMODE === "left" ? "left" : "eaten"}</small></div><div class="tiny muted num">${eat.k.toLocaleString()} eaten of ${t.kcal.toLocaleString()}</div>${macroBar("Protein", eat.p, t.protein, "var(--c-p)")}${macroBar("Fat", eat.f, t.fat, "var(--c-f)")}${macroBar("Carbs", eat.c, t.carbs, "var(--c-c)")}</section>
      <section class="card"><div class="row between"><b>This week</b><span class="tiny muted">Dashed line = target</span></div><div class="wk">${per.map((x, i) => `<div class="col ${x.d === FD ? "on" : ""}"><i class="${x.n ? "" : "light"}" style="height:${x.n ? (x.k / maxK) * 92 : 4}px"></i><span>${DAYS[i][0]}</span></div>`).join("")}<div class="tl" style="bottom:${(t.kcal / maxK) * 92 + 26}px"></div></div>${logged.length ? `<div class="grid3" style="margin-top:10px">${[["Protein", "p", t.protein], ["Fat", "f", t.fat], ["Carbs", "c", t.carbs]].map(([l, k, tt]) => `<div class="stat"><span class="eyebrow">${l} avg</span><span class="v num" style="font-size:19px">${Math.round(logged.reduce((a, d) => a + d[k], 0) / logged.length)} g</span><span class="tiny muted">target ${tt} g</span></div>`).join("")}</div>` : `<p class="small muted" style="margin-top:10px">No food logged this week.</p>`}</section>
      <section class="card"><div class="row between"><b>Weight trend</b>${wc.week1 !== null ? `<span class="pill">${wc.week1 >= 0 ? "+" : "−"}${Math.abs(wc.week1).toFixed(1)} lb this week</span>` : ""}</div>${weighIns().length > 1 ? weightChart() : `<p class="small muted" style="margin:10px 0">${weighIns().length ? "One weigh-in so far. Two starts your chart." : "Weigh in a few mornings to see your trend."}</p>`}${B("weighin", "Weigh in", { cls: "btn block", style: "margin-top:8px" })}</section>
    </div><div class="hatdots" aria-hidden="true"><i class="on"></i><i></i><i></i></div>
    <section class="card" style="margin-top:12px"><div class="row between"><b>Your targets</b>${B("weekly", "Weekly check-in", { cls: "linkbtn" })}</div><div class="strategy"><div><b class="num">${t.kcal.toLocaleString()}</b><span>kcal</span></div><div><b class="num" style="color:var(--c-p)">${t.protein}</b><span>Protein g</span></div><div><b class="num" style="color:var(--c-f)">${t.fat}</b><span>Fat g</span></div><div><b class="num" style="color:var(--c-c)">${t.carbs}</b><span>Carbs g</span></div></div><p class="tiny muted" style="margin-top:8px">Fiber ${t.fiber} g · Water ${water} a day, plus half a liter to a liter for each hour you train.</p><p class="tiny muted" style="margin-top:4px">You burn about ${t.tdee.toLocaleString()} a day. ${P().foodAdj ? `Check-ins changed your target by ${P().foodAdj > 0 ? "+" : "−"}${Math.abs(P().foodAdj)}.` : `Goal: ${E.GOALS[P().goal].pace}.`}</p></section>
    <div class="sec-h" style="margin-top:14px"><h2>${isToday ? "Today's log" : "Log"}</h2><span class="tiny muted num">${plural(log.length, "food")} · ${eat.k.toLocaleString()} kcal</span></div>
    ${log.length ? "" : `<div class="card">${empty(isToday ? "Nothing logged yet" : "Nothing logged this day", "Search a food, scan a barcode, or type the numbers.", B("log:now", "Log food", { cls: "btn gold block" }))}</div>`}
    <div class="tl-wrap">${hours.map((h) => `<div class="hr ${isToday && h === nowH ? "now" : ""}"><span class="hl">${fmtH(h)}</span><div>${log.filter((x) => Math.min(23, Math.max(5, x.h)) === h).map((x) => `<button class="fe" type="button" data-do="fe:${x.id}"><span class="grow"><span class="name">${esc(x.n)}</span><span class="sub num"><span class="mdot" style="background:var(--c-p)"></span>${x.p} <span class="mdot" style="background:var(--c-f)"></span>${x.f} <span class="mdot" style="background:var(--c-c)"></span>${x.c}</span></span><b class="num small">${x.k}</b></button>`).join("")}</div>${B(`log:${h}`, "+", { cls: "hadd", attr: `aria-label="Add food at ${fmtH(h)}"` })}</div>`).join("")}</div>${FS_CREDIT}`;
  $("#fabslot").innerHTML = B("log:now", "+", { cls: "fab", attr: 'aria-label="Log food"' });
  const hat = $("#hat"); hat.scrollLeft = HAT * hat.clientWidth;
  hat.addEventListener("scroll", () => { const i = Math.round(hat.scrollLeft / hat.clientWidth); HAT = i; $$(".hatdots i").forEach((d, j) => d.classList.toggle("on", j === i)); }, { passive: true });
}
let LG = null;
const RIB = { search: svg('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'), scan: svg('<path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M8 9v6M11 9v6M14 9v6M17 9v6"/>'), quick: svg('<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>'), recent: svg('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>') };
const newLG = () => ({ h: Math.min(23, Math.max(5, new Date().getHours())), mode: "search", plate: [] });
function openLogger(h) { const hh = h === "now" ? new Date().getHours() : +h; LG = { ...newLG(), h: Math.min(23, Math.max(5, hh)), plate: LG?.plate || [] }; drawLogger(); }
function plateHtml() {
  const d = totals(foodsOn(FD || today())), t = targets(FD || today());
  if (!LG.plate.length) return `<div class="daybanner num">${(FD || today()) === today() ? "Today" : fmtDate(FD)}: ${d.k.toLocaleString()} of ${t.kcal.toLocaleString()} kcal · P ${d.p} · F ${d.f} · C ${d.c}</div>`;
  const p = totals(LG.plate);
  return `<div class="plate"><div class="row between"><b>Plate · ${plural(LG.plate.length, "food")}</b><span class="num small"><b>${p.k}</b> kcal</span></div><div class="chips">${LG.plate.map((x, i) => `<span><em>${esc(x.n)}</em><button type="button" data-do="unplate:${i}" aria-label="Remove ${esc(x.n)}">×</button></span>`).join("")}</div><div class="row between small num"><span><span class="mdot" style="background:var(--c-p)"></span>P ${p.p} <span class="mdot" style="background:var(--c-f)"></span>F ${p.f} <span class="mdot" style="background:var(--c-c)"></span>C ${p.c}</span></div><div class="row">${B("savemeal", "Save as meal", { style: "flex:1" })}${B("logplate", "Log foods", { cls: "btn gold", style: "flex:1" })}</div></div>`;
}
function drawLogger() {
  sheet(`<div class="row between"><h2 class="title sm">Log food</h2><label class="small muted">at <select id="lg-h" aria-label="Time">${Array.from({ length: 19 }, (_, i) => i + 5).map((h) => `<option value="${h}" ${h === LG.h ? "selected" : ""}>${fmtH(h)}</option>`).join("")}</select></label></div><div id="lg-plate" style="margin-top:8px">${plateHtml()}</div><div class="ribbon" role="tablist">${[["search", "Search"], ["scan", "Scan"], ["quick", "Quick add"], ["recent", "Recent"]].map(([k, l]) => `<button type="button" role="tab" aria-selected="${LG.mode === k}" class="${LG.mode === k ? "on" : ""}" data-do="lgmode:${k}">${RIB[k]}${l}</button>`).join("")}</div><div class="lg-scroll" id="lg-body"></div>`, "full");
  const b = $("#lg-body"), meals = D.playlists.filter((p) => p.type === "meal");
  if (LG.mode === "search") { b.innerHTML = `<input id="fs" type="search" placeholder="Search foods, brands, restaurants" autocomplete="off" aria-label="Search food" class="searchbox"><div id="fs-results" style="margin-top:6px"></div>${FS_CREDIT}`; foodSearch(); setTimeout(() => $("#fs")?.focus(), 60); }
  else if (LG.mode === "recent") b.innerHTML = `${meals.length ? `<div class="grouph">Saved meals</div>${meals.map((m) => `<div class="fr"><button class="fr-main" type="button" data-do="mealplate:${m.id}"><span class="name">${esc(m.name)}</span><span class="sub num">${plural(m.foods.length, "food")} · ${totals(m.foods).k} kcal</span></button>${B(`mealdel:${m.id}`, "×", { cls: "plus", attr: `aria-label="Delete ${esc(m.name)}"`, style: "background:var(--raised);color:var(--muted)" })}${B(`mealplate:${m.id}`, "+", { cls: "plus", attr: `aria-label="Add ${esc(m.name)} to plate"` })}</div>`).join("")}` : ""}<div class="grouph">Foods you log</div>${recentFoods().map((x, i) => frRow(x, `rc:${i}`, `plusrc:${i}`)).join("") || empty("No foods yet", "Foods you log show up here so you can add them fast.")}`;
  else if (LG.mode === "quick") b.innerHTML = `<p class="small muted">Know the numbers? Type them in.</p><div class="grid2" style="margin-top:10px">${[["k", "Calories"], ["p", "Protein (g)"], ["f", "Fat (g)"], ["c", "Carbs (g)"]].map(([k, l]) => `<label class="field"><span>${l}</span><input data-qa="${k}" inputmode="decimal" placeholder="0"></label>`).join("")}</div><label class="field" style="margin-top:10px"><span>Name (optional)</span><input data-qa="n" placeholder="e.g. Lunch out"></label><div class="grid2" style="margin-top:12px">${B("qa:plate", "Add to plate")}${B("qa:log", "Log now", { cls: "btn gold" })}</div>`;
  else scanSheet();
}
function recentFoods() { const seen = new Map(); [...D.foods].sort((a, b) => (a.date === b.date ? (b.at || 0) - (a.at || 0) : a.date === "undated" ? 1 : b.date === "undated" ? -1 : a.date < b.date ? 1 : -1)).forEach((x) => { if (!seen.has(x.n)) seen.set(x.n, x); }); return [...seen.values()].slice(0, 20); }
const frRow = (x, main, plus) => `<div class="fr"><button class="fr-main" type="button" data-do="${main}"><span class="name">${esc(x.n)}</span><span class="sub num">${x.serving ? `${esc(x.serving)} · ` : ""}${x.k} kcal · P ${x.p ?? "–"} · F ${x.f ?? "–"} · C ${x.c ?? "–"}</span></button>${B(plus, "+", { cls: "plus", attr: `aria-label="Add ${esc(x.n)} to plate"` })}</div>`;
const cleanFood = (x) => ({ n: String(x.n).slice(0, 120), k: Math.round(x.k || 0), p: Math.round(x.p || 0), c: Math.round(x.c || 0), f: Math.round(x.f || 0) });
function addToPlate(x) { LG ||= newLG(); LG.plate.push(cleanFood(x)); const p = $("#lg-plate"); if (p) p.innerHTML = plateHtml(); toast(`Added: ${x.n}`); }
function logFoods(list) { LG ||= newLG(); list.forEach((x, i) => put("foods", { id: uid("f") + i, date: FD || today(), at: Date.now(), h: LG.h, ...cleanFood(x) })); }
const fromLive = (f) => ({ n: f.brand ? `${f.name} (${f.brand})` : f.name, k: f.kcal ?? 0, p: f.protein ?? 0, c: f.carbs ?? 0, f: f.fat ?? 0, serving: f.serving }), fromRow = (r) => ({ n: r[0], k: r[1], p: r[2], c: r[3], f: r[4] });
// FatSecret through /api/food. No server or no internet: a short list of common foods.
const FOOD_API = CAN_EMBED ? "/api/food" : null;
let FOOD_LIVE = !!FOOD_API, LIVE = [], searchTimer = null, searchSeq = 0;
const FS_CREDIT = `<p class="credit" style="margin-top:8px"><a href="https://www.fatsecret.com" target="_blank" rel="noopener">Powered by fatsecret</a></p>`;
async function foodApi(params) {
  let r; try { r = await fetch(`${FOOD_API}?${new URLSearchParams(params)}`); } catch { throw new Error("offline"); }
  if (!/json/.test(r.headers.get("content-type") || "")) { FOOD_LIVE = false; throw new Error("offline"); }
  const j = await r.json().catch(() => ({})); if (r.status === 503) { FOOD_LIVE = false; throw new Error("offline"); }
  if (!r.ok) throw new Error(j.error || "Food lookup didn't work. Try again."); return j;
}
function basicResults(q, note) {
  const box = $("#fs-results"); if (!box) return;
  if (q.trim().length < 2) { const r = recentFoods().slice(0, 6); box.innerHTML = r.length ? `<div class="grouph">Foods you log</div>${r.map((x, i) => frRow(x, `rc:${i}`, `plusrc:${i}`)).join("")}` : `<p class="small muted" style="padding:12px 0">Type a food to search.</p>`; return; }
  const words = q.trim().toLowerCase().split(/\s+/), hits = FOODS.filter((f) => words.every((w) => f[0].toLowerCase().includes(w)));
  box.innerHTML = (note ? `<p class="small muted" style="padding:8px 0 0">${note}</p>` : "") + (hits.length ? `<div class="grouph">Common foods</div>${hits.slice(0, 12).map((f) => frRow(fromRow(f), `food:${FOODS.indexOf(f)}`, `plusfood:${FOODS.indexOf(f)}`)).join("")}` : `<p class="small muted" style="padding:12px 0">No match for "${esc(q)}" in the short list. Use Quick add.</p>`);
}
function foodSearch() {
  const q = $("#fs")?.value || "", box = $("#fs-results"); if (!box) return;
  clearTimeout(searchTimer); const seq = ++searchSeq;
  if (!FOOD_API || q.trim().length < 2) return basicResults(q);
  box.innerHTML = `<p class="small muted" style="padding:12px 0">Searching…</p>`;
  searchTimer = setTimeout(async () => {
    try {
      const d = await foodApi({ q }); if (seq !== searchSeq || !$("#fs-results")) return; LIVE = d.foods || [];
      const hist = recentFoods().map((x, i) => ({ x, i })).filter(({ x }) => x.n.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 3), grp = (title, arr) => (arr.length ? `<div class="grouph">${title}</div>${arr.map(({ f, i }) => frRow(fromLive(f), `lf:${i}`, `pluslf:${i}`)).join("")}` : ""), all = LIVE.map((f, i) => ({ f, i }));
      $("#fs-results").innerHTML = (hist.length ? `<div class="grouph">From your history</div>${hist.map(({ x, i }) => frRow(x, `rc:${i}`, `plusrc:${i}`)).join("")}` : "") + grp("Common", all.filter(({ f }) => !f.brand)) + grp("Brands", all.filter(({ f }) => f.brand)) || `<p class="small muted" style="padding:12px 0">No foods found for "${esc(q)}".</p>`;
    } catch (e) { if (seq !== searchSeq) return; if (e.message === "offline") return basicResults(q, "Food search needs the internet. Here's a short list."); box.innerHTML = `<p class="small muted" style="padding:12px 0">${esc(e.message)}</p>`; }
  }, 300);
}
let PICK = null;
function foodSheet(f, label = "Add food", servings = null) {
  LG ||= newLG(); PICK = { f, servings: 1, name: f[0], options: servings, pick: 0 };
  sheet(`<div class="row between">${B("lgback", "‹ Back", { cls: "linkbtn" })}<span class="eyebrow">${esc(label)}</span></div><h2 class="title sm" style="margin-top:6px">${esc(f[0])}</h2>${servings && servings.length > 1 ? `<div class="field" style="margin-top:10px"><span>Serving size</span><div class="chips">${servings.slice(0, 6).map((s, i) => B(`sv:${i}`, esc(s.serving), { cls: `chip ${i === 0 ? "on" : ""}` })).join("")}</div></div>` : servings?.[0] ? `<p class="small muted" style="margin-top:6px">Per ${esc(servings[0].serving)}</p>` : ""}
    <div class="field" style="margin-top:12px"><span>Amount</span><div class="amt">${B("serv:-1", "−", { cls: "", attr: 'aria-label="Less"' })}<input id="amt" inputmode="decimal" value="1" aria-label="Number of servings">${B("serv:1", "+", { cls: "", attr: 'aria-label="More"' })}</div></div><div class="grid3" id="food-macros" style="margin:14px 0 4px"></div><div class="eyebrow" style="margin-top:10px">What it does to your day</div><div id="food-impact"></div><div class="grid2" style="margin-top:14px">${B("toplate", "Add to plate")}${B("lognow", "Log now", { cls: "btn gold" })}</div>${FS_CREDIT}`);
  drawMacros();
}
const picked = () => { const { f, servings: s } = PICK, r = (v) => Math.round(v * s); return { n: `${f[0]}${PICK.options ? `, ${PICK.options[PICK.pick || 0]?.serving || ""}` : ""}${s !== 1 ? ` × ${s}` : ""}`, k: r(f[1]), p: r(f[2]), c: r(f[3]), f: r(f[4]) }; };
function drawMacros() { const x = picked(), t = targets(FD || today()), d = totals([...foodsOn(FD || today()), ...(LG?.plate || [])]), a = $("#amt"); if (a && document.activeElement !== a) a.value = PICK.servings; $("#food-macros").innerHTML = stat("kcal", x.k) + stat("Protein", `${x.p} g`) + stat("Fat · Carbs", `${x.f} · ${x.c}`); $("#food-impact").innerHTML = macroBar("Calories", d.k, t.kcal, "var(--c-kcal)", x.k) + macroBar("Protein", d.p, t.protein, "var(--c-p)", x.p) + macroBar("Fat", d.f, t.fat, "var(--c-f)", x.f) + macroBar("Carbs", d.c, t.carbs, "var(--c-c)", x.c); }
const asRow = (name, s) => [name, s.kcal ?? 0, s.protein ?? 0, s.carbs ?? 0, s.fat ?? 0];
async function openLive(id, label) { sheet(`<p class="small muted">Loading…</p>`); try { const d = await foodApi({ id }); foodSheet(asRow(d.brand ? `${d.name} (${d.brand})` : d.name, d.servings[0] || {}), label, d.servings); } catch (e) { sheet(`<p class="alert">${esc(e.message === "offline" ? "Food lookup needs the internet." : e.message)}</p>${FS_CREDIT}`); } }
function entrySheet(id) { const x = D.foods.find((f) => f.id === id); if (!x) return; sheet(`<div class="eyebrow">${fmtH(x.h)}</div><h2 class="title sm">${esc(x.n)}</h2><div class="grid3" style="margin:12px 0">${stat("kcal", x.k)}${stat("Protein", `${x.p} g`)}${stat("Fat · Carbs", `${x.f} · ${x.c}`)}</div><div class="grid2">${B(`copyfood:${id}`, "Log again now")}${B(`delfood:${id}`, "Remove", { style: "color:var(--heat)" })}</div>`); }
const FOODS = [["Chicken breast, grilled, 4 oz", 187, 35, 0, 4], ["Chicken breast, raw, 4 oz", 136, 26, 0, 3], ["Rotisserie chicken breast, 3 oz", 140, 25, 0, 4], ["Chicken thigh, roasted, 3 oz", 179, 22, 0, 9], ["Ground beef 90% lean, cooked, 4 oz", 245, 30, 0, 13], ["Salmon, baked, 4 oz", 233, 25, 0, 14], ["Tuna, canned in water, 3 oz", 99, 22, 0, 1], ["Shrimp, cooked, 3 oz", 84, 20, 0, 0], ["Turkey breast, deli, 2 oz", 60, 12, 2, 1], ["Egg, large, whole", 72, 6, 0, 5], ["Egg whites, 1/2 cup", 63, 13, 1, 0], ["Greek yogurt, plain nonfat, 1 cup", 130, 23, 9, 0], ["Cottage cheese 2%, 1/2 cup", 92, 12, 5, 3], ["Milk 2%, 1 cup", 122, 8, 12, 5], ["Whey protein, 1 scoop", 120, 24, 3, 1], ["Cheddar cheese, 1 oz", 114, 7, 0, 9], ["White rice, cooked, 1 cup", 205, 4, 45, 0], ["Brown rice, cooked, 1 cup", 218, 5, 46, 2], ["Oats, dry, 1/2 cup", 150, 5, 27, 3], ["Whole wheat bread, 1 slice", 81, 4, 14, 1], ["Pasta, cooked, 1 cup", 221, 8, 43, 1], ["Sweet potato, baked, medium", 103, 2, 24, 0], ["Potato, baked, medium", 161, 4, 37, 0], ["Tortilla, flour, 8 in", 146, 4, 25, 4], ["Banana, medium", 105, 1, 27, 0], ["Apple, medium", 95, 0, 25, 0], ["Blueberries, 1 cup", 84, 1, 21, 0], ["Strawberries, 1 cup", 49, 1, 12, 0], ["Orange, medium", 62, 1, 15, 0], ["Broccoli, 1 cup", 31, 3, 6, 0], ["Spinach, raw, 2 cups", 14, 2, 2, 0], ["Mixed salad greens, 2 cups", 18, 2, 3, 0], ["Avocado, half", 120, 2, 6, 11], ["Peanut butter, 2 tbsp", 190, 8, 7, 16], ["Almonds, 1 oz", 164, 6, 6, 14], ["Olive oil, 1 tbsp", 119, 0, 0, 14], ["Granola, 1/4 cup", 140, 3, 20, 5], ["Protein bar", 200, 20, 22, 7], ["Black beans, 1/2 cup", 114, 8, 20, 0], ["Hummus, 2 tbsp", 70, 2, 4, 5]];
// Barcode: phone camera (BarcodeDetector where the browser has it, ZXing otherwise) or type the numbers.
let CAM = null;
function stopCam() { try { CAM?.reader?.reset?.(); CAM?.stream?.getTracks().forEach((t) => t.stop()); clearInterval(CAM?.timer); } catch {} CAM = null; }
const loadZXing = () => (window.ZXing ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js"; s.onload = ok; s.onerror = no; document.head.append(s); }));
async function lookupBarcode(code) { stopCam(); sheet(`<p class="small muted">Looking up ${esc(code)}…</p>`); try { const d = await foodApi({ barcode: code }); if (!d.found) return sheet(`<h2 class="title sm">Not found</h2><p class="small muted" style="margin:6px 0 12px">Barcode ${esc(code)} isn't in the food list yet. Search for it by name.</p>${B("lgmode:search", "Search food", { cls: "btn primary block" })}${FS_CREDIT}`); foodSheet(asRow(d.brand ? `${d.name} (${d.brand})` : d.name, d.servings[0] || {}), "Scanned", d.servings); } catch (e) { sheet(`<p class="alert">${esc(e.message === "offline" ? "Scanning needs the internet." : e.message)}</p>${FS_CREDIT}`); } }
async function scanSheet() {
  if (!FOOD_API || navigator.onLine === false) return sheet(`${B("lgback:search", "‹ Back", { cls: "linkbtn" })}<h2 class="title sm">Scan barcode</h2><p class="small muted" style="margin:8px 0">Scanning needs the internet. You can use Quick add for now.</p>${FS_CREDIT}`);
  sheet(`${B("lgback:search", "‹ Back", { cls: "linkbtn" })}<h2 class="title sm">Scan barcode</h2><p class="small muted" style="margin:4px 0 10px">Point your camera at the barcode.</p><div class="scan" style="width:100%"><video id="cam" playsinline muted style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"></video><span class="frame" style="position:relative"><span class="laser"></span></span></div><p class="small muted" id="cam-msg" style="margin-top:8px"></p><div class="row" style="margin-top:8px"><label class="field" style="flex:1"><span>Or type the numbers</span><input id="bc" inputmode="numeric" placeholder="e.g. 012345678905"></label>${B("bc", "Look up", { cls: "btn primary", style: "align-self:end" })}</div>${FS_CREDIT}`);
  const v = $("#cam"), msg = $("#cam-msg");
  if (!navigator.mediaDevices?.getUserMedia) { msg.textContent = "This browser can't use the camera. Type the numbers instead."; return; }
  try {
    if ("BarcodeDetector" in window) { const det = new BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] }), stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }); if (!$("#cam")) return stream.getTracks().forEach((t) => t.stop()); CAM = { stream }; v.srcObject = stream; await v.play(); CAM.timer = setInterval(async () => { try { const r = await det.detect(v); if (r[0]?.rawValue) lookupBarcode(r[0].rawValue); } catch {} }, 350); }
    else { await loadZXing(); if (!$("#cam")) return; const reader = new window.ZXing.BrowserMultiFormatReader(); CAM = { reader }; reader.decodeFromVideoDevice(null, v, (res) => { if (res && CAM) lookupBarcode(res.getText()); }); }
  } catch { stopCam(); msg.textContent = "Camera didn't start. Allow the camera, or type the numbers."; }
}

// ---------- More: library, saved lists, settings ----------
const PATTERNS = [["squat", "Squat"], ["hinge", "Hinge"], ["lunge", "Lunge"], ["push_horizontal", "Push"], ["push_vertical", "Overhead"], ["pull_horizontal", "Row"], ["pull_vertical", "Pull-up"], ["core", "Core"], ["carry", "Carry"], ["plyo_agility", "Speed"], ["isolation", "Arms + more"], ["warmup_mobility", "Warm-up"], ["stretch", "Stretch"], ["foam_roll", "Foam roll"], ["cardio", "Cardio"]];
const exItem = (e, extra = "") => `<div class="mv"><button class="thumb" type="button" data-do="ex:${e.id}" aria-label="Watch ${esc(e.name)}"${thumbBg(e)}>${esc(initials(e.name))}</button><button class="grow" type="button" data-do="ex:${e.id}"><span class="name">${esc(e.name)}</span><span class="sub">${esc(e.muscles_primary.join(", "))} · ${esc(e.equipment.map(nice).join(", "))}</span></button>${extra}</div>`;
const opt = (act, list, cur) => `<div class="chips">${list.map(([v, l]) => B(`${act}:${v}`, l, { cls: `chip ${String(cur) === String(v) ? "on" : ""}`, attr: `aria-pressed="${String(cur) === String(v)}"` })).join("")}</div>`;
let ERASE = 0;
function enginePlaylists() { const g = G(), out = []; [...(g.pastBlocks || []), g.block].forEach((b) => Object.entries(b.plan).forEach(([key, items]) => { if (items.length) out.push({ label: `${b.phase === "foundation" ? "Foundation" : `Block ${b.n}`} · ${E.nameOf(key)}`, ids: items.map((i) => i.id) }); })); return out.reverse(); }
function renderMore() {
  const p = P(), f = renderMore.filter || "squat", c = ctx(), eng = enginePlaylists();
  $("#app").innerHTML = `${topbar("Library and settings", "More")}<div class="stack">
    <section class="card"><div class="row between"><b>Saved lists</b>${B("newlist", "+ New list", { cls: "chip" })}</div><div class="list" style="margin-top:6px">${lists().map((l) => `<button class="item" type="button" data-do="list:${l.id}"><span class="thumb">${esc(initials(l.name))}</span><span class="grow"><span class="name">${esc(l.name)}</span><br><span class="sub">${l.ids.length ? `${l.ids.length} saved · ${esc(l.ids.slice(0, 3).map((id) => BY[id]?.name).filter(Boolean).join(", "))}` : "Empty. Tap Save on any move."}</span></span></button>`).join("") || empty("No lists yet", "Tap Save on any move to start one.")}</div></section>
    <details class="card more"><summary>Your program workouts</summary><div class="list" style="margin-top:6px">${eng.map((x, i) => `<button class="item" type="button" data-do="englist:${i}"><span class="grow"><span class="name">${esc(x.label)}</span><br><span class="sub">${plural(x.ids.length, "move")}</span></span></button>`).join("")}</div></details>
    <details class="card more"><summary>All exercises</summary><div class="chips" style="margin:10px 0 4px">${PATTERNS.map(([k, l]) => B(`filter:${k}`, l, { cls: `chip ${f === k ? "on" : ""}` })).join("")}</div><div>${EX.filter((e) => e.pattern === f).sort((a, b) => a.level - b.level).map((e) => exItem(e)).join("")}</div></details>
    <div class="sec-h"><h2>Settings</h2></div>
    <details class="card more"><summary>Training</summary><div class="stack" style="margin-top:10px">
      <div class="field"><span>Days a week</span>${opt("setdays", [2, 3, 4, 5, 6].map((n) => [n, n]), p.days)}</div><div class="field"><span>Time per workout</span>${opt("setmin", [30, 45, 60, 75].map((n) => [n, `${n} min`]), p.minutes)}</div>
      <div class="field"><span>Where you train</span>${opt("setequip", Object.entries(EQUIP_LABEL), p.equip)}${p.equip === "custom" ? `<div class="chips" style="margin-top:6px">${E.ALL_EQUIPMENT.filter((q) => q !== "bodyweight").map((q) => B(`eqtoggle:${q}`, nice(q), { cls: `chip ${(p.equipList || []).includes(q) ? "on" : ""}`, attr: `aria-pressed="${(p.equipList || []).includes(q)}"` })).join("")}</div>` : ""}</div>
      ${p.goal === "performance" ? `<div class="field"><span>Season</span>${opt("setseason", [["off", "Off"], ["pre", "Pre"], ["in", "In"], ["post", "Post"]], p.season)}</div>` : ""}
      <div class="field"><span>Plan style</span>${opt("setplan", [["structure", "Set plan"], ["both", "Either"], ["flexibility", "Let me swap"]], p.prefPlan)}</div>
      <div class="field"><span>Cardio style</span>${opt("setstress", [["calm", "Calm"], ["both", "Mix"], ["loud", "Loud"]], p.prefStress)}</div></div></details>
    <details class="card more"><summary>Health and pain</summary><div class="stack" style="margin-top:10px"><p class="small muted">Moves that bother these areas stay out of your plan. Tap to add, tap again when it feels better.</p><div class="chips">${E.PAIN_AREAS.map((a) => { const on = c.pain.includes(a); return B(`painmap:${a}`, AREA(a), { cls: `chip ${on ? "on" : ""}`, attr: `aria-pressed="${on}"` }); }).join("")}</div>${c.blocked ? B("clearsheet", "My doctor cleared me", { cls: "btn block" }) : ""}${B("parq", "My health changed", { cls: "btn block" })}<p class="tiny muted">Last health check: ${I().ackDate ? fmtDate(I().ackDate, { month: "short", day: "numeric", year: "numeric" }) : "none"}</p></div></details>
    <details class="card more"><summary>Moves you hid (${(p.hidden || []).length})</summary>${(p.hidden || []).length ? p.hidden.map((id) => BY[id]).filter(Boolean).map((e) => exItem(e, B(`unhide:${e.id}`, "Bring back", { cls: "chip" }))).join("") : `<p class="small muted" style="margin-top:8px">None. Tap "Don't show me this" on any move.</p>`}<label class="field" style="margin-top:10px"><span>Leave out more, in your own words</span><input id="dis-more" placeholder="e.g. burpees, jumping, kettlebells"></label>${B("dislikemore", "Find them", { cls: "btn", style: "margin-top:8px" })}</details>
    <section class="card"><b>Your data</b><p class="small muted" style="margin:6px 0 10px">${MODE === "sample" ? "This is the sample member. Nothing here is yours." : STORE ? "Saved in your account and on this phone. A backup file is yours to keep." : DB.kind === "memory" ? "This browser is blocking storage. Download a backup before you close it." : "Saved on this device only. Download a backup so you never lose it."}</p><div class="stack" style="gap:8px">${B("backup", "Download a backup", { cls: "btn block" })}${STORE && MODE === "real" ? "" : `<label class="btn block filebtn">Restore from a backup<input type="file" accept="application/json,.json" data-restore class="sr"></label>`}
      ${ERASE ? `<div class="alert"><b>Erase everything?</b><p class="small" style="margin:4px 0 10px">${MODE === "sample" ? "This clears the sample member only. Your own data stays." : STORE ? "Every workout, weight, photo and answer is deleted from your account, on every device. This can't be undone." : "Every workout, weight, photo and answer on this device is deleted. This can't be undone."}</p><div class="grid2">${B("erase:0", "Cancel")}${B("erase:2", "Yes, erase it", { style: "background:var(--heat);color:#fff;border-color:transparent" })}</div></div>` : B("erase:1", "Erase everything", { cls: "btn block", style: "color:var(--heat)" })}</div></section>
    ${STORE && MODE === "real" ? `<section class="card"><b>Account</b><div id="unsent" class="small muted" style="margin-top:6px">Checking what's been sent…</div><div class="stack" style="gap:8px;margin-top:8px">${B("signout", "Sign out", { cls: "btn block" })}${B("account:delete-account", "Delete account", { cls: "btn block", style: "color:var(--heat)" })}</div></section>` : ""}
    ${B("redo", "Redo sign-up", { cls: "btn block" })}${MODE === "sample" ? B("exitsample", "Exit sample", { cls: "btn block" }) : B("sample", "See a sample member", { cls: "btn block" })}
    <p class="tiny muted" style="text-align:center">${esc(NOTMED)}</p><p class="tiny muted" style="text-align:center">Elite Fitness · preview build</p></div>`;
  drawUnsent();
}
const KIND = { profile: "Profile", intake: "Sign-up answers", tests: "Test", program: "Program", sessions: "Workout", sets: "Set", checkins: "Check-in", weighins: "Weigh-in", foods: "Food", playlists: "List", photos: "Photo", notes: "Note" };
async function drawUnsent() {
  const el = $("#unsent"); if (!el || !STORE) return;
  let s; try { s = await STORE.status(); } catch { return; }
  if (!$("#unsent")) return;
  $("#unsent").innerHTML = !s.waiting && !s.stuck.length ? `<span class="pill ok">All sent</span>` : `<b style="color:var(--ink)">${s.waiting ? `${plural(s.waiting, "record")} waiting to send. ` : ""}${s.stuck.length ? `${plural(s.stuck.length, "record")} stuck.` : ""}</b><p class="tiny">Not safe in your account yet. Don't erase this phone.</p>${s.stuck.length ? `<div class="list">${s.stuck.slice(0, 10).map((x) => `<div class="item"><span class="grow"><span class="name">${KIND[x.c] || esc(x.c)}</span><br><span class="sub">${esc(x.id)}: ${esc(x.error || "could not send")}</span></span></div>`).join("")}</div>` : ""}${B("sendnow", "Send now", { cls: "btn block", style: "margin-top:6px" })}`;
}
function rebuild(mode) { // goal, days, minutes or season changed: new workouts for this block. Anything else: replace only what no longer fits.
  const g = structuredClone(G()), c = ctx(); if (g.done) return;
  if (mode === "refit") g.block = { ...E.refitBlock(g.block, c) };
  else { g.goal = P().goal; g.days = P().days; g.season = P().season; if (g.phase !== "foundation") g.phase = P().goal; g.block = { ...E.buildBlock({ ...c, phase: g.phase }, { n: g.block.n, phase: g.phase, days: g.days }), startDate: g.block.startDate }; if (mode === "split") { g.pos.idx = 0; g.pos.weekStart = today(); } else g.pos.idx = Math.min(g.pos.idx, g.block.keys.length - 1); }
  putProgram(g);
}

// ---------- Recheck, results, health check ----------
let RC = null;
function renderRecheck() {
  const g = G(), kind = g.pending || (latestTest() ? "extra" : "start"), prev = latestTest(); if (ctx().blocked) { toast("Tests wait until your doctor clears you."); return go("today"); }
  RC ||= { push: "", core: "", pull: "", squat: [], meas: {}, lb: "" };
  const n = (k, l, h) => `<label class="field"><span>${l}</span><input data-rc="${k}" inputmode="numeric" value="${esc(RC[k])}"><span class="tiny muted" style="font-weight:600">${prev && k !== "lb" ? `Last: ${prev[k]}` : h}</span></label>`;
  $("#app").innerHTML = `${B("backtoday", "‹ Back", { cls: "linkbtn" })}<div class="eyebrow">${{ foundation: "Foundation check", block: "End of block", final: "End of program", start: "Starting test", extra: "Test" }[kind]}</div><h1 class="title">Recheck</h1><p class="small muted" style="margin:6px 0 12px">Warm up first. Stop if anything hurts.</p><div class="stack">
    <div class="grid2">${n("push", "Push-ups", "Most with good form")}${n("core", "Plank (seconds)", "Good form")}${n("pull", "Pull-ups", "0 is fine")}${n("lb", "Body weight (lb)", "Morning, before eating")}</div>
    <div class="field"><span>Squat check: 5 squats, arms overhead. Tap what you see.</span><div class="chips">${SQUAT.map(([k, l]) => B(`rcsq:${k}`, l, { cls: `chip ${RC.squat.includes(k) ? "on" : ""}`, attr: `aria-pressed="${RC.squat.includes(k)}"` })).join("")}</div></div>
    <div class="field"><span>Measurements (inches)</span><div class="grid3">${["waist", "hip", "chest", "arm", "thigh"].map((k) => `<label class="field"><span class="tiny">${k[0].toUpperCase() + k.slice(1)}</span><input data-rcm="${k}" inputmode="decimal" value="${esc(RC.meas[k] || "")}"></label>`).join("")}</div></div>
    <div class="field"><span>Photos. ${PRIVATE}</span><div class="grid3">${["front", "back", "side"].map((k) => { const ph = D.photos.find((x) => x.id === `${today()}-${k}`); return `<label class="photo-in"><input type="file" accept="image/*" data-photonow="${k}" class="sr">${ph ? `<img data-pid="${ph.id}" alt="${k} photo">` : `<span>+ ${k}</span>`}</label>`; }).join("")}</div></div>
    ${B("rcsave", "Save", { cls: "btn gold block big" })}</div>`;
  paintPhotos();
}
const SQUAT = [["knees_cave", "Knees cave in"], ["heels_lift", "Heels lift"], ["arms_fall", "Arms fall forward"], ["forward_lean", "Big forward lean"], ["low_back_arch", "Low back arches"]];
const readRC = () => { $$("[data-rc]").forEach((e) => (RC[e.dataset.rc] = e.value)); $$("[data-rcm]").forEach((e) => (RC.meas[e.dataset.rcm] = e.value)); };
function saveRecheck() {
  readRC(); const r = RC;
  if (r.push === "" || r.core === "" || r.pull === "") return toast("Fill in push-ups, plank and pull-ups. 0 is fine.");
  if (![["push", 300], ["core", 1200], ["pull", 100]].every(([k, m]) => num(r[k]) >= 0 && num(r[k]) <= m)) return toast("Check your numbers.");
  const lb = num(r.lb); if (r.lb !== "" && !(lb >= 60 && lb <= 800)) return toast("Check your weight.");
  const test = { id: latestTest() ? `t-${today()}` : "start", kind: latestTest() ? "recheck" : "start", date: today(), push: num(r.push), core: num(r.core), pull: num(r.pull), squat: r.squat, meas: Object.fromEntries(Object.entries(r.meas).filter(([, v]) => num(v) > 0).map(([k, v]) => [k, num(v)])) };
  const isStart = test.id === "start"; put("tests", test); if (lb) put("weighins", { id: today(), date: today(), lb }); RC = null;
  if (G().pending) return finishPending(test);
  if (isStart && G().phase === "foundation" && !G().done) { // real levels now: Foundation may not be needed, and the picks can change
    if (G().weeks > 2 && !E.needsFoundation(P(), I(), test)) putProgram(E.rollBlock(G(), ctx(), today(), D.sets, P().goal)); else rebuild("days");
  }
  go("today"); toast("Saved.");
}
function finishPending(test) {
  const g = G(), kind = g.pending, c = ctx(), report = kind === "foundation" ? null : E.blockReport({ program: g, blockN: g.block.n, sets: D.sets, sessions: liveSessions(), tests: D.tests.filter((t) => !t.skipped), BY, from: g.block.startDate, to: today() });
  if (report) putNote({ type: "block_report", title: kind === "final" ? "Final report" : `Block ${g.block.n}`, report });
  const n = E.resolvePending(g, c, { test, date: today(), sets: D.sets }); putProgram(n);
  if (kind === "final") return go("results");
  go("today");
  const moved = kind === "foundation" && n.phase !== "foundation", tst = test || latestTest();
  sheet(kind === "foundation" ? (moved ? `<div class="okcheck" style="margin:0 auto 10px">${CHECK}</div><h2 class="title sm" style="text-align:center">You moved up</h2><p class="small" style="margin:8px 0;text-align:center">Foundation is done. Your ${esc(E.GOALS[P().goal].label.toLowerCase())} program starts now with new workouts.</p>` : `<h2 class="title sm">One more week of Foundation</h2><p class="small" style="margin:8px 0">Still to go: ${esc([tst && tst.push >= 10 ? "" : "10 push-ups", tst && tst.core >= 60 ? "" : "60-second plank", tst && !(tst.squat || []).length ? "" : "a clean squat check"].filter(Boolean).join(", "))}.</p>`)
    : `<div class="eyebrow">Block ${g.block.n} report</div><h2 class="title sm">New workouts are ready</h2>${reportHtml({ title: "What you did", date: today(), report })}<p class="small muted">Main lifts that are still going up stay. Most of the rest is new.</p>`);
  $(".sheet")?.insertAdjacentHTML("beforeend", B("close", "Let's go", { cls: "btn gold block", style: "margin-top:12px" }));
}
let NEXT = null;
function renderResults() {
  const g = G(), n = D.notes.filter((x) => x.type === "block_report").sort((a, b) => (a.date < b.date ? -1 : 1)).pop(), mine = liveSessions().filter((s) => s.programNo === g.no && s.kind === "program" && ["done", "partly"].includes(s.status)), sets = D.sets.filter((s) => s.programNo === g.no && !s.imported), lifts = [...new Set(sets.filter((s) => +s.w > 0 && !s.circuit).map((s) => s.exId))].map((id) => ({ id, ser: E.liftSeries(id, sets).filter((x) => !x.deload) })).filter((x) => x.ser.length > 1).map((x) => ({ name: BY[x.id].name, a: x.ser[0].e1, b: x.ser[x.ser.length - 1].e1 })).sort((a, b) => b.b / b.a - a.b / a.a), w = weighIns();
  NEXT ||= { goal: P().goal, weeks: 12 };
  $("#app").innerHTML = `${B("backtoday", "‹ Back", { cls: "linkbtn" })}<div class="eyebrow">${g.weeks} weeks</div><h1 class="title">Your results</h1><div class="stack" style="margin-top:12px"><section class="card"><div class="grid3">${stat("Workouts", mine.length)}${stat("Records", E.records(D.sets, BY).filter((r) => mine.some((s) => s.id === r.sessionId)).length)}${w.length > 1 ? stat("Weight", `${(w[w.length - 1].lb - w[0].lb > 0 ? "+" : "")}${(w[w.length - 1].lb - w[0].lb).toFixed(1)}`, "lb") : stat("Minutes", mine.reduce((a, s) => a + s.minutes, 0))}</div></section>
    ${lifts.length ? `<section class="card"><b>Lifts (estimated max)</b><div class="list">${lifts.slice(0, 8).map((l) => `<div class="item"><span class="grow">${esc(l.name)}</span><span class="num small muted">${l.a} → ${l.b} lb</span><b class="num" style="color:var(--ok)">${l.b >= l.a ? "+" : ""}${Math.round((l.b / l.a - 1) * 100)}%</b></div>`).join("")}</div></section>` : ""}${n?.report.testAfter ? `<section class="card">${reportHtml(n)}</section>` : ""}
    ${g.done ? `<section class="card"><b>Start your next program</b><div class="field" style="margin-top:10px"><span>Goal</span>${opt("nextgoal", PROGRAMS.map(([k, l]) => [k, l]), NEXT.goal)}</div><div class="field" style="margin-top:10px"><span>Length</span>${opt("nextweeks", [4, 6, 8, 12].map((x) => [x, `${x} weeks`]), NEXT.weeks)}</div>${B("startnext", "Start", { cls: "btn gold block big", style: "margin-top:12px" })}</section>` : ""}</div>`;
}
let PQ = null;
const readPQ = () => { PQ.ack = $("#ack")?.checked || false; PQ.ackName = $("#ackname")?.value || ""; };
function renderParq() {
  PQ ||= { parq: Array(7).fill(null), ack: false, ackName: "" };
  const yes = PQ.parq.some((x) => x === true);
  $("#app").innerHTML = `${B("backtoday", "‹ Back", { cls: "linkbtn" })}<h1 class="title">Health check</h1><p class="small muted" style="margin:6px 0">Your health may have changed. Answer these again.</p>${ynList(PARQ, PQ.parq, "pq")}${yes ? YESBOX : ""}${DELAY}${ackBox(PQ.ack, PQ.ackName)}${B("pqsave", "Save", { cls: "btn gold block big", style: "margin-top:14px" })}`;
}

// ---------- Sign-up: the ISSA forms, in order ----------
const PARQ = ["Has your doctor ever diagnosed you with a heart condition AND told you to only do physical activity they can supervise?", "Does your doctor currently prescribe you drugs for your blood pressure or heart condition?", "Do you feel chest pain during physical activity?", "Do you lose your balance due to dizziness OR have you lost consciousness in the last 12 months?", "Do you have a bone, joint, or soft tissue problem that may be irritated by physical activity?", "In the past 30 days have you had chest pain at any point?", "Do you have any other reason to NOT do physical activity?"];
const HISTORY = ["Has a doctor diagnosed you with a heart condition?", "Have you ever had angina pectoris, sharp pain, or heavy pressure in your chest as a result of exercise, walking, or other physical activity such as climbing stairs? (Not including the normal out of breath feeling that results from normal activity)", "Do you experience any sharp pain or extreme tightness in your chest in cold temperatures?", "Have you ever had a real or suspected heart attack, coronary occlusion, myocardial infarction, coronary insufficiency, or thrombosis?", "Have you ever had rheumatic fever?", "Do you have or have you had diabetes, hypertension, or high blood pressure?", "Have you ever or do you take medications or been on a special diet to lower your cholesterol?", "Have you ever taken digitalis, quinine, or any other drug for your heart?", "Do you have a physical condition, impairment or disability, including a joint or muscle problem, that should be considered before you begin a fitness program?"];
const YESBOX = `<div class="alert" style="margin-top:10px"><b>You answered YES.</b> Talk to your doctor BEFORE you begin physical activity and BEFORE completing any fitness assessments. Find out what activity you're cleared for. You can finish sign-up now. Testing and hard training stay locked until you tell us your doctor cleared you.</div>`;
const DELAY = `<div class="card" style="margin-top:12px;background:var(--food-soft);border-color:transparent"><b>Delay becoming more active if:</b><ul class="small" style="margin:6px 0 0;padding-left:18px"><li>You are not feeling well</li><li>You are or may become pregnant</li><li>Your health suddenly changes</li></ul></div>`;
const ackBox = (on, name) => `<label class="row small ackrow"><input type="checkbox" id="ack" ${on ? "checked" : ""}> <span>I have read, understood to my satisfaction, and completed this questionnaire. I acknowledge that my fitness professional may retain a copy for their records, kept confidential in compliance with applicable laws.</span></label><label class="field" style="margin-top:10px"><span>Type your full name to sign *</span><input id="ackname" autocomplete="name" maxlength="120" value="${esc(name || "")}"></label><p class="tiny muted" style="margin-top:6px">Valid for 12 months, or until your health changes and you would answer YES to any question.</p>`;
const CH = (key, opts, label, o = {}) => ({ t: "chips", key, opts, label, ...o });
const ONB = [
  { id: "parq", title: "Health check", sub: "ISSA PAR-Q. Please answer honestly. Made for ages 15 to 70." }, { id: "history", title: "Health history", sub: "From the client intake form. Private." },
  { id: "about", title: "About you", fields: [{ t: "short", key: "name", label: "Name *", auto: "given-name" }, { t: "date", key: "dob", label: "Date of birth *" }, CH("sex", [["female", "Female"], ["male", "Male"]], "Sex (for the calorie math) *"), { t: "num", key: "height_in", label: "Height in inches * (5 ft 6 is 66)" }, { t: "num", key: "weight_lb", label: "Weight (lb) *" }, { t: "short", key: "phone", label: "Phone", type: "tel" }, { t: "short", key: "email", label: "Email", type: "email" }, CH("comm", [["Email", "Email"], ["Phone", "Phone"], ["Text", "Text"]], "Best way to reach you"), { t: "short", key: "occupation", label: "Occupation" }, CH("job", [["sedentary", "Mostly sitting"], ["mixed", "On my feet some"], ["physical", "Physically demanding"]], "Is your job physically demanding or more sedentary? *")] },
  { id: "purpose", title: "Purpose", fields: [CH("goal", [["general_health", "General health"], ["muscle_gain", "Muscle gain"], ["weight_loss", "Weight loss"], ["performance", "Performance"]], "Primary fitness goal *"), CH("season", [["off", "Off-season"], ["pre", "Pre-season"], ["in", "In-season"], ["post", "Post-season"]], "Where are you in your season?", { only: "performance" }), { t: "short", key: "sport", label: "Your sport", only: "performance" }, { t: "num", key: "goal_lb", label: "Goal weight (lb), if you have one", only: "weight_loss" }, { t: "text", key: "outcome", label: "What goals or outcomes are you hoping to achieve?" }, { t: "text", key: "why", label: "Why is this goal important to you? Does it impact anyone else?" }, { t: "text", key: "life_yes", label: "What will your life look and feel like when you achieve your goal(s)?" }, { t: "text", key: "life_no", label: "What would your life look and feel like if you DO NOT achieve your goal(s)?" }, { t: "date", key: "target_date", label: "What date would you like to achieve your goal by?" }, CH("frequency", [["0", "0"], ["1–2", "1–2"], ["3–4", "3–4"], ["5+", "5+"]], "How often do you currently exercise each week? *"), { t: "short", key: "motivation", label: "What is your primary motivation for achieving your goal?" }, { t: "scale", key: "serious", label: "How serious are you about achieving your goal? (1 = not motivated, 5 = very motivated)", max: 5 }, { t: "text", key: "barriers", label: "What are the biggest barriers to your success?" }, CH("support", [["Yes", "Yes"], ["No", "No"]], "Do you have anyone currently supporting you?"), { t: "short", key: "support_who", label: "If so, who?" }] },
  { id: "prefs", title: "Preference", fields: [CH("pref_plan", [["structure", "Structure"], ["both", "Open to both"], ["flexibility", "Flexibility"]], "More motivated by a structured plan, or more variety and freedom?"), CH("pref_stress", [["calm", "Practical and calm"], ["both", "Open to both"], ["loud", "Adventurous and loud"]], "To reduce stress, what type of activities do you prefer?"), CH("pref_equipment", [["conventional", "Conventional"], ["both", "Open to both"], ["new", "New equipment"]], "Machines and free weights, or open to trying new things?"), { t: "text", key: "interests", label: "Any exercises or styles of training you're interested in trying or learning about?" }, { t: "text", key: "dislikes", label: "Any equipment or exercises you DO NOT like or DO NOT want to do?" }] },
  { id: "status", title: "Status", fields: [{ t: "text", key: "last3", label: "In the last 3 months, what activities or exercise have you done, and how often?" }, CH("status", [["never", "Never trained"], ["under_6_months", "Under 6 months"], ["6_to_24_months", "6 months – 2 years"], ["over_2_years", "2+ years"]], "How long have you been training consistently? *"), { t: "text", key: "joints", label: "Any joint limitations, pain, tightness, or soreness that might affect you?" }, { t: "multi", key: "pain", label: "Tap anywhere that hurts now. Moves that bother it stay out.", opts: E.PAIN_AREAS.map((a) => [a, AREA(a)]) }, CH("days", [2, 3, 4, 5, 6].map((n) => [n, n]), "Days a week you can train *"), CH("minutes", [30, 45, 60, 75].map((n) => [n, `${n} min`]), "Time per workout *"), CH("equip", Object.entries(EQUIP_LABEL), "Where you'll train *"), { t: "multi", key: "equipList", label: "What do you have?", only: "custom", opts: E.ALL_EQUIPMENT.filter((q) => q !== "bodyweight").map((q) => [q, nice(q)]) }] },
  { id: "motivation", title: "Motivation", fields: [{ t: "short", key: "how_long", label: "How long have you been wanting to make these changes?" }, { t: "text", key: "held_back", label: "What has held you back from making these changes up to this point?" }, { t: "text", key: "why_today", label: "Why today? What is different about right now?" }, { t: "scale", key: "conf_know", label: "Do you know what you need to do to reach your goal? (10 = most confident)", max: 10 }, { t: "short", key: "conf_know_fix", label: "What would improve your confidence?" }, { t: "scale", key: "conf_will", label: "How confident are you that you WILL do it? (10 = most confident)", max: 10 }, { t: "short", key: "conf_will_fix", label: "What would improve your confidence?" }, { t: "text", key: "help", label: "In what ways do you believe your coach can help you?" }] },
  { id: "test", title: "Testing", sub: "About 20 minutes. Each test sets your starting level. You can leave it blank and test later." }, { id: "plan", title: "Your plan" },
];
function onbDefaults() {
  const base = { step: 0, parq: Array(7).fill(null), history: Array(9).fill(null), ack: false, a: { name: "", dob: "", sex: "", height_in: "", weight_lb: "", phone: "", email: "", comm: "", occupation: "", job: "", goal: "", season: "off", sport: "", goal_lb: "", outcome: "", why: "", life_yes: "", life_no: "", target_date: "", frequency: "", motivation: "", serious: "", barriers: "", support: "", support_who: "", pref_plan: "both", pref_stress: "both", pref_equipment: "both", interests: "", dislikes: "", last3: "", status: "", joints: "", pain: [], days: "", minutes: "", equip: "", equipList: [], how_long: "", held_back: "", why_today: "", conf_know: "", conf_know_fix: "", conf_will: "", conf_will_fix: "", help: "" }, test: { push: "", core: "", pull: "", squat: [], meas: {} } };
  if (member()) { const p = P(), i = I(); Object.keys(base.a).forEach((k) => { if (i[k] !== undefined && i[k] !== null) base.a[k] = i[k]; }); Object.assign(base.a, { name: p.name, dob: p.dob || "", sex: p.sex, height_in: p.heightIn, weight_lb: weighIns().at(-1)?.lb || p.weightLb, phone: p.phone, email: p.email, comm: p.comm, occupation: p.occupation, job: p.job, goal: p.goal, season: p.season || "off", sport: p.sport || "", goal_lb: p.goalWeightLb || "", target_date: "", pref_plan: p.prefPlan, pref_stress: p.prefStress, pref_equipment: p.prefEquipment, status: p.status, days: p.days, minutes: p.minutes, equip: p.equip, equipList: p.equipList || [], pain: ctx().pain }); base.redo = true; }
  return base;
}
const saveDraft = () => { if (onb && !onb.redo) put("notes", { id: "draft", type: "draft", date: today(), onb: structuredClone(onb) }); };
function fieldHtml(f) {
  const v = onb.a[f.key] ?? "", lab = f.label ? `<span>${esc(f.label)}</span>` : "";
  if (f.only && ![onb.a.goal, onb.a.equip].includes(f.only)) return "";
  if (f.t === "multi") return `<div class="field">${lab}<div class="chips">${f.opts.map(([val, l]) => B(`am:${f.key}:${val}`, esc(l), { cls: `chip ${v.includes(val) ? "on" : ""}`, attr: `aria-pressed="${v.includes(val)}"` })).join("")}</div></div>`;
  if (f.t === "chips" || f.t === "scale") return `<div class="field">${lab}<div class="chips">${(f.t === "scale" ? Array.from({ length: f.max }, (_, i) => [i + 1, i + 1]) : f.opts).map(([val, l]) => B(`a:${f.key}:${val}`, esc(l), { cls: `chip ${String(v) === String(val) ? "on" : ""}`, attr: `aria-pressed="${String(v) === String(val)}"` })).join("")}</div></div>`;
  if (f.t === "text") return `<label class="field">${lab}<textarea data-f="${f.key}" rows="2">${esc(v)}</textarea></label>${f.key === "dislikes" ? `<div id="dis-prev" role="status">${dislikePreview()}</div>` : ""}`;
  return `<label class="field">${lab}<input data-f="${f.key}" type="${f.t === "num" ? "text" : f.t === "date" ? "date" : f.type || "text"}" ${f.t === "num" ? 'inputmode="decimal"' : ""} ${f.auto ? `autocomplete="${f.auto}"` : ""} value="${esc(v)}" ${f.key === "dob" ? `max="${today()}"` : f.key === "target_date" ? `min="${today()}"` : ""}></label>`;
}
const ynList = (qs, arr, key) => qs.map((q, i) => `<div class="q" role="group" aria-label="Question ${i + 1}"><span class="small">${i + 1}. ${esc(q)}</span><div class="yn"><button type="button" class="yes ${arr[i] === true ? "on" : ""}" aria-pressed="${arr[i] === true}" data-do="yn:${key}:${i}:1">Yes</button><button type="button" class="no ${arr[i] === false ? "on" : ""}" aria-pressed="${arr[i] === false}" data-do="yn:${key}:${i}:0">No</button></div></div>`).join("");
function onbBuild() { // sign-up answers → profile, intake, test docs
  const A = onb.a, T = onb.test, old = P(), parq = onb.parq.map(Boolean), blank = T.push === "" && T.core === "" && T.pull === "", skipped = blank || parq.some(Boolean);
  const profile = { ...(old || {}), id: "me", name: A.name.trim(), sex: A.sex, dob: A.dob, ageGuess: null, heightIn: num(A.height_in), weightLb: num(A.weight_lb), foodKg: E.KG(num(A.weight_lb)), foodAdj: old && old.goal === A.goal ? old.foodAdj || 0 : 0, phone: A.phone.trim(), email: A.email.trim(), comm: A.comm, occupation: A.occupation, job: A.job, goal: A.goal, season: A.season || "off", sport: A.sport, goalWeightLb: A.goal === "weight_loss" && num(A.goal_lb) > 0 ? num(A.goal_lb) : null, targetDate: E.isISO(A.target_date) ? A.target_date : null, weeks: E.weeksFromTarget(A.target_date, today()), days: +A.days, minutes: +A.minutes, equip: A.equip, equipList: A.equipList, status: A.status, prefPlan: A.pref_plan, prefStress: A.pref_stress, prefEquipment: A.pref_equipment, hidden: [...new Set([...(old?.hidden || []).filter((id) => !(A.keepIn || []).includes(id)), ...dislikedIds()])], dislikeV: 2, painMap: A.pain.map((area) => (old?.painMap || []).find((p) => p.area === area) || { area, since: today(), last: today(), reports: 0 }), doctorCleared: null, createdAt: old?.createdAt || today() };
  const intake = { ...A, id: "me", parq, history: onb.history.map(Boolean), ackDate: today(), ackName: String(onb.ackName || "").trim(), ackAt: onb.ackAt || new Date().toISOString(), ackVersion: PARQ_VERSION };
  const test = { id: "start", kind: "start", date: today(), push: num(T.push), core: num(T.core), pull: num(T.pull), squat: T.squat, meas: Object.fromEntries(Object.entries(T.meas).filter(([, v]) => num(v) > 0).map(([k, v]) => [k, num(v)])), skipped };
  return { profile, intake, test };
}
const signed = (n) => String(n || "").trim().length >= 2, PARQ_VERSION = "ISSA PAR-Q";
function onbProblem(id) { // why they can't go on yet, in plain words ("" = fine)
  const A = onb.a;
  if (id === "parq") return onb.parq.some((x) => x === null) ? "Answer all 7 questions." : !onb.ack ? "Tick the box to go on." : signed(onb.ackName) ? "" : "Type your full name to sign.";
  if (id === "history") return onb.history.some((x) => x === null) ? "Answer all 9 questions." : "";
  if (id === "about") { const a = E.ageOn(A.dob, today()); if (!A.name.trim()) return "Add your name."; if (a === null) return "Add your date of birth."; if (a < 15) return "This program is for ages 15 and up."; if (!A.sex) return "Pick one for sex."; if (!(num(A.height_in) >= 48 && num(A.height_in) <= 90)) return "Height should be in inches, like 66."; if (!(num(A.weight_lb) >= 70 && num(A.weight_lb) <= 700)) return "Add your weight in pounds."; if (!A.job) return "Pick your kind of job."; }
  if (id === "purpose") { if (!A.goal) return "Pick a primary goal."; if (!A.frequency) return "Pick how often you exercise now."; if (A.target_date && A.target_date <= today()) return "Pick a target date in the future."; }
  if (id === "status") { if (!A.status) return "Pick how long you've trained."; if (!A.days) return "Pick your days."; if (!A.minutes) return "Pick your time."; if (!A.equip) return "Pick where you'll train."; }
  if (id === "test") { const T = onb.test, some = [T.push, T.core, T.pull].filter((x) => x !== "").length; if (some && some < 3) return "Fill in all three tests, or leave all three blank."; if ([T.push, T.core, T.pull].some((x) => num(x) < 0 || num(x) > 1200)) return "Check your numbers."; }
  return "";
}
function renderOnboarding() {
  const st = onb.step, S0 = ONB[st], parqYes = onb.parq.some((x) => x === true), last = S0.id === "plan", T = onb.test;
  let body = `<div class="eyebrow">Step ${st + 1} of ${ONB.length}</div><h1 class="title">${S0.title}</h1>${S0.sub ? `<p class="small muted" style="margin:6px 0 4px">${esc(S0.sub)}</p>` : ""}`;
  if (S0.id === "parq") body += `<p class="small" style="margin:8px 0;padding:10px 12px;border-radius:12px;background:var(--raised)">${esc(NOTMED)}</p>${ynList(PARQ, onb.parq, "parq")}${parqYes ? YESBOX : onb.parq.every((x) => x === false) ? `<div class="coachtip">No to all: you may become more physically active (start slowly and build up), take part in fitness assessments, and work with your coach.</div>` : ""}${DELAY}${ackBox(onb.ack, onb.ackName)}`;
  else if (S0.id === "history") body += `${ynList(HISTORY, onb.history, "history")}${onb.history.some((x) => x === true) ? `<div class="alert" style="margin-top:8px">Thanks for sharing. Get your doctor's OK before harder training. Your coach will want to see this.</div>` : ""}`;
  else if (S0.id === "test") {
    const tn = (k, l, h) => `<label class="field"><span>${l}</span><input data-t="${k}" inputmode="numeric" value="${esc(T[k])}" ${parqYes ? "disabled" : ""}><span class="tiny muted" style="font-weight:600">${h}</span></label>`;
    body += `<div class="stack" style="margin-top:12px">${parqYes ? `<div class="alert">Because of a YES on the health check, skip the tests until your doctor clears you. You can still add body weight, measurements and photos.</div>` : ""}<div class="grid2">${tn("push", "Push-up test", "Most with good form")}${tn("core", "Plank hold", "Seconds, good form")}${tn("pull", "Pull-up test", "Most with good form (0 is fine)")}<label class="field"><span>Body weight (lb)</span><input data-f="weight_lb" inputmode="decimal" value="${esc(onb.a.weight_lb)}"><span class="tiny muted" style="font-weight:600">Morning, before eating</span></label></div>
      <div class="field"><span>Squat check: 5 squats, arms overhead. Tap what you see.</span><div class="chips">${SQUAT.map(([k, l]) => B(`sq:${k}`, l, { cls: `chip ${T.squat.includes(k) ? "on" : ""}`, attr: `aria-pressed="${T.squat.includes(k)}" ${parqYes ? "disabled" : ""}` })).join("")}</div></div>
      <div class="field"><span>Measurements (inches)</span><div class="grid3">${["waist", "hip", "chest", "arm", "thigh"].map((k) => `<label class="field"><span class="tiny">${k[0].toUpperCase() + k.slice(1)}</span><input data-m="${k}" inputmode="decimal" value="${esc(T.meas[k] || "")}"></label>`).join("")}</div></div>
      <div class="field"><span>Photos. ${PRIVATE}</span><div class="grid3">${["front", "back", "side"].map((k) => { const ph = D.photos.find((x) => x.id === `${today()}-${k}`); return `<label class="photo-in"><input type="file" accept="image/*" data-photonow="${k}" class="sr">${ph ? `<img data-pid="${ph.id}" alt="${k} photo">` : `<span>+ ${k}</span>`}</label>`; }).join("")}</div></div>
      <div class="card" style="background:var(--accent-soft);border-color:transparent"><b class="small">Starting weights</b><p class="small" style="margin-top:4px">You find these in your first workout. Start light and go up until a set leaves 2 or 3 reps in the tank.</p></div></div>`;
  } else if (last) {
    const b = onbBuild(), c = E.makeContext({ EX, profile: b.profile, intake: b.intake, test: b.test.skipped ? null : b.test }), pr = E.createProgram(c, { today: today(), weeks: b.profile.weeks }), t = E.foodTargets({ goal: b.profile.goal, sex: b.profile.sex, kg: b.profile.foodKg, cm: b.profile.heightIn * 2.54, age: E.ageOn(b.profile.dob, today()), job: b.profile.job, status: b.profile.status, goalWeightLb: b.profile.goalWeightLb }), found = pr.phase === "foundation", gg = E.GOALS[b.profile.goal], A = onb.a;
    body += `<div class="stack" style="margin-top:12px"><section class="teamcard"><div class="row"><span class="coachface" style="background-image:url(${LOGO})" aria-hidden="true"></span><div><div class="eyebrow">Coach Q's program</div><h2 class="title" style="color:#fff;font-size:24px">${b.profile.weeks} weeks</h2></div></div><p class="small" style="color:#d6d6d6;margin-top:8px">${E.LENGTH_TEXT[b.profile.weeks]}. ${found ? `You start with ${b.profile.weeks === 2 ? "" : "2 to 4 weeks of "}Foundation: form, core and balance.${b.profile.weeks === 2 ? "" : ` Then ${gg.label.toLowerCase()}.`}` : `You start with ${gg.label.toLowerCase()}.`}</p></section>
      <section class="card"><b>Your week</b><div class="chips" style="margin-top:10px">${pr.block.keys.map((k) => `<span class="pill">${E.nameOf(k)}</span>`).join("")}</div></section>
      <section class="card"><b>Built around you</b><ul class="small" style="margin:6px 0 0;padding-left:18px;display:grid;gap:4px"><li>${b.profile.prefPlan === "structure" ? "A set plan, same order every time." : "You can swap any move for one that works the same muscles."}</li><li>${{ conventional: "Mostly machines, dumbbells and barbells.", new: "Kettlebells, bands, suspension and med balls where they fit.", both: "A mix of equipment." }[b.profile.prefEquipment]}</li><li>Cardio: ${{ calm: "steady, like walks, bike and rowing", loud: "intervals and circuits", both: "a mix of steady and intervals" }[b.profile.prefStress]}.</li>${b.profile.painMap.length ? `<li>Nothing that bothers your ${esc(b.profile.painMap.map((x) => nice(x.area)).join(", "))}.</li>` : ""}${b.profile.hidden.length ? `<li>Kept out: ${esc(b.profile.hidden.map((id) => BY[id]?.name).filter(Boolean).join(", "))}.</li>` : A.dislikes ? `<li>For anything you don't like, tap "Don't show me this."</li>` : ""}${num(A.conf_know) && num(A.conf_know) <= 5 ? `<li>Every move has a video and form tips.</li>` : ""}${num(A.conf_will) && num(A.conf_will) <= 6 ? `<li>A check-in every week to keep you on track.</li>` : ""}</ul></section>
      <section class="card"><b>Starting levels</b>${b.test.skipped ? `<p class="small muted" style="margin-top:6px">Level 1 on everything until you test.</p>` : `<div class="grid4" style="margin-top:8px">${Object.entries(c.levels).map(([k, v]) => stat(k, v)).join("")}</div>`}</section>
      <section class="card"><b>Food targets</b><div class="grid2" style="margin-top:8px">${stat("Calories", t.kcal.toLocaleString())}${stat("Protein", `${t.protein} g`)}</div><p class="tiny muted" style="margin-top:6px">You burn about ${t.tdee.toLocaleString()} a day. Your targets can change each week from what you log.</p></section>
      ${parqYes ? `<div class="alert">A YES on the health check: light Foundation workouts until your doctor clears you.</div>` : ""}<p class="tiny muted">${esc(NOTMED)}</p></div>`;
  } else body += `<div class="stack" style="margin-top:12px">${S0.fields.map(fieldHtml).join("")}</div>${S0.id === "about" && E.ageOn(onb.a.dob, today()) > 70 ? `<div class="alert" style="margin-top:10px">This health check is made for ages 15 to 70. Please get your doctor's OK before you start.</div>` : ""}`;
  $("#app").innerHTML = `<div class="steps" role="img" aria-label="Step ${st + 1} of ${ONB.length}">${ONB.map((_, i) => `<span class="${i <= st ? "on" : ""}"></span>`).join("")}</div>${body}<p class="small" id="onb-msg" role="alert" style="color:var(--heat);font-weight:700;margin-top:12px"></p><div class="row" style="margin-top:6px">${st > 0 ? B("onb:back", "Back", { cls: "btn ghost" }) : B("onb:cancel", "Cancel", { cls: "btn ghost" })}${B(last ? "onb:done" : "onb:next", last ? "Start my program" : S0.id === "test" ? "Build my program" : "Continue", { cls: "btn primary", style: "flex:1" })}</div>`;
  paintPhotos();
}
function askDislikes(text, first) { // shows what we understood and asks before hiding anything
  const d = E.dislikesDetail(text, EX), ids = d.ids.filter((id) => !(P().hidden || []).includes(id));
  if (!ids.length) { if (!first) toast(d.ids.length ? "Those are already left out." : text.trim() ? `We couldn't match "${text.trim().slice(0, 40)}".` : "Type what to leave out."); return false; }
  sheet(`<h2 class="title sm">Leave these out?</h2><p class="small muted" style="margin:6px 0 10px">${first ? `At sign-up you said you don't want: ${esc(text)}` : `From: ${esc(text)}`}</p><div class="chips">${ids.map((id) => `<span class="pill">${esc(BY[id].name)}</span>`).join("")}</div>${d.unknown.length ? `<p class="tiny muted" style="margin-top:8px">We couldn't match: ${esc(d.unknown.join(", "))}.</p>` : ""}<div class="grid2" style="margin-top:14px">${B("dislikeno", "Keep them")}${B(`dislikeyes:${ids.join(",")}`, "Leave out", { cls: "btn primary" })}</div>`);
  return true;
}
const dislikedIds = () => { const back = onb.a.keepIn || []; return E.dislikesFromText(onb.a.dislikes, EX).filter((id) => !back.includes(id)); };
function dislikePreview() { // what we understood, so nothing is hidden or ignored without them seeing it
  const d = E.dislikesDetail(onb.a.dislikes, EX), back = onb.a.keepIn || [], out = d.ids.filter((id) => !back.includes(id)), kept = d.ids.filter((id) => back.includes(id));
  return `${out.length ? `<p class="small" style="margin-top:8px"><b>We'll leave out ${out.length}.</b> Tap one to keep it.</p><div class="chips" style="margin-top:6px">${out.map((id) => B(`onb:keep:${id}`, `${esc(BY[id].name)} ×`, { cls: "chip on", attr: `aria-label="Keep ${esc(BY[id].name)}"` })).join("")}</div>` : ""}${kept.length ? `<p class="small muted" style="margin-top:8px">Kept in. Tap to leave out.</p><div class="chips" style="margin-top:6px">${kept.map((id) => B(`onb:keep:${id}`, esc(BY[id].name), { cls: "chip" })).join("")}</div>` : ""}${d.unknown.length ? `<p class="tiny muted" style="margin-top:8px">We couldn't match: ${esc(d.unknown.join(", "))}. It stays in your notes. You can also tap "Don't show me this" on any exercise.</p>` : ""}`;
}
document.addEventListener("input", (ev) => { if (ev.target.dataset?.f === "dislikes" && onb) { onb.a.dislikes = ev.target.value; const box = $("#dis-prev"); if (box) box.innerHTML = dislikePreview(); } });
function readOnb() { $$("[data-f]").forEach((el) => (onb.a[el.dataset.f] = el.value)); $$("[data-t]").forEach((el) => (onb.test[el.dataset.t] = el.value)); $$("[data-m]").forEach((el) => (onb.test.meas[el.dataset.m] = el.value)); const ack = $("#ack"); if (ack) onb.ack = ack.checked; const an = $("#ackname"); if (an) onb.ackName = an.value; }
function finishOnboarding() {
  const b = onbBuild(), old = G(), redo = onb.redo;
  put("profile", b.profile); put("intake", b.intake);
  if (!redo || !b.test.skipped) put("tests", redo ? { ...b.test, id: `t-${today()}`, kind: "recheck" } : b.test);
  put("weighins", { id: today(), date: today(), lb: b.profile.weightLb });
  if (!lists().length) put("playlists", { id: "saved", type: "list", name: "Saved", ids: [], createdAt: today() });
  const c = E.makeContext({ EX, profile: b.profile, intake: b.intake, test: latestTest(), saved: savedIds() });
  putProgram(E.createProgram(c, { today: today(), weeks: b.profile.weeks, no: (old?.no || 0) + 1, prev: old }));
  D.sessions.filter((s) => s.status === "active").forEach((s) => put("sessions", { ...s, status: "partly", day: undefined }));
  if (D.notes.some((n) => n.id === "draft")) del("notes", "draft");
  onb = null; navigator.storage?.persist?.().catch(() => {}); go("today"); toast(redo ? "New plan set. Your history is safe." : "You're in. Week 1 starts today.");
}

// ---------- Sheets and toasts ----------
let lastFocus = null;
function sheet(html, cls = "") {
  stopCam(); const old = $(".sheet"), oldTop = old?.scrollTop || 0, oldName = $("h2", old || document.createElement("i"))?.textContent; if (!old) lastFocus = document.activeElement;
  $("#layer").innerHTML = `<div class="scrim" data-scrim><div class="sheet ${cls} ${old ? "still" : ""}" role="dialog" aria-modal="true" tabindex="-1"><div class="grab-zone" title="Drag down to close"><span class="grab"></span><button class="sheet-x" type="button" data-do="close" aria-label="Close">×</button></div>${html}</div></div>`;
  const sh = $(".sheet"), zone = $(".grab-zone", sh), h = $("h2", sh); if (h) { h.id = "sheet-title"; sh.setAttribute("aria-labelledby", "sheet-title"); } else sh.setAttribute("aria-label", "Panel");
  let y0 = null, dy = 0, t0 = 0;
  zone.addEventListener("pointerdown", (e) => { if (e.target.closest(".sheet-x")) return; y0 = e.clientY; dy = 0; t0 = Date.now(); sh.style.transition = "none"; zone.setPointerCapture(e.pointerId); });
  zone.addEventListener("pointermove", (e) => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); sh.style.transform = `translateY(${dy}px)`; });
  const end = () => { if (y0 === null) return; const fast = dy > 40 && dy / Math.max(1, Date.now() - t0) > 0.5; sh.style.transition = "transform .2s ease"; if (dy > 110 || fast) { sh.style.transform = "translateY(110%)"; setTimeout(closeSheet, 190); } else sh.style.transform = ""; y0 = null; };
  zone.addEventListener("pointerup", end); zone.addEventListener("pointercancel", end);
  $("#shell").inert = true; const pl = $(".pv"); if (pl) pl.inert = true;
  if (h && h.textContent === oldName) sh.scrollTop = oldTop;
  sh.focus({ preventScroll: true });
}
function closeSheet() { stopCam(); if (!$(".sheet")) return; $("#layer").innerHTML = ""; $("#shell").inert = !!PL; const pl = $(".pv"); if (pl) pl.inert = false; HURT = null; try { lastFocus?.isConnected && lastFocus.focus({ preventScroll: true }); } catch {} }
function toast(t) { $$(".toast").forEach((x) => x.remove()); const d = document.createElement("div"); d.className = "toast"; d.setAttribute("role", "status"); d.textContent = t; document.body.append(d); setTimeout(() => d.remove(), 2600); }
function exSheet(id) {
  const e = BY[id]; if (!e) return; const chain = []; let c = e; const seen = new Set(); while (c.easier && BY[c.easier] && !seen.has(c.easier)) { seen.add(c.easier); c = BY[c.easier]; } seen.clear(); while (c && chain.length < 7 && !seen.has(c.id)) { seen.add(c.id); chain.push(c); c = c.harder ? BY[c.harder] : null; }
  const m = member(), tips = `<div><b>Form tips</b><ol class="cues small" style="margin-top:6px">${e.cues.map((q) => `<li>${esc(q)}</li>`).join("")}</ol></div>`;
  sheet(`<div class="row between"><div><div class="eyebrow">${esc(nice(e.pattern))} · level ${e.level}</div><h2 class="title sm">${esc(e.name)}</h2></div>${m ? B(`save:${e.id}`, "Save", { cls: "chip" }) : ""}</div><div class="stack" style="margin-top:12px">${videoBlock(e)}${tips}<div class="small"><b>Works</b> <span class="muted">${esc(e.muscles_primary.join(", "))}${e.muscles_secondary.length ? ` · also ${esc(e.muscles_secondary.join(", "))}` : ""}</span></div><div class="small"><b>Equipment</b> <span class="muted">${esc(e.equipment.map(nice).join(", "))}</span></div>${chain.length > 1 ? `<div><b class="small">Easier → harder</b><div class="chain" style="margin-top:6px">${chain.map((x) => `<button type="button" class="lv ${x.id === e.id ? "me" : ""}" data-do="ex:${x.id}">${esc(x.name)}</button>`).join("<span aria-hidden='true'>›</span>")}</div></div>` : ""}${m ? B(`hide:${e.id}`, "Don't show me this", { cls: "btn block" }) : ""}</div>`);
}
function saveSheet(id) { sheet(`<h2 class="title sm">Save ${esc(BY[id].name)}</h2><p class="small muted" style="margin:4px 0 10px">Saved moves get picked more often in your workouts.</p><div class="list">${lists().map((l) => `<button class="item" type="button" data-do="saveto:${l.id}|${id}" aria-pressed="${l.ids.includes(id)}"><span class="thumb">${esc(initials(l.name))}</span><span class="grow"><span class="name">${esc(l.name)}</span><br><span class="sub">${l.ids.length} saved</span></span><span class="pill ${l.ids.includes(id) ? "ok" : ""}">${l.ids.includes(id) ? "Saved" : "Add"}</span></button>`).join("")}</div><div class="row" style="margin-top:10px"><label class="field" style="flex:1"><span>New list</span><input id="newpl" placeholder="e.g. Glute day" maxlength="40"></label>${B(`savenew:${id}`, "Create", { cls: "btn primary", style: "align-self:end" })}</div>`); }
function listSheet(title, ids, o = {}) { sheet(`<h2 class="title sm">${esc(title)}</h2><p class="small muted" style="margin:4px 0 8px">${ids.length ? plural(ids.length, "move") : "Empty. Tap Save on any move to add it."}</p>${ids.length ? B(`runlist:${o.run}`, "Run as a workout", { cls: "btn gold block", style: "margin-bottom:8px" }) : ""}<div>${ids.map((id) => BY[id]).filter(Boolean).map((e) => exItem(e, o.id ? B(`unsave:${o.id}|${e.id}`, "×", { cls: "calbtn", attr: `aria-label="Remove ${esc(e.name)}"` }) : "")).join("")}</div>${o.id && o.id !== "saved" ? B(`dellist:${o.id}`, "Delete this list", { cls: "btn block", style: "color:var(--heat);margin-top:10px" }) : ""}`); }
function runIds(name, ids) {
  const c = ctx(), g = G(), work = ids.map((id) => BY[id]).filter((e) => e && !["stretch", "foam_roll"].includes(e.pattern) && E.fits(e, { ...c, phase: c.blocked ? "foundation" : g.phase }));
  if (!work.length) return toast("None of these fit your plan right now.");
  const o = { goal: P().goal, phase: g.phase, season: P().season, blocked: c.blocked };
  CUSTOM = { key: "custom", name, deload: false, loadPct: 1, block: g.block.n, items: work.map((e) => ({ slot: e.pattern, id: e.id, main: false, unit: E.unitOf(e), range: E.repRange(e, { ...o, blockNo: g.block.n }), rir: E.rirFor({ ...o, week: 1 }), rest: E.restFor(e, o), tempo: "", sets: Math.min(3, E.baseSets(e, { ...o, week: 1 })) })) };
  closeSheet(); tab = "preview"; render();
}

// ---------- Actions ----------
async function download() {
  const text = JSON.stringify(await exportAll(DB)), name = `elite-fitness-backup-${today()}.json`, file = new File([text], name, { type: "application/json" });
  if (navigator.standalone && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === "AbortError") return; } }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast("Backup downloaded.");
}
let RESTORE = null;
async function restoreFile(file) {
  if (STORE && MODE === "real") return toast("A backup can't replace an account.");
  try { RESTORE = readBackup(await file.text()); } catch (e) { return toast(e.message); }
  const p = RESTORE.collections.profile[0]; sheet(`<h2 class="title sm">Restore this backup?</h2><p class="small" style="margin:8px 0">${esc(p?.name || "No profile")} · saved ${esc(String(RESTORE.savedAt || "").slice(0, 10))} · ${plural(RESTORE.collections.sessions.length, "workout")}, ${plural(RESTORE.collections.foods.length, "food")}.</p>${member() ? `<div class="alert">This replaces everything on this device now.</div>` : ""}<div class="grid2" style="margin-top:12px">${B("close", "Cancel")}${B("restoreok", "Restore", { cls: "btn gold" })}</div>`);
}
async function eraseAll() {
  closePlayer(); try { await DB.clear(); } catch (e) { return saveFailed(e); }
  if (MODE === "real" && !STORE) { [OLD_KEY, OLD_BACKUP, "ef-mode"].forEach(ls.del); }
  urls.forEach((u) => URL.revokeObjectURL(u)); urls.clear(); ERASE = 0; LG = null; FD = null; migratedNote = ""; RC = null; NEXT = null; WKLY = null; onb = null;
  if (MODE === "sample") { await useMode("real"); } else await loadAll();
  tab = "today"; setHash(""); render(); toast("Everything is erased.");
}
async function useMode(m) {
  closePlayer(); closeSheet(); MODE = m; ls.set("ef-mode", m); FD = null; CAL = null; LG = null; RC = null; NEXT = null; WKLY = null; onb = null; CUSTOM = null; urls.forEach((u) => URL.revokeObjectURL(u)); urls.clear();
  DB = m === "sample" ? await openStore(DB_SAMPLE) : await realStore(); if (DB) await loadAll(); else D = emptyD();
  if (m === "sample" && P()?.sampleDate !== today()) { await DB.clear(); const d = sampleMember(EX, today()); d.profile[0].sampleDate = today(); for (const c of COLLECTIONS) await DB.putMany(c, d[c]); await loadAll(); }
}
const A = {
  tab: (v) => { closeSheet(); CUSTOM = null; if (v === "food") FD = today(); ERASE = 0; go(v); },
  close: () => closeSheet(), backtoday: () => { CUSTOM = null; RC = null; PQ = null; NEXT = null; go("today"); },
  start: () => { const d = D.notes.find((n) => n.id === "draft"); onb = d ? structuredClone(d.onb) : onbDefaults(); render(); },
  redo: () => { onb = onbDefaults(); render(); }, sample: async () => { await useMode("sample"); go("today"); }, exitsample: async () => { await useMode("real"); go("today"); }, exitcoach: () => { go("today"); },
  account: (v) => go(v),
  // training
  play: () => { const act = D.sessions.find((s) => s.status === "active"); if (act) return toast("Finish or end your open workout first."), go("today"); startPlayer(); }, pv: (v) => pv(v),
  resume: (id) => startPlayer(id), endactive: (id) => { const s = D.sessions.find((x) => x.id === id), mine = D.sets.filter((x) => x.sessionId === id), planned = (s.day?.items || []).reduce((a, x) => a + x.sets, 0); if (!mine.length) { del("sessions", id); render(); return; } finishSession(s, mine, planned ? mine.length / planned : 0, { minutes: Math.max(1, Math.round((s.elapsed || 60) / 60)), day: undefined, elapsed: undefined, items: (s.day?.items || []).map((i) => ({ id: i.id, sets: i.sets })) }, true); },
  ex: (id) => exSheet(id), save: (id) => saveSheet(id), swap: (id) => swapSheet(id),
  saveto: (v) => { const [lid, id] = v.split("|"), l = D.playlists.find((x) => x.id === lid), on = l.ids.includes(id); put("playlists", { ...l, ids: on ? l.ids.filter((x) => x !== id) : [...l.ids, id] }); saveSheet(id); toast(on ? `Removed from ${l.name}` : `Saved to ${l.name}`); },
  savenew: (id) => { const n = ($("#newpl").value || "").trim(); if (!n) return $("#newpl").focus(); put("playlists", { id: uid("l"), type: "list", name: n, ids: [id], createdAt: today() }); saveSheet(id); toast(`Saved to ${n}`); },
  unsave: (v) => { const [lid, id] = v.split("|"), l = D.playlists.find((x) => x.id === lid); put("playlists", { ...l, ids: l.ids.filter((x) => x !== id) }); A.list(lid); if (tab === "more") renderMore(); },
  dellist: (id) => { del("playlists", id); closeSheet(); render(); toast("List deleted."); },
  newlist: () => sheet(`<h2 class="title sm">New list</h2><label class="field" style="margin-top:10px"><span>Name</span><input id="newname" placeholder="e.g. Hotel room" maxlength="40"></label>${B("makelist", "Create", { cls: "btn gold block", style: "margin-top:12px" })}`),
  makelist: () => { const n = $("#newname").value.trim(); if (!n) return $("#newname").focus(); put("playlists", { id: uid("l"), type: "list", name: n, ids: [], createdAt: today() }); closeSheet(); render(); },
  list: (id) => { const l = D.playlists.find((x) => x.id === id); listSheet(l.name, l.ids, { id, run: id }); }, englist: (i) => { const x = enginePlaylists()[+i]; listSheet(x.label, x.ids, { run: `e${i}` }); },
  runlist: (v) => { if (v[0] === "e" && enginePlaylists()[+v.slice(1)] && !D.playlists.some((p) => p.id === v)) { const x = enginePlaylists()[+v.slice(1)]; return runIds(x.label, x.ids); } const l = D.playlists.find((p) => p.id === v); runIds(l.name, l.ids); },
  hide: (id) => { putProfile({ hidden: [...new Set([...(P().hidden || []), id])] }); rebuild("refit"); closeSheet(); if (!PL) render(); toast("Got it. You won't see that one again."); },
  dislikemore: () => askDislikes($("#dis-more")?.value || ""),
  dislikeyes: (v) => { const add = v.split(",").filter((id) => BY[id]); putProfile({ hidden: [...new Set([...(P().hidden || []), ...add])], dislikeV: 2 }); rebuild("refit"); closeSheet(); render(); toast(`${plural(add.length, "move")} left out. Bring them back in More.`); },
  dislikeno: () => { putProfile({ dislikeV: 2 }); closeSheet(); },
  unhide: (id) => { putProfile({ hidden: P().hidden.filter((x) => x !== id) }); keep(); },
  swapto: (v) => { const [from, to] = v.split("|"), g = G(); putProgram({ ...g, block: E.replaceInBlock(g.block, from, to, g.block.keys[g.pos.idx]) }); closeSheet(); render(); toast(`Swapped in ${BY[to].name}.`); },
  filter: (v) => { renderMore.filter = v; keep(); },
  hurt: () => { HURT = { area: "", sharp: null }; hurtSheet(); }, hurtarea: (a) => { HURT.area = a; hurtSheet(); }, hurtsharp: (v) => { HURT.sharp = v === "1"; hurtSheet(); }, hurtsave: () => saveHurt(),
  program: (k) => { if (P().goal === k) return; sheet(`<h2 class="title sm">Switch to ${esc(PROGRAMS.find((p) => p[0] === k)[1])}?</h2><p class="small" style="margin:8px 0 12px">You get new workouts and food targets. Your history stays.</p><div class="grid2">${B("close", "Cancel")}${B(`programok:${k}`, "Switch", { cls: "btn gold" })}</div>`); },
  programok: (k) => { putProfile({ goal: k, foodAdj: 0 }); rebuild("split"); closeSheet(); render(); toast("Switched."); },
  // settings
  setdays: (v) => { putProfile({ days: +v }); rebuild("split"); closeSheet(); keep(); toast(`${v} days a week. New plan set.`); }, setmin: (v) => { putProfile({ minutes: +v }); rebuild("days"); closeSheet(); keep(); toast(`${v}-minute workouts.`); },
  setequip: (v) => { putProfile({ equip: v }); rebuild("refit"); keep(); }, eqtoggle: (q) => { const l = P().equipList || []; putProfile({ equipList: l.includes(q) ? l.filter((x) => x !== q) : [...l, q] }); rebuild("refit"); keep(); },
  setseason: (v) => { putProfile({ season: v }); rebuild("split"); keep(); }, setplan: (v) => { putProfile({ prefPlan: v }); keep(); }, setstress: (v) => { putProfile({ prefStress: v }); rebuild("split"); keep(); },
  painmap: (a) => { const m = P().painMap || []; putProfile({ painMap: m.some((p) => p.area === a) ? m.filter((p) => p.area !== a) : [...m, { area: a, since: today(), last: today(), reports: 0 }] }); rebuild("refit"); keep(); },
  clearsheet: () => sheet(`<h2 class="title sm">Did your doctor clear you?</h2><p class="small" style="margin:8px 0 12px">Only say yes if you talked to your doctor about every question you answered YES to, and they said you can train.</p><div class="grid2">${B("close", "Not yet")}${B("cleared", "Yes, cleared", { cls: "btn gold" })}</div>`),
  cleared: () => { putProfile({ doctorCleared: today() }); putNote({ type: "doctor_cleared" }); rebuild("days"); closeSheet(); go("today"); toast("Good. Take your test when you're ready."); },
  parq: () => { PQ = null; go("parq"); },
  pqsave: () => { readPQ(); if (PQ.parq.some((x) => x === null)) return toast("Answer all 7 questions."); if (!PQ.ack) return toast("Tick the box."); if (!signed(PQ.ackName)) return toast("Type your full name to sign."); const yes = PQ.parq.some(Boolean), { imported, ...old } = I(); void imported; put("intake", { ...old, parq: PQ.parq.map(Boolean), ackDate: today(), ackName: PQ.ackName.trim(), ackAt: new Date().toISOString(), ackVersion: PARQ_VERSION }); putProfile({ doctorCleared: null }); putNote({ type: "health_check", yes }); PQ = null; if (yes && G().phase !== "foundation" && !G().done) { const n = E.rollBlock(G(), ctx(), today(), D.sets, "foundation"); putProgram({ ...n, pending: null }); } else if (!G().done) rebuild(yes ? "split" : "days"); go("today"); toast(yes ? "Saved. Light workouts until your doctor clears you." : "Saved."); },
  erase: (v) => { if (v === "2") return eraseAll(); ERASE = +v; keep(); }, backup: () => download(), restoreok: async () => { const n = await importAll(DB, RESTORE); RESTORE = null; urls.clear(); closeSheet(); await loadAll(); onb = null; FD = null; tab = "today"; setHash("today"); render(); toast(`Restored. ${plural(n.sessions, "workout")}.`); },
  // recheck and results
  recheck: () => { RC = null; go("recheck"); }, rcsq: (k) => { readRC(); RC.squat = RC.squat.includes(k) ? RC.squat.filter((x) => x !== k) : [...RC.squat, k]; renderRecheck(); }, rcsave: () => saveRecheck(), skiprecheck: () => finishPending(null), results: () => go("results"),
  nextgoal: (v) => { NEXT.goal = v; renderResults(); }, nextweeks: (v) => { NEXT.weeks = +v; renderResults(); }, startnext: () => { const old = G(); putProfile({ goal: NEXT.goal, weeks: NEXT.weeks, foodAdj: NEXT.goal === P().goal ? P().foodAdj : 0 }); REV++; const c = ctx(); putProgram(E.createProgram({ ...c, goal: NEXT.goal }, { today: today(), weeks: NEXT.weeks, no: old.no + 1, prev: old })); NEXT = null; go("today"); toast("New program. Week 1 starts today."); },
  // journal
  cal: (v) => { const [y, m] = CAL.split("-").map(Number), n = y * 12 + m - 1 + +v; CAL = `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`; keep(); }, dayview: (d) => dayView(d), liftview: (id) => liftView(id), jsort: (v) => { renderJournal.sort = v; keep(); },
  pview: (v) => { renderJournal.view = v; keep(); },
  checkin: () => checkinSheet(), ck: (v) => { const [k, n] = v.split(":"); readCK(); CK[k] = k === "runDown" ? n === "1" : +n; checkinSheet(false); }, cksave: () => saveCheckin(), weighin: () => weighSheet(),
  saveweight: () => { const v = num($("#wi").value); if (!(v >= 60 && v <= 800)) return toast("Type your weight in pounds."); put("weighins", { id: today(), date: today(), lb: v }); closeSheet(); render(); toast("Weight saved."); },
  cardio: () => { CAR = null; cardioSheet(); }, cark: (k) => { CAR.min = $("#cm").value; CAR.kind = k; cardioSheet(); }, carz: (z) => { CAR.min = $("#cm").value; CAR.zone = +z; cardioSheet(); },
  carsave: () => { const m = Math.round(num($("#cm").value)); if (!(m > 0 && m <= 600)) return toast("Type your minutes."); put("sessions", { id: uid("c"), kind: "cardio", date: today(), at: Date.now(), name: CAR.kind, zone: CAR.zone, status: "done", minutes: m, cardioMin: m }); closeSheet(); render(); toast("Cardio saved."); },
  weekly: () => { CI = 0; WKLY = null; weeklySheet(); }, wk: (v) => { if (v === "next") CI++; if (v === "back") CI--; if (v === "use") return saveWeekly(true); if (v === "keep") return saveWeekly(false); weeklySheet(); },
  // food
  hatmode: (v) => { HATMODE = v; keep(); }, fday: (d) => { FD = d; renderFood(); }, fd: (n) => { const d = E.addDays(FD, +n); FD = d > today() ? today() : d; renderFood(); },
  log: (h) => openLogger(h), lgmode: (m) => { LG ||= newLG(); LG.mode = m; drawLogger(); }, lgback: (m) => { LG ||= newLG(); if (m) LG.mode = m; drawLogger(); }, unplate: (i) => { LG.plate.splice(+i, 1); $("#lg-plate").innerHTML = plateHtml(); },
  logplate: () => { const n = LG.plate.length; logFoods(LG.plate); LG.plate = []; closeSheet(); tab = "food"; setHash("food"); render(); toast(`Logged ${plural(n, "food")}.`); },
  savemeal: () => sheet(`<h2 class="title sm">Save as meal</h2><label class="field" style="margin-top:10px"><span>Name</span><input id="mealname" placeholder="e.g. Usual breakfast" maxlength="40"></label>${B("mealsave", "Save", { cls: "btn gold block", style: "margin-top:12px" })}`), mealsave: () => { const n = $("#mealname").value.trim(); if (!n) return $("#mealname").focus(); put("playlists", { id: uid("m"), type: "meal", name: n, foods: LG.plate.map(cleanFood), createdAt: today() }); drawLogger(); toast("Meal saved."); },
  mealplate: (id) => { const m = D.playlists.find((x) => x.id === id); LG.plate.push(...m.foods.map(cleanFood)); $("#lg-plate").innerHTML = plateHtml(); toast(`Added: ${m.name}`); }, mealdel: (id) => { del("playlists", id); drawLogger(); },
  pluslf: (i) => addToPlate(fromLive(LIVE[+i])), plusfood: (i) => addToPlate(fromRow(FOODS[+i])), plusrc: (i) => addToPlate(recentFoods()[+i]), rc: (i) => { const x = recentFoods()[+i]; foodSheet([x.n, x.k, x.p, x.c, x.f], "From your history"); }, food: (i) => foodSheet(FOODS[+i]), lf: (i) => openLive(LIVE[+i].id, "Add food"),
  sv: (i, b) => { const o = PICK.options[+i]; PICK.pick = +i; PICK.f = asRow(PICK.name, o); $$(".chip", b.parentElement).forEach((c) => c.classList.remove("on")); b.classList.add("on"); drawMacros(); }, serv: (v) => { const dir = +v, cur = PICK.servings, step = cur < 1 || (cur === 1 && dir < 0) ? 0.5 : 1; PICK.servings = Math.max(0.5, cur + dir * step); $("#amt").blur(); drawMacros(); },
  toplate: () => { addToPlate(picked()); drawLogger(); }, lognow: () => { logFoods([picked()]); closeSheet(); tab = "food"; setHash("food"); render(); toast("Logged."); },
  qa: (v) => { const q = {}; $$("[data-qa]").forEach((el) => (q[el.dataset.qa] = el.value)); const x = { n: q.n.trim() || "Quick add", k: num(q.k), p: num(q.p), f: num(q.f), c: num(q.c) }; if ([x.k, x.p, x.f, x.c].some((n) => n < 0 || n > 20000)) return toast("Check your numbers."); if (!x.k && !x.p && !x.f && !x.c) return toast("Type at least one number."); if (!x.k) x.k = x.p * 4 + x.c * 4 + x.f * 9; if (v === "plate") { addToPlate(x); return drawLogger(); } logFoods([x]); closeSheet(); tab = "food"; setHash("food"); render(); toast("Logged."); },
  fe: (id) => entrySheet(id), delfood: (id) => { del("foods", id); closeSheet(); render(); toast("Removed."); }, copyfood: (id) => { const x = D.foods.find((f) => f.id === id); put("foods", { ...x, id: uid("f"), imported: undefined, date: FD || today(), at: Date.now(), h: new Date().getHours() }); closeSheet(); render(); toast("Logged again."); },
  bc: () => { const code = ($("#bc")?.value || "").replace(/\D/g, ""); if (code.length < 8) return toast("Type all the numbers under the barcode."); lookupBarcode(code); },
  // sign-up
  yn: (v) => { const [k, i, y] = v.split(":"), pos = window.scrollY; if (k === "pq") { readPQ(); PQ.parq[+i] = y === "1"; renderParq(); } else { readOnb(); onb[k][+i] = y === "1"; renderOnboarding(); } window.scrollTo({ top: pos }); refocus(`yn:${v}`); },
  a: (v) => { readOnb(); const i = v.indexOf(":"), pos = window.scrollY; onb.a[v.slice(0, i)] = v.slice(i + 1); renderOnboarding(); window.scrollTo({ top: pos }); refocus(`a:${v}`); }, am: (v) => { readOnb(); const [k, x] = v.split(":"), l = onb.a[k] || [], pos = window.scrollY; onb.a[k] = l.includes(x) ? l.filter((y) => y !== x) : [...l, x]; renderOnboarding(); window.scrollTo({ top: pos }); refocus(`am:${v}`); }, sq: (k) => { readOnb(); const s = onb.test.squat, pos = window.scrollY; onb.test.squat = s.includes(k) ? s.filter((x) => x !== k) : [...s, k]; renderOnboarding(); window.scrollTo({ top: pos }); refocus(`sq:${k}`); },
  onb: (v) => {
    readOnb();
    if (v.startsWith("keep:")) { const id = v.slice(5), l = onb.a.keepIn || []; onb.a.keepIn = l.includes(id) ? l.filter((x) => x !== id) : [...l, id]; saveDraft(); const box = $("#dis-prev"); if (box) box.innerHTML = dislikePreview(); return; }
    if (v === "cancel") { saveDraft(); onb = null; return go("today"); }
    if (v === "back") onb.step--; else { const bad = onbProblem(ONB[onb.step].id); if (bad) { $("#onb-msg").textContent = bad; return; } if (v === "done") return finishOnboarding(); onb.step++; }
    if (v === "next" && ONB[onb.step - 1].id === "parq") onb.ackAt = new Date().toISOString(); // signed now
    saveDraft(); window.scrollTo({ top: 0 }); renderOnboarding();
  },
  coach: (v, b) => coachAction(v, b, { render, toast, $ }), acct: (v, b) => accountAction(v, b, { backend: BACKEND, go, toast, $, entered: async () => { window.__efRecovery = false; await enterAccount(BACKEND.adapter || (await BACKEND.resume())); }, left: leaveAccount }),
  resync: () => enterAccount(STORE), sendnow: async () => { await STORE.flush({ force: true }).catch(() => {}); await drawUnsent(); const s = await STORE.status(); toast(s.waiting || s.stuck.length ? "Some still couldn't send." : "All sent."); },
  signout: async (v) => { const r = await BACKEND.signOut({ force: v === "force" }); if (!r.signedOut) return sheet(`<h2 class="title sm">Not everything is sent</h2><p class="small" style="margin:8px 0 12px">${plural(r.unsent, "record")} on this phone ${r.unsent === 1 ? "isn't" : "aren't"} in your account yet. Signing out now loses ${r.unsent === 1 ? "it" : "them"}.</p><div class="grid2">${B("close", "Stay")}${B("signout:force", "Sign out anyway", { style: "color:var(--heat)" })}</div>`); closeSheet(); leaveAccount(); toast("Signed out."); },
  movelater: () => { try { sessionStorage.setItem("ef-move-later", "1"); } catch {} closeSheet(); }, moveok: () => movePhone(),
};
const refocus = (act) => { const el = $(`[data-do="${CSS.escape(act)}"]`) || $$("[data-do]").find((x) => x.dataset.do === act); el?.focus({ preventScroll: true }); };
document.addEventListener("click", (ev) => {
  if (ev.target.dataset?.scrim !== undefined) return closeSheet();
  const b = ev.target.closest("[data-do]"); if (!b || b.disabled) return;
  const i = b.dataset.do.indexOf(":"), k = i < 0 ? b.dataset.do : b.dataset.do.slice(0, i), v = i < 0 ? undefined : b.dataset.do.slice(i + 1);
  Promise.resolve().then(() => A[k]?.(v, b)).catch((e) => { console.error(e); toast("That didn't work. Try again."); });
});
document.addEventListener("input", (ev) => { const el = ev.target; if (el.id === "fs") return foodSearch(); if (el.id === "pv-w" && PL) PL.w = el.value; if (el.id === "pv-r" && PL) PL.r = el.value; if (el.id === "amt" && PICK) { const v = num(el.value); if (v > 0) { PICK.servings = v; drawMacros(); } } if (el.dataset.ba !== undefined) el.parentElement.style.setProperty("--cut", `${el.value}%`); });
document.addEventListener("change", async (ev) => {
  const el = ev.target, d = el.dataset;
  if (el.id === "lg-h" && LG) LG.h = +el.value;
  if (el.id === "ack") { if (PQ && tab === "parq") readPQ(); else if (onb) readOnb(); }
  if (d.restore !== undefined && el.files?.[0]) { const f = el.files[0]; el.value = ""; return restoreFile(f); }
  if (d.photonow && el.files?.[0]) { if (onb) readOnb(); if (RC) readRC(); await savePhoto(d.photonow, el.files[0]); keep(); toast(BACKEND ? "Photo saved." : "Photo saved on this device."); }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { if ($("#layer").innerHTML) return closeSheet(); if (PL && PL.phase !== "done") return PL.phase === "exit" ? pv("resume") : pv("exit"); }
  if (PL && !$("#layer").innerHTML && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement?.tagName)) { if (e.key === "ArrowRight") pv("skip"); if (e.key === "ArrowLeft") pv("prev"); if (e.key === " ") { e.preventDefault(); pv("pause"); } }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && PL && PL.phase !== "done") keepAwake(true); if (!document.hidden && D && member() && !PL && !onb && !$(".sheet") && render.day && render.day !== today()) { FD = null; render(); } render.day = today(); });
const offline = () => { $("#offline").hidden = navigator.onLine !== false; };
window.addEventListener("online", offline); window.addEventListener("offline", offline);
function route() { const h = location.hash.slice(1); if (h === "coach-demo" || VIEWS.includes(h) || ACCOUNT.includes(h)) { if (h !== tab) { tab = h; closeSheet(); render(); } } }
window.addEventListener("hashchange", route);

// ---------- Accounts (only when BACKEND is set) ----------
const realStore = async () => (BACKEND ? STORE : openStore(DB_REAL));
const idle = () => !PL && !onb && !$(".sheet") && !RC && !PQ;
async function enterAccount(store) { // after signing in: get the account's data before showing anything
  STORE = store; DB = store; MODE = "real"; onb = null; ls.set("ef-mode", "real"); tab = "today"; setHash("today"); await loadAll(); render();
  try { await store.sync(); SYNCED = true; } catch (e) { console.warn("sync:", e?.message || e); }
  await loadAll(); await coachSync(); render(); if (SYNCED) await offerMove();
}
async function backgroundSync() { if (!STORE || MODE !== "real") return; try { const r = await STORE.sync(); SYNCED = true; if (r.n) STALE = true; if (!member() || STALE) await refreshIfIdle(); await coachSync(); } catch {} }
async function refreshIfIdle() { if (STALE && MODE === "real" && idle()) { STALE = false; await loadAll(); keep(); } else if (!member() && STORE && MODE === "real" && idle()) { await loadAll(); render(); } }
function leaveAccount() { STORE = null; SYNCED = false; FEED = null; DB = null; D = emptyD(); REV++; closePlayer(); closeSheet(); onb = null; tab = "login"; setHash(""); render(); }
async function coachSync() { // replies, notes and plan edits. No connection = keep what we had; never treat that as "all edits removed"
  if (!STORE || MODE !== "real") return;
  let f; try { f = await STORE.coachFeed(); } catch { return; }
  FEED = f; if (!member() || PL) return;
  const r = E.applyPlanEdits({ EX, profile: P(), intake: I(), test: latestTest(), program: G(), playlists: D.playlists, saved: savedIds() }, f.edits);
  if (!r.changed) return;
  put("profile", r.profile); if (r.program && JSON.stringify(r.program) !== JSON.stringify(G())) putProgram(r.program);
  const ids = new Set(r.playlists.map((x) => x.id)); D.playlists.filter((x) => !ids.has(x.id)).forEach((x) => del("playlists", x.id)); r.playlists.filter((x) => x.coach && !D.playlists.some((y) => y.id === x.id)).forEach((x) => put("playlists", x));
  if (idle()) { keep(); if (r.applied.length) toast("Coach Q changed your plan."); }
}
async function offerMove() { // ask first, move once, never erase the phone's copy
  let c = null; try { c = JSON.parse(ls.get("ef-phone-import")); } catch {}
  if (c && (c.done || c.uid !== STORE.uid) || ss.get("ef-move-later")) return;
  const me = await (await openStore(DB_REAL)).get("profile", "me").catch(() => null); if (!me || me.sample) return;
  sheet(`<h2 class="title sm">Move this phone's data?</h2><p class="small" style="margin:8px 0 12px">This phone has ${esc(me.name)}'s workouts from before accounts. Move them into your account? The phone's own copy stays.</p><div class="grid2">${B("movelater", "Not now")}${B("moveok", "Move it", { cls: "btn gold" })}</div>`);
}
async function movePhone() {
  sheet(`<p class="small">Moving…</p>`);
  const r = await BACKEND.moveMyPhoneData(await openStore(DB_REAL)); await loadAll(); closeSheet(); render();
  if (!r.done) return toast({ claimed: "Another account already took this phone's data.", already: "That was already moved.", sample: "That's the sample member.", empty: "There's nothing to move.", try_again: "Check your internet and try again." }[r.why] || "That didn't work.");
  const n = Object.values(r.counts).reduce((a, x) => a + x, 0);
  sheet(`<h2 class="title sm">Moved</h2><p class="small" style="margin:8px 0">${plural(n, "record")} moved.${r.kept.length ? ` ${plural(r.kept.length, "record")} stayed as your account had ${r.kept.length === 1 ? "it" : "them"}.` : ""}${r.waiting || r.stuck.length ? ` ${r.waiting + r.stuck.length} still to send. See More, Account.` : ""}</p>${B("close", "OK", { cls: "btn gold block" })}`);
}

// ---------- Boot ----------
async function migrate() {
  const raw = ls.get(OLD_KEY); if (!raw || D.profile.length || D.notes.some((n) => n.id === "imported-v2")) return;
  let old; try { old = JSON.parse(raw); } catch { return; }
  if (!old || typeof old !== "object") return;
  ls.set(OLD_BACKUP, raw); // the old key itself is left alone too
  const m = migrateOld(old, { today: today(), EX, engine: E });
  for (const c of COLLECTIONS) if (m.docs[c].length) await DB.putMany(c, m.docs[c]);
  await loadAll();
  if (m.kind === "member") {
    const p = P(), kg = E.KG(p.weightLb), full = { ...p, foodKg: kg, foodAdj: 0 }; put("profile", full);
    if (p.importedKcal) putProfile({ foodAdj: p.importedKcal - E.foodTargets({ goal: p.goal, sex: p.sex, kg, cm: p.heightIn * 2.54, age: age(), job: p.job, status: p.status }).kcal });
    const c = E.makeContext({ EX, profile: P(), intake: I(), test: latestTest(), saved: savedIds() }), pos = p.importedPos, g = E.createProgram(c, { today: today(), weeks: p.weeks || 12 });
    g.pos.programWeek = Math.min(g.weeks, (pos.block - 1) * 4 + pos.week); g.pos.week = g.phase === "foundation" ? Math.min(2, pos.week) : Math.min(4, pos.week); g.pos.idx = pos.idx % g.block.keys.length; if (g.phase !== "foundation" && pos.block > 1) g.block = { ...E.buildBlock(c, { n: pos.block, phase: g.phase }), startDate: today() };
    putProgram(g); if (!lists().some((l) => l.id === "saved")) put("playlists", { id: "saved", type: "list", name: "Saved", ids: [], createdAt: today() });
    setTimeout(() => toast("Your data from the earlier version came with you."), 600);
  } else migratedNote = "You looked around the earlier preview on this device. Any lists and foods you added are kept, and the rest is saved as a backup.";
}
async function boot() {
  try {
    let r = await fetch("exercises.json"); if (!r.ok) r = await fetch("../prototype/exercises.json"); EX = await r.json();
  } catch { $("#app").innerHTML = `<p class="alert">The exercise library didn't load. Check your internet and reload the page.</p>`; return; }
  BY = Object.fromEntries(EX.map((e) => [e.id, e]));
  DB = await openStore(DB_REAL); await loadAll(); await migrate(); // always the phone's own copy first
  if (BACKEND) {
    DB = null; D = emptyD(); REV++;
    try { STORE = BACKEND.resume ? await BACKEND.resume() : null; } catch (e) { console.warn("sign-in:", e?.message || e); }
    if (STORE) { DB = STORE; await loadAll(); }
  }
  const h = location.hash.slice(1); if (VIEWS.includes(h) || ACCOUNT.includes(h) || h === "coach-demo") tab = h;
  if (["recheck", "results", "parq", "preview", "check-email"].includes(tab)) tab = "today";
  if (BACKEND && window.__efRecovery) tab = "new-password"; else if (tab === "new-password") tab = "today";
  if (ls.get("ef-mode") === "sample" && tab !== "coach-demo" && !P()) await useMode("sample");
  offline(); render.day = today(); render(); setInterval(() => { if (render.day !== today() && !PL && !onb && !$(".sheet")) { render.day = today(); FD = null; render(); } }, 60000);
  if (MODE === "real" && G() && P() && !P().dislikeV && tab === "today") { if (!askDislikes(I()?.dislikes || "", true)) putProfile({ dislikeV: 2 }); } // joined before we understood plain words
  if (BACKEND) { backgroundSync().then(() => { if (SYNCED && STORE && MODE === "real" && !window.__efRecovery) return offerMove(); }); window.addEventListener("online", backgroundSync); document.addEventListener("visibilitychange", () => { if (!document.hidden) backgroundSync(); }); setInterval(refreshIfIdle, 3000); }
  if ("serviceWorker" in navigator && location.pathname.startsWith("/lab/fitness-v2/") && !(LOCAL && ss.get("ef-nosw"))) navigator.serviceWorker.register("sw.js", { scope: "/lab/fitness-v2/" }).catch((e) => console.warn("offline mode is off:", e.message));
}
boot().catch((e) => { console.error(e); $("#app").innerHTML = `<p class="alert">The app didn't start. Reload the page to try again.</p>`; });
if (LOCAL) window.__ef = { E, get STORE() { return STORE; }, get D() { return D; }, get PL() { return PL; }, get DB() { return DB; }, ctx, today }; // developer's computer only
