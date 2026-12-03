// /admin/edit: change the site's words, prices, lists and photos without code.
// Lists (content/*.json) get simple forms. Pages and sections show the real page: tap words to change
// them, tap a photo to replace it, tap a link to change where it goes. Only the bits you change are
// rewritten in the file; everything else stays byte for byte. Publish = one save on GitHub → live in ~1 min.
import { api, signIn } from "./session.js";
import { pretty, styleOf } from "./json-layout.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const escText = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const decode = (html) => {
  const t = document.createElement("textarea");
  t.innerHTML = html;
  return t.value;
};

// ---------- names people understand ----------
const LISTS = {
  "content/work.json": ["Examples (client work)", "/examples"],
  "content/industries.json": ["Industries", "/industries"],
  "content/services.json": ["Services and their prices", "/"],
  "content/faq.json": ["Questions and answers (FAQ)", "/faq"],
  "content/brands.json": ["Logo banner (brands)", "/"],
  "content/inside.json": ["What's inside every site", "/what-you-get"],
  "content/concepts.json": ["Sample demo sites (concepts)", "/examples"],
};
const words = (s) => s.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
function about(path) {
  if (LISTS[path]) return { group: "Lists", name: LISTS[path][0], see: LISTS[path][1], kind: "json" };
  let m;
  if ((m = /^partials\/([\w-]+)\.html$/.exec(path))) return { group: "Sections (used on many pages)", name: words(m[1]), see: "/", kind: "html", part: true };
  if (path === "index.html") return { group: "Pages", name: "Homepage", see: "/", kind: "html" };
  if ((m = /^(demo|concepts)\/([\w-]+)\/index\.html$/.exec(path))) return { group: "Demo sites", name: words(m[2]), see: `/${m[1]}/${m[2]}`, kind: "html" };
  if ((m = /^templates\/([\w-]+)\.html$/.exec(path))) return { group: "Layouts for built pages (advanced)", name: `${words(m[1])} page layout`, see: "/", kind: "html", part: true };
  if ((m = /^([\w-]+(?:\/[\w-]+)?)\/index\.html$/.exec(path))) return { group: "Pages", name: words(m[1].replace("/", " · ")), see: `/${m[1]}`, kind: "html" };
  return { group: "Other", name: path, see: "/", kind: "html" };
}
const GROUPS = ["Lists", "Pages", "Sections (used on many pages)", "Demo sites", "Layouts for built pages (advanced)", "Other"];
const LABEL = { slug: "Web address name (no spaces)", url: "Link", image: "Photo", cover: "Cover photo", mark: "Logo", q: "Question", a: "Answer", summary: "Short summary", headline: "Big headline", intro: "Intro", cta: "Button words", added: "Date added" };

// ---------- state ----------
let files = [];
let cur = null; // { path, sha, text, info, doc?, indent?, parts?, mode }
let dirty = false;
let liveCss = { site: null };

const setDirty = (on = true) => {
  dirty = on;
  $("ed-publish").disabled = !on;
  if (on) $("ed-status").textContent = "Not published yet";
};

// ---------- file list ----------
function drawList() {
  const q = $("ed-find").value.trim().toLowerCase();
  const by = new Map(GROUPS.map((g) => [g, []]));
  for (const f of files) {
    const a = about(f.path);
    if (q && !`${a.name} ${f.path}`.toLowerCase().includes(q)) continue;
    by.get(a.group).push({ ...f, a });
  }
  $("ed-list").innerHTML = [...by]
    .filter(([, list]) => list.length)
    .map(([g, list]) => `<details ${q || g === "Lists" || g === "Pages" ? "open" : ""}><summary>${esc(g)} <small>${list.length}</small></summary>${list
      .sort((x, y) => (x.path === "index.html" ? -1 : y.path === "index.html" ? 1 : x.a.name.localeCompare(y.a.name)))
      .map((f) => `<button type="button" data-path="${esc(f.path)}" ${cur?.path === f.path ? 'aria-current="true"' : ""}>${esc(f.a.name)}</button>`)
      .join("")}</details>`)
    .join("");
}

async function open(path) {
  if (dirty && !confirm("You have changes that aren't published. Leave them?")) return;
  $("ed-empty").hidden = true;
  $("ed-work").hidden = false;
  $("ed-body").innerHTML = `<p class="muted">Opening…</p>`;
  const f = await api(`/api/site-layout?edit=file&path=${encodeURIComponent(path)}`, "GET");
  cur = { ...f, info: about(path), mode: "visual" };
  setDirty(false);
  $("ed-status").textContent = "";
  $("ed-title").textContent = cur.info.name;
  $("ed-see").href = cur.info.see;
  $("ed-linkbar").hidden = true;
  history.replaceState(null, "", `?file=${encodeURIComponent(path)}`);
  drawList();
  if (cur.info.kind === "json") {
    cur.doc = JSON.parse(f.text);
    cur.style = styleOf(f.text);
    $("ed-modes").hidden = true;
    $("ed-meta").hidden = true;
    $("ed-help").textContent = "Tap an item to open it. Arrows move it (top = first on the site). Changes go live when you publish.";
    drawJson();
  } else {
    cur.parts = split(f.text);
    $("ed-modes").hidden = false;
    setMode("visual");
  }
}

// ---------- lists (JSON) ----------
const isPhoto = (k, v) => typeof v === "string" && (/^(image|cover|photo|logo|mark|src|img|thumb)/i.test(k) || /\.(jpe?g|png|webp|avif|gif|svg)(\?|$)/i.test(v)) && !/\s/.test(v.trim());
const blank = (v) => (Array.isArray(v) ? [] : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, blank(x)])) : typeof v === "number" ? 0 : typeof v === "boolean" ? false : v === null ? null : "");
const titleOf = (x, i) => (x && typeof x === "object" ? x.name || x.q || x.title || x.business || x.slug || x.label || `Item ${i + 1}` : String(x));
const subOf = (x) => (x && typeof x === "object" ? [x.status, x.industry || x.trade, x.location || x.city, x.price].filter((v) => typeof v === "string" && v).join(" · ") : "");

function drawJson() {
  const body = $("ed-body");
  body.innerHTML = "";
  body.append(Array.isArray(cur.doc) ? listEditor(cur.doc, true) : objEditor(cur.doc));
}

function listEditor(arr, top) {
  const wrap = document.createElement("div");
  wrap.className = top ? "ed-items" : "ed-items nested";
  const redraw = () => wrap.replaceWith(listEditor(arr, top));
  arr.forEach((item, i) => {
    const d = document.createElement("details");
    d.className = "ed-item";
    if (!top) d.open = true;
    const s = document.createElement("summary");
    s.innerHTML = `<span><b>${esc(titleOf(item, i))}</b><small>${esc(subOf(item))}</small></span>
      <span class="ed-tools"><button type="button" data-do="top" title="Move to the top">⤒</button><button type="button" data-do="up" title="Move up">↑</button><button type="button" data-do="down" title="Move down">↓</button><button type="button" data-do="copy" title="Make a copy">Copy</button><button type="button" data-do="del" title="Delete">Delete</button></span>`;
    s.onclick = (e) => {
      const b = e.target.closest("button[data-do]");
      if (!b) return;
      e.preventDefault();
      const at = arr.indexOf(item);
      const go = b.dataset.do;
      if (go === "top" && at > 0) arr.unshift(...arr.splice(at, 1));
      else if (go === "up" && at > 0) [arr[at - 1], arr[at]] = [arr[at], arr[at - 1]];
      else if (go === "down" && at < arr.length - 1) [arr[at + 1], arr[at]] = [arr[at], arr[at + 1]];
      else if (go === "copy") arr.splice(at + 1, 0, structuredClone(item));
      else if (go === "del") {
        if (!confirm(`Delete "${titleOf(item, at)}"? You can undo it after publishing, from Recent saves.`)) return;
        arr.splice(at, 1);
      } else return;
      setDirty();
      redraw();
    };
    d.append(s);
    const inner = document.createElement("div");
    inner.className = "ed-fields";
    if (item && typeof item === "object" && !Array.isArray(item)) inner.append(objEditor(item, () => (s.querySelector("b").textContent = titleOf(item, arr.indexOf(item)))));
    else inner.append(field(arr, i, ""));
    d.append(inner);
    wrap.append(d);
  });
  const add = document.createElement("button");
  add.type = "button";
  add.className = "btn ghost ed-add";
  add.textContent = top ? "+ Add a new one (at the top)" : "+ Add one";
  add.onclick = () => {
    const fresh = arr.length ? blank(arr[0]) : "";
    top ? arr.unshift(fresh) : arr.push(fresh);
    setDirty();
    const next = listEditor(arr, top);
    wrap.replaceWith(next);
    const opened = next.querySelectorAll("details.ed-item")[top ? 0 : arr.length - 1];
    if (opened) opened.open = true;
  };
  wrap.append(add);
  return wrap;
}

function objEditor(obj, onName) {
  const box = document.createElement("div");
  box.className = "ed-obj";
  for (const k of Object.keys(obj)) box.append(field(obj, k, k, onName));
  return box;
}

function field(parent, key, label, onName) {
  const v = parent[key];
  const row = document.createElement("div");
  row.className = "ed-field";
  const name = LABEL[label] ?? words(String(label));
  const id = `f${Math.random().toString(36).slice(2, 9)}`;
  const set = (x) => {
    parent[key] = x;
    setDirty();
    if (["name", "q", "title", "slug"].includes(key)) onName?.();
  };
  if (label !== "") row.innerHTML = `<label for="${id}">${esc(name)}</label>`;
  if (typeof v === "boolean") {
    row.innerHTML = `<label class="ed-check"><input type="checkbox" id="${id}" ${v ? "checked" : ""}/> ${esc(name)}</label>`;
    row.querySelector("input").onchange = (e) => set(e.target.checked);
  } else if (typeof v === "number") {
    const inp = Object.assign(document.createElement("input"), { type: "number", id, value: v, step: "any" });
    inp.oninput = () => set(inp.value === "" ? 0 : Number(inp.value));
    row.append(inp);
  } else if (Array.isArray(v) && v.every((x) => typeof x !== "object" || x === null)) {
    const t = Object.assign(document.createElement("textarea"), { id, value: v.join("\n"), rows: Math.min(12, Math.max(2, v.length + 1)) });
    const nums = v.length && v.every((x) => typeof x === "number");
    t.oninput = () => set(t.value.split("\n").map((s) => s.trim()).filter(Boolean).map((s) => (nums && !Number.isNaN(Number(s)) ? Number(s) : s)));
    row.append(t, Object.assign(document.createElement("small"), { className: "muted", textContent: "One per line." }));
  } else if (Array.isArray(v)) {
    row.append(listEditor(v, false));
  } else if (v && typeof v === "object") {
    const fs = document.createElement("div");
    fs.className = "ed-group";
    fs.append(objEditor(v, onName));
    row.append(fs);
  } else if (isPhoto(String(key), v)) {
    row.append(photoField(v ?? "", set, id));
  } else {
    const text = v ?? "";
    const long = String(text).length > 70 || String(text).includes("\n");
    const inp = long ? Object.assign(document.createElement("textarea"), { rows: Math.min(10, Math.ceil(String(text).length / 70) + 1) }) : Object.assign(document.createElement("input"), { type: "text" });
    inp.id = id;
    inp.value = text;
    inp.oninput = () => set(inp.value === "" && v === null ? null : inp.value);
    row.append(inp);
  }
  return row;
}

function photoField(value, set, id) {
  const box = document.createElement("div");
  box.className = "ed-photo";
  box.innerHTML = `<img alt="" ${value ? `src="${esc(value)}"` : ""}/><div><input id="${id}" type="text" value="${esc(value)}"/><button type="button" class="btn ghost">Upload a new photo</button><small class="muted"></small></div>`;
  const img = box.querySelector("img");
  const inp = box.querySelector("input");
  const note = box.querySelector("small");
  inp.oninput = () => { set(inp.value); img.src = inp.value; };
  box.querySelector("button").onclick = () =>
    pickPhoto(async (file, preview) => {
      img.src = preview;
      note.textContent = "Uploading…";
      const url = await uploadPhoto(file);
      inp.value = url;
      set(url);
      note.textContent = "Uploaded. It shows on the site after you publish.";
    }, (e) => (note.textContent = e.message));
  return box;
}

// ---------- photos ----------
function pickPhoto(done, fail) {
  const input = $("ed-photo");
  input.value = "";
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      await done(file, URL.createObjectURL(file));
    } catch (e) {
      fail(e);
    }
  };
  input.click();
}

// Big phone photos are shrunk to 2400px on the long side so they load fast and fit the upload limit.
async function shrink(file) {
  if (/svg|gif/.test(file.type) || file.size < 900_000) return { name: file.name, blob: file };
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  const c = Object.assign(document.createElement("canvas"), { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) });
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  const png = file.type === "image/png" && file.size < 3_000_000;
  const blob = await new Promise((r) => c.toBlob(r, png ? "image/png" : "image/jpeg", 0.86));
  return { name: png ? file.name : file.name.replace(/\.[^.]+$/, "") + ".jpg", blob };
}

async function uploadPhoto(file) {
  const { name, blob } = await shrink(file);
  const data = await new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => no(new Error("Couldn't read that photo."));
    r.readAsDataURL(blob);
  });
  const res = await api("/api/site-layout", "POST", { action: "edit-photo", name, data });
  loadSaves();
  return res.url;
}

// ---------- pages and sections (HTML) ----------
// Split into tags/comments (odd) and text (even). Only text and a few attributes are ever changed.
const split = (html) => html.split(/(<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<[^>]*>)/i);
const RAW_TEXT = /^(title|textarea|option|noscript)$/i;

function setMode(mode) {
  if (cur.mode === "code" && mode === "visual") cur.parts = split($("ed-code").value);
  cur.mode = mode;
  for (const b of $("ed-modes").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
  $("ed-linkbar").hidden = true;
  if (mode === "code") {
    $("ed-meta").hidden = true;
    $("ed-help").textContent = "The page's code. Change anything here; switch back to Tap to edit to see it.";
    $("ed-body").innerHTML = `<textarea id="ed-code" class="ed-code" spellcheck="false"></textarea>`;
    $("ed-code").value = cur.parts.join("");
    $("ed-code").oninput = () => setDirty();
  } else {
    $("ed-help").textContent = cur.info.part
      ? "This section shows on many pages. Tap words to change them, tap a photo to replace it, tap a link to change where it goes."
      : "Tap words to change them, tap a photo to replace it, tap a link to change where it goes. Grey boxes are shared sections or lists: tap one to edit it.";
    drawMeta();
    drawVisual();
  }
}

// Page title and Google description, from <title> and <meta name="description">.
function drawMeta() {
  const p = cur.parts;
  const t = p.findIndex((x) => /^<title\b/i.test(x));
  const d = p.findIndex((x) => /^<meta\b[^>]*name=["']description["']/i.test(x));
  if (t < 0 && d < 0) return ($("ed-meta").hidden = true);
  $("ed-meta").hidden = false;
  $("ed-meta").innerHTML = `${t >= 0 ? `<label>Title on Google and the browser tab<input id="m-title" value="${esc(decode(p[t + 1] ?? ""))}"/></label>` : ""}
    ${d >= 0 ? `<label>Description on Google<textarea id="m-desc" rows="2">${esc(decode(/content=(["'])([\s\S]*?)\1/i.exec(p[d])?.[2] ?? ""))}</textarea></label>` : ""}`;
  if (t >= 0) $("m-title").oninput = (e) => { p[t + 1] = escText(e.target.value); setDirty(); };
  if (d >= 0) $("m-desc").oninput = (e) => {
    p[d] = p[d].replace(/content=(["'])([\s\S]*?)\1/i, `content="${esc(e.target.value)}"`);
    setDirty();
  };
}

async function cssFor(see) {
  // Use the live page's own styles so the preview looks like the real thing.
  const key = see.startsWith("/demo/") || see.startsWith("/concepts/") ? see : "site";
  if (liveCss[key]) return liveCss[key];
  const html = await fetch(key === "site" ? "/" : see).then((r) => r.text()).catch(() => "");
  const doc = new DOMParser().parseFromString(html, "text/html");
  liveCss[key] = [...doc.querySelectorAll('link[rel="stylesheet"], style')].map((n) => n.outerHTML).join("\n");
  return liveCss[key];
}

async function drawVisual() {
  const p = cur.parts;
  let skip = 0; // inside <head>, <title> etc.: not tap-editable (title/description have their own boxes)
  const out = p.map((x, i) => {
    if (i % 2 === 0) {
      if (!/\S/.test(x) || skip) return x;
      return `<span data-seg="${i}" contenteditable="plaintext-only" spellcheck="true">${x}</span>`;
    }
    if (/^<!--/.test(x)) {
      const inc = /^<!-- @include ([\w-]+) -->$/.exec(x);
      if (inc) return `<div class="ed-inc" data-open="partials/${inc[1]}.html">Shared section: <b>${esc(words(inc[1]))}</b>. Tap to edit it.</div>`;
      const auto = /^<!-- @(\w+) -->$/.exec(x);
      if (auto) return `<div class="ed-inc auto">Filled in for you (${esc(auto[1])}) from the lists. Edit it under Lists.</div>`;
      return "";
    }
    if (/^<script\b/i.test(x)) return "";
    if (/^<(head|title|textarea|option|noscript|select)\b/i.test(x)) skip += 1;
    if (/^<\/(head|title|textarea|option|noscript|select)>/i.test(x)) skip = Math.max(0, skip - 1);
    if (/^<img\b/i.test(x)) return x.replace(/^<img/i, `<img data-img="${i}"`).replace(/\sloading=(["'])lazy\1/i, "");
    if (/^<a\b/i.test(x)) return x.replace(/^<a/i, `<a data-a="${i}"`);
    return x;
  });
  const css = await cssFor(cur.info.see);
  const frame = document.createElement("iframe");
  frame.className = "ed-frame";
  frame.title = "Page preview";
  frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><base href="${location.origin}${cur.info.see.endsWith("/") ? cur.info.see : `${cur.info.see}/`}" target="_blank">${css}
<style>
[data-seg]{outline:1px dashed transparent;outline-offset:2px;border-radius:3px;cursor:text}
[data-seg]:hover{outline-color:rgba(255,122,53,.7)}
[data-seg]:focus{outline:2px solid #ff7a35;background:rgba(255,122,53,.08)}
img[data-img]{cursor:pointer}
img[data-img]:hover{outline:3px solid #ff7a35;outline-offset:-3px}
.ed-inc{margin:14px auto;max-width:1100px;padding:14px 18px;border:2px dashed #ff7a35;border-radius:12px;font:500 15px system-ui;color:#ff7a35;background:rgba(255,122,53,.07);cursor:pointer}
.ed-inc.auto{border-color:#888;color:#888;cursor:default;background:none}
*{transition:none!important;animation:none!important}
</style></head><body>${out.join("").replace(/^[\s\S]*?<body[^>]*>/i, "").replace(/<\/body>[\s\S]*$/i, "")}</body></html>`;
  $("ed-body").innerHTML = "";
  $("ed-body").append(frame);
  frame.onload = () => wire(frame);
}

function wire(frame) {
  const doc = frame.contentDocument;
  const fit = () => (frame.style.height = `${Math.min(doc.documentElement.scrollHeight + 20, 20000)}px`);
  // Reveal-on-scroll effects need scripts we don't run here: show everything.
  for (const el of doc.body.querySelectorAll("*")) {
    const s = frame.contentWindow.getComputedStyle(el);
    if (s.opacity === "0" && (el.textContent.trim() || el.querySelector("img"))) el.style.setProperty("opacity", "1", "important");
    if (s.visibility === "hidden") el.style.setProperty("visibility", "visible", "important");
  }
  fit();
  setTimeout(fit, 600);
  doc.addEventListener("input", (e) => {
    const span = e.target.closest?.("[data-seg]");
    if (!span) return;
    const i = Number(span.dataset.seg);
    const now = span.textContent;
    if (now !== decode(cur.parts[i])) {
      cur.parts[i] = escText(now);
      setDirty();
    }
  });
  doc.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.closest?.("[data-seg]")) e.preventDefault();
  });
  doc.addEventListener("click", (e) => {
    const inc = e.target.closest(".ed-inc[data-open]");
    if (inc) return open(inc.dataset.open);
    const img = e.target.closest("img[data-img]");
    if (img) {
      e.preventDefault();
      const i = Number(img.dataset.img);
      return pickPhoto(async (file, preview) => {
        img.src = preview;
        img.removeAttribute("srcset");
        $("ed-status").textContent = "Uploading photo…";
        const url = await uploadPhoto(file);
        let tag = cur.parts[i].replace(/\s(srcset|sizes)=(["'])[\s\S]*?\2/gi, "");
        tag = /\ssrc=/i.test(tag) ? tag.replace(/\ssrc=(["'])[\s\S]*?\1/i, ` src="${url}"`) : tag.replace(/^<img/i, `<img src="${url}"`);
        cur.parts[i] = tag;
        setDirty();
        $("ed-status").textContent = "Photo uploaded. Publish to put it on the site.";
      }, (err) => ($("ed-status").textContent = err.message));
    }
    const a = e.target.closest("a[data-a]");
    if (a) {
      e.preventDefault();
      const i = Number(a.dataset.a);
      const href = /\shref=(["'])([\s\S]*?)\1/i.exec(cur.parts[i])?.[2] ?? "";
      $("ed-linkbar").hidden = false;
      $("ed-href").value = decode(href);
      $("ed-href").oninput = () => {
        const v = esc($("ed-href").value.trim());
        cur.parts[i] = /\shref=/i.test(cur.parts[i]) ? cur.parts[i].replace(/\shref=(["'])[\s\S]*?\1/i, ` href="${v}"`) : cur.parts[i].replace(/^<a/i, `<a href="${v}"`);
        setDirty();
      };
    }
  });
  doc.addEventListener("submit", (e) => e.preventDefault());
}

// ---------- publish, history, undo ----------
async function publish() {
  if (!cur) return;
  let text;
  if (cur.info.kind === "json") text = pretty(cur.doc, cur.style);
  else if (cur.mode === "code") text = $("ed-code").value;
  else text = cur.parts.join("");
  $("ed-publish").disabled = true;
  $("ed-status").textContent = "Saving…";
  try {
    const r = await api("/api/site-layout", "POST", { action: "edit-save", note: $("ed-note").value || `${cur.info.name}`, files: [{ path: cur.path, text, sha: cur.sha }] });
    cur.sha = r.files[0].sha;
    cur.text = text;
    dirty = false;
    $("ed-note").value = "";
    watch(r.commit);
    loadSaves();
  } catch (e) {
    $("ed-publish").disabled = false;
    $("ed-status").textContent = e.message;
  }
}

async function watch(sha) {
  const started = Date.now();
  $("ed-status").textContent = "Publishing… usually about a minute.";
  while (Date.now() - started < 6 * 60_000) {
    await new Promise((r) => setTimeout(r, 8000));
    const { live } = await api(`/api/site-layout?edit=status&sha=${sha}`, "GET").catch(() => ({ live: "publishing" }));
    if (live === "live") {
      $("ed-status").innerHTML = `Live on desiweb.org ✓ <a href="${esc(cur?.info.see ?? "/")}" target="_blank" rel="noopener">See it</a>`;
      loadSaves();
      return;
    }
    if (live === "failed") {
      $("ed-status").textContent = "That change didn't build, so the site stayed as it was. Undo it below, or fix it and publish again.";
      loadSaves();
      return;
    }
  }
  $("ed-status").textContent = "Still publishing. Check Recent saves in a minute.";
}

const ago = (t) => {
  const m = Math.round((Date.now() - new Date(t)) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} hr ago` : new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
};
const CHIP = { live: "Live", publishing: "Publishing…", failed: "Didn't build (site unchanged)" };

async function loadSaves() {
  try {
    const { saves } = await api("/api/site-layout?edit=history", "GET");
    $("ed-saves").innerHTML = saves
      .map((s) => `<li class="${s.editor ? "" : "code"}"><span><b>${esc(s.note)}</b><small>${ago(s.when)}${s.editor ? "" : " · code change"}</small></span>
        ${s.live ? `<em class="chip ${s.live}">${CHIP[s.live]}</em>` : ""}
        ${s.editor && !/^undo /.test(s.note) ? `<button type="button" class="linkish" data-undo="${s.sha}">Undo</button>` : ""}</li>`)
      .join("");
  } catch (e) {
    $("ed-saves").innerHTML = `<li>${esc(e.message)}</li>`;
  }
}

signIn(async () => {
  const r = await api("/api/site-layout?edit=files", "GET");
  files = r.files;
  drawList();
  loadSaves();
  $("ed-find").oninput = drawList;
  $("ed-list").onclick = (e) => {
    const b = e.target.closest("button[data-path]");
    if (b) open(b.dataset.path).catch((err) => ($("ed-body").innerHTML = `<p class="msg err">${esc(err.message)}</p>`));
  };
  $("ed-modes").onclick = (e) => {
    const b = e.target.closest("button[data-mode]");
    if (b && cur && b.dataset.mode !== cur.mode) setMode(b.dataset.mode);
  };
  $("ed-link-done").onclick = () => ($("ed-linkbar").hidden = true);
  $("ed-publish").onclick = publish;
  $("ed-refresh").onclick = loadSaves;
  $("ed-saves").onclick = async (e) => {
    const b = e.target.closest("button[data-undo]");
    if (!b || !confirm("Undo that save? The files it changed go back to how they were before it.")) return;
    b.disabled = true;
    try {
      const r = await api("/api/site-layout", "POST", { action: "edit-undo", sha: b.dataset.undo });
      watch(r.commit);
      loadSaves();
      if (cur) {
        dirty = false;
        open(cur.path);
      }
    } catch (err) {
      b.disabled = false;
      $("ed-status").textContent = err.message;
    }
  };
  addEventListener("beforeunload", (e) => { if (dirty) e.preventDefault(); });
  const start = new URLSearchParams(location.search).get("file");
  if (start && files.some((f) => f.path === start)) open(start);
});
