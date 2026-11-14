// L'humeur d'un vocal (humeur.js) : Gemini écoute la voix, Alix s'y accorde
// dans ses mots (DeepSeek), dans sa réplique orale et dans sa voix (les
// indications de jeu d'ElevenLabs).
import { test } from "node:test";
import assert from "node:assert/strict";

import { consigneHumeur, ecouterHumeur, lireHumeur } from "../src/humeur.js";
import { CONSIGNES_BALISES, CONSIGNES_ORAL, pourLaVoix } from "../src/oral.js";
import { balisesPermises, sansBalises, synthetiser, synthetiserElevenLabs } from "../src/voix.js";
import { Conversation } from "../src/conversation.js";

const AUDIO = Uint8Array.from([79, 103, 103, 83, 1, 2, 3]); // « OggS… »
const reponseGemini = (texte) => Response.json({ candidates: [{ content: { parts: [{ text: texte }] } }] });

test("l'humeur se lit dans la réponse de Gemini, et seulement une humeur connue", () => {
  assert.deepEqual(lireHumeur('{"humeur": "pressé", "intensite": 2}'), { humeur: "pressé", intensite: 2 });
  assert.deepEqual(lireHumeur('```json\n{"humeur":"Fatigué","intensite":9}\n```'), { humeur: "fatigué", intensite: 1 });
  assert.equal(lireHumeur('{"humeur": "furieux"}'), null);
  assert.equal(lireHumeur("pas du JSON"), null);
});

test("Gemini reçoit le vocal en Ogg, avec la clé et le modèle réglés", async () => {
  let url, init;
  const h = await ecouterHumeur({ GEMINI_API_KEY: "g", GEMINI_MODELE: "gemini-3.6-flash" }, AUDIO, "audio/ogg; codecs=opus",
    async (u, o) => ((url = u), (init = o), reponseGemini('{"humeur":"content","intensite":3}')));
  assert.deepEqual(h, { humeur: "content", intensite: 3 });
  assert.equal(url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent");
  assert.equal(init.headers["x-goog-api-key"], "g");
  const corps = JSON.parse(init.body);
  const audio = corps.contents[0].parts[1].inline_data;
  assert.equal(audio.mime_type, "audio/ogg");
  assert.equal(audio.data, btoa(String.fromCharCode(...AUDIO)));
  assert.equal(corps.generationConfig.responseMimeType, "application/json");
  assert.match(corps.contents[0].parts[0].text, /Ne transcris pas/);
});

test("sans clé, ou si Gemini échoue, pas d'humeur : Alix répond comme avant", async () => {
  let appels = 0;
  assert.equal(await ecouterHumeur({}, AUDIO, "audio/ogg", async () => (appels++, reponseGemini("{}"))), null);
  assert.equal(appels, 0);
  assert.equal(await ecouterHumeur({ GEMINI_API_KEY: "g" }, AUDIO, "audio/ogg", async () => new Response("quota", { status: 429 })), null);
});

test("la consigne du tour : s'accorder sans jamais nommer l'humeur ; rien pour une voix neutre", () => {
  assert.equal(consigneHumeur(null), "");
  assert.equal(consigneHumeur({ humeur: "neutre", intensite: 1 }), "");
  const c = consigneHumeur({ humeur: "pressé", intensite: 2 });
  assert.match(c, /semble nettement pressé/);
  assert.match(c, /va droit au but/);
  assert.match(c, /Ne la nomme jamais/);
  assert.ok(!/[—–·]/.test(c));
});

test("les indications de jeu : les connues seulement, une au plus ; ôtées sinon", () => {
  assert.equal(balisesPermises("[softly] Je comprends. [whispers] Secret. [Cheerfully] Bonne nouvelle. [warmly] Encore."), "[softly] Je comprends. Secret. Bonne nouvelle. Encore.");
  assert.equal(sansBalises("[softly] Je comprends, [calmly] on s'en occupe."), "Je comprends, on s'en occupe.");
});

test("la voix : ElevenLabs les reçoit si elles sont actives ; Telnyx, jamais", async () => {
  const envois = [];
  const envoi = async (u, o) => (envois.push(JSON.parse(o.body).text), new Response(new Uint8Array(200).fill(79), { headers: { "content-type": "audio/ogg" } }));
  const env = { ELEVENLABS_API_KEY: "e", ELEVENLABS_VOIX: "v", ELEVENLABS_MODELE: "eleven_v3", TELNYX_API_KEY: "t", VOIX: "x" };
  await synthetiserElevenLabs({ ...env, ELEVENLABS_BALISES: "oui" }, "[softly] Je m'en occupe.", envoi, "v");
  await synthetiserElevenLabs(env, "[softly] Je m'en occupe.", envoi, "v");
  await synthetiser({ ...env, ELEVENLABS_BALISES: "oui" }, "[softly] Je m'en occupe.", envoi);
  assert.deepEqual(envois, ["[softly] Je m'en occupe.", "Je m'en occupe.", "Je m'en occupe."]);
});

test("la réplique orale connaît l'humeur, et les indications si la voix les joue", async () => {
  let recu;
  const envoi = async (u, o) => ((recu = JSON.parse(o.body)), Response.json({ choices: [{ message: { content: "[softly] [sighs] C'est fait, reposez-vous." } }] }));
  const avec = await pourLaVoix({ DEEPSEEK_API_KEY: "k", ELEVENLABS_BALISES: "oui" }, "C'est fait.", envoi, "Fais-le vite.", { humeur: "fatigué", intensite: 2 });
  assert.equal(recu.messages[0].content, CONSIGNES_ORAL + CONSIGNES_BALISES);
  assert.equal(recu.messages[1].content, "La personne : « Fais-le vite. »\nSon humeur, entendue dans sa voix : fatigué (nettement).\nÉcrit : « C'est fait. »");
  assert.equal(avec, "[softly] C'est fait, reposez-vous.");
  const sans = await pourLaVoix({ DEEPSEEK_API_KEY: "k" }, "C'est fait.", envoi, "", { humeur: "fatigué", intensite: 2 });
  assert.equal(recu.messages[0].content, CONSIGNES_ORAL);
  assert.equal(sans, "C'est fait, reposez-vous.");
  assert.match(CONSIGNES_ORAL, /Ne nomme jamais son humeur/);
});

test("un vocal de Greg : transcrit et écouté d'un seul téléchargement, puis réponse et voix accordées", async () => {
  const appels = { gemini: 0, telechargements: 0, deepseek: [], voix: [] };
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    if (u === "https://graph.facebook.com/v26.0/vocal-1") return Response.json({ url: "https://media.exemple/vocal", file_size: 7 });
    if (u === "https://media.exemple/vocal") return (appels.telechargements++, new Response(AUDIO));
    if (u.startsWith("https://graph.facebook.com/")) return u.endsWith("/media") ? Response.json({ id: "m" }) : Response.json({});
    if (u.includes("generativelanguage")) return (appels.gemini++, reponseGemini('{"humeur":"pressé","intensite":2}'));
    if (u.includes("deepseek")) {
      const corps = JSON.parse(o.body);
      appels.deepseek.push(corps);
      return Response.json({ choices: [{ message: { content: corps.messages[0].content.startsWith("Tu écris ce qu'Alix va dire") ? "[calmly] C'est noté, je m'en occupe." : "C'est noté, je m'en occupe." } }] });
    }
    if (u.includes("elevenlabs")) return (appels.voix.push(JSON.parse(o.body)), new Response(Uint8Array.from([79, 103, 103, 83, ...new Uint8Array(200)]), { headers: { "content-type": "audio/ogg" } }));
    return Response.json({}, { status: 404 });
  };
  const m = new Map();
  const env = {
    ANNONCES_COMPTES: JSON.stringify({ "+41791252627": "gl@fourseasonsgroup.ch" }), GESTION_ALIX_CLE: "k".repeat(40), GESTION_URL: "https://fourseasonsproperties.ch",
    META_TOKEN: "j", META_NUMERO_ID: "N1", GRAPH: "v26.0", DEEPSEEK_API_KEY: "d", MODELE: "deepseek-flash", GEMINI_API_KEY: "g",
    ELEVENLABS_API_KEY: "e", ELEVENLABS_VOIX: "v", ELEVENLABS_VOIX_FR: "v", ELEVENLABS_MODELE: "eleven_v3", ELEVENLABS_BALISES: "oui",
    AI: { run: async () => ({ text: "Alix, passe la villa de Cologny en ligne, vite." }) },
  };
  const c = new Conversation({ storage: { get: async (k) => m.get(k), put: async (k, v) => m.set(k, structuredClone(v)) } }, env);
  await c.deposer({ id: "w1", de: "+41791252627", vocal: "vocal-1", envoye: Date.now() });
  await c.lancer();
  assert.equal(appels.telechargements, 1, "un seul téléchargement pour Whisper et Gemini");
  assert.equal(appels.gemini, 1);
  assert.match(appels.deepseek[0].messages.at(-2).content, /semble nettement pressé.*va droit au but/);
  assert.match(appels.deepseek.at(-1).messages[1].content, /Son humeur, entendue dans sa voix : pressé \(nettement\)/);
  assert.equal(appels.voix[0].text, "[calmly] C'est noté, je m'en occupe.");
  assert.equal(appels.voix[0].model_id, "eleven_v3");
});

test("la réplique orale d'un visiteur : la consigne dit qu'Alix ne parle pas à un courtier", async () => {
  const { AUDITEUR_VISITEUR } = await import("../src/oral.js");
  let recu;
  const envoi = async (u, o) => ((recu = JSON.parse(o.body)), Response.json({ choices: [{ message: { content: "Hola, Greg le llamará mañana." } }] }));
  const dit = await pourLaVoix({ DEEPSEEK_API_KEY: "k" }, "Hola, Greg le llamará mañana.", envoi, "Hola", null, AUDITEUR_VISITEUR);
  assert.equal(recu.messages[0].content, CONSIGNES_ORAL + AUDITEUR_VISITEUR);
  assert.match(AUDITEUR_VISITEUR, /ne parle pas à un courtier/);
  assert.equal(dit, "Hola, Greg le llamará mañana.");
});

test("l'humeur ne retarde pas la réponse : sans elle après la transcription et une courte attente", async () => {
  const { ecouterVocal } = await import("../src/vocal.js");
  const avant = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith("/vocal-lent")) return Response.json({ url: "https://media.exemple/lent", file_size: 7 });
    if (u === "https://media.exemple/lent") return new Response(new Uint8Array([1, 2, 3, 4, 5, 6, 7]));
    if (u.includes("generativelanguage")) { await new Promise((r) => setTimeout(r, 3000)); return Response.json({}); }
    return Response.json({});
  };
  try {
    const debut = Date.now();
    const r = await ecouterVocal({ META_TOKEN: "t", GRAPH: "v26.0", GEMINI_API_KEY: "g", AI: { run: async () => ({ text: "Bonjour Alix" }) } }, "vocal-lent", { grace: 100 });
    assert.equal(r.texte, "Bonjour Alix");
    assert.equal(r.humeur, null);
    assert.ok(Date.now() - debut < 1500, "la réponse n'a pas attendu Gemini");
  } finally {
    globalThis.fetch = avant;
  }
});
