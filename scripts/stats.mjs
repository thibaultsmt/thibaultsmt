// Génère assets/stats.svg (carte de stats du profil GitHub) dans la DA de thibosmt.fr.
// Usage local (jeton gh, voit les dépôts privés) : node scripts/stats.mjs --full
// Usage en CI (GITHUB_TOKEN) : node scripts/stats.mjs   (rafraîchit contributions et calendrier,
// relit PR, dépôts et langages dans data/static.json, que seul --full peut recalculer).
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";

const LOGIN = "thibaultsmt";
const root = new URL("..", import.meta.url);
const token = process.env.GITHUB_TOKEN || execSync("gh auth token").toString().trim();
const full = process.argv.includes("--full");

async function gql(query) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data;
}

const { user } = await gql(`{ user(login: "${LOGIN}") { createdAt
  contributionsCollection { contributionCalendar { totalContributions
    weeks { contributionDays { contributionCount date } } } } } }`);
const cal = user.contributionsCollection.contributionCalendar;

const staticPath = new URL("data/static.json", root);
let stat;
if (full) {
  const { viewer } = await gql(`{ viewer {
    pullRequests(states: MERGED) { totalCount }
    repositories(ownerAffiliations: OWNER, first: 100, isFork: false) { totalCount
      nodes { languages(first: 10, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name color } } } } } } }`);
  const bytes = {};
  for (const r of viewer.repositories.nodes)
    for (const { size, node } of r.languages.edges) {
      bytes[node.name] ??= { color: node.color, size: 0 };
      bytes[node.name].size += size;
    }
  const total = Object.values(bytes).reduce((a, b) => a + b.size, 0);
  const langs = Object.entries(bytes)
    .map(([name, v]) => ({ name, color: v.color, pct: (100 * v.size) / total }))
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 5);
  stat = { mergedPRs: viewer.pullRequests.totalCount, repos: viewer.repositories.totalCount, langs, at: new Date().toISOString().slice(0, 10) };
  writeFileSync(staticPath, JSON.stringify(stat, null, 2) + "\n");
} else {
  stat = JSON.parse(readFileSync(staticPath, "utf8"));
}

const fmt = (n) => n.toLocaleString("fr-FR").replace(/ | /g, " ");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const font = readFileSync(new URL("assets/geist.woff2", root)).toString("base64");
const since = user.createdAt.slice(0, 4);

// Calendrier : 53 semaines, couleur par quartile de l'activité.
const days = cal.weeks.flatMap((w) => w.contributionDays);
// Paliers par quartiles des jours actifs : quelques gros jours n'écrasent pas l'échelle.
const active = days.map((d) => d.contributionCount).filter((c) => c > 0).sort((a, b) => a - b);
const q = (p) => active[Math.floor(p * (active.length - 1))] ?? 1;
const [q1, q2, q3] = [q(0.25), q(0.5), q(0.75)];
const shade = (c) => (c === 0 ? "#ECECEF" : c <= q1 ? "#FDE0D6" : c <= q2 ? "#F9A98A" : c <= q3 ? "#F67241" : "#E8552A");
const cell = 15, gap = 3, gx = 48, gy = 318;
const grid = cal.weeks
  .map((w, i) =>
    w.contributionDays
      .map((d) => {
        const dow = new Date(d.date + "T00:00:00Z").getUTCDay();
        return `<rect x="${gx + i * (cell + gap)}" y="${gy + dow * (cell + gap)}" width="${cell}" height="${cell}" rx="3" fill="${shade(d.contributionCount)}"/>`;
      })
      .join(""),
  )
  .join("");

// Barre des langages.
let x = 0;
const barW = 470;
const bar = stat.langs
  .map((l) => {
    const w = (barW * l.pct) / 100;
    const r = `<rect x="${(530 + x).toFixed(1)}" y="200" width="${Math.max(w - 2, 2).toFixed(1)}" height="12" rx="4" fill="${l.color}"/>`;
    x += w;
    return r;
  })
  .join("");
const legend = stat.langs
  .slice(0, 3)
  .map((l, i) => `<circle cx="${536 + i * 128}" cy="238" r="5" fill="${l.color}"/><text x="${546 + i * 128}" y="243" class="s">${esc(l.name)} ${l.pct.toFixed(l.pct < 1 ? 1 : 0)} %</text>`)
  .join("");

const tile = (tx, ty, w, big, small, orange = false) =>
  `<rect x="${tx}" y="${ty}" width="${w}" height="88" rx="20" fill="${orange ? "url(#o)" : "#FFFFFF"}"${orange ? "" : ' stroke="#ECECEF"'}/>` +
  `<text x="${tx + 20}" y="${ty + 44}" class="big" fill="${orange ? "#FFFFFF" : "#0D0D0D"}">${big}</text>` +
  `<text x="${tx + 20}" y="${ty + 70}" class="s" fill="${orange ? "#FFE7DC" : "#55555D"}">${small}</text>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1048" height="476" viewBox="0 0 1048 476">
<defs>
<style>@font-face{font-family:G;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:100 900}
text{font-family:G,-apple-system,Segoe UI,Helvetica,Arial,sans-serif}
.s{font-size:14px;fill:#55555D}.big{font-size:32px;font-weight:600;letter-spacing:-0.5px}
.eb{font-size:12px;letter-spacing:2px;fill:#6B6B73}</style>
<linearGradient id="o" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F87D4F"/><stop offset="1" stop-color="#E8552A"/></linearGradient>
<pattern id="d" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="1.2" fill="#E4E4E8"/></pattern>
<radialGradient id="g" cx="0.85" cy="1.1" r="0.7"><stop offset="0" stop-color="#F67241" stop-opacity="0.16"/><stop offset="1" stop-color="#F67241" stop-opacity="0"/></radialGradient>
</defs>
<rect width="1048" height="476" rx="28" fill="#F6F6F7"/><rect width="1048" height="476" rx="28" fill="url(#d)"/><rect width="1048" height="476" rx="28" fill="url(#g)"/>
<rect x="48" y="40" width="216" height="30" rx="15" fill="#E8F9EE"/><circle cx="66" cy="55" r="4.5" fill="#15803D"/>
<text x="78" y="60" style="font-size:14px;font-weight:500;fill:#15803D">Disponible pour des missions</text>
<line x1="284" y1="55" x2="316" y2="55" stroke="#0D0D0D" stroke-width="1.5"/>
<text x="328" y="59" class="eb">GITHUB · 12 DERNIERS MOIS</text>
<text x="48" y="128" style="font-size:52px;font-weight:500;letter-spacing:-2px;fill:#0D0D0D">${fmt(cal.totalContributions)} contributions</text>
<text x="48" y="160" style="font-size:18px;fill:#6B6B73">Presque toutes dans des dépôts privés de clients. Le code reste chez eux.</text>
${tile(48, 186, 210, fmt(stat.mergedPRs), "pull requests fusionnées", true)}
${tile(270, 186, 120, String(stat.repos), "dépôts à moi")}
${tile(402, 186, 112, since, "sur GitHub")}
<text x="530" y="186" class="eb">LANGAGES DE MES DÉPÔTS</text>
${bar}${legend}
<text x="48" y="304" class="eb">UNE CASE PAR JOUR, PRIVÉ COMPRIS</text>
${grid}
</svg>
`;
writeFileSync(new URL("assets/stats.svg", root), svg);
console.log(`stats.svg : ${cal.totalContributions} contributions, ${stat.mergedPRs} PR, ${stat.repos} dépôts (statique du ${stat.at})`);
