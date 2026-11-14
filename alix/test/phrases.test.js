import { test } from "node:test";
import assert from "node:assert/strict";
import { FINIR, REPRENDRE, inacheve, repondre } from "../src/agent.js";

const outil = { name: "transmettre_contact", description: "x", parameters: { type: "object", properties: {} } };
// Un faux DeepSeek : rend les réponses prévues, dans l'ordre, et garde ce qu'on lui envoie.
function deepseek(reponses) {
  const corps = [];
  const envoi = async (_u, o) => {
    corps.push(JSON.parse(o.body));
    return Response.json({ choices: [{ message: reponses.shift(), finish_reason: "stop" }] });
  };
  return { corps, envoi };
}

test("une phrase coupée est repérée ; une phrase finie, un lien ou un émoji ne le sont pas", () => {
  assert.equal(inacheve("Oui, je transmets votre"), true);
  assert.equal(inacheve("Je transmets votre recherche à Greg,"), true);
  assert.equal(inacheve("C'est fait : Greg a votre recherche et revient vers vous."), false);
  assert.equal(inacheve("Voici la fiche : https://fspdubai.com/property/x"), false);
  assert.equal(inacheve("Avec plaisir 🙏"), false);
});

test("l'amorce qui accompagne un outil ne part pas : sans réponse après l'outil, Alix conclut en phrases complètes", async () => {
  const ds = deepseek([
    { content: "Oui je transmet votre", tool_calls: [{ id: "1", type: "function", function: { name: "transmettre_contact", arguments: "{}" } }] },
    { content: "" },
    { content: "C'est fait : Greg a votre recherche et revient vers vous personnellement." },
  ]);
  const r = await repondre({ cle: "k", modele: "m", historique: [{ role: "user", content: "Oui" }], executer: async () => "Fiche envoyée.", envoi: ds.envoi, consignes: "c", outils: [outil] });
  assert.equal(r.texte, "C'est fait : Greg a votre recherche et revient vers vous personnellement.");
  assert.equal(ds.corps.at(-1).messages.at(-1).content, `[${FINIR}]`);
  assert.equal(ds.corps.at(-1).messages.at(-1).role, "user");
  assert.equal(ds.corps.at(-1).tools, undefined, "le dernier appel se fait sans outil");
});

test("une réponse finale coupée est réécrite en entier", async () => {
  const ds = deepseek([
    { content: "Je vous propose la villa de" },
    { content: "Je vous propose la villa de Cologny, avec vue sur le lac." },
  ]);
  const r = await repondre({ cle: "k", modele: "m", historique: [{ role: "user", content: "Une villa ?" }], executer: async () => "", envoi: ds.envoi, consignes: "c", outils: [outil] });
  assert.equal(r.texte, "Je vous propose la villa de Cologny, avec vue sur le lac.");
  assert.equal(ds.corps.at(-1).messages.at(-1).content, `[${REPRENDRE}]`);
});
