// La lecture de gestion/depot.mjs (lire) : la tête de branche, le dossier config/, le blob des annonces.
const jeton = process.env.GH; const R = "https://api.github.com/repos/megga/fourseasonsproperties";
const h = { Authorization: `Bearer ${jeton}`, "User-Agent": "mesure", Accept: "application/vnd.github+json" };
const t = [];
for (let i = 0; i < 12; i++) {
  const d = performance.now();
  const ref = await (await fetch(`${R}/git/ref/heads/main`, { headers: h })).json(); const a = performance.now();
  const dossier = await (await fetch(`${R}/contents/config?ref=${ref.object.sha}`, { headers: h })).json(); const b = performance.now();
  const sha = dossier.find((f) => f.path === "config/myproperties-objets.json").sha;
  const blob = await (await fetch(`${R}/git/blobs/${sha}`, { headers: h })).json(); const c = performance.now();
  const texte = Buffer.from(blob.content, "base64").toString("utf8"); JSON.parse(texte); const e = performance.now();
  t.push([a - d, b - a, c - b, e - c, e - d, texte.length]);
}
const med = (i) => { const v = t.slice(2).map((x) => x[i]).sort((x, y) => x - y); return Math.round(v[v.length >> 1]); };
const max = (i) => Math.round(Math.max(...t.slice(2).map((x) => x[i])));
console.log(JSON.stringify({ essais: t.length - 2, mediane_ms: { ref: med(0), dossier: med(1), blob: med(2), decodage: med(3), total: med(4) }, max_total_ms: max(4), octets: t[0][5] }));
