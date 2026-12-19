// Owner sign-in for /admin, /admin/invoices and /admin/network.
// Two ways in, either works:
//   1. The owner's email + the admin password (ADMIN_PASSWORD), same as YKE and The Set.
//   2. The owner's email + their own password on the Supabase Auth account, which they
//      set or reset themselves from the "Forgot password?" email.
// Only the owner emails get in: ADMIN_EMAILS (comma list), else the brand email.
//
//
// Callers (2026-11-25): people Jordan invites from the Network page (table network_callers).
// They sign in on the same form with their own Supabase Auth password, which they set from
// the invite email (the same one-time-code link as "Forgot password?"). Their session says
// role "caller"; requireOwner still turns them away, so they only reach /api/call.
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ADMIN_PASSWORD, ADMIN_EMAILS (optional).
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import brand from "../brand.json" with { type: "json" };
import { HttpError, checkAdmin, site } from "./_core.js";
import { findCaller, saveCaller } from "./_callers.js";
import { ctx, db } from "./_network.js";

// Every "set your password" link (invites and "Forgot password?") lasts 7 days and works once.
const LINK_DAYS = 7;
const sha = (t) => createHash("sha256").update(String(t)).digest("hex");

const opts = (c = {}) => ({ fetchImpl: c.fetchImpl ?? fetch, env: c.env ?? process.env });

async function gotrue(path, init, c) {
  const { SUPABASE_URL: base, SUPABASE_SERVICE_ROLE_KEY: key } = c.env;
  if (!base || !key) throw new HttpError(503, "Sign-in isn't connected yet (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY).");
  const res = await c.fetchImpl(`${base.replace(/\/$/, "")}/auth/v1/${path}`, {
    ...init,
    headers: { apikey: key, "content-type": "application/json", ...init.headers },
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export function allowed(email, env) {
  const list = String(env.ADMIN_EMAILS || brand.email)
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(String(email ?? "").trim().toLowerCase());
}

function isAdminPassword(password, env) {
  const want = String(env.ADMIN_PASSWORD ?? "");
  const got = String(password ?? "");
  return want.length >= 8 && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

const session = (d, who) => ({ token: d.access_token, refresh: d.refresh_token, expiresAt: d.expires_at, email: d.user?.email, role: who.role, name: who.name });

/** Owner → admin; an active caller → caller; anyone else → null. Owners never touch the database here. */
async function whoIs(email, c) {
  const e = String(email ?? "").trim().toLowerCase();
  if (!e) return null;
  if (allowed(e, c.env)) return { role: "admin", email: e, name: "Jordan" };
  if (!c.env.SUPABASE_URL || !c.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const k = await findCaller(e, c).catch(() => null);
  return k ? { role: "caller", email: e, name: k.name } : null;
}

/** Email + password → a session, or 401. */
export async function signIn(email, password, c) {
  c = opts(c);
  if (!email || !password) throw new HttpError(400, "Enter your email and password.");
  // The admin password always works for an owner email.
  if (isAdminPassword(password, c.env)) {
    if (!allowed(email, c.env)) throw new HttpError(401, "Wrong email or password.");
    return { token: `pw:${password}`, refresh: null, expiresAt: null, email: String(email).trim().toLowerCase(), role: "admin", name: "Jordan" };
  }
  if (!c.env.SUPABASE_URL || !c.env.SUPABASE_SERVICE_ROLE_KEY) throw new HttpError(401, "Wrong email or password.");
  const r = await gotrue("token?grant_type=password", { method: "POST", body: JSON.stringify({ email: String(email).trim(), password: String(password) }) }, c);
  const who = r.ok ? await whoIs(r.data.user?.email, c) : null;
  if (!who) throw new HttpError(401, "Wrong email or password.");
  return session(r.data, who);
}

/** A refresh token → a new session, so the page stays signed in. */
export async function refresh(refreshToken, c) {
  c = opts(c);
  const r = await gotrue("token?grant_type=refresh_token", { method: "POST", body: JSON.stringify({ refresh_token: String(refreshToken ?? "") }) }, c);
  const who = r.ok ? await whoIs(r.data.user?.email, c) : null;
  if (!who) throw new HttpError(401, "Please sign in again.");
  return session(r.data, who);
}

/** Lets the request through if it carries a signed-in owner's token (or the old admin password). */
export async function requireOwner(req, c) {
  c = opts(c);
  const bearer = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ""))?.[1];
  if (!bearer) return checkAdmin(req);
  if (bearer.startsWith("pw:")) return checkAdmin({ headers: { "x-admin-key": bearer.slice(3) } });
  const r = await gotrue("user", { method: "GET", headers: { authorization: `Bearer ${bearer}` } }, c);
  if (!r.ok || !r.data.email || !allowed(r.data.email, c.env)) throw new HttpError(401, "Please sign in again.");
  return r.data.email;
}

/** Owner or active caller → { role, email, name }; anyone else → 401. Only api/call.js uses this. */
export async function requireUser(req, c) {
  c = opts(c);
  const bearer = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ""))?.[1];
  if (!bearer || bearer.startsWith("pw:")) {
    await requireOwner(req, c);
    return { role: "admin", email: String((c.env.ADMIN_EMAILS || brand.email).split(",")[0]).trim().toLowerCase(), name: "Jordan" };
  }
  const r = await gotrue("user", { method: "GET", headers: { authorization: `Bearer ${bearer}` } }, c);
  const who = r.ok ? await whoIs(r.data.email, c) : null;
  if (!who) throw new HttpError(401, "Please sign in again.");
  return who;
}

/** "Forgot password?" and caller invites: we make our own one-time code (saved only as a hash) and
 *  email the link through Resend. It lasts 7 days (Supabase's own reset codes max out at 24 hours).
 *  The link only opens the page. The code is used when they press Save, so inbox link-scanners
 *  can't use it up first. Says the same thing whether or not the email exists. */
export async function sendReset(email, c, invite) {
  c = opts(c);
  const to = String(email ?? "").trim().toLowerCase();
  if (!invite && !(await whoIs(to, c))) return { ok: true };
  const key = c.env.RESEND_API_KEY;
  if (!key) throw new HttpError(503, "Email isn't connected yet (RESEND_API_KEY).");
  const token = `pl_${randomBytes(24).toString("hex")}`;
  // One live link per person: a new email replaces the old link.
  await db(ctx(c), "DELETE", `password_links?email=eq.${encodeURIComponent(to)}`);
  await db(ctx(c), "POST", "password_links", { hash: sha(token), email: to, expires: new Date(Date.now() + LINK_DAYS * 864e5).toISOString() });
  const link = `${site()}/admin/reset?code=${encodeURIComponent(token)}`;
  const res = await c.fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: `DesiWeb <${brand.email}>`,
      to: [to],
      subject: invite ? "You're on the DesiWeb call list" : "Set your DesiWeb password",
      text: invite
        ? `Hi ${invite.name},\n\nJordan added you as a caller for DesiWeb. Tap this link to set your password:\n\n${link}\n\nIt works once, for 7 days. After that, sign in any time at ${site()}/admin/calls with this email and your password. If the link runs out, tap "Forgot password?" there.`
        : `Tap this link to set your password for the DesiWeb dashboard:\n\n${link}\n\nIt works once, for 7 days. Didn't ask for this? Ignore this email.`,
    }),
  });
  if (!res.ok) throw new HttpError(502, "The reset email didn't send. Try again in a minute.");
  return { ok: true };
}

/** Turns one of our codes into a fresh one-time Supabase code for that email, used right away. */
async function supabaseCode(email, c) {
  const r = await gotrue("admin/generate_link", { method: "POST", body: JSON.stringify({ type: "recovery", email }) }, c);
  const hash = r.data.hashed_token ?? r.data.properties?.hashed_token;
  if (!r.ok || !hash) throw new HttpError(502, "Couldn't set that up. Try again in a minute.");
  return hash;
}

const EXPIRED = "That link was already used or is over 7 days old. Tap \"Forgot password?\" on the sign-in page for a new one.";

/** The page from that email sends the code and the new password; we save it and sign in. */
export async function setPassword(code, password, c) {
  c = opts(c);
  if (String(password ?? "").length < 8) throw new HttpError(400, "Use at least 8 characters.");
  let tokenHash = String(code ?? "");
  if (tokenHash.startsWith("pl_")) {
    const k = (await db(ctx(c), "GET", `password_links?hash=eq.${sha(tokenHash)}&select=hash,email,expires`))?.[0];
    if (!k || new Date(k.expires) < new Date()) throw new HttpError(401, EXPIRED);
    tokenHash = await supabaseCode(k.email, c);
    await db(ctx(c), "DELETE", `password_links?hash=eq.${k.hash}`);
  } else if (tokenHash.startsWith("inv_")) {
    // Invites sent before December 2026 kept their code on the caller row.
    const k = (await db(ctx(c), "GET", `network_callers?invite_hash=eq.${sha(tokenHash)}&active=eq.true&select=id,email,invite_expires`))?.[0];
    if (!k || !k.invite_expires || new Date(k.invite_expires) < new Date()) throw new HttpError(401, EXPIRED);
    tokenHash = await supabaseCode(k.email, c);
    await db(ctx(c), "PATCH", `network_callers?id=eq.${k.id}`, { invite_hash: null, invite_expires: null });
  }
  const v = await gotrue("verify", { method: "POST", body: JSON.stringify({ type: "recovery", token_hash: tokenHash }) }, c);
  if (!v.ok || !v.data.access_token) throw new HttpError(401, EXPIRED);
  const r = await gotrue("user", { method: "PUT", headers: { authorization: `Bearer ${v.data.access_token}` }, body: JSON.stringify({ password: String(password) }) }, c);
  const email = r.data.email ?? v.data.user?.email;
  if (!r.ok || !(await whoIs(email, c))) throw new HttpError(401, "That password didn't save. Ask for a new link.");
  return signIn(email, password, c);
}

/** Jordan invites a caller: saves them, makes their sign-in account (no password yet), and emails the
 *  "set your password" link. Sending it again later works as a fresh invite. Owner emails can't be callers. */
export async function inviteCaller({ name, email } = {}, c) {
  c = opts(c);
  const to = String(email ?? "").trim().toLowerCase();
  if (allowed(to, c.env)) throw new HttpError(400, "That's an owner email. It already signs in as admin.");
  const k = await saveCaller({ name, email: to }, c);
  const made = await gotrue("admin/users", { method: "POST", body: JSON.stringify({ email: to, email_confirm: true }) }, c);
  // 422 = the account is already there (an earlier invite): fine, the new link resets it.
  if (!made.ok && made.status !== 422) throw new HttpError(502, "Couldn't make their sign-in. Try again in a minute.");
  await sendReset(to, c, { name: k.name });
  return k;
}
