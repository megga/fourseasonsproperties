import { test } from "node:test";
import assert from "node:assert/strict";
import { transcrireOctets } from "../src/vocal.js";
import { langue } from "../src/voix.js";
import { CONSIGNES_ANNONCES } from "../src/annonces.js";

const audio = new Uint8Array([1, 2, 3]);
const ia = (reponses) => {
  const appels = [];
  return { appels, run: async (_m, e) => (appels.push(e.language ?? "auto"), reponses[e.language ?? "auto"]) };
};

test("Whisper détecte l'allemand sur « hola » : on transcrit dans les langues de Greg et on garde la plus sûre", async () => {
  const AI = ia({
    auto: { text: "Hola wie geht es", transcription_info: { language: "de", language_probability: 0.7 }, segments: [{ avg_logprob: -0.9 }] },
    fr: { text: "Ola comme est tas", segments: [{ avg_logprob: -1.4 }] },
    en: { text: "Hola como estas", segments: [{ avg_logprob: -1.1 }] },
    es: { text: "Hola, cómo estás", segments: [{ avg_logprob: -0.2 }] },
  });
  const texte = await transcrireOctets({ AI }, audio, { autorisees: ["fr", "en", "es"] });
  assert.equal(texte, "Hola, cómo estás");
  assert.deepEqual(AI.appels, ["auto", "fr", "en", "es"]);
});

test("une langue attendue et sûre : une seule transcription ; sans restriction (visiteur), jamais plus d'une", async () => {
  const sure = ia({ auto: { text: "Hola, cómo estás", transcription_info: { language: "es", language_probability: 0.95 } } });
  assert.equal(await transcrireOctets({ AI: sure }, audio, { autorisees: ["fr", "en", "es"] }), "Hola, cómo estás");
  assert.deepEqual(sure.appels, ["auto"]);
  const libre = ia({ auto: { text: "Guten Tag", transcription_info: { language: "de", language_probability: 0.4 } } });
  assert.equal(await transcrireOctets({ AI: libre }, audio), "Guten Tag");
  assert.deepEqual(libre.appels, ["auto"]);
});

test("l'espagnol se reconnaît, le français et l'anglais aussi", () => {
  assert.equal(langue("Hola, ¿cómo estás? Quiero una villa con piscina."), "es");
  assert.equal(langue("Bonjour, je cherche une villa à Cologny."), "fr");
  assert.equal(langue("Hello, I am looking for a villa in Geneva."), "en");
});

test("la consigne de Greg règle la langue : la sienne, jamais l'allemand sur un mot ambigu", () => {
  assert.match(CONSIGNES_ANNONCES, /dans la langue du dernier message de la personne, en français, en anglais ou en espagnol/);
  assert.match(CONSIGNES_ANNONCES, /holas como estats/);
});

test("les trois langues de Greg sont transcrites en même temps, pas l'une après l'autre", async () => {
  let enCours = 0, max = 0;
  const AI = { run: async (_m, e) => {
    enCours++; max = Math.max(max, enCours);
    await new Promise((r) => setTimeout(r, 20));
    enCours--;
    return e.language ? { text: e.language, segments: [{ avg_logprob: e.language === "es" ? -0.1 : -1 }] } : { text: "?", transcription_info: { language: "de", language_probability: 0.5 } };
  } };
  assert.equal(await transcrireOctets({ AI }, audio, { autorisees: ["fr", "en", "es"] }), "es");
  assert.equal(max, 3);
});
