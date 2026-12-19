// DAM's main page: live rewards, the events calendar, "I'm going", and the book-the-shop form.
import { BASE, busy, day, esc, googleUrl, hours, icsUrl, monthDays, monthName, monthOf, post, read, session, shift } from "./dam.js";

const $ = (id) => document.getElementById(id);
const dlg = $("event-dialog");
let info; let month; let going = {};

const where = (e) => [day(e.date, { weekday: "long", month: "long", day: "numeric" }), hours(e)].filter(Boolean).join(" · ");
function draw() {
  const { blanks, days } = monthDays(month);
  $("cal").innerHTML = `<div class="cal-top"><button type="button" id="cal-prev" aria-label="Last month" ${month <= monthOf(info.today) ? "disabled" : ""}>‹</button><b aria-live="polite">${monthName(month)}</b><button type="button" id="cal-next" aria-label="Next month">›</button></div><div class="cal-grid">${"SMTWTFS".split("").map((d) => `<i aria-hidden="true">${d}</i>`).join("")}${"<span></span>".repeat(blanks)}${days.map((d) => {
    const e = info.events.find((x) => x.date === d && x.status === "live"); const n = Number(d.slice(8));
    return e ? `<button type="button" data-e="${e.id}" aria-label="${esc(`${day(d)}: ${e.title}`)}">${n}</button>` : `<span class="${d < info.today ? "past" : info.busy.includes(d) ? "busy" : ""} ${d === info.today ? "today" : ""}" ${info.busy.includes(d) ? 'title="Booked"' : ""}>${n}</span>`;
  }).join("")}</div>`;
  $("cal-prev").onclick = () => { month = shift(month, -1); draw(); }; $("cal-next").onclick = () => { month = shift(month, 1); draw(); };
}
function list() {
  $("event-list").innerHTML = info.events.slice(0, 8).map((e) => `<button type="button" class="ev" data-e="${e.id}"><span class="ev-day"><b>${Number(e.date.slice(8))}</b>${day(e.date, { month: "short" })}</span><span><strong>${esc(e.title)}</strong><small>${esc([day(e.date, { weekday: "long" }), hours(e)].filter(Boolean).join(" · "))}</small><small>${e.status === "canceled" ? "<b>Canceled</b>" : going[e.id] ? "<b>You're going</b>" : e.left === 0 ? "Full" : e.left !== null && e.left <= 10 ? `${e.left} spots left` : ""}</small></span></button>`).join("") || '<p class="ev-none">Nothing on the calendar yet. Want the shop for yours? Ask below.</p>';
}
function open(e) {
  dlg.innerHTML = `<button type="button" class="dlg-x" aria-label="Close">✕</button>${e.image ? `<img src="${esc(e.image)}" alt="${esc(e.title)} flyer" />` : ""}<h3>${esc(e.title)}</h3><p><b>${esc(where(e))}</b><br />${esc(e.location || "At the shop, 5616 S San Vicente Blvd")}</p>${e.details ? `<p style="white-space:pre-wrap">${esc(e.details)}</p>` : ""}
    ${e.status === "canceled" ? "<p><b>This one was canceled.</b></p>" : `${e.rsvp ? (session() ? `<form id="go"><label>How many people?<select name="party">${Array.from({ length: 10 }, (_, i) => `<option ${going[e.id] === i + 1 ? "selected" : ""}>${i + 1}</option>`).join("")}</select></label><button class="btn red">${going[e.id] ? "Update" : "I'm going"}</button>${going[e.id] ? '<button type="button" class="btn line" id="nogo">Can\'t make it</button>' : ""}<p class="say" role="status"></p></form>` : `<a class="btn red" href="${BASE}/points?join">Join or sign in to RSVP</a>`) : ""}<div class="dlg-cal"><a href="${esc(googleUrl(e))}" target="_blank" rel="noopener">Add to Google Calendar</a><a href="${icsUrl(e)}" download="dam-event.ics">Apple or Outlook</a></div>`}`;
  dlg.querySelector(".dlg-x").onclick = () => dlg.close();
  const say = dlg.querySelector(".say");
  const rsvp = (btn, party) => busy(btn, say, async () => { await post("rsvp", { id: e.id, party }); if (party) going[e.id] = party; else delete going[e.id]; list(); open(e); const s = dlg.querySelector(".say"); if (s) s.textContent = party ? "You're on the list. See you there." : "Got it. Maybe next time."; });
  if ($("go")) $("go").onsubmit = (ev) => { ev.preventDefault(); rsvp($("go").querySelector(".btn"), Number($("go").party.value)); };
  if ($("nogo")) $("nogo").onclick = () => rsvp($("nogo"), 0);
  if (!dlg.open) dlg.showModal();
}
dlg.onclick = (e) => { if (e.target === dlg) dlg.close(); };
$("events").addEventListener("click", (e) => { const b = e.target.closest("[data-e]"); if (b) open(info.events.find((x) => x.id === b.dataset.e)); });

const form = $("book-form");
form.date.min = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
form.date.onchange = () => { form.date.setCustomValidity(info?.busy.includes(form.date.value) ? "That day is taken. Try another date." : ""); form.date.reportValidity(); };
form.onsubmit = (e) => { e.preventDefault(); const say = form.querySelector(".say"); busy(form.querySelector(".btn"), say, async () => { await post("request", Object.fromEntries(new FormData(form))); form.reset(); say.textContent = "Got it. The shop will call you about your date."; }); };

if (session()) { document.querySelectorAll("[data-account]").forEach((a) => { a.textContent = "My points"; a.href = `${BASE}/points`; }); document.querySelector("[data-card]").hidden = true; }
(async () => { try {
  info = await read({ public: 1 });
  if (session()) going = await read({ me: 1 }).then((m) => m.going ?? {}).catch(() => ({}));
  month = monthOf(info.today); draw(); list();
  if (info.rewards.length) $("reward-list").innerHTML = info.rewards.map((r) => `<li><b>${r.cost}</b><span>${esc(r.name)}</span></li>`).join("");
  $("per-dollar").textContent = info.per_dollar === 1 ? "Every $1 is a point" : `Every $1 is ${info.per_dollar} points`;
} catch { $("event-list").innerHTML = '<p class="ev-none">Call the shop for this month\'s events: <a href="tel:+13232430792">(323) 243-0792</a></p>'; $("cal").hidden = true; } })();
