// Один проход автопилота поверх GitHub Projects v2.
// node autopilot.mjs   (после init.mjs). ENV: AUTO_APPROVE=1 чтобы доводить не-gate задачи до Done.
//
// МОДЕЛЬ: поток (Status) раннер двигает сам. Необратимое (policy.yaml) он НЕ выполняет —
// метит Approval=Needs review и ждёт, пока ТЫ поставишь Approved. Агент Approval не понижает.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";

const cfg    = JSON.parse(readFileSync("gh-project.json","utf8"));
const roles  = JSON.parse(readFileSync("roles.json","utf8")).roles;
const policy = JSON.parse(readFileSync("policy.json","utf8")).irreversible;
const AUTO_APPROVE = process.env.AUTO_APPROVE === "1";
const reposCfg = JSON.parse(readFileSync("repos.json","utf8"));
const REPOS = reposCfg.repos;
const REPO_DEFAULT = reposCfg.default;
// AAPL-013: куда зеркалить doc-результаты (отдельно от sync.mjs-зеркала задач, не авторская 06. Tasks).
const DOC_MIRROR_DIR = process.env.AAPL_DOC_DIR
  || "F:/Install/Obsidian/storage/Olegzam/Claude Work/3. Projects/1. AI Dev Team/01. Projects/01. Internal Projects/03. AAPL Autopilot/07. Archive/_doc-results";
// AAPL-014: ключ дефолт-исполнителя (роль с default:true). Берётся, когда Role на карточке пуст/неизвестен.
const DEFAULT_ROLE_KEY = Object.keys(roles).find(k => roles[k].default === true) || null;

// стадии конвейера -> фактические опции твоего поля Status (адаптация под доску)
const S = {
  doing:  cfg.fields.Status.options["Doing"]  ? "Doing"  : "In Progress",
  review: cfg.fields.Status.options["Review"] ? "Review" : "Done",
  done:   "Done",
};

// AAPL «хвост 2»: REPO/REPO_DIR/BASE — из карточки (поле Repository) через repos.json, не хардкод.
// Один движок обслуживает любой подключённый с доски репо. Issue-репо == work-репо (⚑ упрощение).
function resolveRepo(fv) {
  const raw = (fv.Repository || "").trim();
  const key = raw || REPO_DEFAULT;
  const r = REPOS[key];
  if (!r) return { ok: false, key };
  return { ok: true, key, repo: key, dir: r.dir, base: r.base || "main", assumed: !raw };
}
const AGENT_CMD = (issueBody, agent) =>            // как звать Claude Code headless
  // ⚑ --agent вернён 2026-06-25: агенты были UTF-8 С BOM (Set-Content -Encoding UTF8, PS 5.1),
  //   BOM перед '---' ломал парсинг frontmatter -> Claude Code их не видел. fix-agents-encoding.ps1 снял BOM.
  `claude -p ${JSON.stringify(issueBody)} --permission-mode acceptEdits --agent ${agent}`;

function gh(query, vars={}) {
  const q = query.replace(/\s+/g, " ").trim();
  const a = Object.entries(vars).map(([k,v]) =>
    typeof v === "number" ? `-F ${k}=${v}` : `-f ${k}=${JSON.stringify(v)}`).join(" ");
  return JSON.parse(execSync(`gh api graphql -f query=${JSON.stringify(q)} ${a}`, {encoding:"utf8"}));
}
const opt = (field, name) => cfg.fields[field].options[name];

const Q_ITEMS = `query($id:ID!){ node(id:$id){ ... on ProjectV2 {
  items(first:100){ nodes{ id
    content{ ... on Issue { number title body url
      milestone{ title }
      parent{ number title }
      subIssues(first:50){ totalCount nodes{ number title state } } } }
    fieldValues(first:20){ nodes{
      ... on ProjectV2ItemFieldSingleSelectValue { name field{ ... on ProjectV2FieldCommon { name } } }
      ... on ProjectV2ItemFieldTextValue { text field{ ... on ProjectV2FieldCommon { name } } }
      ... on ProjectV2ItemFieldRepositoryValue { repository { nameWithOwner } field{ ... on ProjectV2FieldCommon { name } } }
    } } } } } } }`;

const M_SET = `mutation($p:ID!,$i:ID!,$f:ID!,$o:String!){
  updateProjectV2ItemFieldValue(input:{projectId:$p,itemId:$i,fieldId:$f,
    value:{singleSelectOptionId:$o}}){ projectV2Item{ id } } }`;

function setField(itemId, field, value) {
  gh(M_SET, { p: cfg.projectId, i: itemId, f: cfg.fields[field].id, o: opt(field, value) });
}
function comment(repo, issueNumber, body) {
  execSync(`gh issue comment ${issueNumber} -R ${repo} -b ${JSON.stringify(body)}`,{stdio:"ignore"});
}
const sh = (repoDir, cmd) => execSync(cmd, { cwd: repoDir, stdio: "inherit" });
// AAPL: сетевые git-операции (pull/push) — провал почти всегда remote/SSH-ключ, не код.
// Тогда НЕ метим Review: откатываем карточку в Todo и ОСТАНАВЛИВАЕМ раннер целиком,
// чтобы не молотить очередь вхолостую при оборванном ключе.
function shRemoteOrHalt(repoDir, cmd, it) {
  try { execSync(cmd, { cwd: repoDir, stdio: "inherit" }); }
  catch (e) {
    try { setField(it.id, "Status", "Todo"); } catch {}
    console.error(`\n⛔ Сетевая git-операция провалилась на #${it.content.number}: ${cmd}`);
    console.error(`   Причина почти наверняка SSH-ключ/remote, НЕ код задачи. Карточка возвращена в Todo.`);
    console.error(`   РАННЕР ОСТАНОВЛЕН (не молотим Todo вхолостую).`);
    console.error(`   Почини ключ:  ssh-add "$env:USERPROFILE\\.ssh\\id_ed25519"  →  ssh -T git@github.com (= Hi <user>!)  →  перезапусти раннер.`);
    process.exit(1);
  }
}
// Имя ветки из номера задачи (обсидиан EZL-NNN из заголовка; иначе — номер Issue).
// AAPL-013: префикс ветки по подтипу code (feature/fix/hotfix).
function branchPrefix(category) {
  if (category === "code:bug")    return "fix";
  if (category === "code:hotfix") return "hotfix";
  return "feature";                                  // code:fr и дефолт
}
function branchName(content, category) {
  const code = (content.title.match(/EZL-\d+/i) || [])[0] || ("issue-" + content.number);
  const slug = content.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 40).replace(/-+$/, "");
  return `${branchPrefix(category)}/${code}-${slug}`;
}

// AAPL-013: какой флоу у категории. PR-флоу (ветка+PR) или Doc-флоу (коммент+зеркало).
// code:* и infra → PR. security → PR (фикс по умолчанию). Остальное → Doc.
function flowOf(category) {
  if (!category) return "pr";                         // нет категории — старое поведение (PR)
  if (category.startsWith("code:")) return "pr";
  if (category === "infra" || category === "security") return "pr";
  return "doc";
}

// AAPL-013: приоритет в очереди Todo. hotfix → bug → fr → прочее.
function priorityOf(category) {
  if (category === "code:hotfix") return 0;
  if (category === "code:bug")    return 1;
  if (category === "code:fr")     return 2;
  return 3;
}

// AAPL-008: версионность. Milestone = версия (SemVer). Родитель = эпик.
function versionInfo(content) {
  const ms = content.milestone?.title || "";
  const parent = content.parent ? `#${content.parent.number} ${content.parent.title}` : "";
  const subs = content.subIssues?.totalCount || 0;
  return { ms, parent, subs };
}
function commitTrailer(role, content) {
  const { ms, parent } = versionInfo(content);
  const lines = [`[${role}]`];
  if (ms) lines.push(`Milestone: ${ms}`);
  if (parent) lines.push(`Epic: ${parent}`);
  return lines.join(" ");
}

// AAPL-002: парсер тест-блока из тела Issue. Конвенция (подтв. BO):
//   ## Smoke\n auto: <cmd>   |   manual: <шаги>
//   ## Load\n  auto: <cmd>   |   manual: <шаги>
// Возвращает { mode:'auto'|'manual'|'none', cmd|steps }.
function parseTestBlock(body, stage) {
  if (!body) return { mode: "none" };
  const re = new RegExp(`##\\s*${stage}\\s*\\n([\\s\\S]*?)(?=\\n##\\s|$)`, "i");
  const m = body.match(re);
  if (!m) return { mode: "none" };
  const seg = m[1];
  const auto = seg.match(/auto:\s*(.+)/i);
  if (auto) return { mode: "auto", cmd: auto[1].trim() };
  const manual = seg.match(/manual:\s*(.+)/i);
  if (manual) return { mode: "manual", steps: manual[1].trim() };
  return { mode: "none" };
}

// Решение по стадии теста. Выполнение auto-cmd дёлается в REPO_DIR.
// Возвращает: 'pass' (зелёно, дальше) | 'fail' (стоп) | 'to_oleg' (manual) | 'undescribed' (стоп).
function runTestStage(content, stage, repoDir) {
  const t = parseTestBlock(content.body, stage);
  if (t.mode === "none")   return { result: "undescribed" };
  if (t.mode === "manual") return { result: "to_oleg", steps: t.steps };
  try {
    execSync(t.cmd, { cwd: repoDir, stdio: "inherit" });
    return { result: "pass", cmd: t.cmd };
  } catch (e) {
    return { result: "fail", cmd: t.cmd, err: e.message };
  }
}

// Необратимо ли? Решает ПОЛИТИКА (твоя), не задача и не агент.
function isIrreversible(role, content) {
  if (policy.roles?.includes(role)) return true;
  const text = `${content.title} ${content.body || ""}`.toLowerCase();
  return (policy.keywords || []).some(k => text.includes(String(k).toLowerCase()));
}

// AAPL-013 Doc-флоу: не-кодовая задача. Claude Code (ролевой агент) готовит документ
// → коммент в Issue (источник правды) → зеркало .md в _doc-results (оффлайн-бэкап, как sync.mjs). Без ветки/PR.
function docCode(content) {
  const m = content.title.match(/\b([A-Z]{2,5}-\d+)\b/);
  return m ? m[1] : `issue-${content.number}`;
}
function runDocFlow(it, fv, role, category, repo, dir) {
  const code = docCode(it.content);
  console.log(`▶doc #${it.content.number} ${it.content.title} (${fv.Role}, ${category}) -> ${code}`);
  setField(it.id, "Status", S.doing);
  try {
    const prompt = `Подготовь результат по задаче как роль ${fv.Role}. Верни ТОЛЬКО итоговый документ (markdown), без преамбулы и комментариев о процессе.\n\n${it.content.body || it.content.title}`;
    const out = execSync(`claude -p ${JSON.stringify(prompt)} --agent ${role.agent}`, { cwd: dir, encoding: "utf8" }).trim();

    comment(repo, it.content.number, `🤖 ${fv.Role} (${role.agent}) · doc (${category}):\n\n${out}`);

    if (!existsSync(DOC_MIRROR_DIR)) mkdirSync(DOC_MIRROR_DIR, { recursive: true });
    const fm = ["---", `code: ${code}`, `issue: ${it.content.number}`, `repo: ${repo}`,
      `role: ${fv.Role}`, `category: ${category}`, `url: ${it.content.url}`,
      `synced: ${new Date().toISOString().slice(0,10)}`, "---"].join("\n");
    const md = `${fm}\n\n# ${code} — ${it.content.title}\n\n${out}\n\n> Зеркало doc-результата Issue #${it.content.number}. Источник правды — коммент в GitHub.\n`;
    writeFileSync(`${DOC_MIRROR_DIR}/${code}.md`, md, "utf8");

    setField(it.id, "Status", S.review);
    console.log(`✔doc #${it.content.number} -> Review (коммент + зеркало ${code}.md)`);
  } catch (e) {
    setField(it.id, "Status", S.review);
    comment(repo, it.content.number, `⚠️ Doc-флоу упал: ${e.message}. -> Review.`);
    console.error(`✖doc #${it.content.number}: ${e.message} -> Review`);
  }
}

// Собираем Todo-карточки, фильтруем, сортируем по приоритету (hotfix→bug→fr→прочее).
const rawItems = gh(Q_ITEMS, { id: cfg.projectId }).data.node.items.nodes;
const queue = [];
for (const it of rawItems) {
  if (!it.content) continue;
  const fv = Object.fromEntries(it.fieldValues.nodes.filter(n=>n.field).map(n=>[n.field.name, n.name ?? n.text ?? n.repository?.nameWithOwner]));
  if (fv.Status !== "Todo") continue;
  if (fv.Approval === "Blocked") continue;            // ты заблокировал — стоп
  if ((it.content.subIssues?.totalCount || 0) > 0) continue;  // эпик-контейнер — едут сабтаски

  // AAPL-014: Role пуст/не сопоставлен → дефолт-исполнитель (default:true), не пропуск.
  let role = roles[fv.Role];
  if (!role && DEFAULT_ROLE_KEY) {
    console.log(`⚑ASSUMPTION #${it.content.number}: Role "${fv.Role || ""}" пуст/неизвестен → дефолт ${DEFAULT_ROLE_KEY}`);
    fv.Role = DEFAULT_ROLE_KEY;
    role = roles[DEFAULT_ROLE_KEY];
  }
  if (!role || role.active !== true) continue;        // роль не в активной команде
  if (role.auto !== true || role.ghost) continue;     // совещательная/ghost — не исполняем

  queue.push({ it, fv, role, category: fv.Category || "" });
}
queue.sort((a, b) => priorityOf(a.category) - priorityOf(b.category));

for (const { it, fv, role, category } of queue) {
  const flow = flowOf(category);

  // «хвост 2»: куда работаем — из поля Repository карточки.
  const R = resolveRepo(fv);
  if (!R.ok) {
    console.error(`⛔ #${it.content.number}: Repository "${R.key}" не в repos.json (нет dir/base). Пропуск.`);
    try { comment(R.key, it.content.number, `⛔ Repository \`${R.key}\` не настроен в repos.json — добавь dir+base. Раннер пропустил.`); } catch {}
    continue;
  }
  const { repo, dir, base } = R;
  if (R.assumed) console.log(`⚑ASSUMPTION #${it.content.number}: поле Repository пусто → дефолт ${repo}`);

  // Гейт: необратимое не выполняем без явного Approved от тебя.
  if (isIrreversible(fv.Role, it.content) && fv.Approval !== "Approved") {
    if (fv.Approval !== "Needs review") {
      setField(it.id, "Approval", "Needs review");
      comment(repo, it.content.number, `🔒 Необратимый класс (${fv.Role}). Жду твоего Approval=Approved — раннер сам не выполняет.`);
      console.log(`⏸ #${it.content.number} -> Needs review (ждёт тебя)`);
    }
    continue;
  }

  // ─── Doc-флоу (AAPL-013): документ → коммент в Issue → зеркало в vault. Без ветки/PR.
  if (flow === "doc") {
    runDocFlow(it, fv, role, category, repo, dir);
    continue;
  }

  // ─── PR-флоу (code/infra/security-фикс): ветка → Claude Code → PR.
  const branch = branchName(it.content, category);
  console.log(`▶ #${it.content.number} ${it.content.title}  (${fv.Role}, ${category||"code?"}, ${repo}) -> ${branch}`);
  setField(it.id, "Status", S.doing);
  try {
    sh(dir, `git checkout ${base}`); shRemoteOrHalt(dir, `git pull --ff-only`, it);
    sh(dir, `git checkout -B ${branch}`);
    execSync(AGENT_CMD(it.content.body || it.content.title, role.agent), { cwd: dir, stdio:"inherit" });
    // Enterprise-гард: агент мог не написать кода (нет спеки → задаёт вопросы). Тогда commit упал бы
    // "nothing to commit" и карточка ушла бы в фиктивный Review. Ловим заранее: пусто → откат в Todo.
    const dirty = execSync(`git status --porcelain`, { cwd: dir, encoding: "utf8" }).trim();
    if (!dirty) {
      setField(it.id, "Status", "Todo");
      comment(repo, it.content.number, `⚠️ Агент не внёс изменений (нет кода). Вероятно, в теле задачи не хватает спеки — возвращено в Todo. Допиши спецификацию и перезапусти.`);
      console.error(`✖ #${it.content.number}: агент ничего не написал (нет спеки?) -> Todo`);
      continue;
    }
    sh(dir, `git add -A`);
    sh(dir, `git commit -m ${JSON.stringify(it.content.title)} -m ${JSON.stringify(commitTrailer(fv.Role, it.content))}`);
    shRemoteOrHalt(dir, `git push -u origin ${branch}`, it);
    const vi = versionInfo(it.content);
    const prBody = [
      "Closes #" + it.content.number,
      vi.ms ? `\nVersion (milestone): **${vi.ms}**` : "",
      vi.parent ? `Epic: ${vi.parent}` : "",
      vi.subs ? `Sub-tasks: ${vi.subs}` : "",
    ].filter(Boolean).join("\n");
    execSync(`gh pr create -R ${repo} -H ${branch} -B ${base} --title ${JSON.stringify(it.content.title)} --body ${JSON.stringify(prBody)}${vi.ms ? ` --milestone ${JSON.stringify(vi.ms)}` : ""}`, {stdio:"inherit"});
    setField(it.id, "Status", S.review);
    comment(repo, it.content.number, `🤖 ${fv.Role} (${role.agent}): репо \`${repo}\`, ветка \`${branch}\`, PR открыт -> Review. main не тронут.`);
    console.log(`✔ #${it.content.number} -> Review (${repo}: ${branch})`);
  } catch (e) {
    setField(it.id, "Status", S.review);
    comment(repo, it.content.number, `⚠️ Автопрогон упал: ${e.message}. -> Review.`);
    console.error(`✖ #${it.content.number}: ${e.message} -> Review`);
  }
}
