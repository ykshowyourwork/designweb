// Log in, sign up, forgot password, delete account. Built and waiting: app.js only shows these when BACKEND (config.js) is set.
const field = (id, label, type, auto, hint = "") => `<label class="field"><span>${label}</span><input id="${id}" type="${type}" autocomplete="${auto}" ${type === "email" ? 'inputmode="email" autocapitalize="none" spellcheck="false"' : ""}>${hint ? `<span class="tiny muted" style="font-weight:600">${hint}</span>` : ""}</label>`;
const btn = (act, label, cls = "btn") => `<button class="${cls}" type="button" data-do="${act}">${label}</button>`;
const SCREENS = {
  login: ["Log in", "Good to see you.", () => field("ac-email", "Email", "email", "email") + field("ac-pass", "Password", "password", "current-password"), "Log in", [["forgot", "Forgot password?"], ["signup", "New here? Sign up"]]],
  signup: ["Sign up", "One account. Your workouts on every device.", () => field("ac-name", "Name", "text", "name") + field("ac-email", "Email", "email", "email") + field("ac-pass", "Password", "password", "new-password", "At least 10 characters"), "Make my account", [["login", "Have an account? Log in"]]],
  forgot: ["Forgot password", "Type your email. We'll send a link to set a new one.", () => field("ac-email", "Email", "email", "email"), "Send the link", [["login", "Back to log in"]]],
  "delete-account": ["Delete account", "This deletes your account and everything in it: workouts, weights, food, photos and answers. It can't be undone. Download a backup first.", () => field("ac-email", "Type your email to confirm", "email", "email") + field("ac-pass", "Password", "password", "current-password"), "Delete my account", [["login", "Keep my account"]]],
  "check-email": ["Check your email", "We sent you a link. Tap it to confirm your email, then come back and log in. No email? Look in spam.", () => "", "", [["login", "I confirmed it. Log in"], ["signup", "Use a different email"]]],
  "new-password": ["Set a new password", "Pick a new one for your account.", () => field("ac-pass", "New password", "password", "new-password", "At least 10 characters") + field("ac-pass2", "Type it again", "password", "new-password"), "Save password", []],
};
export function accountScreen(view, { backend }) {
  if (!backend) return ""; // never draw a password box without a server behind it
  const [title, sub, fields, go, links] = SCREENS[view] || SCREENS.login;
  return `${["check-email", "new-password"].includes(view) ? "" : btn("backtoday", "‹ Back", "linkbtn")}<div class="eyebrow">Account</div><h1 class="title">${title}</h1><p class="small muted" style="margin:6px 0 14px">${sub}</p>
    <div class="stack">${fields()}<p class="small" id="ac-msg" role="alert" style="color:var(--heat);font-weight:700"></p>${go ? btn(`acct:${view}`, go, `btn ${view === "delete-account" ? "" : "gold"} block big`) : ""}${view === "signup" ? `<p class="tiny muted">By signing up you agree this is fitness coaching, not medical advice.</p>` : ""}</div>
    <div class="stack" style="margin-top:14px;gap:4px;justify-items:start">${links.map(([k, l]) => btn(`account:${k}`, l, "linkbtn")).join("")}${view === "login" ? btn("sample", "See a sample member", "linkbtn") : ""}</div>`;
}
export function checkAccount(view, v) { // "" = fine
  if (view === "new-password") return (v.pass || "").length < 10 ? "Your password needs at least 10 characters." : v.pass !== v.pass2 ? "The two passwords don't match." : "";
  if (view === "signup" && !v.name?.trim()) return "Add your name.";
  if (!/^\S+@\S+\.\S+$/.test(v.email || "")) return "Check your email address.";
  if (view === "signup" && (v.pass || "").length < 10) return "Your password needs at least 10 characters.";
  if ((view === "login" || view === "delete-account") && !v.pass) return "Type your password.";
  return "";
}
export async function accountAction(view, b, { backend, go, toast, $, entered, left }) {
  if (!backend) return;
  const v = { name: $("#ac-name")?.value, email: $("#ac-email")?.value.trim(), pass: $("#ac-pass")?.value, pass2: $("#ac-pass2")?.value }, msg = $("#ac-msg"), bad = checkAccount(view, v);
  msg.textContent = bad; if (bad) return;
  b.disabled = true;
  try {
    if (view === "login") { await backend.signIn({ email: v.email, password: v.pass }); return await entered(); }
    if (view === "signup") { const r = await backend.signUp({ name: v.name.trim(), email: v.email, password: v.pass }); if (r?.needsConfirm) return go("check-email"); return await entered(); }
    if (view === "forgot") { await backend.forgot({ email: v.email }); msg.style.color = "var(--ok)"; msg.textContent = "If that email has an account, a link is on its way."; return; }
    if (view === "new-password") { await backend.setPassword({ password: v.pass }); toast("Password saved."); return await entered(); }
    if (view === "delete-account") { await backend.deleteAccount({ email: v.email, password: v.pass }); toast("Your account is deleted."); return left(); }
  } catch (e) { msg.textContent = e?.message || "That didn't work. Try again."; } finally { b.disabled = false; }
}
