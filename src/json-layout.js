// Same layout as the hand-written files: keeps one-line items and one-line lists where the file had them.
export function styleOf(text) {
  const indent = /\n( +|\t)\S/.exec(text)?.[1] ?? "  ";
  return { indent, rowItems: new RegExp(`\\n${indent}\\{ "`).test(text), flatLists: /": \["/.test(text) };
}
const inline = (v) => Array.isArray(v) ? `[${v.map(inline).join(", ")}]` : v && typeof v === "object" ? (Object.keys(v).length ? `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`).join(", ")} }` : "{}") : JSON.stringify(v);
export function pretty(v, st, depth = 0) {
  const pad = st.indent.repeat(depth + 1), end = st.indent.repeat(depth);
  if (Array.isArray(v)) {
    if (!v.length) return "[]";
    if (depth > 0 && st.flatLists && v.every((x) => x === null || typeof x !== "object")) return inline(v);
    return `[\n${v.map((x) => pad + (depth === 0 && st.rowItems && x && typeof x === "object" ? inline(x) : pretty(x, st, depth + 1))).join(",\n")}\n${end}]`;
  }
  if (v && typeof v === "object") {
    const e = Object.entries(v);
    if (!e.length) return "{}";
    return `{\n${e.map(([k, x]) => `${pad}${JSON.stringify(k)}: ${pretty(x, st, depth + 1)}`).join(",\n")}\n${end}}`;
  }
  return JSON.stringify(v);
}
