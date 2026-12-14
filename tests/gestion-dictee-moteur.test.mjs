// Le moteur de la dictée en direct (app/dictee.js, étape 6 de l'espace Notes), sans navigateur : un faux micro, un faux
// WebSocket et un faux temps. Le minuteur, le relais des sessions vers 4:50 sans perte, la découpe en morceaux à une
// pause, la mise au propre et son échec, le choix de Greg, le refus du micro et les erreurs du service.
//
// node tests/gestion-dictee-moteur.test.mjs (lancé par npm test)

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
await import(pathToFileURL(path.join(ICI, "..", "templates", "myproperties", "gestion", "app", "dictee.js")));
const { creer, minuteur, couperLong, TEXTES } = globalThis.Dictee;

let ok = 0, ko = 0;
function cas(nom, vrai) { if (vrai) { ok++; console.log("  ok   " + nom); } else { ko++; console.log("  ÉCHEC " + nom); } }
const vider = () => new Promise((r) => setImmediate(r));
const videTout = async () => { for (let i = 0; i < 5; i++) await vider(); };

// Le faux temps : les minuteries ne partent que quand l'essai avance l'horloge.
function fauxTemps() {
  let t = 0, n = 0;
  const file = [];
  return {
    maintenant: () => t,
    attendre: (f, ms) => { const id = ++n; file.push({ id, quand: t + ms, f }); return id; },
    annuler: (id) => { const i = file.findIndex((x) => x.id === id); if (i >= 0) file.splice(i, 1); },
    async avancer(ms) {
      const cible = t + ms;
      for (;;) {
        await videTout();
        file.sort((a, b) => a.quand - b.quand || a.id - b.id);
        const x = file[0];
        if (!x || x.quand > cible) break;
        file.shift(); t = x.quand; x.f();
      }
      t = cible;
      await videTout();
    },
  };
}

// Le faux service de transcription : chaque WebSocket ouvert, ce qu'il reçoit, et de quoi lui faire répondre.
let prises = [];
class FauxWS {
  constructor(adresse) { this.adresse = adresse; this.readyState = 0; this.recus = []; this.ferme = false; prises.push(this); }
  send(t) { this.recus.push(JSON.parse(t)); }
  close() { if (this.ferme) return; this.ferme = true; this.readyState = 3; queueMicrotask(() => this.onclose && this.onclose({})); }
  demarrer() { this.readyState = 1; this.dire({ message_type: "session_started", session_id: "s" + prises.indexOf(this) }); }
  dire(m) { this.onmessage && this.onmessage({ data: JSON.stringify(m) }); }
  partiel(t) { this.dire({ message_type: "partial_transcript", text: t }); }
  fige(t) { this.dire({ message_type: "committed_transcript", text: t }); }
  couper() { this.ferme = true; this.readyState = 3; this.onclose && this.onclose({}); }
  audio() { return this.recus.filter((m) => m.message_type === "input_audio_chunk" && !m.commit); }
  commits() { return this.recus.filter((m) => m.message_type === "input_audio_chunk" && m.commit); }
}

// Un banc : le moteur, ses doublures, et ce qu'il a fait.
function banc({ duree = 300, refus = null, ouvertures = [], propre = null } = {}) {
  const temps = fauxTemps();
  prises = [];
  const b = { temps, sessions: 0, nettoyes: [], morceauxSauves: 0, etats: [], capte: null, arrete: 0, paquets: 0, ouvertures: [...ouvertures], propre };
  b.moteur = creer({
    horloge: temps,
    WebSocket: FauxWS,
    capteur: (surAudio) => {
      if (refus) return Promise.reject(Object.assign(new Error("refus"), { name: refus }));
      b.capte = surAudio;
      return Promise.resolve({ arreter() { b.arrete++; } });
    },
    ouvrir: async () => {
      b.sessions++;
      const suite = b.ouvertures.shift();
      if (suite) throw suite;
      return { jeton: "j" + b.sessions, adresse: "wss://transcription.essai/v1?token=j" + b.sessions, mots: ["Marion Dubois", "Cologny"], duree };
    },
    propre: async (t) => { b.nettoyes.push(t); return b.propre ? b.propre(t) : "P[" + t + "]"; },
    surChange: (m) => { if (b.etats[b.etats.length - 1] !== m.etat) b.etats.push(m.etat); },
    surMorceau: () => { b.morceauxSauves++; },
  });
  b.parler = (k = 1) => { for (let i = 0; i < k; i++) { b.capte(new Int16Array(1600).fill(i + 1)); b.paquets++; } };
  return b;
}
const aEcoute = async (opts) => {
  const b = banc(opts);
  b.moteur.demarrer();
  await videTout();
  prises[0].demarrer();
  await videTout();
  return b;
};

console.log("Le minuteur");
cas("0:00, 0:42, 4:50, 59:59, 1:05:00", minuteur(0) === "0:00" && minuteur(42_000) === "0:42" && minuteur(290_000) === "4:50" && minuteur(3_599_000) === "59:59" && minuteur(3_900_000) === "1:05:00");
{
  const b = await aEcoute();
  await b.temps.avancer(42_000);
  const a = b.moteur.minuteur();
  await b.temps.avancer(270_000);
  cas("le minuteur suit l'écoute : 0:42, puis 5:12 après le relais", a === "0:42" && b.moteur.minuteur() === "5:12");
}

console.log("L'ouverture");
{
  const b = banc();
  const parti = b.moteur.demarrer();
  cas("le micro s'ouvre d'abord : état « ouverture », pas encore de session", parti && b.moteur.etat === "ouverture" && b.sessions === 0);
  await videTout();
  cas("puis une session, et le WebSocket de son adresse", b.sessions === 1 && prises.length === 1 && prises[0].adresse.endsWith("token=j1"));
  b.parler(5);
  cas("ce qui est dit avant que la session démarre attend", prises[0].recus.length === 0 && b.moteur.etat === "ouverture");
  prises[0].demarrer();
  await videTout();
  const r = prises[0].recus;
  cas("la session démarre : état « écoute »", b.moteur.etat === "ecoute");
  cas("les mots-clés partent en premier (update_keyterms)", r[0].message_type === "update_keyterms" && r[0].keyterms.join() === "Marion Dubois,Cologny");
  cas("puis les 5 paquets attendus, dans l'ordre, en PCM 16 kHz", r.length === 6 && r.slice(1).every((m, i) => m.sample_rate === 16000 && !m.commit && Buffer.from(m.audio_base_64, "base64").readInt16LE(0) === i + 1));
  b.parler(3);
  cas("ensuite l'audio part aussitôt", prises[0].audio().length === 8);
  cas("une deuxième pression ne relance rien", b.moteur.demarrer() === false && b.sessions === 1);
}

console.log("Le texte en direct");
{
  const b = await aEcoute();
  prises[0].partiel("euh rappeler Marion");
  cas("le provisoire s'affiche, rien n'est figé", b.moteur.provisoire() === "euh rappeler Marion" && b.moteur.texteGris() === "" && b.moteur.texteNet() === "");
  prises[0].fige("Euh rappeler Marion Dubois jeudi.");
  prises[0].partiel("pour la villa");
  cas("à la pause le texte se fige ; le provisoire suivant s'ajoute", b.moteur.texteGris() === "Euh rappeler Marion Dubois jeudi." && b.moteur.provisoire() === "pour la villa");
  cas("pas de mise au propre sous 4 000 caractères", b.nettoyes.length === 0);
}

console.log("La découpe en morceaux, à une pause");
{
  const b = await aEcoute();
  const phrase = (k) => `Phrase ${k} ` + "x".repeat(1000);
  for (let k = 1; k <= 3; k++) prises[0].fige(phrase(k));
  prises[0].partiel("y".repeat(2000));
  await videTout();
  cas("3 000 caractères figés et 2 000 provisoires : rien ne part (le provisoire n'est pas une pause)", b.nettoyes.length === 0);
  prises[0].fige(phrase(4));
  await videTout();
  cas("la pause qui passe 4 000 caractères envoie un morceau, et un seul", b.nettoyes.length === 1 && b.nettoyes[0] === [1, 2, 3, 4].map(phrase).join(" "));
  cas("le morceau propre compte comme net, le suite figée reste à part", b.moteur.texteNet() === "P[" + b.nettoyes[0] + "]" && b.moteur.texteGris() === "" && b.morceauxSauves === 1);
  for (let k = 5; k <= 9; k++) prises[0].fige(phrase(k));
  await videTout();
  cas("le morceau suivant part au passage des 4 000 suivants", b.nettoyes.length === 2 && b.nettoyes[1].startsWith("Phrase 5") && b.nettoyes[1].endsWith("x".repeat(1000)));
  cas("chaque appel reste sous 10 000 caractères", b.nettoyes.every((t) => t.length < 10000));
  cas("couperLong coupe à une fin de phrase, sous la borne", couperLong(("Une phrase assez longue. ").repeat(800)).every((t) => t.length <= 9000 && t.endsWith(".")));
}
{
  // Les morceaux partent l'un après l'autre : le second attend le premier.
  let finir;
  const b = await aEcoute({ propre: (t) => (t.startsWith("A") ? new Promise((r) => { finir = () => r("propre A"); }) : "propre B") });
  prises[0].fige("A" + "a".repeat(4100));
  await videTout();
  prises[0].fige("B" + "b".repeat(4100));
  await videTout();
  cas("un seul appel à la fois", b.nettoyes.length === 1);
  finir(); await videTout();
  cas("le second part après le premier, et le net garde l'ordre", b.nettoyes.length === 2 && b.moteur.texteNet() === "propre A propre B");
}

console.log("Le relais vers 4:50, sans coupure ni perte");
{
  const b = await aEcoute();
  b.parler(10);
  prises[0].fige("Début de la dictée.");
  await b.temps.avancer(289_000);
  cas("rien avant 4:50", b.sessions === 1 && prises.length === 1);
  await b.temps.avancer(1_000);
  cas("à 4:50, un nouveau jeton et une seconde session", b.sessions === 2 && prises.length === 2 && prises[1].adresse.endsWith("token=j2"));
  prises[0].partiel("la fin de la");
  b.parler(4);
  cas("tant que la seconde n'a pas démarré, l'audio va à la première", prises[0].audio().length === 14 && prises[1].recus.length === 0);
  prises[1].demarrer();
  await videTout();
  b.parler(6);
  cas("la seconde démarre : mots-clés, puis l'audio y passe", prises[1].recus[0].message_type === "update_keyterms" && prises[1].audio().length === 6 && prises[0].audio().length === 14);
  cas("la première reçoit la demande de figer (commit)", prises[0].commits().length === 1);
  cas("tout l'audio est parti, d'une session ou de l'autre", prises[0].audio().length + prises[1].audio().length === b.paquets);
  prises[1].fige("Et la suite dans la seconde.");
  prises[0].fige("la fin de la phrase.");
  await b.temps.avancer(500);
  cas("la première se ferme après avoir figé son reste", prises[0].ferme && !prises[1].ferme);
  cas("le texte des deux sessions reste dans l'ordre", b.moteur.texteGris() === "Début de la dictée. la fin de la phrase. Et la suite dans la seconde.");
  cas("l'écoute continue, le minuteur aussi", b.moteur.etat === "ecoute" && b.moteur.minuteur() === "4:50" && b.moteur.relais === 1);
  await b.temps.avancer(290_000);
  cas("la seconde session prend son propre relais à 4:50 de sa vie", b.sessions === 3 && prises.length === 3);
  prises[2].demarrer(); await videTout();
  await b.temps.avancer(3_000);
  cas("la session sans reste à figer se ferme aussi", prises[1].ferme && b.moteur.minuteur() === "9:43");
  for (let k = 0; k < 4; k++) { await b.temps.avancer(290_000); prises[prises.length - 1].demarrer(); await videTout(); }
  cas("une heure de plus, toujours en écoute, sans limite", b.moteur.etat === "ecoute" && b.moteur.relais === 6 && /^29:/.test(b.moteur.minuteur()));
}
{
  // La première ne répond jamais à la demande de figer : son provisoire est gardé.
  const b = await aEcoute();
  await b.temps.avancer(290_000);
  prises[0].partiel("mot en suspens");
  prises[1].demarrer(); await videTout();
  await b.temps.avancer(3_000);
  cas("sans réponse en 3 s, le provisoire de l'ancienne session est gardé tel quel", prises[0].ferme && b.moteur.texteGris() === "mot en suspens");
}
{
  // Le jeton du relais refusé (429), puis accordé.
  const b = await aEcoute();
  b.ouvertures.push(Object.assign(new Error("trop"), { statut: 429 }));
  await b.temps.avancer(290_000);
  cas("le jeton du relais refusé : l'écoute continue sur la première session", b.sessions === 2 && prises.length === 1 && b.moteur.etat === "ecoute");
  await b.temps.avancer(2_000);
  cas("nouvel essai 2 s plus tard, la seconde session s'ouvre", b.sessions === 3 && prises.length === 2);
}
{
  // La seconde session s'ouvre mal : l'écoute continue, un nouvel essai suit.
  const b = await aEcoute();
  await b.temps.avancer(290_000);
  prises[1].couper(); await videTout();
  cas("une seconde session fermée avant de démarrer ne coupe pas l'écoute", b.moteur.etat === "ecoute" && !prises[0].ferme);
  await b.temps.avancer(2_000);
  cas("et le relais repart", prises.length === 3);
}

console.log("L'arrêt et la mise au propre");
{
  const b = await aEcoute();
  b.parler(3);
  prises[0].fige("Euh rappeler Marion Dubois jeudi.");
  prises[0].partiel("plutôt en fin de journée");
  b.moteur.arreter();
  await videTout();
  cas("arrêt : état « propre », le micro se ferme", b.moteur.etat === "propre" && b.arrete === 1);
  cas("la session reçoit la demande de figer", prises[0].commits().length === 1);
  prises[0].fige("Plutôt en fin de journée.");
  await b.temps.avancer(500);
  cas("tout le texte part en un morceau", b.nettoyes.length === 1 && b.nettoyes[0] === "Euh rappeler Marion Dubois jeudi. Plutôt en fin de journée.");
  cas("texte posé, propre", b.moteur.etat === "pose" && b.moteur.raison === "stop" && b.moteur.texteFinal() === "P[Euh rappeler Marion Dubois jeudi. Plutôt en fin de journée.]");
  cas("le texte brut reste connu (pour « Annuler »)", b.moteur.texteBrut() === "Euh rappeler Marion Dubois jeudi. Plutôt en fin de journée.");
  cas("le minuteur s'arrête à l'arrêt", b.moteur.minuteur() === "0:00");
}
{
  const b = await aEcoute();
  b.moteur.arreter(); await b.temps.avancer(2_000);
  cas("rien dit : retour au repos, sans appel", b.moteur.etat === "repos" && b.nettoyes.length === 0 && b.moteur.erreur === "");
}

console.log("L'échec de la mise au propre : rien d'enregistré avant le choix");
{
  let panne = true;
  const b = await aEcoute({ propre: (t) => { if (panne) throw new Error("502"); return "OK[" + t + "]"; } });
  prises[0].fige("Un texte dicté.");
  b.moteur.arreter(); await b.temps.avancer(2_000);
  cas("échec : état « echec », en attente du choix", b.moteur.etat === "echec");
  cas("rien de propre, rien à enregistrer", b.moteur.texteNet() === "" && b.morceauxSauves === 0 && b.moteur.texteGris() === "Un texte dicté.");
  panne = false;
  await b.moteur.reessayer();
  cas("Réessayer : texte posé", b.moteur.etat === "pose" && b.moteur.texteFinal() === "OK[Un texte dicté.]");
}
{
  const b = await aEcoute({ propre: () => { throw new Error("502"); } });
  prises[0].fige("Garde-moi.");
  b.moteur.arreter(); await b.temps.avancer(2_000);
  b.moteur.garder();
  cas("Garder tel quel : le texte dicté, tel quel", b.moteur.etat === "pose" && b.moteur.raison === "garde" && b.moteur.texteFinal() === "Garde-moi.");
}
{
  const b = await aEcoute({ propre: () => { throw new Error("502"); } });
  prises[0].fige("Efface-moi.");
  b.moteur.arreter(); await b.temps.avancer(2_000);
  b.moteur.supprimer();
  cas("Supprimer : retour au repos, rien ne reste", b.moteur.etat === "repos" && b.moteur.texteFinal() === "");
}
{
  // Un morceau en échec pendant la dictée est retenté à l'arrêt ; les morceaux propres d'avant restent.
  let k = 0;
  const b = await aEcoute({ propre: (t) => { k++; if (k === 2) throw new Error("502"); return "P" + k; } });
  prises[0].fige("A".repeat(4100)); await videTout();
  prises[0].fige("B".repeat(4100)); await videTout();
  cas("pendant la dictée : le premier propre, le second en échec, gardé en gris", b.moteur.texteNet() === "P1" && b.moteur.texteGris() === "B".repeat(4100));
  b.moteur.arreter(); await b.temps.avancer(2_000);
  cas("à l'arrêt il est retenté, et passe", b.moteur.etat === "pose" && b.moteur.texteFinal() === "P1 P3");
}

console.log("Le micro refusé, et les erreurs du service");
{
  const b = banc({ refus: "NotAllowedError" });
  b.moteur.demarrer(); await videTout();
  cas("micro refusé : repos, erreur « refuse », aucune session demandée", b.moteur.etat === "repos" && b.moteur.erreur === "refuse" && b.sessions === 0);
}
{
  const b = banc({ ouvertures: [Object.assign(new Error("trop"), { statut: 429 })] });
  b.moteur.demarrer(); await videTout();
  cas("trop de dictées (429) : erreur « trop », le micro se referme", b.moteur.erreur === "trop" && b.moteur.etat === "repos" && b.arrete === 1);
}
{
  const b = banc({ ouvertures: [Object.assign(new Error("panne"), { statut: 502 })] });
  b.moteur.demarrer(); await videTout();
  cas("le service refuse (502) : erreur « panne »", b.moteur.erreur === "panne" && b.arrete === 1);
}
{
  const b = banc();
  b.moteur.demarrer(); await videTout();
  await b.temps.avancer(10_000);
  cas("sans réponse en 10 s : erreur « panne », la session fermée", b.moteur.erreur === "panne" && prises[0].ferme && b.arrete === 1);
}
{
  const b = banc();
  b.moteur.demarrer(); await videTout();
  prises[0].dire({ message_type: "auth_error", error: "jeton refusé" }); await videTout();
  cas("une erreur avant le démarrage : erreur « panne »", b.moteur.erreur === "panne" && b.moteur.etat === "repos");
}
{
  const b = await aEcoute();
  prises[0].fige("Le texte d'avant la coupure.");
  prises[0].partiel("et un bout");
  prises[0].couper(); await b.temps.avancer(2_000);
  cas("connexion coupée : la dictée s'arrête, le texte dicté (provisoire compris) est gardé et remis au propre", b.moteur.etat === "pose" && b.moteur.raison === "coupee" && b.nettoyes[0] === "Le texte d'avant la coupure. et un bout");
}
{
  const b = await aEcoute();
  prises[0].fige("Bonjour.");
  prises[0].dire({ message_type: "quota_exceeded", error: "quota" }); await b.temps.avancer(2_000);
  cas("une erreur du service pendant l'écoute : comme une coupure", b.moteur.raison === "coupee" && b.moteur.etat === "pose");
}
{
  const b = await aEcoute();
  prises[0].dire({ message_type: "commit_throttled", error: "trop de commits" });
  prises[0].dire({ message_type: "warning", warning: "rien" }); await videTout();
  cas("un avertissement ne coupe rien", b.moteur.etat === "ecoute" && !prises[0].ferme);
}
{
  const b = await aEcoute();
  prises[0].fige("Dicté avant de quitter.");
  b.moteur.couper("arriere-plan"); await b.temps.avancer(2_000);
  cas("la page quittée sur l'iPhone : la dictée s'arrête, le texte est gardé", b.moteur.raison === "arriere-plan" && b.moteur.texteFinal() === "P[Dicté avant de quitter.]" && b.arrete === 1);
}
{
  const b = banc();
  b.moteur.demarrer(); await videTout();
  b.moteur.couper("arriere-plan"); await videTout();
  prises[0].demarrer(); await videTout();
  cas("quitter pendant l'ouverture abandonne, sans écouter", b.moteur.etat === "repos" && b.moteur.erreur === "" && prises[0].ferme);
}

console.log("Les textes");
const tous = Object.values(TEXTES).join("\n");
cas("ni point médian, ni tiret long, ni nom de service", !/[·—]/.test(tous) && !/eleven|scribe|claude|anthropic|openai/i.test(tous));

console.log(`\n${ok} réussis, ${ko} échoués`);
if (ko) process.exit(1);
