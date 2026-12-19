// /demo/dam-good-coffee/points: a customer's points card.
import qrcode from "qrcode-generator";
import { BASE, busy, day, esc, hours, keep, post, read, session, signInForm } from "./dam.js";

const $ = (id) => document.getElementById(id);
const start = () => {
  $("out").hidden = true; $("app").hidden = true; $("sign").hidden = false;
  signInForm($("sign"), { canJoin: true, done: show });
};

async function show() {
  let m; let pub;
  try { [m, pub] = await Promise.all([read({ me: 1 }), read({ public: 1 })]); } catch (e) {
    if (e.status === 401) return start();
    $("sign").hidden = true; $("app").hidden = false; $("app").innerHTML = `<p class="msg err">${esc(e.message)}</p><button class="btn" id="again">Try again</button>`; $("again").onclick = show; return undefined;
  }
  if (!m.code) { location.replace(`${BASE}/admin`); return undefined; }
  $("sign").hidden = true; $("out").hidden = false; $("app").hidden = false;
  const qr = qrcode(0, "M"); qr.addData(`${location.origin}${BASE}/admin?m=${m.code}`); qr.make();
  const next = m.rewards.find((r) => r.cost > m.points);
  const going = pub.events.filter((e) => m.going[e.id] && e.status === "live");
  $("app").innerHTML = `<h1>Hey ${esc(m.name.split(" ")[0])}</h1>
    <div class="card"><div class="top"><div><small>Your points</small><div class="pts">${m.points}</div></div><div class="qr" role="img" aria-label="Your card, scan at the counter">${qr.createSvgTag({ scalable: true, margin: 0 })}</div></div>
      <p style="margin:18px 0 0"><small>Show this at the counter, or say your code</small><br /><span class="code">${esc(m.code.slice(0, 3))} ${esc(m.code.slice(3))}</span></p></div>
    <p class="muted">${m.per_dollar === 1 ? "Every $1 is a point." : `Every $1 is ${m.per_dollar} points.`} ${next ? `<b>${next.cost - m.points} more</b> to get: ${esc(next.name)}.` : ""}</p>
    <section class="box"><h2>Rewards</h2><ul class="list">${m.rewards.map((r) => `<li><div class="grow"><b>${esc(r.name)}</b><small>${r.cost} points</small><div class="track"><i style="width:${Math.min(100, (m.points / r.cost) * 100)}%"></i></div></div>${m.points >= r.cost ? "<b>Ready. Ask at the counter.</b>" : ""}</li>`).join("") || "<li>Rewards are coming soon.</li>"}</ul></section>
    ${going.length ? `<section class="box"><h2>You're going</h2><ul class="list">${going.map((e) => `<li><div class="grow"><b>${esc(e.title)}</b><small>${esc([day(e.date), hours(e)].filter(Boolean).join(" · "))} · ${m.going[e.id]} ${m.going[e.id] === 1 ? "person" : "people"}</small></div></li>`).join("")}</ul></section>` : ""}
    <section class="box"><h2>History</h2><ul class="list">${m.log.map((x) => `<li><div class="grow"><b>${esc(x.note || x.kind)}</b><small>${new Date(x.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</small></div><b>${x.delta > 0 ? "+" : ""}${x.delta}</b></li>`).join("") || "<li>Nothing yet. First coffee starts it.</li>"}</ul></section>
    ${m.role === "customer" ? '<button class="link" id="del">Delete my account</button><form id="del-form" class="box" hidden><p style="margin:0">This deletes your card, points and history for good.</p><label>Your password<input name="password" type="password" autocomplete="current-password" required /></label><button class="btn red">Delete for good</button><p class="msg" role="status"></p></form>' : `<a class="btn line" href="${BASE}/admin">Open the shop page</a>`}`;
  if ($("del")) {
    $("del").onclick = () => { $("del-form").hidden = !$("del-form").hidden; };
    $("del-form").onsubmit = (e) => { e.preventDefault(); busy(e.target.querySelector(".btn"), e.target.querySelector(".msg"), async () => { await post("delete-me", { password: e.target.password.value }); keep(null); start(); }); };
  }
  return undefined;
}
$("out").onclick = async () => { await post("logout").catch(() => {}); keep(null); start(); };
// Coming back to the tab shows points added at the counter.
document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("app").hidden && $("del-form")?.hidden !== false && session()) show(); });
new URLSearchParams(location.search).has("code") || !session() ? start() : show();
