// seed-watch.mjs — следит за seed-tasks.json; при изменении прогоняет seed-board.mjs.
// Запуск (в сессии С ПРОКСИ): node seed-watch.mjs   →   Ctrl+C стоп.
// Триггер = правка seed-tasks.json (например, я добавил задачу). Идемпотентно: создаётся только новое.
// Caveat: нужен прокси-env в этой сессии; после ребута перезапусти. JSON битый → seed просто не тронет доску.
import { watch } from "node:fs";
import { execSync } from "node:child_process";

const FILE = "seed-tasks.json";
let timer = null;
console.log(`👀 слежу за ${FILE}. Ctrl+C — стоп.`);
watch(FILE, (event) => {
  if (event !== "change") return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    console.log(`\n[${new Date().toLocaleTimeString()}] ${FILE} изменён → seed-board.mjs`);
    try { execSync("node seed-board.mjs", { stdio: "inherit" }); }
    catch (e) { console.error("seed-board упал:", e.message); }
  }, 1500); // дебаунс: редакторы шлют несколько событий
});
