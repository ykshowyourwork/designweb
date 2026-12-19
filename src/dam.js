// Shared by DAM's main page, points page and shop page: sign-in, API calls, dates, "add to calendar".
export const BASE = "/demo/dam-good-coffee";
const KEY = "dam-session";
const mem = { v: null };
const get = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return mem.v; } };
export const session = () => get();
export const keep = (s) => { mem.v = s; try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* private window: this tab only */ } return s; };
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

async function send(url, init) {
  const token = get()?.token;
  let res;
  try { res = await fetch(url, { ...init, headers: { ...(init?.body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) } }); } catch { throw new Error("No internet right now. Try again."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { if (res.status === 401 && /sign in/i.test(data.error ?? "")) keep(null); throw Object.assign(new Error(data.error || "Something went wrong. Try again."), { status: res.status }); }
  return data;
}
export const read = (q) => send(`/api/dam?${new URLSearchParams(q)}`);
export const post = (action, body = {}) => send("/api/dam", { method: "POST", body: JSON.stringify({ ...body, action }) });

const noon = (d) => new Date(`${d}T12:00:00Z`);
export const day = (d, o = { weekday: "short", month: "short", day: "numeric" }) => noon(d).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
export const clock = (t) => { if (!t) return ""; const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`; };
export const hours = (e) => [clock(e.start_time), clock(e.end_time)].filter(Boolean).join(" to ");
export const monthOf = (d) => d.slice(0, 7);
export const shift = (month, n) => { const [y, m] = month.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
export const monthName = (m) => day(`${m}-01`, { month: "long", year: "numeric" });
export function monthDays(month) {
  const [y, m] = month.split("-").map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { blanks: new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), days: Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`) };
}

// Add to calendar, like YKE: a Google link and a file for Apple / Outlook. No end time = 2 hours.
export const PLACE = "DAM Good Coffee, 5616 S San Vicente Blvd, Los Angeles, CA 90019";
function span(e) {
  const d = e.date.replace(/-/g, ""); const next = new Date(noon(e.date).getTime() + 864e5).toISOString().slice(0, 10).replace(/-/g, "");
  if (!e.start_time) return { all: true, a: d, b: next };
  const [h, m] = e.start_time.split(":").map(Number);
  const end = e.end_time || (h + 2 < 24 ? `${String(h + 2).padStart(2, "0")}:${String(m).padStart(2, "0")}` : "23:59");
  return { a: `${d}T${e.start_time.replace(":", "")}00`, b: `${end <= e.start_time ? next : d}T${end.replace(":", "")}00` };
}
export const googleUrl = (e) => { const s = span(e); return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: "TEMPLATE", text: `${e.title} at DAM`, dates: `${s.a}/${s.b}`, ctz: "America/Los_Angeles", details: e.details ?? "", location: e.location || PLACE })}`; };
export function icsUrl(e) {
  const s = span(e); const t = (v) => String(v).replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n"); const z = s.all ? ";VALUE=DATE" : ";TZID=America/Los_Angeles";
  const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//DAM Good Coffee//Events//EN", "BEGIN:VEVENT", `UID:${e.id}@dam`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`, `DTSTART${z}:${s.a}`, `DTEND${z}:${s.b}`, `SUMMARY:${t(`${e.title} at DAM`)}`, `DESCRIPTION:${t(e.details ?? "")}`, `LOCATION:${t(e.location || PLACE)}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  return URL.createObjectURL(new Blob([body], { type: "text/calendar" }));
}

/** Runs a form or button once at a time and shows what happened in `msg`. */
export async function busy(btn, msg, work) {
  if (btn?.disabled) return undefined;
  if (btn) btn.disabled = true;
  if (msg) { msg.textContent = ""; msg.classList.remove("err", "ok"); }
  try { return await work(); } catch (e) { if (msg) { msg.textContent = e.message; msg.classList.add("err"); } else alert(e.message); return undefined; } finally { if (btn) btn.disabled = false; }
}

/** Sign in, join, forgot and "set your password", all in one place. Calls done(session) when they're in. */
export function signInForm(box, { canJoin, done }) {
  const code = new URLSearchParams(location.search).get("code");
  const view = (mode) => {
    const pw = (label, auto) => `<label>${label}<input name="password" type="password" autocomplete="${auto}" ${auto === "new-password" ? 'minlength="8"' : ""} required /></label>`;
    const mail = `<label>Email<input name="email" type="email" autocomplete="username" required /></label>`;
    const f = {
      login: ["Sign in", "Sign in", mail + pw("Password", "current-password")],
      join: ["Join free", "Make my card", `<label>Name<input name="name" autocomplete="name" maxlength="80" required /></label>${mail}<label>Phone (optional, so the shop can look you up)<input name="phone" type="tel" autocomplete="tel" /></label>${pw("Password (8 or more characters)", "new-password")}`],
      forgot: ["Forgot password", "Email me a link", mail],
      code: ["Set your password", "Save and sign in", pw("New password (8 or more characters)", "new-password")],
    }[mode];
    box.innerHTML = `<h1>${f[0]}</h1><form style="margin-top:20px">${f[2]}<button class="btn wide">${f[1]}</button><p class="msg" role="status"></p></form>
      <div class="row" style="justify-content:space-between">${mode === "login" ? `${canJoin ? '<button class="link" data-v="join">New here? Join free</button>' : "<span></span>"}<button class="link" data-v="forgot">Forgot password?</button>` : '<button class="link" data-v="login">Back to sign in</button>'}</div>`;
    const form = box.querySelector("form"); const msg = box.querySelector(".msg");
    box.querySelectorAll("[data-v]").forEach((b) => { b.onclick = () => view(b.dataset.v); });
    form.onsubmit = (e) => {
      e.preventDefault();
      busy(form.querySelector(".btn"), msg, async () => {
        const v = Object.fromEntries(new FormData(form));
        if (mode === "forgot") { await post("forgot", v); msg.textContent = "If that email has an account, a link is on the way. Check your inbox."; msg.className = "msg ok"; return; }
        const s = await post(mode === "code" ? "set-password" : mode, mode === "code" ? { ...v, code } : v);
        if (code) history.replaceState(null, "", location.pathname);
        done(keep(s));
      });
    };
  };
  view(code ? "code" : canJoin && new URLSearchParams(location.search).has("join") ? "join" : "login");
}
