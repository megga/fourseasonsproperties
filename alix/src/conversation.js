// Une conversation par numéro WhatsApp : un agent du Cloudflare Agents SDK,
// c'est-à-dire un Durable Object avec sa base SQL et ses tâches planifiées.
// Les messages reçus attendent environ 2,5 secondes pour être lus ensemble
// (un courtier envoie souvent ses photos une à une), puis une tâche planifiée
// les traite en un tour. L'alarme du Durable Object appartient au SDK : on ne
// la pose jamais soi-même, on passe par schedule().
import { lireCles, lireTables } from "./export-lecture.js";
import { Agent } from "agents";
import { claudeDe, repondre } from "./agent.js";
import { CONSIGNES_ANNONCES, OUTILS_ANNONCES, compteDe, contexteAnnonces, outilAnnonces } from "./annonces.js";
import { CONSIGNES_MEMOIRE, Memoire, NOMS_MEMOIRE, OUTILS_MEMOIRE } from "./memoire.js";
import { oublier, rappelFil, resumerFil } from "./fil.js";
import { CONSIGNES_REGLES, NOMS_REGLES, OUTILS_REGLES, Regles } from "./regles.js";
import { contexteInitiatives, rapprocher } from "./rapprochement.js";
import { gestion } from "./gestion.js";
import { CHARGE_MESSAGE, annoncerMessage } from "./annoncer.js";
import { CONSIGNES_CARNET, NOMS_CARNET, OUTILS_CARNET, outilCarnet } from "./carnet-greg.js";
import { comparer } from "./carnet.js";
import { CONSIGNES_ZONES, NOMS_ZONES, OUTILS_ZONES, contexteZones, executerZone, outilZones } from "./zones.js";
import { CONSIGNES_ACCES } from "./acces.js";
import { consignesCapacites } from "./capacites.js";
import { CONSIGNES_VIDEOS } from "./videos.js";
import { CONSIGNES_CARROUSEL } from "./carrousel.js";
import { CONSIGNES_FORMULAIRE } from "./formulaire.js";
import { CONSIGNES_MARCHE, NOMS_MARCHE, OUTILS_MARCHE, contexteVeilles } from "./marche.js";
import { executerVeille, outilMarche } from "./veille.js";
import { CONSIGNES_RECHERCHE, OUTIL_RECHERCHE, chercherBiens } from "./recherche.js";
import { CONSIGNES_INITIATIVE, NOMS_INITIATIVE, OUTILS_INITIATIVE, annulerRappel, contexteRappels, point, rappeler, texteRappel } from "./initiative.js";
import { CHARGE, FENETRE, contexteDemandes, livrerDemande, livrerTextes } from "./demandes.js";
import { CONSIGNES_BLOQUES, NOMS_BLOQUES, OUTILS_BLOQUES, outilBloques } from "./bloques.js";
import { CONSIGNES_CLIENTS, NOMS_CLIENTS, OUTILS_CLIENTS, outilClients } from "./clients.js";
import { CHARGE_ACCORD, CONSIGNES_PARTENAIRES, NOMS_PARTENAIRES, OUTILS_PARTENAIRES, appliquerRegle, contextePartenaires, executerChoix, lireChoix, outilPartenaires, transmettreAGreg } from "./partenaires/greg.js";
import { conversationVisiteurDe, registreDe } from "./joindre.js";
import { CONSIGNES_VISITEURS_GREG, OUTIL_REPONDRE_VISITEUR, contexteVisiteurs, livrerVisiteur, texteVisiteur } from "./visiteurs/greg.js";
import { envoyerAudio, envoyerModele, envoyerTexte, marquerLu, televerserMedia } from "./meta.js";
import { ecouterVocal } from "./vocal.js";
import { lirePhotos } from "./lecture-photos.js";
import { consigneHumeur } from "./humeur.js";
import { aEcrire, dire, sePrete, voixDisponible } from "./voix.js";
import { pourLaVoix } from "./oral.js";
import { ECART, OEIL, choisirReaction, reactionsDuTour } from "./reaction.js";
import { composerMessage, dateLongue, jour } from "./message.js";
import { pourWhatsApp, sansArtefacts } from "./typographie.js";

// En secondes : le SDK arrondit à la seconde, le tour part donc entre 2 et 3 s.
const REGROUPEMENT = 3;
const CHARGE_VOCAL = "vocal"; // la charge du bouton du modèle fsp_vocal
const INACTIVITE = 12 * 3600_000; // au-delà, une nouvelle conversation
const LONGUEUR = 80; // messages d'historique avant de repartir à neuf
const PAR_JOUR = 400; // messages traités par jour et par numéro
// WhatsApp retire « en train d'écrire » après 25 s : relancé toutes les 20 s.
const ECRIT = 20_000;
const POIDS_SESSION = 1_500_000; // caractères, sous la limite de 2 Mo d'une valeur stockée
const dateCourte = (ms) => new Intl.DateTimeFormat("fr-CH", { timeZone: "Europe/Zurich", day: "numeric", month: "long" }).format(ms);
const SECOURS = "Je n'ai pas pu traiter ta demande. Réessaie dans un instant.";
// Après un vocal, la réponse écrite ne suit que sur demande (Julien,
// 12.11.2026 : « si j'envoie un vocal, vocal seul ») : « envoie-le par écrit »,
// ou un oui à la proposition faite dans le vocal précédent.
const PAR_ECRIT = /\b(?:par|en) [ée]crit\b|\b[ée]cri(?:s|vez)[- ]?(?:le|la|les|moi)\b|\ben texte\b|\btexto\b|\bin writing\b|\bwrite (?:it|that|them) (?:down|out)?|\btext (?:me|it)\b/i;
const OUI = /^\W*(?:oui|ouais|volontiers|vas-y|allez-y|d'accord|ok|okay|avec plaisir|yes|yeah|sure|please)\b/i;
const OFFRE_ECRIT = /(?:par [ée]crit|in writing)[^.!?]*\?/i;

// Ce qu'Alix envoie à un outil, pour les journaux du Worker : chaque texte
// raccourci, jamais un mot de passe (retrouver ce qui s'est passé, comme pour
// « Annières, Greg, Julien »).
// Ni les coordonnées des clients et des propriétaires (clients.js).
const SECRET = /mot_?de_?passe|password|motdepasse|cle|token|telephone|email|postale|contact/i;
export function journalOutil(e) {
  const court = (v) => (typeof v === "string" ? (v.length > 160 ? `${v.slice(0, 160)}…` : v) : v);
  const propre = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, SECRET.test(k) ? "(masqué)" : v && typeof v === "object" && !Array.isArray(v) ? propre(v) : Array.isArray(v) ? v.slice(0, 12).map(court) : court(v)]));
  return JSON.stringify(propre(e)).slice(0, 1500);
}

const nouvelle = () => ({ historique: [], derniere: 0, annonces: { medias: [], aConfirmer: null, derniere: null, tour: 0 } });

export class Conversation extends Agent {
  /** L'export vers le socle (export.js) : en lecture seule. */
  async exporter() {
    return { ...lireTables(this, ["souvenirs", "regles"]), ...(await lireCles(this, ["fil", "filBrut", "veilles", "zones", "entrant"])) };
  }

  // Au réveil : des messages restés en attente sans tâche pour les lire (une
  // alarme posée avant le passage au SDK, par exemple) sont lus maintenant.
  async onStart() {
    if (!((await this.ctx.storage.get("attente")) ?? []).length) return;
    const taches = await this.listSchedules();
    if (!taches.some((t) => t.callback === "lireAttente")) await this.regrouper();
  }

  // Repousse la lecture des messages : la tâche précédente est annulée.
  async regrouper() {
    const s = this.ctx.storage;
    const avant = await s.get("regroupement");
    if (avant) await this.cancelSchedule(avant);
    const tache = await this.schedule(REGROUPEMENT, "lireAttente");
    await s.put("regroupement", tache.id);
  }

  // Appelé par le Worker pour chaque message reçu.
  async deposer(m) {
    const s = this.ctx.storage;
    const vus = (await s.get("vus")) ?? [];
    if (m.id && vus.includes(m.id)) return false; // Meta peut renvoyer un webhook
    if (m.id) await s.put("vus", [...vus, m.id].slice(-200));
    // Le dernier message de la personne ouvre 24 heures de messages libres.
    await s.put("entrant", m.envoye || Date.now());
    const attente = (await s.get("attente")) ?? [];
    attente.push({ id: m.id, texte: m.texte, joint: m.joint, vocal: m.vocal, media: m.media, bouton: m.bouton, choix: m.choix, formulaire: m.formulaire });
    await s.put("attente", attente);
    await s.put("numero", m.de);
    await this.regrouper();
    return true;
  }

  // Une demande d'information du site, pour le courtier de ce numéro (demandes.js).
  async demande(item) {
    const s = this.ctx.storage;
    const liste = (await s.get("demandes")) ?? [];
    if (liste.some((d) => d.id === item.id)) return "deja";
    if (!(await s.get("numero"))) await s.put("numero", item.numero);
    const ouverte = Date.now() - ((await s.get("entrant")) ?? 0) < FENETRE;
    const etat = await livrerDemande(this.env, item.numero, item, ouverte);
    await s.put("demandes", [...liste, { ...item, livree: etat === "livree" }].slice(-20));
    return etat;
  }

  // Un rappel demandé par la personne (outil rappeler), à son heure. Dans les
  // 24 heures de WhatsApp, un message libre ; au-delà, le modèle Meta
  // MODELE_RAPPEL s'il est réglé ; sinon, il attend son prochain message.
  async rappel(payload) {
    const s = this.ctx.storage;
    const env = this.env;
    const numero = await s.get("numero");
    const quoi = String(payload?.quoi || "");
    if (!numero || !quoi) return;
    if (Date.now() - ((await s.get("entrant")) ?? 0) < FENETRE) {
      try {
        await envoyerTexte(env, numero, sansArtefacts(texteRappel(quoi)));
        return;
      } catch (e) {
        console.error("rappel, message libre refusé", e.message);
      }
    }
    if (env.MODELE_RAPPEL) {
      try {
        await envoyerModele(env, numero, env.MODELE_RAPPEL, env.MODELE_LANGUE || "fr", [sansArtefacts(quoi)]);
        return;
      } catch (e) {
        console.error("rappel, modèle refusé", e.message);
      }
    }
    console.warn("rappel en attente du prochain message");
    await s.put("rappelsDus", [...((await s.get("rappelsDus")) ?? []), quoi].slice(-20));
  }

  /**
   * Un vocal à faire dire par Alix, à la demande de Julien (entree.js, /vocal) :
   * jamais en texte (Julien, 13.11.2026 : « en vocal, pas en texte »). Dans les
   * 24 heures, il part tout de suite ; sinon il attend le prochain message de la
   * personne, et le modèle des rappels lui annonce qu'un vocal l'attend. Il
   * rejoint l'historique, pour qu'Alix sache de quoi on lui parle ensuite.
   */
  async vocal(numero, texte) {
    const s = this.ctx.storage;
    const env = this.env;
    if (!(await s.get("numero"))) await s.put("numero", numero);
    if (!voixDisponible(env)) return "pas de voix configurée";
    if (Date.now() - ((await s.get("entrant")) ?? 0) < FENETRE && (await this.parler(numero, texte))) {
      await this.vocalDansHistorique(texte);
      return "parti";
    }
    await s.put("vocauxDus", [...((await s.get("vocauxDus")) ?? []), texte].slice(-5));
    // Le modèle « Écouter le message » (fsp_vocal) : son bouton rouvre les 24 heures, et le vocal part aussitôt.
    // À défaut (pas encore approuvé, refusé), le modèle des rappels.
    const annonce = async () => {
      if (env.MODELE_VOCAL) {
        try {
          return void (await envoyerModele(env, numero, env.MODELE_VOCAL, env.MODELE_LANGUE || "fr", ["Alix"], CHARGE_VOCAL));
        } catch (e) {
          console.error("vocal, modèle fsp_vocal refusé", e.message);
        }
      }
      if (env.MODELE_RAPPEL) await envoyerModele(env, numero, env.MODELE_RAPPEL, env.MODELE_LANGUE || "fr", ["un message vocal d'Alix t'attend, réponds pour l'écouter"]);
    };
    await annonce().catch((e) => console.error("vocal, modèle refusé", e.message));
    return "attente";
  }

  async vocalDansHistorique(texte) {
    const s = this.ctx.storage;
    const session = (await s.get("session")) ?? nouvelle();
    if (!session.historique.length) session.historique.push({ role: "user", content: "[Alix prend la parole d'elle-même, à la demande de Julien.]" });
    session.historique.push({ role: "assistant", content: `[Message vocal envoyé :] ${texte}` });
    session.derniere = Date.now();
    await s.put("session", session);
  }

  // Une demande d'un partenaire de Greg (partenaires/), pour ce numéro : la
  // liste à choix dans les 24 heures, sinon le modèle, sinon au prochain message.
  // Si Greg a donné une règle pour ce partenaire, elle s'applique, et il n'en
  // reçoit que la note (gardée pour son prochain message hors des 24 heures).
  async demandePartenaire(id, numero) {
    const s = this.ctx.storage;
    if (!(await s.get("numero"))) await s.put("numero", numero);
    const ouverte = Date.now() - ((await s.get("entrant")) ?? 0) < FENETRE;
    const note = await appliquerRegle(this.env, numero, id);
    if (note) {
      if (ouverte) {
        try {
          await envoyerTexte(this.env, numero, sansArtefacts(note));
          return "regle";
        } catch (e) {
          console.error("partenaire, note refusée", e.message);
        }
      }
      await s.put("notesPartenaires", [...((await s.get("notesPartenaires")) ?? []), note].slice(-20));
      await annoncerMessage(this.env, numero, "une demande d'un partenaire a été traitée selon ta règle, réponds pour le détail");
      return "regle";
    }
    const etat = await transmettreAGreg(this.env, numero, id, ouverte);
    if (etat === "attente") await s.put("partenairesDus", [...((await s.get("partenairesDus")) ?? []).filter((x) => x !== id), id].slice(-20));
    return etat;
  }

  // Un visiteur (visiteurs/) : la fiche d'un nouveau contact, ou une question
  // qu'Alix ne peut pas trancher. Sur le WhatsApp de Greg dans les 24 heures,
  // sinon le modèle, et le tout part à son prochain message.
  async visiteur(item) {
    const s = this.ctx.storage;
    if (!(await s.get("numero"))) await s.put("numero", item.greg);
    const ouverte = Date.now() - ((await s.get("entrant")) ?? 0) < FENETRE;
    const etat = await livrerVisiteur(this.env, item.greg, item, ouverte);
    const liste = (await s.get("visiteurs")) ?? [];
    await s.put("visiteurs", [...liste, { ...item, recu: Date.now(), livree: etat === "livree" }].slice(-30));
    return etat;
  }

  // La réponse de Greg à la question d'un visiteur (repondre_visiteur).
  async repondreVisiteur(e) {
    const s = this.ctx.storage;
    const liste = (await s.get("visiteurs")) ?? [];
    const id = String(e.question || "").trim().toUpperCase();
    // Par sa question, sinon par son nom ou son numéro (un visiteur dont Greg a la fiche) : le plus récent.
    const mot = String(e.visiteur || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    const chiffres = mot.replace(/\D/g, "");
    const parQui = (x) => mot && (`${x.nom || ""}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(mot) || (chiffres.length > 5 && x.numero.replace(/\D/g, "").endsWith(chiffres)));
    const q = id ? liste.find((x) => x.genre === "question" && x.id === id) : liste.findLast(parQui);
    if (!q) return id ? `Aucune question de visiteur n'a l'identifiant ${id}.` : `Aucun visiteur ne correspond à « ${e.visiteur || ""} » : le Contexte donne leurs noms.`;
    if (!id && !e.clore) {
      const message = String(e.message || "").trim();
      if (!message) throw new Error("le message pour le visiteur manque");
      const r = await (await conversationVisiteurDe(this.env, q.numero)).relayer({ id: null, texte: message });
      return r === "livree" ? `Message transmis à ${q.nom || q.numero}.` : `${q.nom || "Le visiteur"} n'a plus écrit depuis 24 heures : WhatsApp ne me laisse plus lui écrire. Greg peut le faire lui-même : https://wa.me/${q.numero.replace(/\D/g, "")}`;
    }
    // Déjà répondue : un complément de Greg (« précise-lui que c'est le 21 ») part quand même.
    if (q.repondu && e.clore) return `Question ${id} déjà close.`;
    if (!e.clore) {
      const message = String(e.message || "").trim();
      if (!message) throw new Error("le message pour le visiteur manque");
      const r = await (await conversationVisiteurDe(this.env, q.numero)).relayer({ id: q.id, texte: message });
      if (r !== "livree") return `${q.nom || "Le visiteur"} n'a plus écrit depuis 24 heures : WhatsApp ne me laisse plus lui répondre. Greg peut lui écrire lui-même : https://wa.me/${q.numero.replace(/\D/g, "")}`;
    }
    // Greg s'en charge : le visiteur n'est plus prévenu de son silence (visiteurs/suivi.js).
    if (e.clore && q.id) await (await conversationVisiteurDe(this.env, q.numero)).prise({ id: q.id }).catch((x) => console.error("visiteur", x.message));
    const complement = Boolean(q.repondu);
    q.repondu = Date.now();
    await s.put("visiteurs", liste);
    return e.clore ? `Question ${id} close : rien n'est parti, Greg s'en charge.` : `${complement ? "Complément" : "Réponse"} transmis${complement ? "" : "e"} à ${q.nom || q.numero}.`;
  }

  // Une veille du marché demandée par la personne (veille.js).
  async veille(payload) {
    await executerVeille(this, payload);
  }

  // Une semaine de suivi d'une zone (zones.js).
  async zone(payload) {
    await executerZone(this, payload);
  }

  // Un bien vient d'entrer en ligne (le site le signale, entree.js → /bien) :
  // le rapprochement avec les clients en mémoire se fait juste après.
  async signalerBien(numero, reference) {
    const s = this.ctx.storage;
    if (!(await s.get("numero"))) await s.put("numero", numero);
    await this.schedule(3, "rapprocherBien", { reference: String(reference).slice(0, 40) });
  }

  // La tâche planifiée par signalerBien (rapprochement.js).
  async rapprocherBien(payload) {
    const s = this.ctx.storage;
    const env = this.env;
    const numero = await s.get("numero");
    const compte = compteDe(env, numero);
    if (!numero || !compte || !payload?.reference) return;
    const memoire = new Memoire(this.sql.bind(this), env);
    // Dans les 24 heures, le message part ; sinon il attend son prochain message, et le modèle des rappels l'annonce.
    const envoyer = async (texte) => {
      const t = sansArtefacts(texte);
      if (Date.now() - ((await s.get("entrant")) ?? 0) < FENETRE) {
        try {
          return void (await envoyerTexte(env, numero, t));
        } catch (e) {
          console.error("rapprochement, message libre refusé", e.message);
        }
      }
      await s.put("envoisDus", [...((await s.get("envoisDus")) ?? []), { texte: t, apercu: false }].slice(-20));
      await annoncerMessage(env, numero, "un nouveau bien pourrait intéresser tes clients, réponds pour le détail");
    };
    await rapprocher(this, payload.reference, { memoire, gestion, compte, envoyer }).catch((e) => console.error("rapprochement", e.message));
  }

  // La tâche planifiée par regrouper().
  async lireAttente() {
    const s = this.ctx.storage;
    const attente = (await s.get("attente")) ?? [];
    if (!attente.length) return;
    await s.put("attente", []);
    try {
      await this.traiter(attente);
    } finally {
      clearInterval(this.ecrit);
      this.ecrit = null;
      await this.reactions?.finir();
      this.reactions = null;
    }
    if (((await s.get("attente")) ?? []).length) await this.regrouper();
  }

  async traiter(recus) {
    let attente = recus;
    const s = this.ctx.storage;
    const env = this.env;
    const numero = await s.get("numero");
    const compte = compteDe(env, numero);
    if (!compte) return; // le numéro a été retiré d'ANNONCES_COMPTES entre-temps
    const maintenant = new Date();
    let session = await s.get("session");
    // L'historique repart à neuf après 12 heures sans message, ou s'allège quand il
    // est trop long ; ce qui s'y disait rejoint le fil (fil.js), relu à chaque message.
    if (!session) session = nouvelle();
    else if (maintenant - session.derniere > INACTIVITE) {
      await oublier(s, session.historique);
      session = nouvelle();
    } else if (session.historique.length > LONGUEUR) session.historique = await oublier(s, session.historique, 4);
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
    // Le coup d'œil si le tour traîne, et parfois une réaction d'humeur (reaction.js).
    this.reactions = reactionsDuTour(env, numero, env.REACTIONS === "oui" ? dernier : null, { delai: Number(env.REACTION_DELAI) || OEIL });
    this.reactions.armer();
    // Les demandes d'information pas encore livrées partent maintenant que la
    // conversation est rouverte ; le bouton « Voir la réponse » renvoie la sienne.
    const demandes = (await s.get("demandes")) ?? [];
    const touchees = attente.filter((a) => a.bouton?.startsWith(CHARGE)).map((a) => a.bouton.slice(CHARGE.length));
    const aLivrer = demandes.filter((d) => !d.livree || touchees.includes(d.id));
    for (const d of aLivrer) {
      await livrerTextes(env, numero, d).then(() => (d.livree = true)).catch((e) => console.error("demande", e.message));
    }
    if (aLivrer.length) await s.put("demandes", demandes);
    // Les fiches et questions des visiteurs gardées hors des 24 heures.
    const visiteurs = (await s.get("visiteurs")) ?? [];
    const visiteursDus = visiteurs.filter((v) => !v.livree);
    for (const v of visiteursDus) {
      await envoyerTexte(env, numero, sansArtefacts(texteVisiteur(v))).then(() => (v.livree = true)).catch((e) => console.error("visiteur", e.message));
    }
    if (visiteursDus.length) await s.put("visiteurs", visiteurs);
    // Les vocaux gardés hors des 24 heures partent d'abord, en vocal seulement.
    const vocaux = (await s.get("vocauxDus")) ?? [];
    if (vocaux.length) {
      await s.put("vocauxDus", []);
      for (const t of vocaux) {
        // Dans l'historique du tour (déjà ouvert) : la réponse qui suit sait ce qui vient d'être dit.
        if (await this.parler(numero, t)) session.historique.push({ role: "user", content: "[Alix prend la parole d'elle-même, à la demande de Julien.]" }, { role: "assistant", content: `[Message vocal envoyé :] ${t}` });
        else await s.put("vocauxDus", [...((await s.get("vocauxDus")) ?? []), t]);
      }
    }
    // Les rappels échus hors des 24 heures partent avant la réponse.
    const dus = (await s.get("rappelsDus")) ?? [];
    if (dus.length) {
      await s.put("rappelsDus", []);
      for (const quoi of dus) await envoyerTexte(env, numero, sansArtefacts(texteRappel(quoi))).catch((e) => console.error("rappel", e.message));
    }
    // Les nouveautés d'une veille tombées hors des 24 heures aussi.
    const envois = (await s.get("envoisDus")) ?? [];
    if (envois.length) {
      await s.put("envoisDus", []);
      for (const m of envois) await envoyerTexte(env, numero, m.texte ?? m, m.apercu ?? false).catch((e) => console.error("veille", e.message));
    }
    // Les demandes des partenaires : celles qui attendaient son message, celle
    // dont il touche le bouton du modèle ; puis les choix touchés dans les
    // listes, exécutés sans DeepSeek.
    const accords = attente.filter((a) => a.bouton?.startsWith(CHARGE_ACCORD)).map((a) => a.bouton.slice(CHARGE_ACCORD.length));
    const notes = (await s.get("notesPartenaires")) ?? [];
    if (notes.length) {
      await s.put("notesPartenaires", []);
      for (const n of notes) await envoyerTexte(env, numero, sansArtefacts(n)).catch((e) => console.error("note partenaire", e.message));
    }
    const dusPartenaires = [...new Set([...((await s.get("partenairesDus")) ?? []), ...accords])];
    if (dusPartenaires.length && env.PARTENAIRES) {
      await s.put("partenairesDus", []);
      for (const id of dusPartenaires) await transmettreAGreg(env, numero, id, true).catch((e) => console.error("partenaire", e.message));
    }
    const choix = attente.map((a) => lireChoix(a.choix)).filter(Boolean)
      .filter((c, i, t) => t.findIndex((x) => x.id === c.id && x.rang === c.rang) === i);
    for (const c of choix) {
      const dit = env.PARTENAIRES ? (await executerChoix(env, { numero, compte }, c.id, c.rang, c.option)).texte : "Le registre des partenaires n'est pas configuré.";
      await envoyerTexte(env, numero, sansArtefacts(dit)).catch((e) => console.error("WhatsApp", e.message));
    }
    // Le bouton « Écouter le message » : le vocal est déjà parti plus haut, rien d'autre à dire.
    const gere = (a) => a.bouton?.startsWith(CHARGE) || a.bouton?.startsWith(CHARGE_ACCORD) || a.bouton === CHARGE_VOCAL || a.bouton === CHARGE_MESSAGE || lireChoix(a.choix);
    if (attente.every(gere)) return; // seulement des boutons ou des choix : rien d'autre à dire
    attente = attente.filter((a) => !gere(a));

    // Le temps de chaque étape d'un vocal, dans les journaux, pour savoir où il passe.
    const t0 = Date.now(), temps = {};
    for (const a of attente) {
      if (!a.vocal) continue;
      const { texte: dit, humeur } = await ecouterVocal(env, a.vocal, { autorisees: ["fr", "en", "es"] }).catch((e) => (console.error("vocal", e.message), {}));
      if (dit) Object.assign(a, { texte: dit, transcrit: true, humeur });
    }
    temps.ecoute = Date.now() - t0;

    const vocal = attente.some((a) => a.transcrit);
    // L'humeur du dernier vocal (humeur.js) : la réponse et la voix s'y accordent.
    const humeur = attente.findLast((a) => a.humeur)?.humeur ?? null;
    const entendu = attente.map((x) => x.texte).filter(Boolean).join(" ");
    const ecrit = vocal && (PAR_ECRIT.test(entendu) || (session.annonces.offreEcrit === true && OUI.test(entendu)));
    // Gemini juge, pendant que Claude répond, si le message appelle une réaction ; pas deux de suite.
    const depuisReaction = (await s.get("depuisReaction")) ?? ECART;
    const humeurReaction = env.REACTIONS === "oui" && depuisReaction >= ECART && entendu
      ? choisirReaction(env, { texte: entendu, humeur }).then((emoji) => this.reactions?.humeur(emoji))
      : null;
    // Pas de cartes dans un vocal, sauf l'écrit demandé (carrousel.js).
    session.annonces.vocalSeul = vocal && !ecrit;
    const consigneVocal = ecrit ? "\n[La personne veut le détail par écrit : donne-le en entier et bien présenté ; il partira aussi par écrit, après le vocal.]" : "\n[Ta réponse sera dite dans un message vocal : va à l'essentiel, comme au téléphone.]";
    // Les photos reçues sont lues (lecture-photos.js) : Alix sait ce qu'on y voit.
    await lirePhotos(env, attente.map((x) => x.media).filter(Boolean));
    const texte = composerMessage(attente, session.annonces.medias) + (vocal ? consigneVocal : "") + (consigneHumeur(humeur) ? `\n${consigneHumeur(humeur)}` : "");
    const avant = session.historique.length;
    const partenaires = env.PARTENAIRES ? await (await registreDe(env)).enAttente(numero).catch((e) => (console.error("partenaires", e.message), [])) : [];
    session.historique.push({ role: "user", content: texte }, { role: "system", content: [contexteAnnonces(session.annonces, maintenant, dateLongue), contexteDemandes(demandes, maintenant.getTime()), contexteRappels(await this.listSchedules()), contexteVeilles(await s.get("veilles"), dateCourte), contexteZones(await s.get("zones"), dateCourte), contextePartenaires(partenaires), contexteVisiteurs(visiteurs, maintenant.getTime()), contexteInitiatives(await s.get("initiatives"), maintenant.getTime())].filter(Boolean).join("\n") });
    // Les souvenirs utiles rejoignent les consignes de ce tour seulement :
    // l'historique ne les garde pas, ils sont relus à chaque message.
    const memoire = new Memoire(this.sql.bind(this), env);
    // Les règles de travail apprises de Greg (regles.js) : toutes, à chaque message.
    const regles = new Regles(this.sql.bind(this));
    const rappel = (await memoire.rappel(texte).catch((e) => (console.error("mémoire", e.message), ""))) + regles.rappel() + (await rappelFil(s));
    let reponse = "";
    try {
      const r = await repondre({
        cle: env.DEEPSEEK_API_KEY,
        modele: env.MODELE,
        historique: session.historique,
        claude: claudeDe(env),
        consignes: CONSIGNES_ANNONCES + CONSIGNES_MEMOIRE + CONSIGNES_REGLES + CONSIGNES_INITIATIVE + CONSIGNES_RECHERCHE + CONSIGNES_MARCHE + CONSIGNES_CARNET + CONSIGNES_ZONES + CONSIGNES_ACCES + CONSIGNES_VIDEOS + CONSIGNES_CARROUSEL + CONSIGNES_FORMULAIRE + CONSIGNES_PARTENAIRES + CONSIGNES_BLOQUES + CONSIGNES_CLIENTS + CONSIGNES_VISITEURS_GREG + consignesCapacites(env),
        rappel,
        outils: [...OUTILS_ANNONCES, ...OUTILS_MEMOIRE, ...OUTILS_REGLES, ...OUTILS_INITIATIVE, OUTIL_RECHERCHE, ...OUTILS_MARCHE, ...OUTILS_CARNET, ...OUTILS_ZONES, ...OUTILS_PARTENAIRES, ...OUTILS_BLOQUES, ...OUTILS_CLIENTS, OUTIL_REPONDRE_VISITEUR],
        executer: (nom, e) => {
          console.log("outil", nom, journalOutil(e));
          if (NOMS_MEMOIRE.has(nom)) return memoire.outil(nom, e);
          if (NOMS_REGLES.has(nom)) return regles.outil(nom, e, { message: texte });
          if (NOMS_PARTENAIRES.has(nom)) return outilPartenaires(env, nom, e, { numero, compte });
          if (NOMS_BLOQUES.has(nom)) return outilBloques(env, nom, e, { numero });
          if (NOMS_CLIENTS.has(nom)) return outilClients(env, nom, e, { compte });
          if (nom === OUTIL_REPONDRE_VISITEUR.name) return this.repondreVisiteur(e);
          if (nom === OUTIL_RECHERCHE.name) return chercherBiens(env, compte, e);
          if (NOMS_MARCHE.has(nom)) return outilMarche(this, nom, e);
          if (NOMS_CARNET.has(nom)) return outilCarnet(env, nom, e, { compte, numero });
          if (NOMS_ZONES.has(nom)) return outilZones(this, nom, e, { compte, gestion, comparer });
          if (NOMS_INITIATIVE.has(nom)) return this.initiative(nom, e, { compte, demandes, memoire });
          return outilAnnonces(env, nom, e, session.annonces);
        },
      });
      reponse = r.texte;
      if (!reponse) console.warn("réponse vide", r.modele, r.arret);
    } catch (e) {
      console.error("DeepSeek", e.message);
      // Un tour interrompu ne laisse que le message de la personne.
      session.historique.length = avant;
      session.historique.push({ role: "user", content: texte });
    }
    // À un vocal, Alix répond par un vocal, réécrit pour l'oral (oral.js) ; le
    // texte suit s'il porte un lien, un e-mail, un numéro ou une référence, si
    // la personne a demandé l'écrit, ou si le vocal n'a pas pu partir. Le
    // texte prend la mise en forme de WhatsApp (pourWhatsApp).
    temps.reponse = Date.now() - t0 - temps.ecoute;
    const dite = pourWhatsApp(sansArtefacts(reponse || SECOURS));
    const orale = vocal && reponse ? await pourLaVoix(env, dite, fetch, entendu, humeur) : dite;
    temps.oral = Date.now() - t0 - temps.ecoute - temps.reponse;
    const parle = vocal && reponse && sePrete(orale) && (await this.parler(numero, orale));
    if (vocal) console.log("vocal, temps (ms) :", JSON.stringify({ ...temps, voix: Date.now() - t0 - temps.ecoute - temps.reponse - temps.oral, total: Date.now() - t0 }));
    if (!parle || ecrit || aEcrire(dite)) await envoyerTexte(env, numero, dite).catch((e) => console.error("WhatsApp", e.message));
    // Le vocal a proposé le détail par écrit : un oui au prochain vocal le fait partir.
    session.annonces.offreEcrit = Boolean(parle && !ecrit && OFFRE_ECRIT.test(orale));
    await humeurReaction;
    const reagi = (await this.reactions?.finir()) ?? false;
    await s.put("depuisReaction", reagi ? 0 : depuisReaction + 1);
    session.derniere = Date.now();
    // La réflexion de Claude est gardée avec ses réponses : une conversation
    // trop lourde pour le stockage repart à neuf, sans perdre médias ni gestes en attente.
    if (JSON.stringify(session).length > POIDS_SESSION) session.historique = await oublier(s, session.historique);
    await s.put("session", session);
    // Ce qui vient d'être oublié se fond dans le fil, une fois la réponse partie.
    await resumerFil(env, s).catch((e) => console.error("fil", e.message));
  }

  /** Les outils de l'initiative : rappels et point. */
  async initiative(nom, e, { compte, demandes, memoire }) {
    if (nom === "rappeler") return rappeler(this, e);
    if (nom === "annuler_rappel") return annulerRappel(this, e.id);
    if (nom === "point") return point({ env: this.env, compte, demandes, memoire, taches: await this.listSchedules() });
    throw new Error(`outil inconnu : ${nom}`);
  }

  /** Le vocal d'Alix : true s'il est parti. */
  async parler(vers, texte) {
    const env = this.env;
    if (!voixDisponible(env)) return false;
    try {
      const { audio, ogg, type } = await dire(env, texte);
      if (!ogg) console.warn("voix : format", type, "envoyé comme fichier audio");
      const id = await televerserMedia(env, audio, type, ogg ? "alix.ogg" : "alix.mp3");
      await envoyerAudio(env, vers, id, ogg);
      return true;
    } catch (e) {
      console.error("voix", e.message);
      return false;
    }
  }
}
