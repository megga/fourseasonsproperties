// Le carnet du marché, phases 2 et 3 : les annonces lues sur les portails, la comparaison d'un bien, le suivi d'une zone.
import assert from "node:assert/strict";
import { test } from "node:test";

import { Marche, comparer } from "../src/carnet.js";
import { carnetDe } from "../src/carnet-greg.js";
import { lireFiches, phraseReleves, releverPages } from "../src/releves-portails.js";
import { executerZone, medianeZone, variation } from "../src/zones.js";
import { espace } from "./bouchons/espaces.js";

const ENV = { ANTHROPIC_API_KEY: "k", MODELE_CONVERSATION: "claude-sonnet-5-5" };
const claude = (reponse, vu = []) => async (url, o) => (vu.push(JSON.parse(o.body)), Response.json({ content: [{ type: "text", text: JSON.stringify(reponse) }] }));
const PAGES = [
  { url: "https://homegate.ch/1", texte: "Villa à Cologny, CHF 12’000’000, surface habitable 450 m², terrain 2’100 m²" },
  { url: "https://homegate.ch/2", texte: "Villa, Cologny, 9’500’000 CHF, 3’000 m² de parcelle" },
  { url: "https://homegate.ch/3", texte: "Nos villas à Cologny : 24 résultats" },
];
const FICHES = [
  { annonce: true, transaction: "vente", type: "villa", lieu: "Cologny", prix: 12000000, devise: "CHF", surface_habitable: 450, surface_terrain: 2100 },
  { annonce: true, transaction: "vente", type: "villa", lieu: "Cologny", prix: 9500000, devise: "CHF", surface_habitable: null, surface_terrain: 3000 },
  { annonce: false },
];

test("les pages se lisent ensemble ; sans modèle, aucune", async () => {
  const vu = [];
  const f = await lireFiches(ENV, PAGES, claude(FICHES, vu));
  assert.equal(vu.length, 1);
  assert.match(vu[0].system, /Jamais le terrain/);
  assert.match(vu[0].messages[0].content, /## Page 2 \(https:\/\/homegate\.ch\/2\)/);
  assert.deepEqual(f.map((x) => [x.url, x.annonce]), [["https://homegate.ch/1", true], ["https://homegate.ch/2", true], ["https://homegate.ch/3", false]]);
  assert.deepEqual(await lireFiches({}, PAGES), []);
});

test("seule l'annonce avec prix et surface habitable entre au carnet, avec son lien", async () => {
  const env = { ...ENV };
  env.MARCHE = espace(Marche, env);
  const b = await releverPages(env, "gl", "+41791252627", PAGES, claude(FICHES));
  assert.deepEqual([b.notees, b.ecartees], [1, 2]);
  const [r] = await (await carnetDe(env, "gl")).releves();
  assert.deepEqual([r.nature, r.lieu, r.prix_m2, r.surface, r.lien, r.texte], ["annonce", "Cologny", 26667, 450, "https://homegate.ch/1", "terrain 2100 m²"]);
  assert.match(phraseReleves(b), /^\n\(1 annonce notée dans le carnet du marché, prix et surface habitable lus sur la page ; 2 écartées/);
  assert.equal(phraseReleves({ notees: 0, ecartees: 3 }), "");
});

const rel = (m2, x = {}) => ({ nature: "annonce", lieu: "Cologny", famille: "maison", devise: "CHF", prix_m2: m2, date: Date.now(), ...x });
const OLIE = { titre: "Villa du lac", localite: "Cologny", categorie: "Villa", montant: 10_000_000, surface: 400, devise: "CHF", reference: "AAAA-1111" };

test("comparer un de nos biens : sa place parmi les prix demandés, sans se compter lui-même", () => {
  const releves = [20000, 22000, 24000, 28000, 30000].map((m) => rel(m)).concat([rel(21000, { nature: "vente" })]);
  const t = comparer(OLIE, releves, [{ ...OLIE, enLigne: true, transaction: "vente" }]);
  assert.match(t, /^Villa du lac \(Cologny\) : CHF 25’000\/m² demandés \(CHF 10’000’000 pour 400 m² habitables\)/);
  assert.match(t, /Prix demandés .* : 5 relevés, médiane CHF 24’000\/m² ; ce bien est 4 % au-dessus, 3 relevés sur 5 moins chers au m²\./);
  assert.match(t, /Ventes réalisées notées par Greg : 1 relevé, trop peu pour le situer \(CHF 21’000\/m²\)\./);
  assert.match(comparer({ ...OLIE, montant: null }, [], []), /prix sur demande/);
});

test("la variation d'une zone : rien sous 5 %, la phrase au-delà", () => {
  const z = { lieu: "Cologny", type: "villa" };
  assert.equal(variation({ mediane: 24000 }, { mediane: 24800, n: 6 }, z), null);
  assert.equal(variation({ mediane: 24000 }, { mediane: 26000, n: 6 }, z), "Suivi Cologny, villa : la médiane des prix demandés est passée de CHF 24’000 à CHF 26’000 le m² (+8 %), sur 6 annonces relevées. Ce sont des prix demandés, pas des ventes.");
  assert.equal(variation(null, { mediane: 26000 }, z), null);
  assert.deepEqual(medianeZone(z, [rel(1), rel(2)]), { n: 2, mediane: null });
});

test("une semaine de suivi : la recherche, les relevés, la référence posée, la suivante planifiée", async () => {
  const m = new Map([["numero", "+41791252627"], ["zones", { z1: { lieu: "Cologny", type: "villa", region: "suisse", fin: Date.now() + 30 * 86_400_000 } }]]);
  const taches = [];
  const env = { ...ENV, ANNONCES_COMPTES: JSON.stringify({ "+41791252627": "gl" }), GESTION_ALIX_CLE: "k".repeat(40), GESTION_URL: "https://x" };
  env.MARCHE = espace(Marche, env);
  const carnet = await carnetDe(env, "gl");
  for (const [i, m2] of [20000, 22000, 24000, 26000].entries()) await carnet.noter({ ...rel(m2), lien: `https://x/${i}`, quartier: null, prix: null, surface: null, bas: null, haut: null, texte: null, note: Date.now() });
  const agent = { env, ctx: { storage: { get: async (k) => m.get(k), put: async (k, v) => void m.set(k, v) } }, schedule: async (s, cb, p) => taches.push([s, cb, p]) };
  const vraiFetch = globalThis.fetch;
  globalThis.fetch = claude([FICHES[0]]);
  try {
    let cherche = null;
    await executerZone(agent, { id: "z1" }, { chercher: async (e, q) => ((cherche = q), { trouves: [{ url: "https://homegate.ch/9", lu: "Villa…" }] }) });
    assert.deepEqual([cherche.recherche, cherche.mode, cherche.region], ["villa à vendre Cologny", "avancee", "suisse"]);
    assert.equal((await carnet.releves()).length, 5);
    assert.deepEqual(m.get("zones").z1.derniere, { n: 5, mediane: 24000 });
    assert.deepEqual(taches, [[604800, "zone", { id: "z1" }]]);
    assert.equal(m.get("envoisDus"), undefined, "la première semaine ne dit rien");
  } finally {
    globalThis.fetch = vraiFetch;
  }
});

test("comparer : une valeur hors norme reste comptée, et le dit", () => {
  const t = comparer(OLIE, [20000, 22000, 24000, 28000, 30000, 95000].map((m) => rel(m)), []);
  assert.match(t, /: 6 relevés \(1 hors norme laissé hors de la médiane\), médiane CHF 24’000\/m² ; ce bien est 4 % au-dessus, 3 relevés sur 6 moins chers au m²\./);
});

test("un suivi d'une semaine : la référence, puis une comparaison, puis la fin annoncée", async () => {
  const m = new Map([["numero", "+41791252627"], ["entrant", Date.now()], ["zones", { z1: { lieu: "Cologny", type: "villa", region: "suisse", restantes: 1 } }]]);
  const taches = [];
  const env = { ...ENV, ANNONCES_COMPTES: JSON.stringify({ "+41791252627": "gl" }), GESTION_ALIX_CLE: "k".repeat(40), GESTION_URL: "https://x" };
  env.MARCHE = espace(Marche, env);
  const agent = { env, ctx: { storage: { get: async (k) => m.get(k), put: async (k, v) => void m.set(k, v) } }, schedule: async (s, cb, p) => taches.push([s, cb, p]) };
  const envoyes = [];
  const vraiFetch = globalThis.fetch;
  globalThis.fetch = async (url, o) => (String(url).includes("graph.facebook") ? (envoyes.push(JSON.parse(o.body)), Response.json({ messages: [{ id: "w" }] })) : Response.json({ content: [{ type: "text", text: "[]" }] }));
  try {
    const chercher = async () => ({ trouves: [] });
    await executerZone(agent, { id: "z1" }, { chercher });
    assert.equal(taches.length, 1, "la référence posée, une semaine planifiée");
    assert.ok(m.get("zones").z1);
    await executerZone(agent, { id: "z1" }, { chercher });
    assert.equal(taches.length, 1, "rien de plus à planifier");
    assert.equal(m.get("zones").z1, undefined);
    assert.equal(envoyes.length, 1);
    assert.match(envoyes[0].text.body, /Le suivi Cologny, villa s'arrête aujourd'hui/);
  } finally {
    globalThis.fetch = vraiFetch;
  }
});
