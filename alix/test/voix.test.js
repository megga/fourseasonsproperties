// À un vocal, Alix répond par un vocal. La conversation est un agent du SDK,
// remplacé sous Node par son bouchon (test/bouchons/agents.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { aDire, aEcrire, dire, FORMAT, FORMAT_ELEVENLABS, langue, sePrete, synthetiser, voixDisponible, voixElevenLabs } from "../src/voix.js";
import { Conversation } from "../src/conversation.js";

test("le texte prononcé perd liens, mise en forme et émojis", () => {
  assert.equal(aDire("**C'est fait** 👍 ! La fiche : https://fourseasonsproperties.ch/property/x merci."), "C'est fait ! La fiche : merci.");
});

test("un lien, un e-mail ou un numéro part aussi par écrit", () => {
  assert.equal(aEcrire("La fiche : https://fourseasonsproperties.ch/property/x"), true);
  assert.equal(aEcrire("Voir fourseasonsproperties.ch/property/x"), true);
  assert.equal(aEcrire("Écrivez à jeanne@exemple.ch"), true);
  assert.equal(aEcrire("Son numéro : +41 79 123 45 67"), true);
  assert.equal(aEcrire("Son numéro : 079 123 45 67"), true);
  assert.equal(aEcrire("Le prix est passé à 4 200 000 CHF."), false);
});

test("une réponse trop longue ou vide ne se dit pas", () => {
  assert.equal(sePrete("C'est fait."), true);
  assert.equal(sePrete("👍"), false);
  assert.equal(sePrete("a".repeat(1300)), false);
});

test("Telnyx reçoit la voix et le format Ogg/Opus ; un MP3 part comme audio ordinaire", async () => {
  let recu;
  const ogg = new Uint8Array(200); ogg.set([0x4f, 0x67, 0x67, 0x53]);
  const r = await synthetiser({ TELNYX_API_KEY: "k", VOIX: "azure.fr-FR-VivienneMultilingualNeural" }, "C'est **fait**",
    async (url, o) => ((recu = [url, o.headers.authorization, JSON.parse(o.body)]), new Response(ogg, { headers: { "content-type": "audio/ogg" } })));
  assert.equal(recu[0], "https://api.telnyx.com/v2/text-to-speech/speech");
  assert.equal(recu[1], "Bearer k");
  assert.deepEqual(recu[2], { text: "C'est fait", voice: "azure.fr-FR-VivienneMultilingualNeural", output_type: "binary_output", voice_settings: { output_format: FORMAT } });
  assert.deepEqual([r.ogg, r.type], [true, "audio/ogg"]);
  const mp3 = await synthetiser({ TELNYX_API_KEY: "k", VOIX: "v" }, "Bonjour", async () => new Response(new Uint8Array(200).fill(0xff), { headers: { "content-type": "audio/mpeg" } }));
  assert.deepEqual([mp3.ogg, mp3.type], [false, "audio/mpeg"]);
});

test("ElevenLabs en direct : sa clé, la voix choisie, le modèle multilingue, en Opus", async () => {
  let recu;
  const ogg = new Uint8Array(200); ogg.set([0x4f, 0x67, 0x67, 0x53]);
  const env = { ELEVENLABS_API_KEY: "e", ELEVENLABS_VOIX: "voix123", TELNYX_API_KEY: "t", VOIX: "v" };
  const r = await dire(env, "It's **done**, the villa is live.", async (url, o) => ((recu = [url, o.headers["xi-api-key"], JSON.parse(o.body)]), new Response(ogg)));
  assert.equal(recu[0], `https://api.elevenlabs.io/v1/text-to-speech/voix123?output_format=${FORMAT_ELEVENLABS}`);
  assert.equal(recu[1], "e");
  assert.deepEqual(recu[2], { text: "It's done, the villa is live.", model_id: "eleven_multilingual_v2", voice_settings: { stability: 0.5, similarity_boost: 0.75, speed: 1 }, language_code: "en" });
  assert.deepEqual([r.ogg, r.type], [true, "audio/ogg"]);
});

test("ElevenLabs en panne : Telnyx prend le relais ; sans voix ElevenLabs choisie, Telnyx seul", async () => {
  const appels = [];
  const ogg = new Uint8Array(200); ogg.set([0x4f, 0x67, 0x67, 0x53]);
  const envoi = async (url) => (appels.push(String(url).split("/")[2]), String(url).includes("elevenlabs") ? new Response("quota", { status: 401 }) : new Response(ogg));
  const r = await dire({ ELEVENLABS_API_KEY: "e", ELEVENLABS_VOIX: "voix123", TELNYX_API_KEY: "t", VOIX: "v" }, "Hello Greg, the villa is live.", envoi);
  assert.deepEqual(appels, ["api.elevenlabs.io", "api.telnyx.com"]);
  assert.equal(r.ogg, true);
  appels.length = 0;
  await dire({ ELEVENLABS_API_KEY: "e", ELEVENLABS_VOIX: "", TELNYX_API_KEY: "t", VOIX: "v" }, "Bonjour", envoi);
  assert.deepEqual(appels, ["api.telnyx.com"]);
  assert.equal(voixDisponible({}), false);
  assert.equal(voixDisponible({ ELEVENLABS_API_KEY: "e", ELEVENLABS_VOIX: "x" }), true);
});

test("la langue d'une réponse", () => {
  assert.equal(langue("C'est fait, Greg : la villa de Cologny est en ligne."), "fr");
  assert.equal(langue("Hi Greg! It's done, the Cologny villa is now live on the site."), "en");
  assert.equal(langue("Parfait !"), "fr");
});

test("une voix par langue : Sarah Eve en anglais ; en français, la voix française d'ElevenLabs, sinon Vivienne chez Telnyx", () => {
  const env = { ELEVENLABS_API_KEY: "e", ELEVENLABS_VOIX: "sarah", TELNYX_API_KEY: "t", VOIX: "vivienne" };
  assert.equal(voixElevenLabs(env, "en"), "sarah");
  assert.equal(voixElevenLabs(env, "fr"), null);
  assert.equal(voixElevenLabs({ ...env, ELEVENLABS_VOIX_FR: "francaise" }, "fr"), "francaise");
  assert.equal(voixElevenLabs({ ELEVENLABS_API_KEY: "e", ELEVENLABS_VOIX: "sarah" }, "fr"), "sarah");
});

test("une réponse en français part chez Telnyx, une en anglais chez ElevenLabs", async () => {
  const appels = [];
  const ogg = new Uint8Array(200); ogg.set([0x4f, 0x67, 0x67, 0x53]);
  const envoi = async (url) => (appels.push(String(url).split("/")[2]), new Response(ogg));
  const env = { ELEVENLABS_API_KEY: "e", ELEVENLABS_VOIX: "sarah", TELNYX_API_KEY: "t", VOIX: "vivienne" };
  await dire(env, "C'est fait, la villa de Cologny est en ligne.", envoi);
  await dire(env, "It's done, the Cologny villa is live.", envoi);
  assert.deepEqual(appels, ["api.telnyx.com", "api.elevenlabs.io"]);
});

// Le réseau d'un tour : Meta (média reçu, dépôt, envois), Telnyx, DeepSeek.
function reseau(reponse, { telnyx = true } = {}) {
  const envoyes = [];
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    if (u === "https://graph.facebook.com/v26.0/V1") return Response.json({ url: "https://media.test/v1", file_size: 300 });
    if (u === "https://media.test/v1") return new Response(new Uint8Array(300));
    if (u === "https://graph.facebook.com/v26.0/N1/media") return (envoyes.push({ depot: o.body.get("type") }), Response.json({ id: "audio1" }));
    if (u.startsWith("https://graph.facebook.com/")) {
      const corps = JSON.parse(o.body);
      if (!corps.status) envoyes.push(corps);
      return Response.json({});
    }
    if (u.startsWith("https://api.telnyx.com/")) {
      if (!telnyx) return new Response("panne", { status: 500 });
      const ogg = new Uint8Array(200); ogg.set([0x4f, 0x67, 0x67, 0x53]);
      return new Response(ogg, { headers: { "content-type": "audio/ogg" } });
    }
    if (u.includes("deepseek")) return Response.json({ choices: [{ message: { content: reponse } }] });
    return Response.json({}, { status: 404 });
  };
  return envoyes;
}
const ENV = {
  ANNONCES_COMPTES: JSON.stringify({ "+41791252627": "gl@fourseasonsgroup.ch" }),
  GESTION_ALIX_CLE: "k".repeat(40), GESTION_URL: "https://fourseasonsproperties.ch", META_TOKEN: "jeton", META_NUMERO_ID: "N1", GRAPH: "v26.0",
  TELNYX_API_KEY: "t", VOIX: "azure.fr-FR-VivienneMultilingualNeural",
  AI: { run: async () => ({ text: "Passe la villa de Cologny à quatre millions deux." }) },
};
async function tour(env, message) {
  const m = new Map();
  const c = new Conversation({ storage: { get: async (k) => m.get(k), put: async (k, v) => m.set(k, structuredClone(v)) } }, env);
  await c.deposer({ id: "m1", de: "+41791252627", envoye: Date.now(), ...message });
  await c.lancer();
}

test("à un vocal, Alix répond par un vocal, sans texte", async () => {
  const envoyes = reseau("C'est fait, Greg : la villa de Cologny est à 4 200 000 CHF.");
  await tour(ENV, { vocal: "V1" });
  assert.deepEqual(envoyes.map((e) => e.depot ?? e.type), ["audio/ogg", "audio"]);
  assert.deepEqual(envoyes[1].audio, { id: "audio1", voice: true });
});

test("une réponse avec un lien part aussi par écrit", async () => {
  const envoyes = reseau("C'est fait. La fiche : https://fourseasonsproperties.ch/property/cologny-villa");
  await tour(ENV, { vocal: "V1" });
  assert.deepEqual(envoyes.map((e) => e.depot ?? e.type), ["audio/ogg", "audio", "text"]);
});

test("à un message écrit, ou si la voix échoue, Alix répond par écrit", async () => {
  let envoyes = reseau("C'est fait.");
  await tour(ENV, { texte: "Passe la villa de Cologny à 4 200 000." });
  assert.deepEqual(envoyes.map((e) => e.type), ["text"]);
  envoyes = reseau("C'est fait.", { telnyx: false });
  await tour(ENV, { vocal: "V1" });
  assert.deepEqual(envoyes.map((e) => e.type), ["text"]);
  envoyes = reseau("C'est fait.");
  await tour({ ...ENV, TELNYX_API_KEY: "" }, { vocal: "V1" });
  assert.deepEqual(envoyes.map((e) => e.type), ["text"]);
});

// Vocal seul (Julien, 12.11.2026) : une réponse longue ne part plus par écrit,
// sauf si la personne le demande, ou dit oui à la proposition du vocal.
const LONGUE = "Vous avez cinq biens à Cologny :\n\n- **Villa avec vue**, CHF 4’200’000\n- **Demeure de maître**, prix sur demande\n- **Attique**, CHF 3’100’000";
async function deuxTours(env, premier, second, dits) {
  const m = new Map();
  const c = new Conversation({ storage: { get: async (k) => m.get(k), put: async (k, v) => m.set(k, structuredClone(v)) } }, env);
  let n = 0;
  for (const [message, entendu] of [[premier, dits[0]], [second, dits[1]]]) {
    env.AI.run = async () => ({ text: entendu });
    await c.deposer({ id: `m${++n}`, de: "+41791252627", envoye: Date.now(), ...message });
    await c.lancer();
  }
}

test("à un vocal, une réponse longue part en vocal seul", async () => {
  const envoyes = reseau(LONGUE);
  await tour({ ...ENV, AI: { run: async () => ({ text: "Qu'est-ce que j'ai à Cologny ?" }) } }, { vocal: "V1" });
  assert.deepEqual(envoyes.map((e) => e.depot ?? e.type), ["audio/ogg", "audio"]);
});

test("« envoie-le par écrit » dans un vocal : le vocal, puis le texte, mis en forme pour WhatsApp", async () => {
  const envoyes = reseau(LONGUE);
  await tour({ ...ENV, AI: { run: async () => ({ text: "Qu'est-ce que j'ai à Cologny ? Envoie-moi ça par écrit." }) } }, { vocal: "V1" });
  assert.deepEqual(envoyes.map((e) => e.depot ?? e.type), ["audio/ogg", "audio", "text"]);
  assert.match(envoyes[2].text.body, /^- \*Villa avec vue\*, CHF 4’200’000$/m, "le gras de WhatsApp, une seule étoile");
  assert.doesNotMatch(envoyes[2].text.body, /\*\*/);
});

test("le vocal propose l'écrit, la personne dit oui : le texte part ; un autre sujet, non", async () => {
  // L'oral (DeepSeek) répond la même chose que l'écrit : on lui fait proposer l'écrit.
  let envoyes = reseau("Vous en avez cinq à Cologny. Je vous envoie le détail par écrit ?");
  const env = { ...ENV, AI: { run: async () => ({ text: "" }) } };
  await deuxTours(env, { vocal: "V1" }, { vocal: "V1" }, ["Qu'est-ce que j'ai à Cologny ?", "Oui, volontiers."]);
  assert.deepEqual(envoyes.map((e) => e.depot ?? e.type), ["audio/ogg", "audio", "audio/ogg", "audio", "text"]);
  envoyes = reseau("Vous en avez cinq à Cologny. Je vous envoie le détail par écrit ?");
  await deuxTours({ ...ENV, AI: { run: async () => ({ text: "" }) } }, { vocal: "V1" }, { vocal: "V1" }, ["Qu'est-ce que j'ai à Cologny ?", "Et à Vandœuvres ?"]);
  assert.deepEqual(envoyes.map((e) => e.depot ?? e.type), ["audio/ogg", "audio", "audio/ogg", "audio"]);
});

test("la langue de la voix est imposée : du français de France, jamais un accent deviné", async () => {
  const ogg = new Uint8Array(200); ogg.set([0x4f, 0x67, 0x67, 0x53]);
  const corps = [];
  const envoi = async (_u, o) => (corps.push(JSON.parse(o.body)), new Response(ogg));
  const env = { ELEVENLABS_API_KEY: "e", ELEVENLABS_VOIX: "v", ELEVENLABS_MODELE: "eleven_v4" };
  await dire(env, "C'est fait, Greg : la villa de Cologny est en ligne, tu veux que je te la transmette ?", envoi);
  await dire(env, "Hola, ¿cómo estás? Tengo una villa en Marbella.", envoi);
  assert.deepEqual(corps.map((c) => c.language_code), ["fr", "es"]);
});

test("un français qui contient « que », « bien » ou « son » reste du français", () => {
  assert.equal(langue("Bien sûr, je pense que son bien est très demandé et que vous le verrez bientôt."), "fr");
  assert.equal(langue("Con mucho gusto, ¿quieres que te lo envíe?"), "es");
});

test("si le modèle refuse la langue imposée (400), la voix est relue sans, et ne tombe pas en panne", async () => {
  const ogg = new Uint8Array(200); ogg.set([0x4f, 0x67, 0x67, 0x53]);
  const corps = [];
  const envoi = async (_u, o) => {
    const c = JSON.parse(o.body);
    corps.push(c);
    return c.language_code ? new Response("language_code non supporté", { status: 400 }) : new Response(ogg);
  };
  const r = await dire({ ELEVENLABS_API_KEY: "e", ELEVENLABS_VOIX: "v" }, "C'est fait, la villa est en ligne.", envoi);
  assert.equal(r.ogg, true);
  assert.deepEqual(corps.map((c) => c.language_code), ["fr", undefined]);
});
