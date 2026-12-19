// A small stand-in for Supabase's REST API on top of a real in-memory Postgres (PGlite),
// so tests and the local preview run the real SQL in supabase/dam.sql.
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const col = (c) => { if (!/^[a-z_]+$/.test(c)) throw new Error(`bad column ${c}`); return `"${c}"`; };
export async function fakeRest() {
  const pg = new PGlite();
  await pg.exec(fs.readFileSync(new URL("../supabase/dam.sql", import.meta.url), "utf8"));
  const emails = []; const files = new Map();
  const lit = (v, p) => { p.push(v !== null && typeof v === "object" ? JSON.stringify(v) : v); return `$${p.length}`; };
  const cond = (c, expr, p) => {
    const [, op, v] = /^(eq|neq|gt|gte|lt|lte|in|ilike)\.(.*)$/s.exec(expr);
    if (op === "in") return `${col(c)}::text in (${v.slice(1, -1).split(",").map((x) => lit(x, p)).join(",")})`;
    if (op === "ilike") return `${col(c)} ilike ${lit(v.replace(/^"|"$/g, "").replace(/\*/g, "%"), p)}`;
    return `${col(c)} ${{ eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" }[op]} ${lit(v, p)}`;
  };
  const reply = (status, data) => ({ ok: status < 300, status, json: async () => data, text: async () => (data == null ? "" : JSON.stringify(data)) });
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    if (u.host === "api.resend.com") { emails.push(JSON.parse(init.body)); return reply(200, { id: "e" }); }
    if (u.pathname.startsWith("/storage/v1/object/")) { files.set(u.pathname.replace("object/", "object/public/"), { body: init.body, type: init.headers["Content-Type"] }); return reply(200, {}); }
    if (!u.pathname.startsWith("/rest/v1/")) throw new Error(`unexpected ${url}`);
    const path = u.pathname.slice(9); const body = init.body ? JSON.parse(init.body) : null; const p = [];
    try {
      if (path.startsWith("rpc/")) {
        const a = Object.entries(body).map(([k, v]) => `${k} => ${lit(v, p)}`).join(", ");
        return reply(200, (await pg.query(`select ${path.slice(4)}(${a}) as r`, p)).rows[0].r);
      }
      const back = /representation/.test(init.headers.Prefer ?? "") ? " returning *" : "";
      let sel = "*", tail = "", embed = false;
      const run = async (make) => {
        const where = [];
        for (const [k, v] of u.searchParams) {
          if (k === "select") { embed = v.includes("dam_members("); sel = v === "*" ? "*" : v.replace(/,?dam_members\([^)]*\)/, "").split(",").map(col).join(","); } 
          else if (k === "order") tail += ` order by ${v.split(",").map((o) => { const [c, d] = o.split("."); return `${col(c)} ${d === "desc" ? "desc" : "asc"}`; }).join(",")}`;
          else if (k === "limit") tail += ` limit ${Number(v)}`;
          else if (k === "or") where.push(`(${v.slice(1, -1).split(/,(?=[a-z_]+\.)/).map((x) => cond(x.split(".")[0], x.slice(x.indexOf(".") + 1), p)).join(" or ")})`);
          else where.push(cond(k, v, p));
        }
        return pg.query(make(where.length ? ` where ${where.join(" and ")}` : ""), p);
      };
      const t = col(path); let r;
      if (init.method === "GET") r = await run((w) => `select ${embed ? `${sel}, (select json_build_object('name', m.name, 'phone', m.phone) from dam_members m where m.id = member_id) as dam_members` : sel} from ${t}${w}${tail}`.replace(/^/, ""));
      if (init.method === "POST") r = await pg.query(`insert into ${t} (${Object.keys(body).map(col)}) values (${Object.values(body).map((v) => lit(v, p))})${back}`, p);
      if (init.method === "PATCH") { const set = Object.entries(body).map(([k, v]) => `${col(k)} = ${lit(v, p)}`); r = await run((w) => `update ${t} set ${set}${w}${back}`); }
      if (init.method === "DELETE") r = await run((w) => `delete from ${t}${w}${back}`);
      const rows = r.rows.map((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v instanceof Date ? (k === "date" ? v.toISOString().slice(0, 10) : v.toISOString()) : v])));
      return reply(200, init.method === "GET" || back ? rows : null);
    } catch (e) { return reply(400, { message: `${e.message} ${e.constraint ?? ""}` }); }
  };
  return { pg, fetchImpl, emails, files };
}
