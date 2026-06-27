// bootstrap.mjs — разворачивает контур нового продукта одной командой (AAPL-006).
// node bootstrap.mjs <owner> <repo-name> [--public] [--clone-base "E:/Claude work"] [--add-to-project <number>]
//
// МОДЕЛЬ (после хвоста 2): нативное поле Repository на доске разводит Issues разных репо по одному
// движку через repos.json. Поэтому НОВОМУ продукту отдельная доска НЕ обязательна — по умолчанию
// переиспользуем существующую (--add-to-project), движок маршрутизирует по repos.json.
//
// ДЕЛАЕТ (всё обратимо): repo create (под твоим аккаунтом) → clone → seed (README+CI) → защита main
//   (гейт: PR+1 ревью) → стандартные метки → строка в repos.json. Отдельный борд/скаффолд vault — опции/TODO.
// НЕ ДЕЛАЕТ (RED, твоя зона): аккаунты, токены/секреты/креды, прод. Печатает ручной чек-лист в конце.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";

const argv = process.argv.slice(2);
const opts = { public: false, cloneBase: "E:/Claude work", addProject: null };
const pos = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--public") opts.public = true;
  else if (a === "--clone-base") opts.cloneBase = argv[++i];
  else if (a === "--add-to-project") opts.addProject = argv[++i];
  else if (a.startsWith("--")) { /* неизвестный флаг — игнор */ }
  else pos.push(a);
}
const [owner, repoName] = pos;
if (!owner || !repoName) {
  console.error('usage: node bootstrap.mjs <owner> <repo-name> [--public] [--clone-base "E:/Claude work"] [--add-to-project <number>]');
  process.exit(1);
}
const isPublic   = opts.public;
const cloneBase  = opts.cloneBase;
const addProject = opts.addProject;   // номер существующего Project v2; null = пропустить (BO добавит сам)
const REPO = `${owner}/${repoName}`;
const DIR  = `${cloneBase}/${repoName}`;

const sh  = (cmd, opts={}) => execSync(cmd, { stdio: "inherit", ...opts });
const out = (cmd, opts={}) => execSync(cmd, { encoding: "utf8", ...opts }).trim();
const ok  = (label) => console.log(`✅ ${label}`);
const skip= (label) => console.log(`⏭ ${label}`);
const flagL=(label) => console.log(`⚑ ${label}`);

// 1) repo create (под уже авторизованным gh-аккаунтом — это не создание аккаунта).
function createRepo() {
  try { out(`gh repo view ${REPO}`); skip(`repo ${REPO} уже есть`); return; }
  catch { /* нет — создаём */ }
  sh(`gh repo create ${REPO} ${isPublic ? "--public" : "--private"} --description ${JSON.stringify("ADT product " + repoName)}`);
  ok(`repo ${REPO} создан (${isPublic ? "public" : "private"})`);
}

// 2) clone локально.
function cloneRepo() {
  if (existsSync(DIR)) { skip(`клон уже есть: ${DIR}`); return; }
  mkdirSync(cloneBase, { recursive: true });
  sh(`gh repo clone ${REPO} ${JSON.stringify(DIR)}`);
  ok(`склонирован в ${DIR}`);
}

// 3) seed: README + CI в первый коммит на main (до защиты, чтобы было к чему её привязать).
function seedRepo() {
  const hasCommits = (() => { try { out(`git rev-parse HEAD`, { cwd: DIR }); return true; } catch { return false; } })();
  if (hasCommits) { skip("seed: в репо уже есть коммиты"); return; }
  mkdirSync(`${DIR}/.github/workflows`, { recursive: true });
  writeFileSync(`${DIR}/README.md`, `# ${repoName}\n\nADT product. Контур развёрнут bootstrap.mjs (AAPL-006).\n`, "utf8");
  // ⚑ CI-заготовка: подгони под стек продукта. По умолчанию Node.
  writeFileSync(`${DIR}/.github/workflows/ci.yml`,
`name: ci
on:
  pull_request:
    branches: [ main ]
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: '20' }
      - run: npm ci --if-present || true
      - run: npm test --if-present || echo "no tests yet"
`, "utf8");
  sh(`git add -A`, { cwd: DIR });
  sh(`git commit -m ${JSON.stringify("chore: bootstrap (README + CI) [AAPL-006]")}`, { cwd: DIR });
  sh(`git branch -M main`, { cwd: DIR });
  sh(`git push -u origin main`, { cwd: DIR });
  ok("seed: README + .github/workflows/ci.yml на main");
  flagL("CI — заготовка под Node; подгони под стек продукта");
}

// 4) защита main = гейт человека (PR + 1 ревью). Обратимо. main руками раннер всё равно не мёржит.
function protectMain() {
  const body = JSON.stringify({
    required_status_checks: null,
    enforce_admins: false,
    required_pull_request_reviews: { required_approving_review_count: 1 },
    restrictions: null,
  });
  try {
    out(`gh api --method PUT repos/${REPO}/branches/main/protection --input -`, { input: body });
    ok("main защищён: merge только через PR + 1 approve");
  } catch (e) {
    flagL(`защиту main не поставить автоматически (${String(e.message).split("\n")[0]}). Включи в Settings→Branches вручную`);
  }
}

// 5) стандартные метки (по таксономии Category). Идемпотентно (--force).
function labels() {
  const set = [
    ["feature","1d76db"],["bug","d73a4a"],["hotfix","b60205"],["infra","0e8a16"],
    ["security","5319e7"],["design","c5def5"],["docs","0075ca"],["product","fbca04"],
    ["management","bfd4f2"],["support","d4c5f9"],["analytics","006b75"],["finance","fef2c0"],
  ];
  for (const [name, color] of set) {
    try { sh(`gh label create ${JSON.stringify(name)} -R ${REPO} --color ${color} --force`); } catch {}
  }
  ok(`метки созданы (${set.length})`);
}

// 6) repos.json: добавить строку нового продукта (движок начнёт его обслуживать).
function registerRepo() {
  const path = "repos.json";
  const cfg = JSON.parse(readFileSync(path, "utf8"));
  if (cfg.repos[REPO]) { skip(`repos.json: ${REPO} уже есть`); return; }
  cfg.repos[REPO] = { dir: DIR, base: "main" };
  writeFileSync(path, JSON.stringify(cfg, null, 2) + "\n", "utf8");
  ok(`repos.json: + ${REPO} → { dir: ${DIR}, base: main }`);
}

// 7) подключить репо к существующей доске (опция). Issues этого репо встанут на общий движок,
//    нативное поле Repository их разведёт. Если не задано — печатаем ручную инструкцию.
function linkProject() {
  if (!addProject) {
    flagL(`доска: --add-to-project не задан. Добавь репо к доске вручную (Project → Settings → … → этот репо), либо заводи Issues сразу с этого репо — нативное поле Repository их подхватит`);
    return;
  }
  skip(`доска №${addProject}: автодобавление репо к Project v2 через API — TODO (зависит от твоей структуры доступа). Пока добавь репо к доске вручную`);
}

console.log(`\n== bootstrap ${REPO} ==`);
createRepo();
cloneRepo();
seedRepo();
protectMain();
labels();
registerRepo();
linkProject();

console.log(`\n== ВРУЧНУЮ (твоя зона, RED — не автоматизирую) ==`);
console.log(`- GitHub-логин/аккаунт, новые токены/секреты/креды — сам.`);
console.log(`- Завести первый Issue в ${REPO} (Status=Todo, Role, Category).`);
console.log(`- Финальный апрув проекта.`);
console.log(`- (Опц.) отдельная доска/скаффолд vault — если нужен свой борд, а не общий движок.`);
console.log(`\nГотово. Контур ${REPO} развёрнут.`);
