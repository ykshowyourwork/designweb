// DAM Good Coffee: runs the real SQL in memory. Who can do what, points math, double taps, capacity, privacy.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { handle } from "../api/_dam.js";
import { fakeRest } from "./fake-rest.js";

const env = { SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "svc", ADMIN_PASSWORD: "owner-pass-123", RESEND_API_KEY: "re_x" };
const now = Date.parse("2026-12-18T20:00:00Z");
let f; let ip = 0;
const call = (body, token, o = {}) => handle({ method: body.get ? "GET" : "POST", query: body.get, body, headers: { authorization: token ? `Bearer ${token}` : "", "x-real-ip": o.ip ?? `1.1.1.${ip += 1}` } }, null, { env, fetchImpl: f.fetchImpl, now: o.now ?? now });
const no = (p, status, re) => assert.rejects(p, (e) => { assert.equal(e.status, status, e.message); if (re) assert.match(e.message, re); return true; });
let own; let cust; let mine; let n = 0;
const key = () => `key-000${n += 1}`;

before(async () => {
  f = await fakeRest();
  own = (await call({ action: "login", email: "gethelp@desiweb.org", password: "owner-pass-123" })).token;
  cust = (await call({ action: "join", name: "Maya", email: "Maya@Example.com", phone: "(323) 555-0101", password: "latte-latte" })).token;
  mine = await call({ get: { me: 1 } }, cust);
});

test("joining gives the welcome points once and a 6-digit code; the same email can't join twice", async () => {
  assert.equal(mine.points, 10); assert.match(mine.code, /^\d{6}$/); assert.equal(mine.role, "customer");
  assert.ok(!JSON.stringify(mine).includes("pass") && !("session" in mine));
  await no(call({ action: "join", name: "X", email: "maya@example.com", password: "12345678" }), 409);
  await no(call({ action: "join", name: "X", email: "gethelp@desiweb.org", password: "12345678" }), 409);
  await no(call({ action: "join", name: "X", email: "a@b.co", password: "short" }), 400);
});

test("sign in works, wrong passwords slow down, signing out ends the session", async () => {
  const s = await call({ action: "login", email: "maya@example.com", password: "latte-latte" });
  await call({ action: "logout" }, s.token);
  await no(call({ get: { me: 1 } }, s.token), 401);
  await call({ action: "join", name: "Guess", email: "guess@example.com", password: "right-right" });
  for (let i = 0; i < 8; i += 1) await no(call({ action: "login", email: "guess@example.com", password: "nope" }), 401);
  await no(call({ action: "login", email: "guess@example.com", password: "right-right" }), 429);
});

test("customers can't reach anything the shop uses", async () => {
  for (const b of [{ get: { month: "2026-12" } }, { get: { find: "" } }, { get: { member: mine.id } }, { get: { guests: mine.id } }, { action: "points", id: mine.id, dollars: 100, key: key() }, { action: "undo", id: mine.id }, { action: "event-save" }, { action: "event-delete" }, { action: "photo" }, { action: "settings" }, { action: "invite" }, { action: "remove-team" }]) {
    await no(call(b, cust), 403); await no(call(b), 401);
  }
});

test("points: $1 = 1 point, a double tap counts once, rewards cost points, never below zero, undo once", async () => {
  const k = key();
  let m = await call({ action: "points", id: mine.id, dollars: 60.75, key: k }, own);
  m = await call({ action: "points", id: mine.id, dollars: 60.75, key: k }, own);
  assert.equal(m.points, 70);
  m = await call({ action: "points", id: mine.id, reward: "pastry", key: key() }, own);
  assert.equal(m.points, 20);
  await no(call({ action: "points", id: mine.id, reward: "pastry", key: key() }, own), 409, /Not enough/);
  const spent = m.log.find((x) => x.kind === "redeem");
  m = await call({ action: "undo", id: spent.id }, own);
  assert.equal(m.points, 70);
  m = await call({ action: "undo", id: spent.id }, own);
  assert.equal(m.points, 70, "undo twice changes nothing");
  for (const dollars of [0, -5, "abc", 5000, Infinity]) await no(call({ action: "points", id: mine.id, dollars, key: key() }, own), 400);
  assert.equal(m.log.reduce((a, x) => a + x.delta, 0), m.points, "the history adds up to the balance");
});

test("the shop finds customers by code, name, phone or email", async () => {
  for (const find of [mine.code, "may", "3235550101", "maya@example.com"]) assert.equal((await call({ get: { find } }, own))[0]?.name, "Maya", find);
  assert.equal((await call({ get: { find: "zzz\"),(role.eq.owner" } }, own)).length, 0);
});

test("events: drafts stay hidden, live ones show, going respects the spots, private bookings only say the day is taken", async () => {
  const base = { action: "event-save", kind: "event", title: "Sip & Spin", date: "2026-12-24", start_time: "09:00", end_time: "12:00", capacity: 3 };
  const e = await call({ ...base, status: "draft" }, own);
  assert.equal((await call({ get: { public: 1 } })).events.length, 0);
  await no(call({ action: "rsvp", id: e.id, party: 1 }, cust), 409);
  await call({ ...base, id: e.id, status: "live" }, own);
  await call({ action: "rsvp", id: e.id, party: 2 }, cust);
  const bo = (await call({ action: "join", name: "Bo", email: "bo@example.com", password: "mocha-mocha" })).token;
  await no(call({ action: "rsvp", id: e.id, party: 2 }, bo), 409, /spots/);
  await call({ action: "rsvp", id: e.id, party: 3 }, cust);
  assert.equal((await call({ get: { public: 1 } })).events[0].left, 0);
  await call({ action: "rsvp", id: e.id, party: 0 }, cust);
  await call({ action: "rsvp", id: e.id, party: 2 }, bo);
  assert.deepEqual((await call({ get: { guests: e.id } }, own)).map((g) => [g.name, g.party]), [["Bo", 2]]);

  await call({ action: "request", name: "Sam Secret", phone: "323-555-0199", date: "2027-01-09", guests: "20 to 50", details: "Birthday" });
  let cal = await call({ get: { month: "2027-01" } }, own);
  assert.equal(cal.pending[0].contact_name, "Sam Secret");
  assert.deepEqual((await call({ get: { public: 1 } })).busy, []);
  await call({ ...cal.pending[0], action: "event-save", status: "confirmed" }, own);
  const pub = await call({ get: { public: 1 } });
  assert.deepEqual(pub.busy, ["2027-01-09"]);
  assert.ok(!JSON.stringify(pub).includes("Secret"));
  await no(call({ action: "request", name: "Al", phone: "3235550100", date: "2027-01-09" }), 409);
  await no(call({ action: "request", name: "Al", phone: "3235550100", date: "2026-12-01" }), 400);
  await no(call({ action: "request", name: "Al", phone: "3235550100", date: "2027-02-31" }), 400);
  await no(call({ ...base, status: "live", image: "javascript:alert(1)" }, own), 400);
});

test("team: an invite clears any password set before, staff can add points but not change rewards or adjust", async () => {
  const early = (await call({ action: "join", name: "Not Kim", email: "kim@example.com", password: "i-was-first" })).token;
  await call({ action: "invite", name: "Kim", email: "kim@example.com", role: "staff" }, own);
  await no(call({ get: { me: 1 } }, early), 401);
  await no(call({ action: "login", email: "kim@example.com", password: "i-was-first" }), 401);
  const code = /admin\?code=([a-f0-9]{64})/.exec(f.emails.at(-1).text)[1];
  const kim = await call({ action: "set-password", code, password: "barista-99" });
  assert.equal(kim.role, "staff");
  await no(call({ action: "set-password", code, password: "barista-99" }), 401);
  await call({ action: "points", id: mine.id, dollars: 5, key: key() }, kim.token);
  await no(call({ action: "points", id: mine.id, delta: 500, key: key() }, kim.token), 403);
  await no(call({ action: "settings", per_dollar: 50, welcome: 0, rewards: [] }, kim.token), 403);
  assert.equal((await call({ get: { month: "2026-12" } }, kim.token)).team, null);
  const team = (await call({ get: { month: "2026-12" } }, own)).team;
  await call({ action: "remove-team", id: team[0].id }, own);
  await no(call({ get: { me: 1 } }, kim.token), 401);
});

test("forgot password: a 7-day link, same answer for unknown emails, and old sessions end", async () => {
  const sent = f.emails.length;
  assert.deepEqual(await call({ action: "forgot", email: "nobody@example.com" }), { ok: true });
  assert.equal(f.emails.length, sent);
  await call({ action: "forgot", email: "maya@example.com" });
  const code = /points\?code=([a-f0-9]{64})/.exec(f.emails.at(-1).text)[1];
  await no(call({ action: "set-password", code, password: "new-latte-1" }, null, { now: now + 8 * 864e5 }), 401);
  const s = await call({ action: "set-password", code, password: "new-latte-1" });
  await no(call({ get: { me: 1 } }, cust), 401);
  await no(call({ action: "delete-me", password: "wrong" }, s.token), 401);
  await call({ action: "delete-me", password: "new-latte-1" }, s.token);
  await no(call({ get: { me: 1 } }, s.token), 401);
});

test("the owner sets the rewards", async () => {
  const s = await call({ action: "settings", per_dollar: 2, welcome: 25, rewards: [{ name: "Hat", cost: 500 }, { id: "drink", name: "Drink", cost: 80 }] }, own);
  assert.deepEqual(s.rewards.map((r) => r.name), ["Drink", "Hat"]);
  assert.equal((await call({ get: { public: 1 } })).per_dollar, 2);
  await no(call({ action: "settings", per_dollar: 2, welcome: 25, rewards: [{ name: "Free", cost: 0 }] }, own), 400);
});
