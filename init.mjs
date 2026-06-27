// Узнаёт ID проекта, полей и опций single-select -> gh-project.json
// Запуск: node init.mjs <owner> <project_number>   (owner = твой github-логин)
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const [owner, number] = process.argv.slice(2);
if (!owner || !number) { console.error("usage: node init.mjs <owner> <project_number>"); process.exit(1); }

const q = `query($login:String!,$number:Int!){
  user(login:$login){ projectV2(number:$number){ id title
    fields(first:50){ nodes{
      ... on ProjectV2FieldCommon { id name }
      ... on ProjectV2SingleSelectField { id name options { id name } }
    } } } } }`;

function gh(query, args=[]) {
  const q = query.replace(/\s+/g, " ").trim();
  const a = args.map(([k,v]) => `-F ${k}=${JSON.stringify(v)}`).join(" ");
  return JSON.parse(execSync(`gh api graphql -f query=${JSON.stringify(q)} ${a}`, {encoding:"utf8"}));
}

const r = gh(q, [["login",owner],["number",Number(number)]]);
const p = r.data.user.projectV2;
const fields = {};
for (const f of p.fields.nodes) {
  if (!f || !f.name) continue;
  fields[f.name] = { id: f.id };
  if (f.options) fields[f.name].options = Object.fromEntries(f.options.map(o => [o.name, o.id]));
}
const cfg = { owner, number: Number(number), projectId: p.id, title: p.title, fields };
writeFileSync("gh-project.json", JSON.stringify(cfg, null, 2));
console.log("OK -> gh-project.json");
console.log("Поля:", Object.keys(fields).join(", "));
