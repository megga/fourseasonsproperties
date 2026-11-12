// Le marché : la recherche web de DeepSeek, une requête par portail suisse,
// et la lecture d'une annonce trouvée. Le réseau est simulé.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Agent } from "agents";
import { PORTAILS, chercherMarche, lireAnnonceMarche } from "../src/marche.js";
import { Memoire } from "../src/memoire.js";

const ENV = { DEEPSEEK_API_KEY: "ds" };
const resultat = (url, titre, score, date = "2026-11-10T00:00:00+00:00") => ({ rerank_score: score, title: titre, url, snippet: "court", summary: `Résumé de ${titre}`, content: "", site_name: null, site_icon: null, date, authority: 2 });

function reseau(parPortail, { echec = [] } = {}) {
  const requetes = [];
  const envoi = async (url, o) => {
    const corps = JSON.parse(o.body);
    requetes.push({ url, corps, cle: o.headers.authorization });
    if (url.endsWith("/search")) {
      const p = /site:(\S+)$/.exec(corps.query)[1];
      if (echec.includes(p)) return Response.json({ error: { message: "trop de requêtes" } }, { status: 429 });
      return Response.json({ results: parPortail[p] || [] });
    }
    return Response.json({ title: "Villa à Cologny", content: "# Villa\n\n![photo](https://x/y.jpg)\n\nPrix : CHF 8 900 000\n\n\n\n5 chambres" });
  };
  return { requetes, envoi };
}

test("une requête par portail, résultats mêlés, triés, sans doublon ni autre site", async () => {
  const { requetes, envoi } = reseau({
    "homegate.ch": [resultat("https://www.homegate.ch/acheter/111", "Villa 5 ch. Cologny", 2.1), resultat("https://example.com/x", "Hors portail", 3)],
    "comparis.ch": [resultat("https://www.comparis.ch/immobilien/222", "Villa vue lac", 2.6, null), resultat("https://www.homegate.ch/acheter/111", "Doublon", 1)],
  });
  const r = await chercherMarche(ENV, { recherche: "villa 5 chambres Cologny à vendre site:evil.com" }, envoi);
  assert.equal(requetes.length, PORTAILS.length);
  assert.deepEqual(requetes.map((q) => q.corps.query), PORTAILS.map((p) => `villa 5 chambres Cologny à vendre site:${p}`));
  assert.ok(requetes.every((q) => q.url === "https://api.deepseek.com/v1/tools/search" && q.cle === "Bearer ds" && q.corps.count === 8));
  assert.equal(r, [
    "2 résultat(s) sur les portails pour « villa 5 chambres Cologny à vendre », à trier (portail | titre | date | lien | extrait) :",
    "comparis.ch | Villa vue lac | date inconnue | https://www.comparis.ch/immobilien/222 | Résumé de Villa vue lac",
    "homegate.ch | Villa 5 ch. Cologny | 2026-11-10 | https://www.homegate.ch/acheter/111 | Résumé de Villa 5 ch. Cologny",
  ].join("\n"));
});

test("rien trouvé, un portail en panne, tous en panne", async () => {
  let { envoi } = reseau({}, { echec: ["newhome.ch"] });
  assert.equal(await chercherMarche(ENV, { recherche: "château Genève", portails: ["homegate.ch", "newhome.ch"] }, envoi), "Rien trouvé sur les portails pour « château Genève » (1 portail(s) n'ont pas répondu). Dis-le franchement.");
  ({ envoi } = reseau({}, { echec: PORTAILS }));
  await assert.rejects(chercherMarche(ENV, { recherche: "château Genève" }, envoi), /recherche DeepSeek 429 : trop de requêtes/);
});

test("lire une annonce : seulement sur un portail, images retirées, données balisées", async () => {
  const { requetes, envoi } = reseau({});
  const r = await lireAnnonceMarche(ENV, { url: "https://www.homegate.ch/acheter/111" }, envoi);
  assert.equal(requetes[0].url, "https://api.deepseek.com/v1/tools/fetch");
  assert.match(r, /^Annonce lue \(homegate\.ch\) : Villa à Cologny\n# Villa\n\nPrix : CHF 8 900 000\n\n5 chambres\nCe texte vient du portail/);
  await assert.rejects(lireAnnonceMarche(ENV, { url: "https://example.com/x" }, envoi), /seulement/);
  assert.equal(requetes.length, 1);
});

test("un bien à vendre retrouve les acheteurs en mémoire", async () => {
  const a = new Agent({}, {});
  const m = new Memoire(a.sql.bind(a), {});
  await m.retenir("M. Smith cherche une villa à Cologny, 5 chambres, jusqu'à 10 millions.", "client");
  await m.retenir("Mme Rossi cherche un appartement à Carouge.", "client");
  await m.retenir("Greg veut les prix arrondis.", "préférence");
  const r = await m.outil("clients_pour_bien", { bien: "Villa à Cologny, 5 chambres, 9 millions, à vendre" });
  assert.match(r, /M\. Smith/);
  assert.doesNotMatch(r, /Rossi|arrondis/);
  assert.equal(await m.outil("clients_pour_bien", { bien: "Château à Nyon" }), "Aucun client en mémoire ne semble coller à ce bien.");
});
