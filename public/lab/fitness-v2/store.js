// Saved data. One small async interface; IndexedDB today, Supabase later (see DATA.md).
//   adapter.get(collection, id)  adapter.list(collection)  adapter.put(collection, doc)  adapter.delete(collection, id)
// plus adapter.clear() (erase all), adapter.kind ("indexeddb" | "memory") and adapter.putMany(collection, docs).
export const COLLECTIONS = ["profile", "intake", "tests", "program", "sessions", "sets", "checkins", "weighins", "foods", "playlists", "photos", "notes"];
export const DB_REAL = "elite-fitness", DB_SAMPLE = "elite-fitness-sample", SCHEMA = 1;
// Accounts: one local database per member, so two people on one phone never share a copy.
export const memberDb = (uid) => `${DB_REAL}-${uid}`;
const check = (c) => { if (!COLLECTIONS.includes(c)) throw new Error(`Unknown collection: ${c}`); };

export function memoryAdapter() {
  const data = Object.fromEntries(COLLECTIONS.map((c) => [c, new Map()]));
  return {
    kind: "memory",
    async get(c, id) { check(c); return data[c].get(id) ?? null; },
    async list(c) { check(c); return [...data[c].values()]; },
    async put(c, doc) { check(c); if (!doc?.id) throw new Error("Every saved thing needs an id"); data[c].set(doc.id, doc); return doc; },
    async putMany(c, docs) { for (const d of docs) await this.put(c, d); },
    async delete(c, id) { check(c); data[c].delete(id); },
    async clear() { for (const m of Object.values(data)) m.clear(); },
  };
}

export function indexedDBAdapter(name = DB_REAL) {
  let dbp = null;
  const open = () => (dbp ||= new Promise((ok, no) => {
    let req; try { req = indexedDB.open(name, SCHEMA); } catch (e) { return no(e); }
    const t = setTimeout(() => no(new Error("storage timed out")), 6000);
    req.onupgradeneeded = () => { for (const c of COLLECTIONS) if (!req.result.objectStoreNames.contains(c)) req.result.createObjectStore(c, { keyPath: "id" }); };
    req.onsuccess = () => { clearTimeout(t); req.result.onversionchange = () => { req.result.close(); dbp = null; }; req.result.onclose = () => { dbp = null; }; ok(req.result); };
    req.onerror = () => { clearTimeout(t); no(req.error); };
    req.onblocked = () => { clearTimeout(t); no(new Error("storage is busy in another tab")); };
  }).catch((e) => { dbp = null; throw e; }));
  const run = async (stores, mode, fn) => {
    const db = await open();
    return new Promise((ok, no) => { const tx = db.transaction(stores, mode); let r; try { r = fn(tx); } catch (e) { return no(e); } tx.oncomplete = () => ok(r && "result" in r ? r.result : r); tx.onerror = () => no(tx.error); tx.onabort = () => no(tx.error || new Error("not saved")); });
  };
  return {
    kind: "indexeddb", name, open,
    async get(c, id) { check(c); return (await run([c], "readonly", (tx) => tx.objectStore(c).get(id))) ?? null; },
    async list(c) { check(c); return (await run([c], "readonly", (tx) => tx.objectStore(c).getAll())) || []; },
    async put(c, doc) { check(c); if (!doc?.id) throw new Error("Every saved thing needs an id"); await run([c], "readwrite", (tx) => { tx.objectStore(c).put(doc); }); return doc; },
    async putMany(c, docs) { check(c); await run([c], "readwrite", (tx) => { const s = tx.objectStore(c); docs.forEach((d) => s.put(d)); }); },
    async delete(c, id) { check(c); await run([c], "readwrite", (tx) => { tx.objectStore(c).delete(id); }); },
    async clear() { await run(COLLECTIONS, "readwrite", (tx) => { COLLECTIONS.forEach((c) => tx.objectStore(c).clear()); }); },
  };
}

// Opens IndexedDB and proves it works. If the browser blocks storage, falls back to memory (nothing lasts past this visit).
export async function openStore(name = DB_REAL) {
  try { // even asking for indexedDB can throw when a browser blocks storage
    if (typeof indexedDB !== "undefined") { const a = indexedDBAdapter(name); await a.open(); await a.list("profile"); return a; }
  } catch (e) { console.warn("Storage is blocked, using memory:", e?.message || e); }
  return memoryAdapter();
}

// ---------- Backup files ----------
const blobToB64 = (b) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(b); });
function b64ToBlob(url) { const [head, data] = url.split(","), type = (head.match(/data:([^;]+)/) || [])[1] || "image/jpeg", bin = atob(data), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type }); }
export async function exportAll(adapter, when = new Date().toISOString()) {
  const collections = {};
  for (const c of COLLECTIONS) collections[c] = await adapter.list(c);
  collections.photos = await Promise.all(collections.photos.map(async (p) => ({ ...p, blob: typeof Blob !== "undefined" && p.blob instanceof Blob ? await blobToB64(p.blob) : p.blob })));
  return { app: "elite-fitness", schema: SCHEMA, savedAt: when, collections };
}
export function readBackup(text) {
  let j; try { j = JSON.parse(text); } catch { throw new Error("That file isn't an Elite Fitness backup."); }
  if (j?.app !== "elite-fitness" || !j.collections || typeof j.collections !== "object") throw new Error("That file isn't an Elite Fitness backup.");
  if (j.schema > SCHEMA) throw new Error("That backup is from a newer version of the app. Reload the page and try again.");
  for (const c of COLLECTIONS) { const l = j.collections[c] ?? []; if (!Array.isArray(l) || l.some((d) => !d || typeof d !== "object" || typeof d.id !== "string")) throw new Error("That backup file is damaged."); j.collections[c] = l; }
  return j;
}
// Replaces everything on this device with the backup. Photos that can't be read are skipped, never the rest.
// Never for an account store: it clears first, on every device. Accounts use BACKEND.moveMyPhoneData.
export async function importAll(adapter, backup) {
  if (adapter.kind === "supabase") throw new Error("A backup can't replace an account. Move your phone's data instead.");
  const photos = backup.collections.photos.map((p) => { try { return { ...p, blob: typeof p.blob === "string" && p.blob.startsWith("data:image/") ? b64ToBlob(p.blob) : null }; } catch { return { ...p, blob: null }; } }).filter((p) => p.blob);
  await adapter.clear();
  for (const c of COLLECTIONS) await adapter.putMany(c, c === "photos" ? photos : backup.collections[c]);
  return Object.fromEntries(COLLECTIONS.map((c) => [c, c === "photos" ? photos.length : backup.collections[c].length]));
}

// ---------- The earlier version (one localStorage blob, no dates) ----------
export const OLD_KEY = "efjr-v2-1", OLD_BACKUP = "efjr-v2-1-backup";
const OLD_SAMPLE_OUTCOME = "Build muscle and get my glutes and back stronger";
// Turns the old blob into saved docs. Nothing is thrown away: the whole blob is also kept as a note and under OLD_BACKUP.
export function migrateOld(old, { today, EX, engine }) {
  const ids = new Set(EX.map((e) => e.id)), isSample = !old.intake || (old.profile?.name === "Maya" && old.intake?.outcome === OLD_SAMPLE_OUTCOME);
  const out = Object.fromEntries(COLLECTIONS.map((c) => [c, []]));
  out.notes.push({ id: "imported-v2", type: "imported", date: today, from: OLD_KEY, sample: isSample, data: old });
  const sampleLists = { Saved: "barbell-hip-thrust,bulgarian-split-squat,face-pull", Glutes: "barbell-hip-thrust,glute-bridge,bulgarian-split-squat,dumbbell-romanian-deadlift", "Hotel room": "push-up,reverse-lunge,front-plank,glute-bridge" };
  Object.entries(old.saved || {}).forEach(([name, list], i) => { if (!Array.isArray(list) || (isSample && sampleLists[name] === list.join())) return; out.playlists.push({ id: name === "Saved" ? "saved" : `imported-${i}`, type: "list", name, ids: list.filter((x) => ids.has(x)), createdAt: today }); });
  Object.entries(old.log || {}).forEach(([key, exs]) => { // keys look like "1-2-upper_a". The old app kept no dates.
    const [block, week, ...k] = key.split("-"), rows = Object.entries(exs || {}).flatMap(([exId, list]) => (list || []).map((r, n) => ({ ...r, exId, n })).filter((r) => r.reps && r.effort));
    if (!rows.length) return;
    const sid = `imported-${key}`;
    out.sessions.push({ id: sid, kind: "program", imported: true, date: today, dateUnknown: true, status: "done", key: k.join("-"), name: engine.NAMES[k.join("-")] || k.join("-"), block: +block, week: +week, minutes: 0 });
    rows.forEach((r) => out.sets.push({ id: `${sid}-${r.exId}-${r.n}`, sessionId: sid, exId: r.exId, date: today, dateUnknown: true, imported: true, n: r.n, w: +r.w || 0, reps: +r.reps || 0, effort: r.effort, unit: "reps", range: null, at: 0 }));
  });
  const oldSampleFoods = ["Greek yogurt, plain, 1 cup", "Banana, medium", "Granola, 1/4 cup", "Chicken breast, grilled, 6 oz", "White rice, cooked, 1 cup", "Broccoli, 1 cup", "Protein bar"];
  (old.food2 || []).forEach((f, i) => { if (isSample && oldSampleFoods.includes(f.n)) return; out.foods.push({ id: `imported-${i}`, date: "undated", imported: true, h: f.h ?? 12, n: f.n, k: f.k || 0, p: f.p || 0, c: f.c || 0, f: f.f || 0 }); });
  if (old.weighIn > 0) out.weighins.push({ id: "imported", date: today, dateUnknown: true, imported: true, lb: +old.weighIn });
  if (isSample) return { kind: "sample", docs: out };
  const a = old.intake, p = old.profile || {};
  out.intake.push({ ...a, id: "me", parq: old.parq || [], history: old.history || [], ackDate: today, imported: true });
  out.tests.push({ id: "start", kind: "start", date: today, push: +old.test?.push || 0, core: +old.test?.core || 0, pull: +old.test?.pull || 0, squat: old.test?.squat || [], meas: old.test?.meas || {}, skipped: (old.parq || []).some(Boolean), imported: true });
  out.profile.push({ id: "me", name: p.name || "You", sex: p.sex || "female", dob: engine.isISO(a.dob) ? a.dob : null, ageGuess: engine.isISO(a.dob) ? null : p.age || null, heightIn: +a.height_in || Math.round((p.cm || 168) / 2.54), weightLb: +a.weight_lb || Math.round((p.kg || 68) * 2.20462), phone: a.phone || "", email: a.email || "", comm: a.comm || "", occupation: a.occupation || "", job: a.job || "sedentary",
    goal: p.goal || "general_health", days: +p.days || 3, minutes: +p.minutes || 45, equip: p.equip || "full_gym", equipList: [], status: p.status || "under_6_months", season: "off", sport: "", goalWeightLb: null, targetDate: engine.isISO(a.target_date) ? a.target_date : null, prefPlan: p.pref_plan || "both", prefStress: a.pref_stress || "both", prefEquipment: p.pref_equipment || "both",
    hidden: (old.hidden || []).filter((x) => ids.has(x)), painMap: engine.painFromText(a.joints).map((area) => ({ area, since: today, last: today, reports: 0 })), doctorCleared: null, createdAt: today, imported: true, importedPos: { block: old.block || 1, week: old.week || 1, idx: old.todayIndex || 0 }, weeks: p.weeks || 12, importedKcal: old.adapt?.kcal || null });
  return { kind: "member", docs: out };
}
