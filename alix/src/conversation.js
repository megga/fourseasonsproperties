// Une conversation par numéro WhatsApp (Durable Object). Les messages reçus
// attendent 2,5 secondes pour être lus ensemble — un courtier envoie souvent
// ses photos une à une —, puis l'alarme les traite en un tour.
import { DurableObject } from "cloudflare:workers";
import { repondre } from "./agent.js";
import { compteDe, contexteAnnonces, outilAnnonces } from "./annonces.js";
import { envoyerTexte, marquerLu } from "./meta.js";
import { transcrire } from "./vocal.js";
import { composerMessage, dateLongue, jour } from "./message.js";
import { sansArtefacts } from "./typographie.js";

const REGROUPEMENT = 2500;
const INACTIVITE = 12 * 3600_000; // au-delà, une nouvelle conversation
const LONGUEUR = 80; // messages d'historique avant de repartir à neuf
const PAR_JOUR = 400; // messages traités par jour et par numéro
// WhatsApp retire « en train d'écrire » après 25 s : relancé toutes les 20 s.
const ECRIT = 20_000;
const SECOURS = "Je n'ai pas pu traiter votre demande. Réessayez dans un instant.";

const nouvelle = () => ({ historique: [], derniere: 0, annonces: { medias: [], aSupprimer: null, derniere: null, tour: 0 } });

export class Conversation extends DurableObject {
  // Appelé par le Worker pour chaque message reçu.
  async deposer(m) {
    const s = this.ctx.storage;
    const vus = (await s.get("vus")) ?? [];
    if (m.id && vus.includes(m.id)) return false; // Meta peut renvoyer un webhook
    if (m.id) await s.put("vus", [...vus, m.id].slice(-200));
    const attente = (await s.get("attente")) ?? [];
    attente.push({ id: m.id, texte: m.texte, joint: m.joint, vocal: m.vocal, media: m.media });
    await s.put("attente", attente);
    await s.put("numero", m.de);
    await s.setAlarm(Date.now() + REGROUPEMENT);
    return true;
  }

  async alarm() {
    const s = this.ctx.storage;
    const attente = (await s.get("attente")) ?? [];
    if (!attente.length) return;
    await s.put("attente", []);
    try {
      await this.traiter(attente);
    } finally {
      clearInterval(this.ecrit);
      this.ecrit = null;
    }
    if (((await s.get("attente")) ?? []).length) await s.setAlarm(Date.now() + REGROUPEMENT);
  }

  async traiter(attente) {
    const s = this.ctx.storage;
    const env = this.env;
    const numero = await s.get("numero");
    const compte = compteDe(env, numero);
    if (!compte) return; // le numéro a été retiré d'ANNONCES_COMPTES entre-temps
    const maintenant = new Date();
    let session = await s.get("session");
    if (!session || maintenant - session.derniere > INACTIVITE || session.historique.length > LONGUEUR) session = nouvelle();
    Object.assign(session.annonces, { compte, numero, tour: session.annonces.tour + 1 });

    const c = (await s.get("compteur")) ?? {};
    const n = (c.jour === jour(maintenant) ? c.n : 0) + attente.length;
    await s.put("compteur", { jour: jour(maintenant), n });
    if (n > PAR_JOUR) return;

    const dernier = attente.findLast((a) => a.id)?.id;
    if (dernier) {
      await marquerLu(env, dernier).catch((e) => console.error("WhatsApp", e.message));
      this.ecrit = setInterval(() => marquerLu(env, dernier).catch(() => {}), ECRIT);
    }
    for (const a of attente) {
      if (!a.vocal) continue;
      const dit = await transcrire(env, a.vocal).catch((e) => (console.error("vocal", e.message), ""));
      if (dit) Object.assign(a, { texte: dit, transcrit: true });
    }

    const texte = composerMessage(attente, session.annonces.medias);
    const avant = session.historique.length;
    session.historique.push({ role: "user", content: texte }, { role: "system", content: contexteAnnonces(session.annonces, maintenant, dateLongue) });
    let reponse = "";
    try {
      const r = await repondre({
        cle: env.DEEPSEEK_API_KEY,
        modele: env.MODELE,
        historique: session.historique,
        executer: (nom, e) => (console.log("outil", nom), outilAnnonces(env, nom, e, session.annonces)),
      });
      reponse = r.texte;
      if (!reponse) console.warn("réponse vide", r.arret);
    } catch (e) {
      console.error("DeepSeek", e.message);
      // Un tour interrompu ne laisse que le message de la personne.
      session.historique.length = avant;
      session.historique.push({ role: "user", content: texte });
    }
    await envoyerTexte(env, numero, sansArtefacts(reponse || SECOURS)).catch((e) => console.error("WhatsApp", e.message));
    session.derniere = Date.now();
    await s.put("session", session);
  }
}
