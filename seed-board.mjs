// seed-board.mjs — формирует доску #2 из seed-tasks.json (AAPL+EZL).
// node seed-board.mjs [--dry]
// Идемпотентно: карточка с таким title уже есть → пропуск. done/skip → Status=Done + Issue закрыт.
// back → бэклог без Status (раннер его не берёт; для боевого прогона переставишь 3–5 в Todo вручную).
// Поля/опции резолвятся ПО ИМЕНИ из gh-project.json (перегони init.mjs, если менял доску).
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const DRY = process.argv.includes("--dry");
const cfg  = JSON.parse(readFileSync("gh-project.json", "utf8"));
const data = JSON.parse(readFileSync("seed-tasks.json", "utf8"));
const { owner: OWNER, number: NUM, projectId: PROJ } = cfg;

const sh = (cmd) => execSync(cmd, { encoding: "utf8" }).trim();
const fieldId = (name) => cfg.fields[name]?.id;
const optId   = (name, opt) => cfg.fields[name]?.options?.[opt];
const STATUS_F = fieldId("Status"), ROLE_F = fieldId("Role"), CAT_F = fieldId("Category");

function exists(repo, title) {
  try {
    const r = JSON.parse(sh(`gh issue list -R ${repo} --state all --search ${JSON.stringify('"' + title + '"')} --json title`));
    return r.some(i => i.title === title);
  } catch { return false; }
}
function setField(itemId, fId, oId) {
  if (!fId || !oId) return;
  sh(`gh project item-edit --id ${itemId} --project-id ${PROJ} --field-id ${fId} --single-select-option-id ${oId}`);
}

// Нативный milestone: живёт В РЕПО. Создаём один раз на (repo, title), кэшируем. Имя содержит код проекта.
const msCache = new Map();
function ensureMilestone(repo, title) {
  if (!title) return null;
  const key = `${repo}|${title}`;
  if (msCache.has(key)) return msCache.get(key);
  let number = null;
  try {
    const list = JSON.parse(sh(`gh api ${JSON.stringify(`repos/${repo}/milestones?state=all&per_page=100`)}`));
    const found = list.find(m => m.title === title);
    if (found) number = found.number;
  } catch {}
  if (number === null) {
    try {
      const m = JSON.parse(sh(`gh api repos/${repo}/milestones -f title=${JSON.stringify(title)}`));
      number = m.number;
      console.log(`🏁 milestone: ${repo} «${title}» (#${number})`);
    } catch (e) {
      console.log(`⚑ milestone «${title}» в ${repo} не создать: ${String(e.message).split("\n")[0]}`);
    }
  }
  msCache.set(key, number);
  return number;
}

let created = 0, skipped = 0, warned = 0;
for (const t of data.tasks) {
  const repo = data.repos[t.r];
  const prefix = t.s === "done" ? "[done] " : t.s === "skip" ? "[skip] " : "";
  const title = `${prefix}${t.c} — ${t.t}`;

  if (exists(repo, title)) { console.log(`⏭ есть: ${title}`); skipped++; continue; }
  if (DRY) { console.log(`(dry) + ${title}  [${repo}, role:${t.role||"-"}, cat:${t.cat||"-"}, ms:${t.ms||"-"}, ${t.s}]`); continue; }

  // предупредим, если роль/категория не нашлись в gh-project.json (но карточку всё равно создадим)
  if (t.role && !optId("Role", t.role)) { console.log(`⚑ роль "${t.role}" нет на доске — Role не проставлю (${t.c})`); warned++; }
  if (t.cat && !optId("Category", t.cat)) { console.log(`⚑ категория "${t.cat}" нет на доске — Category не проставлю (${t.c})`); warned++; }

  const msNum = ensureMilestone(repo, t.ms);
  const msArg = (t.ms && msNum !== null) ? ` --milestone ${JSON.stringify(t.ms)}` : "";
  const body = `Источник: ${t.c} (${repo}). Сформировано seed-board.mjs.`;
  const url = sh(`gh issue create -R ${repo} --title ${JSON.stringify(title)} --body ${JSON.stringify(body)}${msArg}`).split("\n").pop().trim();
  const itemId = JSON.parse(sh(`gh project item-add ${NUM} --owner ${OWNER} --url ${url} --format json`)).id;

  if (t.role) setField(itemId, ROLE_F, optId("Role", t.role));
  if (t.cat)  setField(itemId, CAT_F, optId("Category", t.cat));
  if (t.s === "done" || t.s === "skip") {
    setField(itemId, STATUS_F, optId("Status", "Done"));
    const reason = t.s === "skip" ? '"not planned"' : "completed";
    try { sh(`gh issue close ${url} --reason ${reason}`); } catch {}
  }
  console.log(`✅ ${title}`);
  created++;
}

console.log(`\nИтого: создано ${created}, пропущено ${skipped}${warned ? `, предупреждений ${warned}` : ""}.`);
if (!DRY) {
  console.log(`Бэклог-карточки без Status. Для боевого прогона переставь 3–5 в Todo и: node autopilot.mjs`);
}
