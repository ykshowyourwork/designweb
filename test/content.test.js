import { test } from "node:test";
import assert from "node:assert/strict";
import { editable, listFiles, readFile, saveFiles, undo, uploadPhoto } from "../api/_content.js";

const env = { GITHUB_TOKEN: "ghp_test", GITHUB_REPO: "o/r" };

// A tiny pretend GitHub: one branch, files by path, commits that remember what they changed.
function fakeGitHub(start) {
  const files = new Map(Object.entries(start).map(([p, t]) => [p, { text: t, sha: `s-${p}-0` }]));
  const commits = [];
  let head = "c0";
  let n = 0;
  const reply = (status, data) => ({ ok: status < 300, status, json: async () => data });
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    const p = decodeURI(u.pathname.replace("/repos/o/r/", ""));
    const body = init.body ? JSON.parse(init.body) : {};
    assert.equal(init.headers.Authorization, "Bearer ghp_test");
    if (p === "git/trees/main") return reply(200, { tree: [...files].map(([path, f]) => ({ path, sha: f.sha, type: "blob", size: f.text.length })) });
    if (p.startsWith("contents/")) {
      const f = files.get(p.slice(9));
      return f ? reply(200, { sha: f.sha, content: Buffer.from(f.text).toString("base64") }) : reply(404, {});
    }
    if (p === "git/ref/heads/main") return reply(200, { object: { sha: head } });
    if (p.startsWith("git/commits/")) return reply(200, { tree: { sha: `t-${head}` } });
    if (p === "git/blobs") return reply(201, { sha: "abcdef1234" });
    if (p === "git/trees") return reply(201, { sha: "newtree", _entries: body.tree, ...(fakeGitHub.lastTree = body.tree, {}) });
    if (p === "git/commits") {
      n += 1;
      commits.push({ sha: `c${n}`, message: body.message, entries: fakeGitHub.lastTree });
      return reply(201, { sha: `c${n}` });
    }
    if (p === "git/refs/heads/main") {
      const c = commits.find((x) => x.sha === body.sha);
      head = c.sha;
      for (const e of c.entries) {
        if (e.sha === null) files.delete(e.path);
        else files.set(e.path, { text: e.content ?? "(blob)", sha: `s-${e.path}-${n}` });
      }
      return reply(200, {});
    }
    throw new Error(`unexpected ${init.method} ${url}`);
  };
  return { fetchImpl, files, commits };
}

test("only the site's own content and pages can be edited", () => {
  for (const p of ["content/work.json", "partials/pricing.html", "templates/work.html", "index.html", "why/index.html", "demo/magic-nails-spa/index.html", "concepts/bluepipe-plumbing/index.html"]) assert.ok(editable(p), p);
  for (const p of ["api/_auth.js", "admin/index.html", "admin/site/index.html", "vercel.json", "package.json", "../x.json", "content/../api/x.json", "src/site.js", ".env", "public/lab/fitness/index.html", "examples/x/index.html"]) assert.ok(!editable(p), p);
});

test("lists and opens editable files only", async () => {
  const g = fakeGitHub({ "content/faq.json": "[]", "api/_auth.js": "secret", "partials/pricing.html": "<h2>Hi</h2>" });
  const list = await listFiles({ env, fetchImpl: g.fetchImpl });
  assert.deepEqual(list.map((f) => f.path).sort(), ["content/faq.json", "partials/pricing.html"]);
  const f = await readFile("partials/pricing.html", { env, fetchImpl: g.fetchImpl });
  assert.equal(f.text, "<h2>Hi</h2>");
  await assert.rejects(readFile("api/_auth.js", { env, fetchImpl: g.fetchImpl }), (e) => e.status === 400);
});

test("a save is one commit; bad JSON and stale copies are refused", async () => {
  const g = fakeGitHub({ "content/faq.json": '[{"q":"a"}]', "partials/pricing.html": "<b>$2,500</b>" });
  const c = { env, fetchImpl: g.fetchImpl };
  const opened = await readFile("partials/pricing.html", c);
  const r = await saveFiles({ files: [{ path: "partials/pricing.html", text: "<b>$2,900</b>", sha: opened.sha }], note: "Starter price" }, c);
  assert.equal(g.commits.length, 1);
  assert.equal(g.commits[0].message, "Site editor: Starter price");
  assert.equal(g.files.get("partials/pricing.html").text, "<b>$2,900</b>\n");
  assert.ok(r.files[0].sha && r.files[0].sha !== opened.sha, "returns the new id so the next save works");
  await assert.rejects(saveFiles({ files: [{ path: "partials/pricing.html", text: "x", sha: opened.sha }] }, c), (e) => e.status === 409);
  await assert.rejects(saveFiles({ files: [{ path: "content/faq.json", text: "[{oops" }] }, c), (e) => e.status === 400 && /valid/.test(e.message));
  await assert.rejects(saveFiles({ files: [{ path: "vercel.json", text: "{}" }] }, c), (e) => e.status === 400);
  await assert.rejects(saveFiles({ files: [{ path: "content/faq.json", text: "  " }] }, c), (e) => e.status === 400);
  assert.equal(g.commits.length, 1, "refused saves write nothing");
});

test("photos go to public/uploads and come back as a site link", async () => {
  const g = fakeGitHub({});
  const r = await uploadPhoto({ name: "Cheers Dance Floor.JPEG", data: "data:image/jpeg;base64,/9j/AAAA" }, { env, fetchImpl: g.fetchImpl });
  assert.match(r.url, /^\/uploads\/\d{4}-\d{2}\/cheers-dance-floor-abcdef\.jpg$/);
  await assert.rejects(uploadPhoto({ name: "x.exe", data: "AAAA" }, { env, fetchImpl: g.fetchImpl }), (e) => e.status === 400);
});

test("says how to connect when the GitHub key is missing", async () => {
  await assert.rejects(listFiles({ env: {}, fetchImpl: async () => { throw new Error("no"); } }), (e) => e.status === 503 && /set-github/.test(e.message));
});

test("undo only works on editor saves", async () => {
  const fetchImpl = async (url) => ({ ok: true, status: 200, json: async () => ({ commit: { message: "Some code change" }, parents: [{ sha: "p" }], files: [] }) });
  await assert.rejects(undo("a".repeat(40), { env, fetchImpl }), (e) => e.status === 400);
  await assert.rejects(undo("nope", { env, fetchImpl }), (e) => e.status === 400);
});

test("lists save with the same layout they were written in (only real changes show up)", async () => {
  const fs = await import("node:fs");
  const { pretty, styleOf } = await import("../src/json-layout.js");
  for (const f of fs.readdirSync("content").filter((x) => x.endsWith(".json"))) {
    const t = fs.readFileSync(`content/${f}`, "utf8");
    assert.equal(`${pretty(JSON.parse(t), styleOf(t))}\n`, t, f);
  }
});
