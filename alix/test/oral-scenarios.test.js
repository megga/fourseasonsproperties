// Alix à l'oral, scénario par scénario (12.11.2026, Julien : « elle s'arrête,
// elle reprend… il faut qu'elle parle comme un véritable humain »). Voir le
// plan, docs/myproperties/contexte.md, « Alix à l'oral ».
import { test } from "node:test";
import assert from "node:assert/strict";

import { CONSIGNES_ORAL, pourLaVoix } from "../src/oral.js";
import { aEcrire, dUnTenant, reglagesVoix, synthetiserElevenLabs, synthetiser } from "../src/voix.js";
import { CONSIGNES_ANNONCES } from "../src/annonces.js";

test("les consignes demandent une parole qui coule, plus des phrases hachées", () => {
  assert.match(CONSIGNES_ORAL, /Des phrases complètes, de longueur variée, reliées par les mots de la conversation/);
  assert.match(CONSIGNES_ORAL, /un seul paragraphe, sans retour à la ligne, sans points de suspension/);
  assert.match(CONSIGNES_ORAL, /Jamais d'énumération sèche\. Au plus trois éléments/);
  assert.doesNotMatch(CONSIGNES_ORAL, /Une seule idée par phrase, des phrases courtes/);
});

test("chaque scénario a sa règle : bref, confirmation, long, hors métier, erreur, salutation, références", () => {
  for (const motif of [/C'est fait, oui, non/, /Une confirmation à demander/, /Une réponse écrite longue ou détaillée/, /je vous envoie le détail par écrit \?/, /il ne part que si la personne le veut/,
    /Une demande hors de ce qu'Alix sait faire/, /Jamais la liste de ce qu'Alix sait faire/, /Une erreur ou une panne/, /Une salutation, un merci/,
    /Ne lis jamais une référence de bien/, /Les dates et les heures aussi/, /Les noms étrangers/, /billet d'avion/]) {
    assert.match(CONSIGNES_ORAL, motif);
  }
  assert.match(CONSIGNES_ANNONCES, /Une demande hors de ce que tu sais faire.*Jamais la liste de ce que tu sais faire/);
});

test("la réplique part d'un seul tenant : ni retour à la ligne, ni points de suspension, ni tirets", async () => {
  assert.equal(dUnTenant("C'est fait.\n\nLa villa est en ligne… et le site\nsuit - d'ici peu."), "C'est fait. La villa est en ligne et le site suit, d'ici peu.");
  const dit = await pourLaVoix({ DEEPSEEK_API_KEY: "k" }, "C'est fait.", async () => Response.json({ choices: [{ message: { content: "C'est fait.\nLa villa... est en ligne." } }] }));
  assert.equal(dit, "C'est fait. La villa est en ligne.");
  assert.equal(dUnTenant("Je regarde…"), "Je regarde.");
});

test("ce qui part aussi par écrit : seulement une référence, un lien, un e-mail, un numéro ; une réponse longue reste un vocal", () => {
  assert.equal(aEcrire("C'est fait, la villa est en ligne."), false);
  assert.equal(aEcrire("La référence est G8LR-2DW8."), true);
  assert.equal(aEcrire("Voici le site : https://fourseasonsproperties.ch"), true);
  assert.equal(aEcrire("Brouillon :\nTitre : Villa\nAccroche : Belle\nPrix : CHF 1"), false);
  assert.equal(aEcrire("x ".repeat(240)), false);
  assert.equal(aEcrire("Prix : 4 200 000 CHF"), false, "un prix se dit");
});

test("la voix : Eleven v4, d'un seul tenant, stabilité naturelle et vitesse réglables ; Telnyx de même", async () => {
  assert.deepEqual(reglagesVoix({}), { stability: 0.5, similarity_boost: 0.75, speed: 1 });
  assert.deepEqual(reglagesVoix({ ELEVENLABS_STABILITE: "0.3", ELEVENLABS_VITESSE: "5" }), { stability: 0.3, similarity_boost: 0.75, speed: 1.2 });
  const corps = [];
  const envoi = async (u, o) => (corps.push(JSON.parse(o.body)), new Response(Uint8Array.from([79, 103, 103, 83, ...new Uint8Array(200)])));
  await synthetiserElevenLabs({ ELEVENLABS_API_KEY: "e", ELEVENLABS_MODELE: "eleven_v4", ELEVENLABS_BALISES: "oui", ELEVENLABS_VITESSE: "1.05" }, "[softly] C'est fait.\nLa villa… est en ligne. [cheerfully] Bravo.", envoi, "v");
  assert.deepEqual(corps[0], { text: "[softly] C'est fait. La villa est en ligne. Bravo.", model_id: "eleven_v4", voice_settings: { stability: 0.5, similarity_boost: 0.75, speed: 1.05 } });
  await synthetiser({ TELNYX_API_KEY: "t", VOIX: "x" }, "[softly] C'est fait.\nEn ligne.", envoi);
  assert.equal(corps[1].text, "C'est fait. En ligne.");
});

test("en anglais, les mêmes règles avec leurs mots : liaisons, nombres, dates, détail par écrit, hors métier", () => {
  for (const motif of [/En anglais, exactement les mêmes règles/, /and, so, actually, by the way/, /Thursday the nineteenth of November at nine a\.m\./,
    /want me to send you the full details in writing\?/, /that's not something I can book for you/, /I'll text it to you/, /great question/, /The person: "Can you find me a flight to Nice on Friday\?"/]) {
    assert.match(CONSIGNES_ORAL, motif);
  }
});
