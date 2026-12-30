#!/usr/bin/env node
// Memória do projeto: busca por relevância (BM25) nas notas e registro no diário.
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const SOURCES = ["nucleo", "docs"];
const STOP = new Set("a o e as os um uma de do da dos das em no na nos nas para por com que se ou ao aos foi ser sua seu mais nao".split(" "));

/** @param {string} text */
export function tokens(text) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .split(/[^a-z0-9]+/).filter((t) => t.length > 1 && !STOP.has(t))
    .map((t) => (t.length > 4 ? t.replace(/(oes|aes|s)$/, (m) => (m === "s" ? "" : "ao")) : t));
}

/**
 * Divide a nota por títulos; a data vem do nome do arquivo ou do próprio trecho.
 * @param {string} file
 * @param {string} content
 */
export function chunks(file, content) {
  const fileDate = file.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
  const out = [];
  let title = path.basename(file, ".md"), start = 1, body = [];
  const flush = () => { const text = body.join("\n").trim(); if (text) out.push({ file, title, line: start, text, date: fileDate ?? firstDate(`${title}\n${text}`) }); };
  content.split("\n").forEach((l, i) => {
    if (/^#{1,4}\s/.test(l)) { flush(); title = l.replace(/^#+\s*/, ""); start = i + 1; body = []; } else body.push(l);
  });
  flush();
  return out;
}
function firstDate(text) {
  const iso = text.match(/\b(\d{4}-\d{2}-\d{2})\b/)?.[1];
  if (iso) return iso;
  const br = text.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
  return br ? `${br[3]}-${br[2]}-${br[1]}` : null;
}

/**
 * @param {{ file: string, title: string, line: number, text: string, date: string | null }[]} docs
 * @param {string} query
 * @param {{ limit?: number, since?: string, until?: string }} [opts]
 */
export function search(docs, query, { limit = 6, since, until } = {}) {
  const pool = docs.filter((d) => (!since || (d.date && d.date >= since)) && (!until || (d.date && d.date <= until)))
    .map((d) => ({ ...d, tk: tokens(`${d.title} ${d.title} ${d.text}`) }));
  const q = [...new Set(tokens(query))];
  if (!pool.length || !q.length) return [];
  const avg = pool.reduce((a, d) => a + d.tk.length, 0) / pool.length;
  const df = new Map(q.map((t) => [t, pool.filter((d) => d.tk.includes(t)).length]));
  return pool.map((d) => ({
    ...d,
    score: q.reduce((s, t) => {
      const tf = d.tk.filter((x) => x === t).length;
      const idf = Math.log(1 + (pool.length - df.get(t) + 0.5) / (df.get(t) + 0.5));
      return s + (idf * tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * d.tk.length) / avg));
    }, 0),
  })).filter((d) => d.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
}

function load() {
  return SOURCES.flatMap((dir) => readdirSync(path.join(ROOT, dir), { recursive: true }).map(String)
    .filter((f) => f.endsWith(".md")).flatMap((f) => { const rel = path.join(dir, f); return chunks(rel, readFileSync(path.join(ROOT, rel), "utf8")); }));
}

function main([cmd, ...rest]) {
  const opt = (name) => { const i = rest.indexOf(name); return i >= 0 ? rest.splice(i, 2)[1] : undefined; };
  const since = opt("--desde"), until = opt("--ate"), text = rest.join(" ").trim();
  for (const d of [since, until]) if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) { console.error("Datas no formato AAAA-MM-DD."); return 1; }
  if (cmd === "buscar" && text) {
    const hits = search(load(), text, { since, until });
    if (!hits.length) console.log("Nada encontrado. Tente outra palavra ou outro período.");
    for (const h of hits) console.log(`\n${h.file}:${h.line} · ${h.title}${h.date ? ` · ${h.date}` : ""}\n${h.text.replace(/\s+/g, " ").slice(0, 320)}`);
    return 0;
  }
  if (cmd === "diario" && text) {
    const now = new Date();
    const day = now.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    const time = now.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
    const file = path.join(ROOT, "nucleo/memoria/diario", `${day}.md`);
    if (!existsSync(file)) writeFileSync(file, `# Diário ${day}\n\n`);
    appendFileSync(file, `- ${time} ${text}\n`);
    console.log(`Registrado em ${path.relative(ROOT, file)}`);
    return 0;
  }
  console.error('Uso: npm run nucleo -- buscar "assunto" [--desde AAAA-MM-DD] [--ate AAAA-MM-DD]\n     npm run nucleo -- diario "o que aconteceu"');
  return 1;
}

if (process.argv[1] === import.meta.filename) process.exitCode = main(process.argv.slice(2));
