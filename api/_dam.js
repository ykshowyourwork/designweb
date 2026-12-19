// DAM Good Coffee: customer points, staff and owner logins, events calendar. Tables: supabase/dam.sql.
//   Customers  /demo/dam-good-coffee/points   join, sign in, see points, "I'm going"
//   Shop       /demo/dam-good-coffee/admin    staff: points, events, calendar · owner: also rewards and team
// Roles are checked here on every request. DAM accounts are separate from DesiWeb's: a DAM login never opens
// /admin. The DesiWeb owner can sign in on the shop page with his usual email and password.
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import brand from "../brand.json" with { type: "json" };
import { HttpError, site } from "./_core.js";
import { allowed, signIn as desiwebSignIn } from "./_auth.js";
import { db } from "./_network.js";

const hashPw = promisify(scrypt);
const sha = (t) => createHash("sha256").update(String(t)).digest("hex");
const BASE = "/demo/dam-good-coffee";
const DAY = 864e5;
const SESSION_DAYS = { customer: 180, staff: 30, owner: 30 };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const ctx = (c = {}) => ({ fetchImpl: c.fetchImpl ?? fetch, env: c.env ?? process.env, now: c.now ?? Date.now(), ip: c.ip ?? "none" });
export const today = (c) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date(c.now));
const iso = (ms) => new Date(ms).toISOString();
const str = (v, n) => String(v ?? "").trim().slice(0, n);
const id = (v) => { if (!UUID.test(String(v ?? ""))) throw new HttpError(400, "That wasn't found."); return String(v); };
const q = encodeURIComponent;
const email = (v) => { const e = str(v, 200).toLowerCase(); if (!EMAIL.test(e)) throw new HttpError(400, "That email doesn't look right."); return e; };
const realDate = (v) => { const d = String(v ?? ""); if (!DATE.test(d) || Number.isNaN(Date.parse(`${d}T12:00:00Z`)) || iso(Date.parse(`${d}T12:00:00Z`)).slice(0, 10) !== d) throw new HttpError(400, "Pick a date."); return d; };

const MSG = {
  DAM_SHORT: [409, "Not enough points for that."], DAM_NO_MEMBER: [404, "That customer wasn't found."], DAM_UNDONE: [409, "That was already undone."],
  DAM_FULL: [409, "That's more spots than are left."], DAM_CLOSED: [409, "Sign-ups for this event are closed."],
};
async function rpc(c, fn, args) {
  try { return await db(c, "POST", `rpc/${fn}`, args); } catch (e) {
    const k = Object.keys(MSG).find((m) => String(e.message).includes(m));
    if (k) throw new HttpError(...MSG[k]);
    throw e;
  }
}

// ── Slowing down guesses and spam ──
async function throttle(c, key, max, minutes, message) {
  const rows = await db(c, "GET", `dam_attempts?key=eq.${q(key)}&at=gte.${q(iso(c.now - minutes * 6e4))}&select=id&limit=${max}`);
  if (rows.length >= max) throw new HttpError(429, message ?? "Too many tries. Wait 15 minutes and try again.");
}
const strike = (c, key) => db(c, "POST", "dam_attempts", { key, at: iso(c.now) });

// ── Passwords and sessions ──
async function makePass(pw) {
  if (String(pw ?? "").length < 8) throw new HttpError(400, "Use at least 8 characters for the password.");
  if (String(pw).length > 200) throw new HttpError(400, "That password is too long.");
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${(await hashPw(String(pw), salt, 64)).toString("hex")}`;
}
async function checkPass(pw, stored) {
  const [salt, want] = String(stored || `${"0".repeat(32)}:${"0".repeat(128)}`).split(":");
  const got = await hashPw(String(pw ?? "").slice(0, 200), salt, 64);
  return timingSafeEqual(got, Buffer.from(want, "hex")) && Boolean(stored);
}
async function startSession(c, member) {
  const token = randomBytes(32).toString("hex");
  const role = member?.role ?? "owner";
  await db(c, "DELETE", `dam_sessions?expires=lt.${q(iso(c.now))}`);
  await db(c, "POST", "dam_sessions", { hash: sha(token), member_id: member?.id ?? null, expires: iso(c.now + SESSION_DAYS[role] * DAY) });
  return { token, role, name: member?.name ?? "Jordan" };
}
export async function who(c, bearer) {
  const t = /^Bearer ([a-f0-9]{64})$/.exec(String(bearer ?? ""))?.[1];
  if (!t) throw new HttpError(401, "Please sign in.");
  const s = (await db(c, "GET", `dam_sessions?hash=eq.${sha(t)}&expires=gt.${q(iso(c.now))}&select=hash,member_id`))[0];
  if (!s) throw new HttpError(401, "Please sign in again.");
  if (!s.member_id) return { id: null, role: "owner", name: "Jordan", session: s.hash };
  const m = (await db(c, "GET", `dam_members?id=eq.${s.member_id}&select=id,code,name,email,phone,role,points`))[0];
  if (!m) throw new HttpError(401, "Please sign in again.");
  return { ...m, session: s.hash };
}
const staff = (u) => { if (!["staff", "owner"].includes(u.role)) throw new HttpError(403, "That's for the shop only."); return u; };
const owner = (u) => { if (u.role !== "owner") throw new HttpError(403, "Only the owner can change that."); return u; };

async function addMember(c, row) {
  for (let i = 0; i < 6; i += 1) {
    try { return (await db(c, "POST", "dam_members", { ...row, code: String(randomInt(100000, 1000000)) }, "return=representation"))[0]; } catch (e) {
      if (/dam_members_email/.test(e.message)) throw new HttpError(409, "That email already has an account. Sign in instead.");
      if (!/dam_members_code/.test(e.message)) throw e;
    }
  }
  throw new Error("no free customer code");
}

export async function join(b, c) {
  const e = email(b.email); const name = str(b.name, 80);
  if (!name) throw new HttpError(400, "Add your name.");
  await throttle(c, `join:${c.ip}`, 10, 60);
  if (allowed(e, c.env)) throw new HttpError(409, "That email already has an account. Sign in instead.");
  const pass = await makePass(b.password);
  await strike(c, `join:${c.ip}`);
  const m = await addMember(c, { name, email: e, phone: str(b.phone, 30) || null, pass });
  const s = await settings(c);
  if (s.welcome > 0) await rpc(c, "dam_move_points", { p_member: m.id, p_delta: s.welcome, p_kind: "welcome", p_note: "Welcome to DAM", p_by: null, p_key: `welcome:${m.id}` });
  return startSession(c, m);
}

export async function login(b, c) {
  const e = email(b.email);
  await throttle(c, `login:${e}`, 8, 15); await throttle(c, `login:${c.ip}`, 30, 15);
  const bad = async () => { await strike(c, `login:${e}`); await strike(c, `login:${c.ip}`); throw new HttpError(401, "Wrong email or password."); };
  if (allowed(e, c.env)) {
    const s = await desiwebSignIn(e, b.password, c).catch((x) => { if (x.status === 401 || x.status === 400) return null; throw x; });
    return s?.role === "admin" ? startSession(c, null) : bad();
  }
  const m = (await db(c, "GET", `dam_members?email=eq.${q(e)}&select=id,name,role,pass`))[0];
  if (!(await checkPass(b.password, m?.pass))) return bad();
  return startSession(c, m);
}

async function mailLink(c, m, invitedBy) {
  if (!c.env.RESEND_API_KEY) throw new HttpError(503, "Email isn't connected yet.");
  const token = randomBytes(32).toString("hex");
  await db(c, "DELETE", `dam_links?member_id=eq.${m.id}`);
  await db(c, "POST", "dam_links", { hash: sha(token), member_id: m.id, expires: iso(c.now + 7 * DAY) });
  const link = `${site()}${BASE}/${m.role === "customer" ? "points" : "admin"}?code=${token}`;
  const r = await c.fetchImpl("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${c.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: `DAM Good Coffee <${brand.email}>`, to: [m.email],
      subject: invitedBy ? "You're on the DAM team" : "Set your DAM password",
      text: `Hi ${m.name},\n\n${invitedBy ? "You've been added to the DAM Good Coffee shop page. " : ""}Tap this link to set your password:\n\n${link}\n\nIt works once, for 7 days.${invitedBy ? "" : " Didn't ask for this? Ignore this email."}`,
    }),
  });
  if (!r.ok) throw new HttpError(502, "The email didn't send. Try again in a minute.");
}
export async function forgot(b, c) {
  const e = email(b.email);
  await throttle(c, `forgot:${e}`, 3, 60); await throttle(c, `forgot:${c.ip}`, 10, 60);
  await strike(c, `forgot:${e}`); await strike(c, `forgot:${c.ip}`);
  const m = (await db(c, "GET", `dam_members?email=eq.${q(e)}&select=id,name,email,role`))[0];
  if (m) await mailLink(c, m);
  return { ok: true };
}
export async function setPassword(b, c) {
  const gone = new HttpError(401, "That link was already used or is over 7 days old. Tap \"Forgot password?\" for a new one.");
  if (!/^[a-f0-9]{64}$/.test(String(b.code ?? ""))) throw gone;
  const pass = await makePass(b.password);
  // Taking the link and using it is one step, so it can't be used twice.
  const l = (await db(c, "DELETE", `dam_links?hash=eq.${sha(b.code)}&expires=gt.${q(iso(c.now))}`, undefined, "return=representation"))[0];
  if (!l) throw gone;
  await db(c, "DELETE", `dam_sessions?member_id=eq.${l.member_id}`);
  const m = (await db(c, "PATCH", `dam_members?id=eq.${l.member_id}`, { pass }, "return=representation"))[0];
  return startSession(c, m);
}

// ── What everyone can see ──
async function settings(c) { return (await db(c, "GET", "dam_settings?id=eq.1&select=per_dollar,welcome,rewards"))[0]; }
const goingBy = (rows) => rows.reduce((m, r) => m.set(r.event_id, (m.get(r.event_id) ?? 0) + r.party), new Map());

export async function publicInfo(c) {
  const t = today(c);
  const [s, rows] = await Promise.all([
    settings(c),
    db(c, "GET", `dam_events?date=gte.${t}&status=in.(live,confirmed,canceled)&select=id,kind,status,title,date,start_time,end_time,location,details,image,rsvp,capacity&order=date.asc,start_time.asc&limit=300`),
  ]);
  const events = rows.filter((e) => e.kind === "event" && e.status !== "confirmed");
  const ids = events.filter((e) => e.capacity).map((e) => e.id);
  const going = goingBy(ids.length ? await db(c, "GET", `dam_rsvps?event_id=in.(${ids.join(",")})&select=event_id,party`) : []);
  return {
    ...s, today: t,
    events: events.map(({ kind, capacity, ...e }) => ({ ...e, left: capacity ? Math.max(0, capacity - (going.get(e.id) ?? 0)) : null })),
    // Private bookings and blocked days only say "taken", never who or why.
    busy: [...new Set(rows.filter((e) => e.kind !== "event" && e.status === "confirmed").map((e) => e.date))],
  };
}

export async function request(b, c) {
  const name = str(b.name, 80); const phone = str(b.phone, 30); const date = realDate(b.date);
  if (!name || phone.replace(/\D/g, "").length < 10) throw new HttpError(400, "Add your name and a phone number.");
  if (date < today(c)) throw new HttpError(400, "Pick a date that hasn't passed.");
  await throttle(c, `request:${c.ip}`, 5, 60, "That's a lot of requests. Call the shop instead.");
  const taken = await db(c, "GET", `dam_events?date=eq.${date}&kind=in.(booking,blocked)&status=eq.confirmed&select=id&limit=1`);
  if (taken.length) throw new HttpError(409, "That day is taken. Try another date.");
  await strike(c, `request:${c.ip}`);
  await db(c, "POST", "dam_events", { kind: "booking", status: "pending", title: `${name}'s event`, date, details: str(b.details, 1000) || null, contact_name: name, contact_phone: phone, guests: str(b.guests, 40) || null, rsvp: false });
  return { ok: true };
}

// ── Customers ──
const history = (c, member, n) => db(c, "GET", `dam_points?member_id=eq.${member}&select=id,delta,kind,note,by_name,reverses,at&order=at.desc&limit=${n}`);
export async function me(u, c) {
  if (!u.id) return { role: u.role, name: u.name };
  const [s, log, going] = await Promise.all([settings(c), history(c, u.id, 30), db(c, "GET", `dam_rsvps?member_id=eq.${u.id}&select=event_id,party`)]);
  const { session, ...mine } = u;
  return { ...mine, ...s, log: log.map(({ by_name, ...x }) => x), going: Object.fromEntries(going.map((g) => [g.event_id, g.party])) };
}
export async function rsvp(u, b, c) {
  if (!u.id) throw new HttpError(400, "Sign in with a customer account to RSVP.");
  const party = Number(b.party);
  if (!Number.isInteger(party) || party < 0 || party > 10) throw new HttpError(400, "Pick 1 to 10 people.");
  await rpc(c, "dam_rsvp", { p_event: id(b.id), p_member: u.id, p_party: party, p_today: today(c) });
  return { party };
}
export async function deleteMe(u, b, c) {
  if (!u.id || u.role !== "customer") throw new HttpError(400, "Ask the owner to remove a team account.");
  const m = (await db(c, "GET", `dam_members?id=eq.${u.id}&select=pass`))[0];
  await throttle(c, `login:${u.email}`, 8, 15);
  if (!(await checkPass(b.password, m?.pass))) { await strike(c, `login:${u.email}`); throw new HttpError(401, "Wrong password."); }
  await db(c, "DELETE", `dam_members?id=eq.${u.id}`);
  return { ok: true };
}

// ── The shop: points ──
const CARD = "id,code,name,email,phone,role,points,created_at";
export async function find(b, c) {
  const t = str(b.q, 80); const digits = t.replace(/\D/g, "");
  if (!t) return db(c, "GET", `dam_members?role=eq.customer&select=${CARD}&order=created_at.desc&limit=20`);
  if (/^\d{6}$/.test(t)) { const hit = await db(c, "GET", `dam_members?code=eq.${t}&select=${CARD}`); if (hit.length) return hit; }
  const safe = t.replace(/[^\p{L}\p{N}@.+_ '-]/gu, "");
  const ors = [`name.ilike."*${safe}*"`, `email.ilike."*${safe}*"`];
  if (digits.length >= 4) ors.push(`phone.ilike."*${digits.split("").join("*")}*"`);
  return db(c, "GET", `dam_members?or=(${q(ors.join(","))})&select=${CARD}&order=name.asc&limit=20`);
}
export async function member(memberId, c) {
  const m = (await db(c, "GET", `dam_members?id=eq.${id(memberId)}&select=${CARD}`))[0];
  if (!m) throw new HttpError(404, "That customer wasn't found.");
  return { ...m, log: await history(c, m.id, 30) };
}
export async function movePoints(u, b, c) {
  const m = id(b.id); const key = str(b.key, 60);
  if (!/^[\w-]{8,60}$/.test(key)) throw new HttpError(400, "Refresh the page and try again.");
  const s = await settings(c);
  let args;
  if (b.reward) {
    const r = s.rewards.find((x) => x.id === b.reward);
    if (!r) throw new HttpError(404, "That reward isn't offered anymore.");
    args = { p_delta: -r.cost, p_kind: "redeem", p_note: r.name };
  } else if (b.dollars !== undefined) {
    const d = Number(b.dollars);
    if (!(d > 0) || d > 1000) throw new HttpError(400, "Enter what they spent, up to $1,000.");
    const pts = Math.floor(d * s.per_dollar + 1e-6);
    if (pts < 1) throw new HttpError(400, "That's less than one point.");
    args = { p_delta: pts, p_kind: "earn", p_note: `Spent $${d.toFixed(2)}` };
  } else {
    owner(u);
    const d = Number(b.delta);
    if (!Number.isInteger(d) || !d || Math.abs(d) > 10000) throw new HttpError(400, "Enter a whole number of points.");
    args = { p_delta: d, p_kind: "adjust", p_note: str(b.note, 120) || "Changed by the shop" };
  }
  await rpc(c, "dam_move_points", { p_member: m, ...args, p_by: u.name, p_key: key });
  return member(m, c);
}
export async function undoPoints(u, b, c) {
  const p = (await db(c, "GET", `dam_points?id=eq.${id(b.id)}&select=id,member_id,delta,kind,note`))[0];
  if (!p || !["earn", "redeem"].includes(p.kind)) throw new HttpError(400, "That one can't be undone.");
  await rpc(c, "dam_move_points", { p_member: p.member_id, p_delta: -p.delta, p_kind: "undo", p_note: `Undid: ${p.note ?? ""}`.trim(), p_by: u.name, p_key: `undo:${p.id}`, p_reverses: p.id });
  return member(p.member_id, c);
}

// ── The shop: events and calendar ──
export async function calendar(u, month, c) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month ?? ""))) throw new HttpError(400, "Pick a month.");
  const [y, m] = month.split("-").map(Number);
  const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const t = today(c);
  const [rows, pending, s, team] = await Promise.all([
    db(c, "GET", `dam_events?date=gte.${month}-01&date=lte.${end}&status=neq.declined&select=*&order=date.asc,start_time.asc`),
    db(c, "GET", `dam_events?status=eq.pending&date=gte.${t}&select=*&order=date.asc`),
    settings(c),
    u.role === "owner" ? db(c, "GET", "dam_members?role=in.(staff,owner)&select=id,name,email,role&order=name.asc") : null,
  ]);
  const going = goingBy(rows.length ? await db(c, "GET", `dam_rsvps?event_id=in.(${rows.map((r) => r.id).join(",")})&select=event_id,party`) : []);
  return { today: t, events: rows.map((e) => ({ ...e, going: going.get(e.id) ?? 0 })), pending, settings: s, team };
}
export async function guestList(eventId, c) {
  return db(c, "GET", `dam_rsvps?event_id=eq.${id(eventId)}&select=party,dam_members(name,phone)&order=at.asc`)
    .then((r) => r.map((x) => ({ party: x.party, name: x.dam_members?.name, phone: x.dam_members?.phone })));
}
const OK_STATUS = { event: ["draft", "live", "canceled"], booking: ["pending", "confirmed", "declined", "canceled"], blocked: ["confirmed"] };
export async function saveEvent(b, c) {
  const old = b.id ? (await db(c, "GET", `dam_events?id=eq.${id(b.id)}&select=id,kind,status`))[0] : null;
  if (b.id && !old) throw new HttpError(404, "That event is gone. Refresh the page.");
  const kind = old?.kind ?? b.kind;
  if (!OK_STATUS[kind]?.includes(b.status)) throw new HttpError(400, "That didn't look right. Refresh and try again.");
  const time = (v) => { if (!v) return null; if (!TIME.test(v)) throw new HttpError(400, "Check the time."); return v; };
  const title = str(b.title, 120) || (kind === "blocked" ? "Blocked" : "");
  if (!title) throw new HttpError(400, "Give it a name.");
  const cap = b.capacity === "" || b.capacity == null ? null : Number(b.capacity);
  if (cap !== null && (!Number.isInteger(cap) || cap < 1 || cap > 10000)) throw new HttpError(400, "Spots should be a whole number.");
  const image = str(b.image, 500) || null;
  if (image && !/^(https:\/\/|\/(?!\/))[^\s"'<>]+$/.test(image)) throw new HttpError(400, "That picture link doesn't look right.");
  const row = {
    kind, status: b.status, title, date: realDate(b.date), start_time: time(b.start_time), end_time: time(b.end_time), location: str(b.location, 200) || null,
    details: str(b.details, 2000) || null, image, rsvp: kind === "event" && b.rsvp !== false, capacity: cap,
    ...(kind === "booking" ? { contact_name: str(b.contact_name, 80) || null, contact_phone: str(b.contact_phone, 30) || null, guests: str(b.guests, 40) || null } : {}),
  };
  return (old ? await db(c, "PATCH", `dam_events?id=eq.${old.id}`, row, "return=representation") : await db(c, "POST", "dam_events", row, "return=representation"))[0];
}
export async function deleteEvent(b, c) { await db(c, "DELETE", `dam_events?id=eq.${id(b.id)}`); return { ok: true }; }

export async function photo(b, c) {
  const m = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data ?? ""));
  if (!m || m[2].length > 4_000_000) throw new HttpError(400, "Use a JPG, PNG or WebP under 3 MB.");
  const base = c.env.SUPABASE_URL.replace(/\/$/, ""); const key = c.env.SUPABASE_SERVICE_ROLE_KEY;
  const path = `dam/${randomBytes(12).toString("hex")}.${m[1] === "jpeg" ? "jpg" : m[1]}`;
  const r = await c.fetchImpl(`${base}/storage/v1/object/${path}`, { method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": `image/${m[1]}`, "Cache-Control": "max-age=31536000" }, body: Buffer.from(m[2], "base64") });
  if (!r.ok) throw new HttpError(502, "The picture didn't upload. Try again.");
  return { url: `${base}/storage/v1/object/public/${path}` };
}

// ── The owner: rewards and team ──
export async function saveSettings(b, c) {
  const num = (v, max, what) => { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > max) throw new HttpError(400, `Check ${what}.`); return n; };
  if (!Array.isArray(b.rewards) || b.rewards.length > 20) throw new HttpError(400, "Check the rewards.");
  const rewards = b.rewards.map((r) => {
    const name = str(r.name, 60); const cost = num(r.cost, 100000, "the reward points");
    if (!name || cost < 1) throw new HttpError(400, "Each reward needs a name and a point cost.");
    return { id: /^[\w-]{1,40}$/.test(r.id ?? "") ? r.id : randomBytes(6).toString("hex"), name, cost };
  }).sort((x, y) => x.cost - y.cost);
  if (new Set(rewards.map((r) => r.id)).size !== rewards.length) throw new HttpError(400, "Refresh the page and try again.");
  return (await db(c, "PATCH", "dam_settings?id=eq.1", { per_dollar: num(b.per_dollar, 100, "points per dollar"), welcome: num(b.welcome, 10000, "the welcome points"), rewards }, "return=representation"))[0];
}
export async function inviteTeam(b, c) {
  const e = email(b.email); const name = str(b.name, 80); const role = b.role === "owner" ? "owner" : "staff";
  if (!name) throw new HttpError(400, "Add their name.");
  if (allowed(e, c.env)) throw new HttpError(400, "That email already signs in as the owner.");
  let m = (await db(c, "GET", `dam_members?email=eq.${q(e)}&select=id`))[0];
  if (m) {
    // Someone could have joined with this email before. Clear that password and sign everything out,
    // so only the person who gets the email can use the team login.
    await db(c, "DELETE", `dam_sessions?member_id=eq.${m.id}`);
    m = (await db(c, "PATCH", `dam_members?id=eq.${m.id}`, { name, role, pass: null }, "return=representation"))[0];
  } else m = await addMember(c, { name, email: e, role });
  await mailLink(c, m, true);
  return { ok: true };
}
export async function removeTeam(u, b, c) {
  const m = id(b.id);
  if (m === u.id) throw new HttpError(400, "You can't remove yourself.");
  await db(c, "DELETE", `dam_sessions?member_id=eq.${m}`);
  await db(c, "DELETE", `dam_links?member_id=eq.${m}`);
  await db(c, "PATCH", `dam_members?id=eq.${m}`, { role: "customer" });
  return { ok: true };
}

/** One entry point for api/dam.js (and the tests). */
export async function handle(req, res, over = {}) {
  const c = ctx({ ip: str(req.headers["x-real-ip"] ?? String(req.headers["x-forwarded-for"] ?? "").split(",")[0], 60) || "none", ...over });
  const signedIn = () => who(c, req.headers.authorization);
  if (req.method === "GET") {
    const g = req.query ?? {};
    if (g.public) { res?.setHeader?.("Cache-Control", "public, s-maxage=15, stale-while-revalidate=60"); return publicInfo(c); }
    res?.setHeader?.("Cache-Control", "no-store");
    const u = await signedIn();
    if (g.me) return me(u, c);
    staff(u);
    if (g.month) return calendar(u, g.month, c);
    if (g.member) return member(g.member, c);
    if (g.guests) return guestList(g.guests, c);
    if (g.find !== undefined) return find({ q: g.find }, c);
    throw new HttpError(400, "Unknown request.");
  }
  if (req.method !== "POST") throw new HttpError(405, "Not allowed.");
  const b = req.body && typeof req.body === "object" ? req.body : {};
  const open = { join, login, forgot, "set-password": setPassword, request }[b.action];
  if (open) return open(b, c);
  const u = await signedIn();
  switch (b.action) {
    case "logout": await db(c, "DELETE", `dam_sessions?hash=eq.${u.session}`); return { ok: true };
    case "rsvp": return rsvp(u, b, c);
    case "delete-me": return deleteMe(u, b, c);
    case "points": return movePoints(staff(u), b, c);
    case "undo": return undoPoints(staff(u), b, c);
    case "event-save": staff(u); return saveEvent(b, c);
    case "event-delete": staff(u); return deleteEvent(b, c);
    case "photo": staff(u); return photo(b, c);
    case "settings": owner(u); return saveSettings(b, c);
    case "invite": owner(u); return inviteTeam(b, c);
    case "remove-team": return removeTeam(owner(u), b, c);
    default: throw new HttpError(400, "Unknown action.");
  }
}
