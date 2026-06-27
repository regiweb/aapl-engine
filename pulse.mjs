// pulse.mjs — агрегатор статуса по всем проектам ADT (AAPL-012)
// node pulse.mjs            (пишет .md + .html в корень матери ADT)
// node pulse.mjs --md       (только .md — экономия, если .html тяжёл)
//
// Собирает срез по GitHub Projects всех продуктов из pulse-projects.json.
// Результат — в матери (срез по всем проектам, не только AAPL).
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const cfg = JSON.parse(readFileSync("pulse-projects.json", "utf8"));
const MD_ONLY = process.argv.includes("--md");

// Корень матери ADT — куда кладём результат.
const ADT_ROOT = process.env.ADT_ROOT
  || "F:/Install/Obsidian/storage/Olegzam/Claude Work/3. Projects/1. AI Dev Team";

const today = new Date().toISOString().slice(0, 10);
const now = new Date().toISOString().slice(0, 16).replace("T", " ");

function gh(query, vars = {}) {
  const q = query.replace(/\s+/g, " ").trim();
  const a = Object.entries(vars)
    .map(([k, v]) => (typeof v === "number" ? `-F ${k}=${v}` : `-f ${k}=${JSON.stringify(v)}`))
    .join(" ");
  // stderr тоже ловим — иначе текст ошибки GitHub теряется.
  return JSON.parse(execSync(`gh api graphql -f query=${JSON.stringify(q)} ${a} 2>&1`, { encoding: "utf8" }));
}

// Один запрос на проект: статусы + approval по карточкам.
// repositoryOwner покрывает И user, И organization (regiweb — личный аккаунт).
const Q = `query($owner:String!,$num:Int!){ repositoryOwner(login:$owner){ ... on ProjectV2Owner { projectV2(number:$num){
  title
  items(first:100){ nodes{
    fieldValues(first:20){ nodes{ ... on ProjectV2ItemFieldSingleSelectValue {
      name field{ ... on ProjectV2FieldCommon { name } } } } } } } } } } }`;

// Считаем срез одного проекта.
function snapshot(p) {
  let data;
  try {
    data = gh(Q, { owner: p.owner, num: p.projectNumber });
  } catch (e) {
    // Полный текст ошибки (stdout+stderr) — первые 200 символов.
    const msg = (e.stdout || e.message || "").toString().replace(/\s+/g, " ").slice(0, 200);
    return { name: p.name, error: msg };
  }
  const proj = data?.data?.repositoryOwner?.projectV2;
  if (!proj) return { name: p.name, error: "project not found" };

  const c = { Todo: 0, "In Progress": 0, Review: 0, Done: 0, other: 0 };
  let needsBO = 0, blocked = 0;

  for (const it of proj.items.nodes) {
    const fv = Object.fromEntries(
      it.fieldValues.nodes.filter(n => n.field).map(n => [n.field.name, n.name])
    );
    const st = fv.Status;
    if (st && st in c) c[st]++; else if (st) c.other++;
    if (fv.Approval === "Needs review") needsBO++;
    if (fv.Approval === "Blocked") blocked++;
  }
  return { name: p.name, kind: p.kind, title: proj.title, c, needsBO, blocked };
}

const rows = cfg.projects.map(snapshot);

// ─── Markdown (рабочая лошадь) ──────────────────────────────────────────────
function renderMd() {
  let o = `# ⚡ ADT-PULSE — срез по всем проектам\n\n`;
  o += `> Обновлено: ${now}. Источник: GitHub Projects. Генератор: AAPL \`pulse.mjs\`.\n\n`;
  o += `| Проект | Todo | In Progress | Review | Ждёт BO | Blocked |\n`;
  o += `|---|---|---|---|---|---|\n`;
  for (const r of rows) {
    if (r.error) { o += `| ${r.name} | — | — | — | — | ⚠ ${r.error} |\n`; continue; }
    o += `| ${r.name} | ${r.c.Todo} | ${r.c["In Progress"]} | ${r.c.Review} | ${r.needsBO || "·"} | ${r.blocked || "·"} |\n`;
  }
  const totBO = rows.reduce((s, r) => s + (r.needsBO || 0), 0);
  const totBlk = rows.reduce((s, r) => s + (r.blocked || 0), 0);
  o += `\n**Требует тебя:** ${totBO} на ревью · ${totBlk} заблокировано.\n`;
  o += `\nЗелёное едет само · янтарное (Ждёт BO) всплывает к тебе · красное (Blocked) — разбор.\n`;
  return o;
}

// ─── HTML (витрина) ─────────────────────────────────────────────────────────
function renderHtml() {
  const card = (r) => {
    if (r.error) return `<div class="prow"><div class="pname">${r.name}</div>
      <div class="chips"><span class="chip blk">⚠ ${r.error}</span></div><div class="need"></div></div>`;
    const need = r.needsBO ? `<span class="need you">→ ${r.needsBO} ждёт тебя</span>`
      : r.blocked ? `<span class="need" style="color:var(--red)">${r.blocked} блок</span>`
      : `<span class="need ok">✓ идёт само</span>`;
    return `<div class="prow">
      <div class="pname">${r.name}<small>${r.kind || ""}</small></div>
      <div class="chips">
        <span class="chip todo">Todo ${r.c.Todo}</span>
        <span class="chip">In Progress ${r.c["In Progress"]}</span>
        <span class="chip rev">Review ${r.c.Review}</span>
        ${r.needsBO ? `<span class="chip gate">ждёт BO ${r.needsBO}</span>` : ""}
        ${r.blocked ? `<span class="chip blk">Blocked ${r.blocked}</span>` : ""}
      </div>${need}</div>`;
  };
  return `<!DOCTYPE html><html lang="ru"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ADT-PULSE</title><style>
:root{--bg:#0d1117;--panel2:#1c2230;--line:#30363d;--ink:#e6edf3;--dim:#8b949e;
--teal:#2dd4bf;--teal2:#0d9488;--amber:#f5a623;--red:#f85149;--green:#3fb950}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);
font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:32px 20px}
.wrap{max-width:760px;margin:0 auto}h1{font-size:22px;margin:0 0 4px}
.sub{color:var(--dim);font-size:13px;margin:0 0 20px;font-family:ui-monospace,monospace}
.pulse{background:#0a0e14;border:1px solid var(--line);border-radius:12px;overflow:hidden}
.prow{display:grid;grid-template-columns:160px 1fr 120px;gap:12px;padding:14px 16px;
border-bottom:1px solid var(--line);align-items:center}.prow:last-child{border-bottom:none}
.pname{font-weight:600}.pname small{display:block;color:var(--dim);font-weight:400;font-size:11px}
.chips{display:flex;gap:6px;flex-wrap:wrap}
.chip{font-size:11px;padding:3px 9px;border-radius:6px;background:var(--panel2);border:1px solid var(--line);color:var(--dim)}
.chip.rev{color:var(--teal);border-color:var(--teal2)}
.chip.blk{color:var(--red);border-color:var(--red)}
.chip.gate{color:var(--amber);border-color:var(--amber)}
.need{text-align:right;font-size:12px}.need.you{color:var(--amber);font-weight:600}.need.ok{color:var(--green)}
.foot{color:var(--dim);font-size:12px;margin-top:14px}
</style></head><body><div class="wrap">
<h1>⚡ ADT-PULSE</h1>
<p class="sub">● срез по всем проектам · обновлено ${now}</p>
<div class="pulse">${rows.map(card).join("")}</div>
<p class="foot">Зелёное едет само · <span style="color:var(--amber)">янтарное всплывает к тебе</span> · <span style="color:var(--red)">красное — блокер</span>.</p>
</div></body></html>`;
}

writeFileSync(`${ADT_ROOT}/ADT-PULSE.md`, renderMd(), "utf8");
console.log(`✔ ADT-PULSE.md (${rows.length} проектов)`);
if (!MD_ONLY) {
  writeFileSync(`${ADT_ROOT}/ADT-PULSE.html`, renderHtml(), "utf8");
  console.log("✔ ADT-PULSE.html");
}
