// The site editor (/admin/edit): reads and saves the site's own files on GitHub, so every save is a
// normal commit and Vercel publishes it like any other push (about a minute). Owner only.
//   GITHUB_TOKEN  fine-grained token for this one repo: Contents read/write, Commit statuses read
//   GITHUB_REPO   owner/name (default ykshowyourwork/designweb), GITHUB_BRANCH (default main)
// A failed build never goes live: Vercel keeps the last good version, and Undo puts the files back.
import { HttpError } from "./_core.js";

const SKIP_DIRS = new Set(["admin", "network", "invoice", "proposal", "site", "lab", "public", "src", "api", "scripts", "test", "node_modules", "dist", "examples", "industries", "services"]);
const PHOTO = /\.(jpe?g|png|webp|avif|gif|svg)$/i;
const TAG = "Site editor:";

/** Files the editor may change: the content lists, page sections, layouts and the pages themselves. */
export function editable(path) {
  const p = String(path ?? "");
  if (p.includes("..") || p.startsWith("/")) return false;
  if (/^content\/[\w-]+\.json$/.test(p)) return true;
  if (/^(partials|templates)\/[\w-]+\.html$/.test(p)) return true;
  if (p === "index.html") return true;
  if (/^(for|concepts|demo)\/[\w-]+\/index\.html$/.test(p)) return true;
  const top = /^([\w-]+)\/index\.html$/.exec(p);
  return Boolean(top && !SKIP_DIRS.has(top[1]));
}

const opts = (c = {}) => {
  const env = c.env ?? process.env;
  return {
    env,
    fetchImpl: c.fetchImpl ?? fetch,
    repo: env.GITHUB_REPO || "ykshowyourwork/designweb",
    branch: env.GITHUB_BRANCH || "main",
  };
};

export const contentReady = (env = process.env) => Boolean(env.GITHUB_TOKEN);

async function gh(c, method, path, body) {
  if (!c.env.GITHUB_TOKEN) throw new HttpError(503, "The site editor isn't connected to GitHub yet. Run scripts/set-github.sh once.");
  const res = await c.fetchImpl(`https://api.github.com/repos/${c.repo}/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${c.env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "desiweb-site-editor",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403) throw new HttpError(503, "GitHub turned the editor away. The token may have run out: run scripts/set-github.sh again.");
  return { ok: res.ok, status: res.status, data };
}

const unb64 = (s) => Buffer.from(String(s).replace(/\n/g, ""), "base64").toString("utf8");

/** Every editable file, with its id (blob sha) so a save can tell if it changed meanwhile. */
export async function listFiles(c) {
  c = opts(c);
  const r = await gh(c, "GET", `git/trees/${c.branch}?recursive=1`);
  if (!r.ok) throw new HttpError(502, "Couldn't read the site's files. Try again in a minute.");
  return r.data.tree.filter((t) => t.type === "blob" && editable(t.path)).map((t) => ({ path: t.path, sha: t.sha, size: t.size }));
}

export async function readFile(path, c) {
  c = opts(c);
  if (!editable(path)) throw new HttpError(400, "That file can't be edited here.");
  const r = await gh(c, "GET", `contents/${encodeURI(path)}?ref=${c.branch}`);
  if (!r.ok) throw new HttpError(r.status === 404 ? 404 : 502, r.status === 404 ? "That file isn't there." : "Couldn't open that file.");
  return { path, sha: r.data.sha, text: unb64(r.data.content) };
}

/** Puts entries on top of the branch as one commit. Tries again once if something else landed meanwhile. */
async function commit(c, entries, message) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const ref = await gh(c, "GET", `git/ref/heads/${c.branch}`);
    if (!ref.ok) throw new HttpError(502, "Couldn't reach GitHub. Try again in a minute.");
    const head = ref.data.object.sha;
    const base = await gh(c, "GET", `git/commits/${head}`);
    const tree = await gh(c, "POST", "git/trees", { base_tree: base.data.tree.sha, tree: entries });
    if (!tree.ok) throw new HttpError(502, "Couldn't save the files. Try again in a minute.");
    const made = await gh(c, "POST", "git/commits", { message, tree: tree.data.sha, parents: [head] });
    if (!made.ok) throw new HttpError(502, "Couldn't save the change. Try again in a minute.");
    const moved = await gh(c, "PATCH", `git/refs/heads/${c.branch}`, { sha: made.data.sha, force: false });
    if (moved.ok) return made.data.sha;
    if (moved.status !== 422) throw new HttpError(502, "Couldn't publish the change. Try again in a minute.");
  }
  throw new HttpError(409, "Someone else saved at the same moment. Tap Publish again.");
}

/** Saves edited files. Each file brings the id it was opened with; if the file changed since, we stop
 *  instead of writing over the other change. JSON must still be valid JSON. */
export async function saveFiles({ files, note } = {}, c) {
  c = opts(c);
  if (!Array.isArray(files) || !files.length) throw new HttpError(400, "Nothing to save.");
  const current = new Map((await listFiles(c)).map((f) => [f.path, f.sha]));
  const entries = [];
  for (const f of files) {
    if (!editable(f.path)) throw new HttpError(400, `${f.path} can't be edited here.`);
    const text = String(f.text ?? "");
    if (!text.trim()) throw new HttpError(400, `${f.path} would be empty. Nothing saved.`);
    if (f.path.endsWith(".json")) {
      try {
        JSON.parse(text);
      } catch (e) {
        throw new HttpError(400, `${f.path} isn't valid anymore (${e.message}). Nothing saved.`);
      }
    }
    if (f.sha && current.has(f.path) && current.get(f.path) !== f.sha) throw new HttpError(409, `${f.path} changed since you opened it. Reload the page to get the newest version, then make your change again.`);
    entries.push({ path: f.path, mode: "100644", type: "blob", content: text.endsWith("\n") ? text : `${text}\n` });
  }
  const what = String(note ?? "").trim().slice(0, 120) || files.map((f) => f.path).join(", ");
  const sha = await commit(c, entries, `${TAG} ${what}`);
  const after = new Map((await listFiles(c)).map((f) => [f.path, f.sha]));
  return { commit: sha, files: files.map((f) => ({ path: f.path, sha: after.get(f.path) })) };
}

const slugify = (s) => String(s ?? "").toLowerCase().replace(/\.[^.]+$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "photo";

/** A new photo goes into public/uploads/ and is served from /uploads/... after the next publish. */
export async function uploadPhoto({ name, data } = {}, c) {
  c = opts(c);
  const ext = (/\.([a-z0-9]+)$/i.exec(String(name ?? ""))?.[1] ?? "").toLowerCase().replace("jpeg", "jpg");
  if (!PHOTO.test(`.${ext}`)) throw new HttpError(400, "Use a JPG, PNG, WebP, AVIF, GIF or SVG.");
  const raw = String(data ?? "").replace(/^data:[^,]*,/, "");
  if (!raw || raw.length > 5_500_000) throw new HttpError(400, "That photo is too big. Use one under 4 MB.");
  const blob = await gh(c, "POST", "git/blobs", { content: raw, encoding: "base64" });
  if (!blob.ok) throw new HttpError(502, "Couldn't upload that photo. Try again.");
  const d = new Date().toISOString().slice(0, 10);
  const file = `${slugify(name)}-${blob.data.sha.slice(0, 6)}.${ext}`;
  const path = `public/uploads/${d.slice(0, 7)}/${file}`;
  const sha = await commit(c, [{ path, mode: "100644", type: "blob", sha: blob.data.sha }], `${TAG} new photo ${file}`);
  return { url: `/uploads/${d.slice(0, 7)}/${file}`, commit: sha };
}

/** Recent saves from the editor and whether each one is live yet (Vercel reports back to GitHub). */
export async function history(c) {
  c = opts(c);
  const r = await gh(c, "GET", `commits?sha=${c.branch}&per_page=30`);
  if (!r.ok) throw new HttpError(502, "Couldn't read the save history.");
  const rows = r.data.slice(0, 30).map((x) => ({
    sha: x.sha,
    when: x.commit.committer?.date,
    note: x.commit.message.split("\n")[0].replace(TAG, "").trim(),
    editor: x.commit.message.startsWith(TAG),
  }));
  // Status for the newest few only (one call each).
  await Promise.all(rows.slice(0, 6).map(async (row) => { row.live = await liveState(row.sha, c); }));
  return rows;
}

/** "live" | "publishing" | "failed" for one save. */
export async function liveState(sha, c) {
  c = opts(c);
  const s = await gh(c, "GET", `commits/${sha}/status`);
  const vercel = (s.data.statuses ?? []).filter((x) => /vercel/i.test(x.context));
  if (!vercel.length) return "publishing";
  const st = vercel[0].state;
  return st === "success" ? "live" : st === "pending" ? "publishing" : "failed";
}

/** Undo one save: every file it touched goes back to how it was just before it. */
export async function undo(sha, c) {
  c = opts(c);
  if (!/^[a-f0-9]{40}$/.test(String(sha))) throw new HttpError(400, "That save wasn't found.");
  const r = await gh(c, "GET", `commits/${sha}`);
  if (!r.ok) throw new HttpError(404, "That save wasn't found.");
  if (!r.data.commit.message.startsWith(TAG)) throw new HttpError(400, "Only saves made here can be undone here.");
  const parent = r.data.parents?.[0]?.sha;
  const entries = [];
  for (const f of r.data.files ?? []) {
    if (f.status === "added") entries.push({ path: f.filename, mode: "100644", type: "blob", sha: null });
    else {
      const old = await gh(c, "GET", `contents/${encodeURI(f.previous_filename ?? f.filename)}?ref=${parent}`);
      if (!old.ok) throw new HttpError(502, "Couldn't read the old version.");
      entries.push({ path: f.filename, mode: "100644", type: "blob", sha: old.data.sha });
    }
  }
  if (!entries.length) throw new HttpError(400, "Nothing to undo.");
  const note = r.data.commit.message.split("\n")[0].replace(TAG, "").trim();
  return { commit: await commit(c, entries, `${TAG} undo "${note}"`) };
}
