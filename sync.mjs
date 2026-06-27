// sync.mjs — зеркалирование GitHub Issues -> Obsidian .md (AAPL-005)
// Одностороннее: GitHub -> vault. Источник правды задач = GitHub; .md = оффлайн-бэкап.
// node sync.mjs            (dry-run: только показывает, что записал бы)
// node sync.mjs --write    (реально пишет файлы в MIRROR_DIR)
//
// БЕЗОПАСНОСТЬ: пишет ТОЛЬКО в MIRROR_DIR (отдельная папка-зеркало).
// НИКОГДА не трогает авторскую `06. Tasks` — там задачи, написанные человеком.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";

const cfg  = JSON.parse(readFileSync("gh-project.json", "utf8"));
const REPO = cfg.repo || "regiweb/ezl-sandbox";   // куда смотрит проект
const WRITE = process.argv.includes("--write");

// ⚙️ ПОДГОНИ: куда класть зеркало. Отдельная папка, НЕ авторская 06. Tasks.
const MIRROR_DIR = process.env.AAPL_MIRROR_DIR
  || "F:/Install/Obsidian/storage/Olegzam/Claude Work/3. Projects/1. AI Dev Team/01. Projects/01. Internal Projects/03. AAPL Autopilot/07. Archive/_sync-mirror";

function gh(args) {
  return execSync(`gh ${args}`, { encoding: "utf8" });
}

// Код задачи из заголовка (EZL-NNN / AAPL-NNN / SBX-NNN) или фоллбэк issue-N
function codeFrom(title, number) {
  const m = title.match(/\b([A-Z]{2,5}-\d+)\b/);
  return m ? m[1] : `issue-${number}`;
}

function frontmatter(issue, code) {
  const role = (issue.assignees?.[0]?.login) || "";
  const ms = issue.milestone?.title || "";
  const labels = (issue.labels || []).map(l => l.name).join(", ");
  return [
    "---",
    `repo: ${REPO}`,
    `code: ${code}`,
    `issue: ${issue.number}`,
    `title: ${JSON.stringify(issue.title)}`,
    `state: ${issue.state}`,
    ms ? `milestone: ${ms}` : null,
    labels ? `labels: ${labels}` : null,
    role ? `assignee: ${role}` : null,
    `url: ${issue.url}`,
    `synced: ${new Date().toISOString().slice(0, 10)}`,
    "---",
  ].filter(Boolean).join("\n");
}

function run() {
  const raw = gh(`issue list -R ${REPO} --state all --limit 200 --json number,title,body,labels,state,milestone,assignees,url`);
  const issues = JSON.parse(raw);
  console.log(`Issues: ${issues.length} · MIRROR_DIR: ${MIRROR_DIR} · mode: ${WRITE ? "WRITE" : "dry-run"}`);

  if (WRITE && !existsSync(MIRROR_DIR)) mkdirSync(MIRROR_DIR, { recursive: true });

  for (const issue of issues) {
    const code = codeFrom(issue.title, issue.number);
    const fileName = `${code}.md`;
    const heading = `# ${code} — ${issue.title}`;
    const body = (issue.body || "").trim();
    const content = `${frontmatter(issue, code)}\n\n${heading}\n\n${body}\n\n> Зеркало GitHub Issue #${issue.number}. Источник правды — GitHub. Правки задачи — там.\n`;

    if (WRITE) {
      writeFileSync(`${MIRROR_DIR}/${fileName}`, content, "utf8");
      console.log(`  ✔ ${fileName}`);
    } else {
      console.log(`  · ${fileName}  (${body.length} chars body)`);
    }
  }
  console.log(WRITE ? "Готово." : "Dry-run. Запусти с --write для записи.");
}

run();
