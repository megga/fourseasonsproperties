// L'initiative d'Alix, seulement à la demande : un rappel qu'on lui demande
// (« rappelle-moi jeudi de relancer M. X »), planifié par le SDK
// (schedule()), et le point qu'on lui demande (« fais-moi le point »).
// Jamais de message spontané, jamais de point automatique.
//
// WhatsApp n'accepte un message libre que dans les 24 heures qui suivent le
// dernier message de la personne. Au-delà, un rappel part par le modèle Meta
// MODELE_RAPPEL s'il est réglé et approuvé ; sinon, il attend le prochain
// message de la personne et part avant la réponse.
import { court, gestion } from "./gestion.js";
import { dateLongue } from "./message.js";

export const CONSIGNES_INITIATIVE = `

# Rappels et point
Tu ne prends l'initiative que si la personne te le demande : jamais de message de toi-même, jamais de point qu'on ne t'a pas demandé.
- « Rappelle-moi jeudi de relancer M. X » : rappeler, avec la date et l'heure de Genève (sans heure dite, 9 h) et ce qu'il faut rappeler, en quelques mots qui commencent par un verbe (« relancer M. X pour la villa de Cologny »). Puis redis le jour et l'heure en une phrase. Les rappels prévus sont dans le Contexte ; annuler_rappel en retire un, à la demande.
- « Fais-moi le point » : point, puis résume en quelques lignes ce qui demande une action, le plus urgent d'abord. Ne récite pas tout : ce qui est en ordre se dit en une phrase.`;

export const OUTILS_INITIATIVE = [
  {
    name: "rappeler",
    description: "Programme un rappel envoyé sur WhatsApp à la personne, à la date et l'heure de Genève voulues. Seulement à sa demande.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["quand", "quoi"],
      properties: {
        quand: { type: "string", description: "Date et heure de Genève, AAAA-MM-JJTHH:MM (ex. 2026-11-19T09:00)." },
        quoi: { type: "string", description: "Ce qu'il faut rappeler, en quelques mots qui commencent par un verbe." },
      },
    },
  },
  {
    name: "annuler_rappel",
    description: "Annule un rappel prévu, par son identifiant (dans le Contexte).",
    parameters: { type: "object", additionalProperties: false, required: ["id"], properties: { id: { type: "string" } } },
  },
  {
    name: "point",
    description: "Le point demandé par la personne : demandes du site des 7 derniers jours, ses annonces sans photo ou masquées, affaires en cours, rappels, clients en mémoire.",
    parameters: { type: "object", additionalProperties: false, properties: {} },
  },
];
export const NOMS_INITIATIVE = new Set(OUTILS_INITIATIVE.map((o) => o.name));

const FUSEAU = "Europe/Zurich";
const HORIZON = 366 * 86_400_000;

// L'écart de Genève avec UTC à un instant donné, en millisecondes.
function decalage(t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: FUSEAU, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(t).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(t / 1000) * 1000;
}

/** « 2026-11-19T09:00 », heure de Genève, en instant ; sans heure, 9 h. */
export function depuisGeneve(texte) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?/.exec(String(texte || "").trim());
  if (!m) throw new Error("date illisible : AAAA-MM-JJTHH:MM, heure de Genève");
  const local = Date.UTC(+m[1], +m[2] - 1, +m[3], m[4] === undefined ? 9 : +m[4], m[5] === undefined ? 0 : +m[5]);
  let t = local - decalage(local);
  t = local - decalage(t); // au changement d'heure
  return new Date(t);
}

/** Le texte du rappel, tel qu'il part. */
export const texteRappel = (quoi) => `Rappel, comme vous me l'aviez demandé : ${court(quoi, 500).replace(/[.\s]+$/, "")}.`;

/** Les rappels prévus, pour le Contexte. */
export function contexteRappels(taches) {
  const rappels = taches.filter((t) => t.callback === "rappel").sort((a, b) => a.time - b.time);
  if (!rappels.length) return "";
  return `Rappels prévus : ${rappels.map((t) => `${dateLongue(new Date(t.time * 1000))}, ${t.payload?.quoi} (id ${t.id})`).join(" ; ")}.`;
}

/** Programme un rappel ; `agent` porte schedule(). */
export async function rappeler(agent, e, maintenant = Date.now()) {
  const quoi = court(e.quoi, 500);
  if (quoi.length < 3) throw new Error("rien à rappeler");
  const quand = depuisGeneve(e.quand);
  if (quand.getTime() <= maintenant + 60_000) throw new Error("cette date est déjà passée");
  if (quand.getTime() > maintenant + HORIZON) throw new Error("au plus un an à l'avance");
  const t = await agent.schedule(quand, "rappel", { quoi });
  return `Rappel prévu ${dateLongue(quand)} (id ${t.id}) : « ${quoi} ».`;
}

export async function annulerRappel(agent, id) {
  const t = (await agent.listSchedules()).find((x) => x.id === String(id) && x.callback === "rappel");
  if (!t) throw new Error(`pas de rappel ${id}`);
  await agent.cancelSchedule(t.id);
  return `Rappel annulé : « ${t.payload?.quoi} ».`;
}

const jourCourt = (ms) => new Intl.DateTimeFormat("fr-CH", { timeZone: FUSEAU, weekday: "long", day: "numeric", month: "long" }).format(ms);

/** Le point, en données brutes qu'Alix résume. */
export async function point({ env, compte, demandes, memoire, taches, maintenant = Date.now() }) {
  const parties = [];
  const recentes = (demandes || []).filter((d) => maintenant - Date.parse(d.recue) < 7 * 86_400_000);
  parties.push(
    recentes.length
      ? `Demandes d'information du site, 7 derniers jours (${recentes.length}) :\n${recentes.map((d) => `- ${jourCourt(Date.parse(d.recue))}, ${d.nom}, ${d.bien || "le site"}${d.livree ? "" : " (pas encore transmise)"}`).join("\n")}`
      : "Demandes d'information du site, 7 derniers jours : aucune."
  );
  try {
    const r = await gestion(env, compte, "GET", "/resume");
    const miennes = r.annonces.filter((a) => !r.moi?.courtier || a.courtier === r.moi.courtier);
    const sansPhoto = miennes.filter((a) => !a.masquee && !a.photos);
    const masquees = miennes.filter((a) => a.masquee);
    parties.push(`Annonces (${miennes.length}${r.moi?.courtier ? ", les siennes" : ""}) : ${sansPhoto.length ? `sans photo, donc pas en ligne : ${sansPhoto.map((a) => `${a.titre}, ${a.localite} (${a.slug})`).join(" ; ")}` : "toutes ont leurs photos"}. ${masquees.length ? `Masquées : ${masquees.map((a) => `${a.titre}, ${a.localite} (${a.slug})`).join(" ; ")}.` : "Aucune masquée."}`);
  } catch (e) {
    parties.push(`Annonces : la gestion n'a pas répondu (${court(e.message)}).`);
  }
  const souvenirs = memoire.tous();
  const enCours = souvenirs.filter((s) => s.sujet === "en cours");
  parties.push(enCours.length ? `Affaires en cours (mémoire) :\n${enCours.map((s) => `- ${s.texte} (souvenir ${s.id})`).join("\n")}` : "Affaires en cours (mémoire) : aucune.");
  const rappels = contexteRappels(taches);
  parties.push(rappels || "Rappels prévus : aucun.");
  const clients = souvenirs.filter((s) => s.sujet === "client");
  if (clients.length) parties.push(`Clients en mémoire (${clients.length}) :\n${clients.slice(0, 20).map((s) => `- ${s.texte} (souvenir ${s.id})`).join("\n")}\nPour chacun dont les critères sont clairs, chercher_biens avec ses critères avant de résumer : dis quel bien lui correspond, s'il y en a un.`);
  return parties.join("\n\n");
}
