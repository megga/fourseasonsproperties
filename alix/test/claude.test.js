// La boucle de conversation sur Claude, et DeepSeek derrière (src/agent.js).
import { test } from "node:test";
import assert from "node:assert/strict";

import { claudeDe, repondre, versClaude } from "../src/agent.js";

const OUTILS = [{ name: "voir_annonce", description: "Le détail d'une annonce.", parameters: { type: "object", properties: { slug: { type: "string" } }, required: ["slug"] } }];
const CLAUDE = { cle: "cle-claude", modele: "claude-sonnet-5-5", effort: "medium" };

/** Un faux réseau : Claude et DeepSeek répondent ce qu'on leur dicte, et on garde ce qu'ils reçoivent. */
function reseau({ claude = [], deepseek = [] } = {}) {
  const recu = { claude: [], deepseek: [] };
  const envoi = async (url, o = {}) => {
    const u = String(url instanceof Request ? url.url : url);
    const corps = JSON.parse(o.body);
    if (u.startsWith("https://api.anthropic.com/")) {
      recu.claude.push({ corps, entetes: new Headers(o.headers) });
      const r = claude.shift();
      if (!r) throw new Error("Claude : réponse non prévue");
      if (r.statut) return new Response(JSON.stringify({ type: "error", error: { type: "api_error", message: "panne" } }), { status: r.statut, headers: { "content-type": "application/json" } });
      return Response.json({ id: `msg_${recu.claude.length}`, type: "message", role: "assistant", model: corps.model, usage: { input_tokens: 10, output_tokens: 5 }, stop_reason: "end_turn", ...r });
    }
    if (u === "https://api.deepseek.com/chat/completions") {
      recu.deepseek.push(corps);
      const r = deepseek.shift();
      if (!r) throw new Error("DeepSeek : réponse non prévue");
      return Response.json({ choices: [{ message: r, finish_reason: r.tool_calls ? "tool_calls" : "stop" }] });
    }
    throw new Error(`adresse inattendue ${u}`);
  };
  return { envoi, recu };
}

const REFLEXION = { type: "thinking", thinking: "", signature: "signature-opaque" };
const outilClaude = (slug) => ({ stop_reason: "tool_use", content: [REFLEXION, { type: "tool_use", id: "toolu_1", name: "voir_annonce", input: { slug } }] });
const texteClaude = (t) => ({ content: [REFLEXION, { type: "text", text: t }] });

test("claudeDe : Claude seulement avec la variable et le secret", () => {
  assert.equal(claudeDe({ MODELE_CONVERSATION: "claude-sonnet-5-5" }), null);
  assert.equal(claudeDe({ ANTHROPIC_API_KEY: "k" }), null);
  assert.equal(claudeDe({ ANTHROPIC_API_KEY: "k", MODELE_CONVERSATION: "" }), null);
  assert.deepEqual(claudeDe({ ANTHROPIC_API_KEY: "k", MODELE_CONVERSATION: "claude-sonnet-5-5" }), { cle: "k", modele: "claude-sonnet-5-5", effort: "medium" });
});

test("versClaude : Contexte en message système, résultats regroupés, blocs de Claude repris tels quels", () => {
  const blocs = [REFLEXION, { type: "tool_use", id: "toolu_9", name: "voir_annonce", input: { slug: "a" } }];
  const messages = versClaude([
    { role: "user", content: "Montre-moi la villa" },
    { role: "system", content: "Contexte : jeudi." },
    { role: "assistant", content: "", tool_calls: [{ id: "toolu_9", type: "function", function: { name: "voir_annonce", arguments: "{\"slug\":\"a\"}" } }], claude: blocs },
    { role: "tool", tool_call_id: "toolu_9", content: "Slug : a" },
    { role: "assistant", content: "", tool_calls: [{ id: "call_1", type: "function", function: { name: "voir_annonce", arguments: "{\"slug\":\"b\"}" } }, { id: "call_2", type: "function", function: { name: "voir_annonce", arguments: "illisible" } }] },
    { role: "tool", tool_call_id: "call_1", content: "Slug : b" },
    { role: "tool", tool_call_id: "call_2", content: "Échec : arguments invalides" },
    { role: "assistant", content: "Voici." },
  ]);
  assert.deepEqual(messages.map((m) => m.role), ["user", "system", "assistant", "user", "assistant", "user", "assistant"]);
  assert.equal(messages[2].content, blocs, "les blocs d'origine, réflexion comprise");
  assert.deepEqual(messages[4].content.map((b) => [b.type, b.id, b.input]), [["tool_use", "call_1", { slug: "b" }], ["tool_use", "call_2", {}]]);
  assert.deepEqual(messages[5].content.map((b) => [b.tool_use_id, b.is_error ?? false]), [["call_1", false], ["call_2", true]]);
  assert.deepEqual(messages[6].content, [{ type: "text", text: "Voici." }]);
});

test("Claude : un outil, puis la réponse ; sa réflexion lui est renvoyée, DeepSeek n'est pas appelé", async () => {
  const { envoi, recu } = reseau({ claude: [outilClaude("villa-cologny"), texteClaude("La villa a 6 chambres.")] });
  const historique = [{ role: "user", content: "Montre-moi la villa" }, { role: "system", content: "Contexte : jeudi." }];
  const vus = [];
  const r = await repondre({ cle: "d", modele: "deepseek-v4-pro", historique, envoi, consignes: "Tu es Alix.", rappel: "# Tes souvenirs\n1. M. Smith", outils: OUTILS, claude: CLAUDE, essais: 0, executer: async (nom, e) => (vus.push([nom, e]), "Slug : villa-cologny, 6 chambres") });
  assert.deepEqual(r, { texte: "La villa a 6 chambres.", arret: "end_turn", modele: "claude-sonnet-5-5" });
  assert.deepEqual(vus, [["voir_annonce", { slug: "villa-cologny" }]]);
  assert.equal(recu.deepseek.length, 0);
  const [premier, second] = recu.claude;
  assert.equal(premier.corps.model, "claude-sonnet-5-5");
  assert.deepEqual(premier.corps.system, [{ type: "text", text: "Tu es Alix.", cache_control: { type: "ephemeral" } }, { type: "text", text: "# Tes souvenirs\n1. M. Smith" }]);
  assert.deepEqual(premier.corps.thinking, { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } });
  assert.deepEqual(premier.corps.output_config, { effort: "medium" });
  assert.match(premier.entetes.get("anthropic-beta"), /thinking-binding-controls-2026-08-01/);
  assert.deepEqual(premier.corps.tools[0], { name: "voir_annonce", description: "Le détail d'une annonce.", input_schema: OUTILS[0].parameters });
  // Au second appel : la réponse de Claude telle quelle (réflexion comprise), puis le résultat de l'outil.
  assert.deepEqual(second.corps.messages.at(-2), { role: "assistant", content: outilClaude("villa-cologny").content });
  assert.deepEqual(second.corps.messages.at(-1), { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_1", content: "Slug : villa-cologny, 6 chambres" }] });
  // L'historique garde la forme de DeepSeek, et les blocs de Claude à part.
  assert.equal(historique[2].tool_calls[0].function.name, "voir_annonce");
  assert.deepEqual(historique[2].claude, outilClaude("villa-cologny").content);
  assert.equal(historique.at(-1).content, "La villa a 6 chambres.");
});

test("Claude en panne au milieu du tour : DeepSeek reprend, sans réflexion et sans les blocs de Claude", async () => {
  const { envoi, recu } = reseau({ claude: [outilClaude("villa-cologny"), { statut: 500 }], deepseek: [{ role: "assistant", content: "La villa a 6 chambres." }] });
  const historique = [{ role: "user", content: "Montre-moi la villa" }];
  const r = await repondre({ cle: "d", modele: "deepseek-v4-pro", historique, envoi, consignes: "Tu es Alix.", rappel: "# Tes souvenirs", outils: OUTILS, claude: CLAUDE, essais: 0, executer: async () => "Slug : villa-cologny" });
  assert.deepEqual(r, { texte: "La villa a 6 chambres.", arret: "stop", modele: "deepseek-v4-pro" });
  assert.equal(recu.claude.length, 2);
  const [ds] = recu.deepseek;
  assert.equal(ds.model, "deepseek-v4-pro");
  assert.deepEqual(ds.thinking, { type: "disabled" });
  assert.equal(ds.messages[0].content, "Tu es Alix.\n\n# Tes souvenirs");
  assert.ok(ds.messages.every((m) => !("claude" in m)), "DeepSeek ne reçoit pas les blocs de Claude");
  assert.equal(ds.messages.at(-1).role, "tool");
});

test("Claude refuse : DeepSeek répond à sa place", async () => {
  const { envoi, recu } = reseau({ claude: [{ stop_reason: "refusal", stop_details: { type: "refusal", category: null }, content: [] }], deepseek: [{ role: "assistant", content: "Bien sûr, Greg." }] });
  const r = await repondre({ cle: "d", modele: "deepseek-v4-pro", historique: [{ role: "user", content: "Bonjour" }], envoi, consignes: "Tu es Alix.", outils: OUTILS, claude: CLAUDE, essais: 0, executer: async () => "" });
  assert.equal(r.texte, "Bien sûr, Greg.");
  assert.equal(r.modele, "deepseek-v4-pro");
  assert.equal(recu.claude.length, 1);
});

test("Sans Claude (MODELE_CONVERSATION vide) : DeepSeek seul, comme avant", async () => {
  const { envoi, recu } = reseau({ deepseek: [{ role: "assistant", content: "Bonjour Greg." }] });
  const r = await repondre({ cle: "d", modele: "deepseek-v4-pro", historique: [{ role: "user", content: "Bonjour" }], envoi, consignes: "Tu es Alix.", outils: OUTILS, executer: async () => "" });
  assert.equal(r.texte, "Bonjour Greg.");
  assert.equal(recu.claude.length, 0);
  assert.equal(recu.deepseek[0].messages[0].content, "Tu es Alix.");
});

test("Claude et DeepSeek en panne : l'erreur remonte (la conversation envoie sa réponse de secours)", async () => {
  const { envoi } = reseau({ claude: [{ statut: 503 }] });
  await assert.rejects(repondre({ cle: "d", modele: "deepseek-v4-pro", historique: [{ role: "user", content: "Bonjour" }], envoi, consignes: "Tu es Alix.", outils: OUTILS, claude: CLAUDE, essais: 0, executer: async () => "" }), /DeepSeek : réponse non prévue/);
});
