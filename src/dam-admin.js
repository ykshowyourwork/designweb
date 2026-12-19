// /demo/dam-good-coffee/admin: the shop's page. Points at the counter, events, calendar, rewards, team.
import { BASE, busy, clock, day, esc, hours, keep, monthDays, monthName, monthOf, post, read, session, shift, signInForm } from "./dam.js";

const $ = (id) => document.getElementById(id);
const dlg = $("dlg");
let my; let month; let cal; let tab = "points"; let who = null;

const start = () => { $("out").hidden = true; $("app").hidden = true; $("sign").hidden = false; signInForm($("sign"), { canJoin: false, done: show }); };
const LA = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
const guard = (e) => { if (e.status === 401) { dlg.close(); start(); return true; } return false; };

async function load() { cal = await read({ month }); }
async function show() {
  try {
    my = await read({ me: 1 });
    if (my.role === "customer") { location.replace(`${BASE}/points`); return; }
    month ??= monthOf(LA());
    await load();
  } catch (e) { if (guard(e)) return; $("sign").hidden = true; $("app").hidden = false; $("app").innerHTML = `<p class="msg err">${esc(e.message)}</p><button class="btn" id="again">Try again</button>`; $("again").onclick = show; return; }
  $("sign").hidden = true; $("out").hidden = false; $("app").hidden = false;
  const code = new URLSearchParams(location.search).get("m");
  if (code) { history.replaceState(null, "", location.pathname); tab = "points"; who = (await read({ find: code }).catch(() => []))[0] ?? null; if (who) who = await read({ member: who.id }).catch(() => null); }
  draw();
}
const TABS = { points: "Points", calendar: "Calendar", requests: "Requests", rewards: "Rewards", team: "Team" };
function draw() {
  $("app").innerHTML = `<h1>The shop</h1><div class="tabs" role="tablist">${Object.entries(TABS).filter(([k]) => my.role === "owner" || !["rewards", "team"].includes(k)).map(([k, v]) => `<button role="tab" data-tab="${k}" aria-selected="${k === tab}">${v}${k === "requests" && cal.pending.length ? `<span class="n">${cal.pending.length}</span>` : ""}</button>`).join("")}</div><div id="pane"></div>`;
  $("app").querySelectorAll("[data-tab]").forEach((b) => { b.onclick = () => { tab = b.dataset.tab; draw(); }; });
  ({ points, calendar, requests, rewards, team })[tab]($("pane"));
}

// ── Points ──
let asked = 0;
async function search(q) {
  const n = asked += 1;
  let rows; try { rows = await read({ find: q }); } catch (e) { if (!guard(e) && $("hits")) $("hits").innerHTML = `<li class="msg err">${esc(e.message)}</li>`; return; }
  if (n !== asked || !$("hits")) return;
  $("hits").innerHTML = rows.map((m) => `<li><div class="grow"><b>${esc(m.name)}</b><small>${esc([m.code, m.phone, m.email].filter(Boolean).join(" · "))}</small></div><b>${m.points}</b><button class="btn line" data-id="${m.id}">Open</button></li>`).join("") || "<li>No one by that name, phone or code.</li>";
  $("hits").querySelectorAll("[data-id]").forEach((b) => { b.onclick = () => busy(b, null, async () => { who = await read({ member: b.dataset.id }); draw(); }); });
}
function points(p) {
  if (!who) {
    p.innerHTML = `<div class="box"><label>Customer's code, phone or name<input id="find" type="search" autocomplete="off" placeholder="Like 482 913" /></label><p class="muted" style="margin:10px 0 0">Or point this phone's camera at the code on their card.</p></div><div class="box"><ul class="list" id="hits"><li>Loading…</li></ul></div>`;
    let t; $("find").oninput = (e) => { clearTimeout(t); t = setTimeout(() => { const v = e.target.value.trim(); search(/^\d{3} \d{3}$/.test(v) ? v.replace(" ", "") : v); }, 250); };
    $("find").focus({ preventScroll: true }); search(""); return;
  }
  const m = who; const s = cal.settings;
  p.innerHTML = `<button class="link" id="back">← Next customer</button>
    <div class="box"><div class="row" style="justify-content:space-between"><div><h2 style="margin:0">${esc(m.name)}</h2><small>${esc([m.code, m.phone].filter(Boolean).join(" · "))}</small></div><div style="text-align:right"><div class="big">${m.points}</div><small>points</small></div></div></div>
    <form class="box" id="earn"><label>They spent<input name="dollars" type="number" inputmode="decimal" min="0.01" max="1000" step="0.01" placeholder="0.00" required /></label><button class="btn wide" id="add">Add points</button><p class="msg" role="status" id="msg"></p></form>
    <div class="box"><h2>Use points</h2><ul class="list">${s.rewards.map((r) => `<li><div class="grow"><b>${esc(r.name)}</b><small>${r.cost} points</small></div><button class="btn ${m.points >= r.cost ? "red" : "line"}" data-r="${esc(r.id)}" ${m.points < r.cost ? "disabled" : ""}>${m.points >= r.cost ? "Give it" : `${r.cost - m.points} short`}</button></li>`).join("") || "<li>No rewards set yet.</li>"}</ul></div>
    ${my.role === "owner" ? '<form class="box" id="adj"><h2>Fix points</h2><div class="two"><label>Add or take away<input name="delta" type="number" step="1" placeholder="-10 or 10" required /></label><label>Why<input name="note" maxlength="120" /></label></div><button class="btn line">Save</button><p class="msg" role="status"></p></form>' : ""}
    <div class="box"><h2>History</h2><ul class="list">${m.log.map((x) => `<li><div class="grow"><b>${esc(x.note || x.kind)}</b><small>${new Date(x.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}${x.by_name ? ` · ${esc(x.by_name)}` : ""}</small></div><b>${x.delta > 0 ? "+" : ""}${x.delta}</b>${["earn", "redeem"].includes(x.kind) && !m.log.some((y) => y.reverses === x.id) ? `<button class="link" data-undo="${x.id}">Undo</button>` : ""}</li>`).join("") || "<li>Nothing yet.</li>"}</ul></div>`;
  $("back").onclick = () => { who = null; draw(); };
  const done = (next, text) => { const d = next.points - who.points; who = next; draw(); $("msg").textContent = text ?? `${d > 0 ? "+" : ""}${d} points. They have ${next.points}.`; $("msg").className = "msg ok"; };
  // One key per screen, so a double tap or a retry after bad signal never counts twice.
  const key = crypto.randomUUID();
  const earn = $("earn");
  const preview = () => { const n = Math.floor(Number(earn.dollars.value) * s.per_dollar + 1e-6); $("add").textContent = n > 0 ? `Add ${n} points` : "Add points"; };
  earn.dollars.oninput = preview;
  earn.onsubmit = (e) => { e.preventDefault(); busy($("add"), $("msg"), async () => done(await post("points", { id: m.id, dollars: earn.dollars.value, key: `e-${key}` }))); };
  p.querySelectorAll("[data-r]").forEach((b) => { b.onclick = () => { const r = s.rewards.find((x) => x.id === b.dataset.r); if (confirm(`Use ${r.cost} points for: ${r.name}?`)) busy(b, $("msg"), async () => done(await post("points", { id: m.id, reward: r.id, key: `r-${key}` }), `${r.name}. Hand it over!`)); }; });
  p.querySelectorAll("[data-undo]").forEach((b) => { b.onclick = () => busy(b, $("msg"), async () => done(await post("undo", { id: b.dataset.undo }))); });
  if ($("adj")) $("adj").onsubmit = (e) => { e.preventDefault(); busy(e.target.querySelector(".btn"), e.target.querySelector(".msg"), async () => done(await post("points", { id: m.id, delta: Number(e.target.delta.value), note: e.target.note.value, key: `a-${key}` }))); };
}

// ── Calendar ──
const chipClass = (e) => (e.status === "canceled" ? "canceled" : e.kind === "blocked" ? "blocked" : e.kind === "booking" ? (e.status === "pending" ? "pending" : "booking") : e.status === "draft" ? "draft" : "");
const chipText = (e) => `${e.start_time ? `${clock(e.start_time)} ` : ""}${e.title}${e.going ? ` (${e.going})` : ""}`;
function calendar(p) {
  const { blanks, days } = monthDays(month);
  p.innerHTML = `<div class="cal-head"><button id="prev" aria-label="Last month">‹</button><b aria-live="polite">${monthName(month)}</b><button id="next" aria-label="Next month">›</button></div>
    <div class="cal">${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => `<div class="dow">${d}</div>`).join("")}${'<div class="day off"></div>'.repeat(blanks)}${days.map((d) => `<div class="day ${d < cal.today ? "past" : ""} ${d === cal.today ? "today" : ""}"><button class="num" data-day="${d}" aria-label="${day(d, { month: "long", day: "numeric" })}">${Number(d.slice(8))}</button>${cal.events.filter((e) => e.date === d).map((e) => `<button class="chip ${chipClass(e)}" data-e="${e.id}" title="${esc(chipText(e))}">${e.start_time ? `<span class="t">${clock(e.start_time)} </span>` : ""}${esc(e.title)}${e.going ? ` (${e.going})` : ""}</button>`).join("")}</div>`).join("")}</div>
    <div class="key"><span class="chip">Live event</span><span class="chip draft">Draft</span><span class="chip booking">Private booking</span><span class="chip pending">Waiting on you</span><span class="chip blocked">Blocked</span></div>
    <p class="muted">Tap a day to add something. Only live events show on the website.</p><button class="btn" id="new">Make an event</button>`;
  const turn = (n) => (ev) => busy(ev.currentTarget, null, async () => { const was = month; month = shift(month, n); try { await load(); } catch (e) { month = was; if (!guard(e)) throw e; return; } draw(); });
  $("prev").onclick = turn(-1); $("next").onclick = turn(1);
  $("new").onclick = () => edit({ kind: "event", date: month === monthOf(cal.today) ? cal.today : `${month}-01` });
  p.querySelectorAll("[data-e]").forEach((b) => { b.onclick = () => edit(cal.events.find((e) => e.id === b.dataset.e)); });
  p.querySelectorAll("[data-day]").forEach((b) => { b.onclick = () => {
    const d = b.dataset.day; if (d < cal.today) return;
    open(`<h2>${day(d, { weekday: "long", month: "long", day: "numeric" })}</h2><div class="row"><button class="btn" id="d1">Make an event</button><button class="btn line" id="d2">Private booking</button><button class="btn line" id="d3">Block the day</button></div><p class="msg" role="status"></p>`);
    $("d1").onclick = () => edit({ kind: "event", date: d }); $("d2").onclick = () => edit({ kind: "booking", date: d });
    $("d3").onclick = (ev) => busy(ev.currentTarget, dlg.querySelector(".msg"), async () => { await post("event-save", { kind: "blocked", status: "confirmed", title: "Blocked", date: d }); await after(); });
  }; });
}
const open = (body) => { dlg.innerHTML = `<button class="x" aria-label="Close">✕</button>${body}`; dlg.querySelector(".x").onclick = () => dlg.close(); if (!dlg.open) dlg.showModal(); };
dlg.onclick = (e) => { if (e.target === dlg) dlg.close(); };
async function after() { await load(); dlg.close(); draw(); }

// Flyers are shrunk before upload so they load fast.
async function shrink(file) {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error("That file isn't a picture we can use."); });
  const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height)); const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}
function edit(e) {
  const isEvent = e.kind === "event"; const v = (k) => esc(e[k] ?? "");
  if (e.kind === "blocked") {
    open(`<h2>${day(e.date)}</h2><p>This day is blocked.</p><button class="btn" id="un">Open it back up</button><p class="msg" role="status"></p>`);
    $("un").onclick = (ev) => busy(ev.currentTarget, dlg.querySelector(".msg"), async () => { await post("event-delete", { id: e.id }); await after(); }); return;
  }
  open(`<h2>${e.id ? "Edit" : "New"} ${isEvent ? "event" : "booking"}</h2><form id="ef"><label>${isEvent ? "Event name" : "What is it?"}<input name="title" maxlength="120" value="${v("title")}" required /></label>
    <label>Date<input name="date" type="date" value="${v("date")}" required /></label><div class="two"><label>Starts<input name="start_time" type="time" value="${v("start_time")}" /></label><label>Ends<input name="end_time" type="time" value="${v("end_time")}" /></label></div>
    ${isEvent ? "" : `<div class="two"><label>Their name<input name="contact_name" value="${v("contact_name")}" /></label><label>Their phone<input name="contact_phone" type="tel" value="${v("contact_phone")}" /></label></div><label>How many people<input name="guests" value="${v("guests")}" /></label>`}
    <label>Details<textarea name="details" rows="4" maxlength="2000">${v("details")}</textarea></label>
    ${isEvent ? `<label>Where (leave empty for the shop)<input name="location" maxlength="200" value="${v("location")}" /></label><label>Flyer or photo<input id="file" type="file" accept="image/*" /></label><img class="flyer" id="fly" alt="Flyer" ${e.image ? `src="${v("image")}"` : "hidden"} /><input type="hidden" name="image" value="${v("image")}" /><button type="button" class="link" id="nofly" ${e.image ? "" : "hidden"}>Remove picture</button>
      <label class="check"><input name="rsvp" type="checkbox" ${e.rsvp === false ? "" : "checked"} /> Let people tap "I'm going"</label><label>Spots (leave empty for no limit)<input name="capacity" type="number" min="1" step="1" value="${v("capacity")}" /></label>` : ""}
    <p class="msg" role="status"></p><div class="row">${isEvent ? `<button class="btn red" data-s="live">${e.status === "live" ? "Save" : "Put it on the website"}</button>${e.status === "live" ? '<button class="btn line" data-s="canceled">Cancel event</button>' : '<button class="btn line" data-s="draft">Save as draft</button>'}` : `<button class="btn red" data-s="confirmed">${e.status === "confirmed" ? "Save" : "Say yes, book it"}</button>${e.status === "pending" ? '<button class="btn line" data-s="declined">Say no</button>' : ""}${e.status === "confirmed" ? '<button class="btn line" data-s="canceled">Cancel booking</button>' : ""}`}</div></form>
    ${isEvent && e.id ? '<div id="guests" style="margin-top:18px"></div>' : ""}${e.id ? '<button class="link" id="kill">Delete</button>' : ""}`);
  const f = $("ef"); const msg = f.querySelector(".msg"); let uploading = false;
  if (isEvent) {
    $("file").onchange = async (ev) => { const file = ev.target.files[0]; if (!file) return; uploading = true; msg.textContent = "Uploading…"; msg.className = "msg"; try { const { url } = await post("photo", { data: await shrink(file) }); f.image.value = url; $("fly").src = url; $("fly").hidden = false; $("nofly").hidden = false; msg.textContent = ""; } catch (x) { msg.textContent = x.message; msg.className = "msg err"; } uploading = false; };
    $("nofly").onclick = () => { f.image.value = ""; $("file").value = ""; $("fly").hidden = true; $("nofly").hidden = true; };
    if (e.id) read({ guests: e.id }).then((g) => { if ($("guests")) $("guests").innerHTML = `<h2>${g.reduce((a, x) => a + x.party, 0)} going</h2><ul class="list">${g.map((x) => `<li><div class="grow"><b>${esc(x.name)}</b><small>${esc(x.phone ?? "")}</small></div><b>${x.party}</b></li>`).join("")}</ul>`; }).catch(() => {});
  }
  f.onsubmit = (ev) => {
    ev.preventDefault(); const b = ev.submitter ?? f.querySelector("[data-s]"); if (uploading) return;
    if (b.dataset.s === "canceled" && !confirm("Cancel it? Live events stay on the website marked canceled.")) return;
    const body = { ...e, ...Object.fromEntries(new FormData(f)), status: b.dataset.s }; if (isEvent) body.rsvp = f.rsvp.checked; delete body.going;
    busy(b, msg, async () => { await post("event-save", body); month = monthOf(body.date); await after(); });
  };
  if ($("kill")) $("kill").onclick = (ev) => { if (confirm("Delete it for good? This also removes who's going.")) busy(ev.currentTarget, msg, async () => { await post("event-delete", { id: e.id }); await after(); }); };
}
function requests(p) {
  p.innerHTML = cal.pending.length ? cal.pending.map((e) => `<div class="box"><h2 style="margin-bottom:4px">${esc(e.contact_name ?? e.title)}</h2><p style="margin:0 0 10px"><b>${day(e.date, { weekday: "long", month: "long", day: "numeric" })}</b>${e.guests ? ` · ${esc(e.guests)} people` : ""}</p><p class="muted" style="white-space:pre-wrap">${esc(e.details ?? "")}</p><div class="row"><button class="btn" data-e="${e.id}">Open</button><a class="btn line" href="tel:${esc((e.contact_phone ?? "").replace(/[^\d+]/g, ""))}">Call ${esc(e.contact_phone ?? "")}</a></div></div>`).join("") : '<p class="muted">No requests waiting. When someone asks to book the shop, it shows up here.</p>';
  p.querySelectorAll("[data-e]").forEach((b) => { b.onclick = () => edit(cal.pending.find((e) => e.id === b.dataset.e)); });
}

// ── Owner: rewards and team ──
function rewards(p) {
  const s = cal.settings;
  const line = (r = {}) => `<li><input name="rn" aria-label="Reward" value="${esc(r.name ?? "")}" placeholder="Free cookie" maxlength="60" data-id="${esc(r.id ?? "")}" required /><input name="rc" aria-label="Points" type="number" min="1" step="1" value="${r.cost ?? ""}" placeholder="Points" style="max-width:110px" required /><button type="button" class="link" data-x>Remove</button></li>`;
  p.innerHTML = `<form class="box" id="rf"><div class="two"><label>Points for every $1<input name="per_dollar" type="number" min="0" max="100" step="1" value="${s.per_dollar}" required /></label><label>Points for joining<input name="welcome" type="number" min="0" max="10000" step="1" value="${s.welcome}" required /></label></div><h2 style="margin:10px 0 0">Rewards</h2><ul class="list" id="rl">${s.rewards.map(line).join("")}</ul><button type="button" class="btn line" id="more">Add a reward</button><button class="btn">Save</button><p class="msg" role="status"></p></form>`;
  $("more").onclick = () => $("rl").insertAdjacentHTML("beforeend", line());
  $("rl").onclick = (e) => { if (e.target.closest("[data-x]")) e.target.closest("li").remove(); };
  $("rf").onsubmit = (e) => { e.preventDefault(); const f = e.target; const msg = f.querySelector(".msg"); busy(f.querySelector(".btn:not(.line)"), msg, async () => {
    const list = [...$("rl").children].map((li) => ({ id: li.querySelector("[name=rn]").dataset.id, name: li.querySelector("[name=rn]").value, cost: Number(li.querySelector("[name=rc]").value) }));
    cal.settings = await post("settings", { per_dollar: Number(f.per_dollar.value), welcome: Number(f.welcome.value), rewards: list }); draw(); const m = $("rf").querySelector(".msg"); m.textContent = "Saved."; m.className = "msg ok";
  }); };
}
function team(p) {
  p.innerHTML = `<div class="box"><ul class="list">${cal.team.map((m) => `<li><div class="grow"><b>${esc(m.name)}</b><small>${esc(m.email)} · ${m.role === "owner" ? "Owner" : "Staff"}</small></div>${m.id === my.id ? "" : `<button class="link" data-rm="${m.id}">Remove</button>`}</li>`).join("") || "<li>No one yet.</li>"}</ul></div>
    <form class="box" id="tf"><h2 style="margin:0">Add someone</h2><label>Name<input name="name" maxlength="80" required /></label><label>Email<input name="email" type="email" required /></label><label>They can<select name="role"><option value="staff">Staff: points, events, calendar</option><option value="owner">Owner: everything, plus rewards and team</option></select></label><button class="btn">Email them a link</button><p class="msg" role="status"></p></form>`;
  $("tf").onsubmit = (e) => { e.preventDefault(); busy(e.target.querySelector(".btn"), e.target.querySelector(".msg"), async () => { await post("invite", Object.fromEntries(new FormData(e.target))); await load(); draw(); const m = $("tf").querySelector(".msg"); m.textContent = "Sent. Their link works for 7 days."; m.className = "msg ok"; }); };
  p.querySelectorAll("[data-rm]").forEach((b) => { b.onclick = () => { if (confirm("Take away their shop login?")) busy(b, null, async () => { await post("remove-team", { id: b.dataset.rm }); await load(); draw(); }); }; });
}
$("out").onclick = async () => { await post("logout").catch(() => {}); keep(null); who = null; start(); };
new URLSearchParams(location.search).has("code") || !session() ? start() : show();
