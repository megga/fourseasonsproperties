// L'espace Notes de la gestion (plan de l'espace Notes, section 4 ; contrat de l'étape 1, 14.12.2026) : les notes de
// Greg, liées à ses biens et à ses clients, avec une corbeille de 30 jours et un rappel par note. Rangées dans la base
// des recherches (gestion/notes-d1.mjs) : ni dans le dépôt, ni dans R2.
//
// Importé par gestion/actions.mjs, jamais servi. Les droits (section 10, point 10 : « Les notes sont à Grégory
// seul ») : chaque compte ne voit et n'écrit que ses notes, un admin compris. Alix (clé) a les droits du compte au nom
// duquel elle appelle, sauf l'effacement pour de bon.
//
//   GET    /api/gestion/notes                  les notes hors corbeille, épinglées d'abord, puis la plus récemment
//                                              modifiée : {rev, notes} ; purge d'abord la corbeille de plus de 30 jours
//          ?bien=<slug> | ?client=<id>         celles qui ont un lien actif vers ce bien ou ce client
//          ?corbeille=1                        celles de la corbeille, la plus récente d'abord
//          ?depuis=<rev>                       celles dont la rev dépasse, corbeille comprise : {rev, notes} ; sans
//                                              changement, ne lit que la séquence et l'index sur rev, ni le dépôt ni
//                                              les annonces, et ne prolonge pas la session (gestion/serveur.mjs).
//                                              Une note effacée pour de bon (DELETE, purge) avance la séquence sans
//                                              laisser de note : quand rev dépasse la plus grande rev des notes rendues,
//                                              l'écran recharge tout
//   GET    /api/gestion/notes/<id>
//   POST   /api/gestion/notes                  {texte, liens?, epinglee?, rappel?, cle?} → 201 ; une clé déjà employée
//                                              rend la note existante (200, deja: true)
//   PUT    /api/gestion/notes/<id>             {texte?, liens?, epinglee?, version} : 409 et la note à jour si la
//                                              version a changé ; la note de la fiche garde son lien vers le client
//   POST   /api/gestion/notes/<id>/corbeille
//   POST   /api/gestion/notes/<id>/restaurer
//   POST   /api/gestion/notes/<id>/ajouts      {texte, cle} : réservé à Alix (403 sinon) ; 201 {note} ; une clé déjà
//                                              employée sur cette note n'ajoute rien (200, deja: true), employée sur
//                                              une autre note : 409 et la note demandée ; 409 et la note si elle est
//                                              à la corbeille. La note de la fiche garde sa copie : un ajout ne change
//                                              pas son texte
//   DELETE /api/gestion/notes/<id>             depuis la corbeille seulement (409 sinon), refusé à Alix
//   PUT    /api/gestion/notes/<id>/rappel      {quand, si?} : quand en UTC à la minute ; avec si, seulement si le
//                                              rappel vaut encore si (409 sinon)
//                                              {reserver: true, si} : réservé à Alix (403 sinon), l'envoi réservé
//                                              (rappel_fait_le posé, l'état reste « programme ») seulement si le rappel
//                                              vaut encore si, est « programme », pas encore réservé, hors corbeille ;
//                                              409 et la note sinon
//                                              {etat: envoye | en_attente | en_echec, si} : réservé à Alix (403
//                                              sinon), l'état écrit seulement si le rappel vaut encore si et qu'il est
//                                              réservé ; 409 et la note sinon (Greg a reprogrammé entre-temps)
//   DELETE /api/gestion/notes/<id>/rappel
//
// Un rappel posé, changé ou retiré (POST avec rappel, PUT {quand} et DELETE …/rappel), et une note qui a un rappel
// jetée ou restaurée, sont signalés au socle après la réponse (POST /site/<client>/notes, gestion/socle.mjs) : Alix
// relit les rappels. La réservation et l'état, qui viennent d'Alix, ne le sont pas. Un socle en panne ou non réglé
// ne change pas la réponse : une ligne au journal.
//
// Une note rendue garde les marqueurs @[bien:<slug>] et @[client:<id>] dans « texte » ; « texte_lu » y met le nom
// d'aujourd'hui (titre du bien, prénom et nom du client), ou le dernier nom d'une cible supprimée.

import { CHEMIN_DONNEES, lire } from "./depot.mjs";
import { json } from "./serveur.mjs";
import { slugActuel } from "./renommes.mjs";
import { socle, versSocle } from "./socle.mjs";
import {
  Conflit, ETATS_RAPPEL, MAX_TEXTE, ajouter, baseNotes, cibleRangee, cibleValide, completer, corbeille, creer, depuis, ecrireEtatRappel,
  effacer, lireLigne, lister, modifier, noteDeLAjout, nouvelId, reglerRappel, reserverRappel, sorties,
} from "./notes-d1.mjs";

const MAX_LIENS = 50;
const ID = "(n[0-9a-f]{12}|fr[0-9a-f]{10})";
const PAR_ID = new RegExp(`^/notes/${ID}(/corbeille|/restaurer|/rappel|/ajouts)?$`);

export function relevantDesNotes(route) {
  return route === "/notes" || route.startsWith("/notes/");
}

/** La relecture de l'écran, chaque seconde : elle ne prolonge pas la session (plan, section 5). */
export function estUneRelecture(request, route) {
  return request.method === "GET" && route === "/notes" && new URL(request.url).searchParams.has("depuis");
}

export async function notesRoute(request, env, route, config, session, github, attendre = () => {}) {
  try {
    return await routes(request, env, route, config, session, github, attendre);
  } catch (e) {
    if (e.statut) return json({ erreur: e.message }, e.statut);
    throw e;
  }
}

const refus = (message, statut = 400) => Object.assign(new Error(message), { statut });

/** Le rappel d'une note signalé au socle, après la réponse (contrat de l'étape 4, section 1). Ne lève jamais : un
 *  socle non réglé ou en panne laisse une ligne au journal, et Alix rattrape à sa relecture suivante. */
export async function signalerNote(env, id) {
  if (!socle(env)) {
    console.error("note non signalée au socle : socle non réglé");
    return false;
  }
  try {
    const r = await versSocle(env, "notes", { note: id });
    if (r.ok) return true;
    console.error("note non signalée au socle", r.status);
  } catch (e) {
    console.error("note non signalée au socle", e.message);
  }
  return false;
}

// ─── Validation ─────────────────────────────────────────────────

// La longueur comme la base la compte : en caractères, pas en unités UTF-16.
function texteDe(v) {
  if (typeof v !== "string") throw refus("Requête illisible.");
  const t = v.trim();
  if (!t) throw refus("La note est vide.");
  if ([...t].length > MAX_TEXTE) throw refus("La note dépasse 10 000 caractères.");
  return t;
}

function liensDe(v) {
  if (!Array.isArray(v) || v.length > MAX_LIENS) throw refus("Requête illisible.");
  const vus = new Map();
  for (const l of v) {
    if (!l || typeof l !== "object" || !cibleValide(l.genre, l.cible)) throw refus("Requête illisible.");
    const cible = cibleRangee(l.genre, l.cible);
    vus.set(`${l.genre}:${cible}`, { genre: l.genre, cible });
  }
  return [...vus.values()];
}

// Une date en UTC (« Z »), ramenée à la minute : 2026-12-15T08:00Z.
const ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?Z$/;
function minuteDe(v) {
  const m = ISO.exec(typeof v === "string" ? v : "");
  if (!m) throw refus("La date du rappel est invalide.");
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3] || d.getUTCHours() !== +m[4] || d.getUTCMinutes() !== +m[5]) {
    throw refus("La date du rappel est invalide.");
  }
  return d.toISOString().slice(0, 16) + "Z";
}

// ─── Les routes ─────────────────────────────────────────────────

async function routes(request, env, route, config, session, github, attendre) {
  const methode = request.method;
  const url = new URL(request.url);
  const courtier = session.courtier;
  const alix = session.via === "alix";
  const corpsJson = async () => {
    const corps = await request.json().catch(() => null);
    if (!corps || typeof corps !== "object" || Array.isArray(corps)) throw refus("Requête illisible.");
    return corps;
  };
  // Les titres des biens, lus dans le dépôt seulement par les lectures (pour Alix) et quand une note nomme un bien ;
  // le dépôt illisible, les biens ne sont pas nommés.
  const lireBiens = async () => {
    try {
      const donnees = JSON.parse((await lire(config, github)).textes[CHEMIN_DONNEES]);
      return new Map([...donnees.annonces, ...(donnees.masquees || [])].map((a) => [a.slug, a.titre || ""]));
    } catch (e) {
      console.error("notes : biens illisibles", e.message);
      return new Map();
    }
  };
  const db = await baseNotes(env);
  // La réponse d'une écriture ne lit pas le dépôt, comme ?depuis= : l'écran a les titres.
  const uneNote = async (id, biens = async () => new Map()) => {
    const l = await lireLigne(db, id);
    return l && l.courtier === courtier ? (await sorties(db, [l], biens))[0] : null;
  };
  const introuvable = () => json({ erreur: "Note introuvable." }, 404);
  const signaler = (id) => attendre(signalerNote(env, id));

  if (route === "/notes" && methode === "GET") {
    const q = url.searchParams;
    if (q.has("depuis")) {
      const rev = q.get("depuis");
      if (!/^\d{1,15}$/.test(rev)) throw refus("Requête illisible.");
      const r = await depuis(db, courtier, Number(rev));
      // La relecture ne lit jamais le dépôt (plan, section 5) : les biens n'y sont pas nommés, l'écran a leurs titres.
      return json({ rev: r.rev, notes: await sorties(db, r.lignes, async () => new Map()) });
    }
    let filtre = {};
    if (q.has("bien")) {
      if (!cibleValide("bien", q.get("bien"))) throw refus("Requête illisible.");
      filtre = { genre: "bien", cible: slugActuel(q.get("bien")) };
    } else if (q.has("client")) {
      if (!cibleValide("client", q.get("client"))) throw refus("Requête illisible.");
      filtre = { genre: "client", cible: q.get("client") };
    } else if (q.get("corbeille") === "1") filtre = { aLaCorbeille: true };
    const r = await lister(db, courtier, filtre);
    return json({ rev: r.rev, notes: await sorties(db, r.lignes, lireBiens) });
  }

  if (route === "/notes" && methode === "POST") {
    const corps = await corpsJson();
    const texte = texteDe(corps.texte);
    const liens = "liens" in corps ? liensDe(corps.liens) : [];
    const quand = corps.rappel == null ? null : minuteDe(typeof corps.rappel === "object" ? corps.rappel.quand : corps.rappel);
    if ("cle" in corps && (typeof corps.cle !== "string" || !corps.cle || corps.cle.length > 200)) throw refus("Requête illisible.");
    // L'écran écrit « gestion » ; Alix dit si la note vient d'un texte ou d'un vocal (étape 3).
    const origine = alix ? (["whatsapp_texte", "whatsapp_vocal"].includes(corps.origine) ? corps.origine : "whatsapp_texte") : "gestion";
    const r = await creer(db, {
      id: nouvelId(), courtier, texte, liens, epinglee: corps.epinglee === true, origine, auteur: alix ? "alix" : courtier,
      // La clé rangée porte le compte : deux comptes emploient la même sans se gêner.
      rappel: quand, cle: corps.cle == null ? null : `${courtier}:${corps.cle}`, maintenant: new Date().toISOString(),
    });
    const note = await uneNote(r.id);
    if (r.neuve && quand) signaler(r.id);
    return r.neuve ? json({ note }, 201) : json({ note, deja: true });
  }

  const parId = PAR_ID.exec(route);
  if (!parId) return json({ erreur: "Introuvable." }, 404);
  const [, id, suite] = parId;
  // Effacer pour de bon reste à Greg, dans la gestion.
  if (!suite && methode === "DELETE" && alix) return json({ erreur: "Réservé à la gestion." }, 403);
  // Compléter une note est le geste d'Alix : l'écran modifie le texte (PUT).
  if (suite === "/ajouts" && methode === "POST" && !alix) return json({ erreur: "Réservé à Alix." }, 403);
  const avant = await lireLigne(db, id);
  if (!avant || avant.courtier !== courtier) return introuvable();
  const rendre = async (statut = 200) => json({ note: await uneNote(id) }, statut);
  const conflit = async () => json({ erreur: "La note a changé entre-temps.", note: await uneNote(id) }, 409);

  if (!suite && methode === "GET") return json({ note: await uneNote(id, lireBiens) });

  if (!suite && methode === "PUT") {
    const corps = await corpsJson();
    if (!Number.isInteger(corps.version)) throw refus("Il manque la version de la note.");
    const m = {
      version: corps.version, maintenant: new Date().toISOString(), par: alix ? "alix" : courtier,
      texte: "texte" in corps ? texteDe(corps.texte) : null,
      liens: "liens" in corps ? liensDe(corps.liens) : null,
      epinglee: typeof corps.epinglee === "boolean" ? corps.epinglee : null,
    };
    // La note de la fiche garde toujours son lien vers le client, même si l'écran ne le renvoie pas : sans lui,
    // ?client= ne la trouverait plus.
    if (m.liens && avant.fiche_de && !m.liens.some((l) => l.genre === "client" && l.cible === avant.fiche_de)) {
      m.liens.push({ genre: "client", cible: avant.fiche_de });
    }
    if (corps.version !== avant.version || avant.supprimee_le) return conflit();
    const { liens } = await completer(db, [avant]);
    try {
      await modifier(db, { ...avant, liens: liens.get(id) || [] }, m);
    } catch (e) {
      if (e instanceof Conflit) return conflit();
      throw e;
    }
    return rendre();
  }

  if ((suite === "/corbeille" || suite === "/restaurer") && methode === "POST") {
    if ((await corbeille(db, id, courtier, suite === "/corbeille", new Date().toISOString())) && avant.rappel_le) signaler(id);
    return rendre();
  }

  if (!suite && methode === "DELETE") {
    if (!avant.supprimee_le || !(await effacer(db, id, courtier))) return json({ erreur: "La note n'est pas à la corbeille." }, 409);
    return json({ supprimee: id });
  }

  if (suite === "/ajouts" && methode === "POST") {
    const corps = await corpsJson();
    const texte = texteDe(corps.texte);
    if (typeof corps.cle !== "string" || !corps.cle || corps.cle.length > 200) throw refus("Requête illisible.");
    // Rangée sous le compte, comme au POST /notes.
    const cle = `${courtier}:${corps.cle}`;
    // Une clé déjà employée sur cette note (un vocal rejoué) la rend, même si elle est passée à la corbeille depuis ;
    // employée sur une autre note, elle est refusée : 409 et la note demandée.
    const deja = async () => {
      const de = await noteDeLAjout(db, cle);
      if (!de) return null;
      if (de !== id) return json({ erreur: "Cette clé sert déjà à une autre note.", note: await uneNote(id) }, 409);
      const note = await uneNote(id);
      return note ? json({ note, deja: true }) : null;
    };
    const aLaCorbeille = async () => json({ erreur: "La note est à la corbeille.", note: await uneNote(id) }, 409);
    // Lue avant ajouter(), dont le batch avance la séquence même quand la clé est prise.
    const dejaLa = await deja();
    if (dejaLa) return dejaLa;
    if (avant.supprimee_le) return aLaCorbeille();
    // ajouter() refuse, dans son batch, une note d'un autre compte ou passée à la corbeille entre-temps.
    if (await ajouter(db, { note: id, courtier, texte, cle, maintenant: new Date().toISOString() })) return rendre(201);
    const r = await deja();
    if (r) return r;
    const apres = await lireLigne(db, id);
    return apres && apres.courtier === courtier ? aLaCorbeille() : introuvable();
  }

  if (suite === "/rappel" && (methode === "PUT" || methode === "DELETE")) {
    const corps = methode === "PUT" ? await corpsJson() : {};
    // La réservation de l'envoi et son état : les gestes d'Alix (contrat de l'étape 4, section 3), sans signal.
    if ("reserver" in corps || "etat" in corps) {
      if (!alix) return json({ erreur: "Réservé à Alix." }, 403);
      if ("quand" in corps || ("reserver" in corps && "etat" in corps)) throw refus("Requête illisible.");
      if ("reserver" in corps ? corps.reserver !== true : !ETATS_RAPPEL.includes(corps.etat)) throw refus("Requête illisible.");
      const si = minuteDe(corps.si);
      try {
        if (corps.reserver === true) await reserverRappel(db, id, courtier, si, new Date().toISOString());
        else await ecrireEtatRappel(db, id, courtier, si, corps.etat);
      } catch (e) {
        if (e instanceof Conflit) return conflit();
        throw e;
      }
      return rendre();
    }
    const quand = methode === "PUT" ? minuteDe(corps.quand) : null;
    const avecSi = methode === "PUT" && "si" in corps;
    const si = avecSi && corps.si !== null ? minuteDe(corps.si) : null;
    try {
      await reglerRappel(db, id, courtier, quand, { avecSi, si });
    } catch (e) {
      if (e instanceof Conflit) return conflit();
      throw e;
    }
    signaler(id);
    return rendre();
  }

  return json({ erreur: "Introuvable." }, 404);
}
