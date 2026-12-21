// L'espace Notes de la gestion (plan de l'espace Notes, section 4 ; contrat de l'étape 1, 14.12.2026) : les notes de
// Greg, liées à ses biens et à ses clients, avec une corbeille de 30 jours et un rappel par note. Rangées dans la base
// des recherches (gestion/notes-d1.mjs) : ni dans le dépôt, ni dans R2.
//
// Importé par gestion/actions.mjs, jamais servi. Les droits (section 10, point 10 : « Les notes sont à Grégory
// seul ») : chaque compte ne voit et n'écrit que ses notes, un admin compris. Alix (clé) a les droits du compte au nom
// duquel elle appelle, sauf l'effacement pour de bon.
//
//   GET    /api/gestion/notes                  les notes hors corbeille, épinglées d'abord, puis la plus récemment
//                                              modifiée, et les groupes actifs, le plus récemment modifié d'abord :
//                                              {rev, notes, groupes, disposition} ; purge d'abord la corbeille de plus
//                                              de 30 jours (un groupe qu'elle vide est défait dans le même batch)
//          ?bien=<slug> | ?client=<id>         celles qui ont un lien actif vers ce bien ou ce client : {rev, notes, groupes}
//          ?corbeille=1                        celles de la corbeille, la plus récente d'abord : {rev, notes, groupes}
//          ?depuis=<rev>                       les notes et les groupes dont la rev dépasse, corbeille et groupes défaits
//                                              compris : {rev, notes, groupes} ; sans changement, ne lit que la
//                                              séquence et les index sur rev, ni le dépôt ni les annonces, et ne
//                                              prolonge pas la session (gestion/serveur.mjs). Une note effacée pour de
//                                              bon (DELETE, purge) avance la séquence sans laisser de note : quand rev
//                                              dépasse la plus grande rev des notes ET des groupes rendus, l'écran et
//                                              Alix rechargent tout
//   GET    /api/gestion/notes/<id>
//   POST   /api/gestion/notes                  {texte, liens?, epinglee?, rappel?, cle?, x?, y?, w?, h?} → 201 ; une
//                                              clé déjà employée rend la note existante (200, deja: true), sans
//                                              toucher sa place
//   PUT    /api/gestion/notes/places           {notes?: [{id, x, y, w, h}], groupes?: [{id, px, py}]} (500 en tout
//                                              au plus) → 200 {notes, groupes} : les lignes écrites, en un batch ; une
//                                              note à la corbeille, d'un autre compte ou inconnue, un groupe défait,
//                                              d'un autre compte ou inconnu sont ignorés ; rev avance, ni version ni
//                                              modifie_le ; hors bornes ou non entier : 400
//   PUT    /api/gestion/notes/<id>             {texte?, liens?, epinglee?, version} : 409 et la note à jour si la
//                                              version a changé ; la note de la fiche garde son lien vers le client
//   POST   /api/gestion/notes/<id>/corbeille
//   POST   /api/gestion/notes/<id>/restaurer
//   POST   /api/gestion/notes/<id>/hors-notes  {hors: true | false} : la note sort de l'espace Notes (hors_notes_le) et
//                                              reste dans la fiche de ses clients, ou y revient ; sortir demande un lien
//                                              actif vers un client et une note hors corbeille (409 et la note sinon)
//   POST   /api/gestion/notes/<id>/quitter     {client} : « Supprimer » depuis la fiche de ce client (décision de Julien
//                                              du 14.12.2026). Liée à un autre client aussi, et pas note de la fiche :
//                                              elle quitte cette fiche seule (son lien se détache), {note, quitte: true} ;
//                                              sinon elle va à la corbeille, {note, quitte: false}. 409 si elle n'est pas
//                                              liée à ce client ou est déjà à la corbeille
//   POST   /api/gestion/notes/<id>/revenir     {client} : « Annuler » après quitte: true, le lien redevient actif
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
//   PUT    /api/gestion/notes/<id>/groupe      {groupe: <id> | null} → 200 {note} : dans un groupe actif du compte
//                                              (404 sinon), ou libre ; sans version ; le groupe quitté est défait s'il
//                                              se vide ; 409 et la note si elle est à la corbeille
//
// Les groupes (contrat de l'étape des groupes) : un groupe est à un compte ; une note n'entre que dans un groupe de son
// compte et garde son groupe à la corbeille. Un groupe qui n'a plus aucune note (corbeille comprise) est défait
// (defait_le) dans le batch de l'écriture qui l'a vidé, effacement et purge compris. Un groupe rendu :
// {id, nom, teinte (0 à 5), plie (booléen), cree_le, modifie_le, defait_le, rev}.
//
//   POST   /api/gestion/notes/groupes          {notes: [id, …] (1 à 100), nom?, teinte?, id?} → 201 {groupe, notes} :
//                                              le groupe créé avec ces notes, qui quittent leur groupe d'avant ; une
//                                              note d'un autre compte ou inconnue : 404, à la corbeille : 409, rien
//                                              d'écrit. Avec id : un groupe défait de ce compte revit avec ces notes
//                                              (« Annuler » après « Dégrouper »), 409 sinon
//   PUT    /api/gestion/notes/groupes/<id>     {nom?, teinte?, plie?} → 200 {groupe} ; sans version ; 404 si défait
//   POST   /api/gestion/notes/groupes/<id>/defaire    → 200 {notes} : ses notes, corbeille comprise, redeviennent
//                                              libres et le groupe est défait ; 404 si déjà défait
//   POST   /api/gestion/notes/groupes/<id>/corbeille  → 200 {notes} : ses notes hors corbeille y vont, en gardant
//                                              leur groupe ; 404 si défait. « Annuler » : …/<note>/restaurer pour chacune
//   PUT    /api/gestion/notes/reglages         {disposition: "pleine" | "parmi"} → 200 {disposition}, par compte
//
// Seule « Supprimer le groupe » est signalée au socle, après la réponse, si une note jetée a un rappel (un signal par
// appel, au nom de la première) ; les autres routes des groupes ne changent aucun rappel.
//
// Un rappel posé, changé ou retiré (POST avec rappel, PUT {quand} et DELETE …/rappel), et une note qui a un rappel
// jetée ou restaurée, sont signalés au socle après la réponse (POST /site/<client>/notes, gestion/socle.mjs) : Alix
// relit les rappels. La réservation et l'état, qui viennent d'Alix, ne le sont pas. Un socle en panne ou non réglé
// ne change pas la réponse : une ligne au journal.
//
// Une note rendue garde les marqueurs @[bien:<slug>] et @[client:<id>] dans « texte » ; « texte_lu » y met le nom
// d'aujourd'hui (titre du bien, prénom et nom du client), ou le dernier nom d'une cible supprimée.
//
// La toile du bureau (docs/myproperties/notes-toile-libre.md, « Contrat entre la base et la toile ») : chaque note
// rendue porte x, y, w, h, chaque groupe px, py (null tant que rien n'est placé).

import { CHEMIN_DONNEES, lire } from "./depot.mjs";
import { json } from "./serveur.mjs";
import { slugActuel } from "./renommes.mjs";
import { socle, versSocle } from "./socle.mjs";
import {
  Conflit, DISPOSITIONS, GroupeDisparu, ETATS_RAPPEL, MAX_NOM_GROUPE, MAX_TEXTE, TEINTES, ajouter, baseNotes, cibleRangee, cibleValide, completer, corbeille,
  creer, defaire, deplacer, depuis, ecrireDisposition, ecrireEtatRappel, effacer, grouper, jeterGroupe, lireGroupe, lireLigne, lireLignes,
  lister, modifier, modifierGroupe, nouvelId, nouvelIdGroupe, noteDeLAjout, placer, quitterFiche, reglerRappel, reserverRappel,
  revenirFiche, sortieGroupe, sortirDeNotes, sorties,
} from "./notes-d1.mjs";

const MAX_LIENS = 50;
const MAX_NOTES_GROUPE = 100;
const MAX_PLACES = 500;
const ID = "(n[0-9a-f]{12}|fr[0-9a-f]{10})";
const PAR_ID = new RegExp(`^/notes/${ID}(/corbeille|/restaurer|/rappel|/ajouts|/groupe|/hors-notes|/quitter|/revenir)?$`);
const CLIENT = /^r[0-9a-f]{10}$/;
const UNE_NOTE = new RegExp(`^${ID}$`);
const GROUPE = /^g[0-9a-f]{12}$/;
const PAR_GROUPE = /^\/notes\/groupes\/(g[0-9a-f]{12})(\/defaire|\/corbeille)?$/;

export function relevantDesNotes(route) {
  return route === "/notes" || route.startsWith("/notes/");
}

/** La relecture de l'écran, chaque seconde : elle ne prolonge pas la session (plan, section 5). */
export function estUneRelecture(request, route) {
  return request.method === "GET" && route === "/notes" && new URL(request.url).searchParams.has("depuis");
}

/** Une note écrite au nom du compte par la gestion pour Alix (« Dans les notes ? » de « À traiter », lot 5 du panneau,
 *  gestion/alix-traiter.mjs) : auteur « alix », origine « gestion », sans lien ni rappel. `cle` la rend unique pour ce
 *  compte : la même clé rejouée n'écrit rien de plus. Rend {id, neuve} ; lève sur un texte vide ou trop long. */
export async function ecrireNoteDAlix(env, courtier, texte, cle) {
  const db = await baseNotes(env);
  return creer(db, {
    id: nouvelId(), courtier, texte: texteDe(texte), liens: [], place: null, epinglee: false, origine: "gestion", auteur: "alix",
    rappel: null, cle: `${courtier}:${cle}`, maintenant: new Date().toISOString(),
  });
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
  if ([...t].length > MAX_TEXTE) throw refus("La note dépasse 100 000 caractères.");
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

// Le nom d'un groupe : vide permis (l'écran montre « Sans titre »), 80 caractères au plus.
function nomDe(v) {
  if (typeof v !== "string") throw refus("Requête illisible.");
  const t = v.trim();
  if ([...t].length > MAX_NOM_GROUPE) throw refus("Le nom dépasse 80 caractères.");
  return t;
}

function teinteDe(v) {
  if (!Number.isInteger(v) || v < 0 || v >= TEINTES) throw refus("Requête illisible.");
  return v;
}

// Les bornes de la toile : une coordonnée, une largeur, une hauteur (contrat de la toile).
const BORNES = {
  x: [-1000000, 1000000], y: [-1000000, 1000000], px: [-1000000, 1000000], py: [-1000000, 1000000], w: [160, 1200], h: [100, 6000],
};
function placeDe(v, champ) {
  const [min, max] = BORNES[champ];
  if (!Number.isInteger(v) || v < min || v > max) throw refus("Requête illisible.");
  return v;
}

// Les places d'un élément de PUT /notes/places : un objet, son id, chaque champ entier dans ses bornes.
function placesDe(v, forme, champs) {
  if (!v || typeof v !== "object" || Array.isArray(v) || typeof v.id !== "string" || !forme.test(v.id)) throw refus("Requête illisible.");
  return Object.fromEntries([["id", v.id], ...champs.map((c) => [c, placeDe(v[c], c)])]);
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
      return json({ rev: r.rev, notes: await sorties(db, r.lignes, async () => new Map()), groupes: r.groupes.map(sortieGroupe) });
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
    const reponse = { rev: r.rev, notes: await sorties(db, r.lignes, lireBiens), groupes: r.groupes.map(sortieGroupe) };
    // La disposition des groupes au bureau : seulement avec la liste complète, celle de l'écran Notes.
    return json(Object.keys(filtre).length ? reponse : { ...reponse, disposition: r.disposition });
  }

  if (route === "/notes" && methode === "POST") {
    const corps = await corpsJson();
    const texte = texteDe(corps.texte);
    const liens = "liens" in corps ? liensDe(corps.liens) : [];
    const quand = corps.rappel == null ? null : minuteDe(typeof corps.rappel === "object" ? corps.rappel.quand : corps.rappel);
    if ("cle" in corps && (typeof corps.cle !== "string" || !corps.cle || corps.cle.length > 200)) throw refus("Requête illisible.");
    // L'écran écrit « gestion » ; Alix dit si la note vient d'un texte ou d'un vocal (étape 3).
    const origine = alix ? (["whatsapp_texte", "whatsapp_vocal"].includes(corps.origine) ? corps.origine : "whatsapp_texte") : "gestion";
    // La place sur la toile, facultative, champ par champ : absent ou null, pas de place.
    const place = Object.fromEntries(["x", "y", "w", "h"].map((c) => [c, corps[c] == null ? null : placeDe(corps[c], c)]));
    const r = await creer(db, {
      id: nouvelId(), courtier, texte, liens, place, epinglee: corps.epinglee === true, origine, auteur: alix ? "alix" : courtier,
      // La clé rangée porte le compte : deux comptes emploient la même sans se gêner.
      rappel: quand, cle: corps.cle == null ? null : `${courtier}:${corps.cle}`, maintenant: new Date().toISOString(),
    });
    const note = await uneNote(r.id);
    if (r.neuve && quand) signaler(r.id);
    return r.neuve ? json({ note }, 201) : json({ note, deja: true });
  }

  if (route === "/notes/reglages" && methode === "PUT") {
    const corps = await corpsJson();
    if (!DISPOSITIONS.includes(corps.disposition)) throw refus("Requête illisible.");
    await ecrireDisposition(db, courtier, corps.disposition);
    return json({ disposition: corps.disposition });
  }

  // ─── Les groupes (contrat de l'étape des groupes) ───
  const sansBiens = async () => new Map();
  const notesDe = async (ids) => sorties(db, await lireLignes(db, ids), sansBiens);

  // Les places de la toile, en un batch. Un id donné deux fois : la dernière place gagne.
  if (route === "/notes/places" && methode === "PUT") {
    const corps = await corpsJson();
    const liste = (k) => {
      if (!(k in corps)) return [];
      if (!Array.isArray(corps[k])) throw refus("Requête illisible.");
      return corps[k];
    };
    const n = liste("notes"), g = liste("groupes");
    if (n.length + g.length > MAX_PLACES) throw refus("Requête illisible.");
    const parId = (l) => [...new Map(l.map((x) => [x.id, x])).values()];
    const notes = parId(n.map((x) => placesDe(x, UNE_NOTE, ["x", "y", "w", "h"])));
    const groupes = parId(g.map((x) => placesDe(x, GROUPE, ["px", "py"])));
    const r = await placer(db, courtier, notes, groupes);
    return json({ notes: await notesDe(r.notes), groupes: r.groupes.map(sortieGroupe) });
  }
  const groupeIntrouvable = () => json({ erreur: "Groupe introuvable." }, 404);

  if (route === "/notes/groupes" && methode === "POST") {
    const corps = await corpsJson();
    const v = corps.notes;
    if (!Array.isArray(v) || !v.length || v.length > MAX_NOTES_GROUPE || !v.every((x) => typeof x === "string" && UNE_NOTE.test(x))) throw refus("Requête illisible.");
    const ids = [...new Set(v)];
    const nom = "nom" in corps ? nomDe(corps.nom) : null;
    const teinte = "teinte" in corps ? teinteDe(corps.teinte) : null;
    const revivre = "id" in corps;
    if (revivre && !(typeof corps.id === "string" && GROUPE.test(corps.id))) throw refus("Requête illisible.");
    // Avec id : seulement un groupe défait de ce compte (« Annuler » après « Dégrouper »).
    if (revivre) {
      const g = await lireGroupe(db, corps.id);
      if (!g || g.courtier !== courtier || !g.defait_le) return json({ erreur: "Le groupe n'est pas défait." }, 409);
    }
    const lignes = await lireLignes(db, ids);
    if (lignes.length !== ids.length || lignes.some((l) => l.courtier !== courtier)) return introuvable();
    if (lignes.some((l) => l.supprimee_le)) return json({ erreur: "La note est à la corbeille." }, 409);
    const id = revivre ? corps.id : nouvelIdGroupe();
    try {
      await grouper(db, { id, courtier, notes: ids, nom, teinte, revivre, maintenant: new Date().toISOString() });
    } catch (e) {
      if (e instanceof Conflit) return json({ erreur: "Les notes ont changé entre-temps." }, 409);
      throw e;
    }
    return json({ groupe: sortieGroupe(await lireGroupe(db, id)), notes: await notesDe(ids) }, 201);
  }

  const parGroupe = PAR_GROUPE.exec(route);
  if (parGroupe) {
    const [, gid, geste] = parGroupe;
    const g = await lireGroupe(db, gid);
    // Un groupe d'un autre compte, ou défait : introuvable pour ces gestes.
    if (!g || g.courtier !== courtier || g.defait_le) return groupeIntrouvable();
    const maintenant = new Date().toISOString();
    try {
      if (!geste && methode === "PUT") {
        const corps = await corpsJson();
        if (!["nom", "teinte", "plie"].some((k) => k in corps)) throw refus("Requête illisible.");
        if ("plie" in corps && typeof corps.plie !== "boolean") throw refus("Requête illisible.");
        await modifierGroupe(db, gid, courtier, {
          nom: "nom" in corps ? nomDe(corps.nom) : null, teinte: "teinte" in corps ? teinteDe(corps.teinte) : null, plie: corps.plie ?? null,
        }, maintenant);
        return json({ groupe: sortieGroupe(await lireGroupe(db, gid)) });
      }
      if (geste === "/defaire" && methode === "POST") return json({ notes: await notesDe(await defaire(db, gid, courtier, maintenant)) });
      if (geste === "/corbeille" && methode === "POST") {
        const lignes = await lireLignes(db, await jeterGroupe(db, gid, courtier, maintenant));
        // Comme la corbeille d'une note seule : un signal au socle, après la réponse, si une note jetée a un rappel.
        // Un seul : le socle relit tous les rappels.
        const avecRappel = lignes.find((l) => l.rappel_le);
        if (avecRappel) signaler(avecRappel.id);
        return json({ notes: await sorties(db, lignes, sansBiens) });
      }
    } catch (e) {
      // Défait entre la lecture et le batch.
      if (e instanceof Conflit) return groupeIntrouvable();
      throw e;
    }
    return json({ erreur: "Introuvable." }, 404);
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
  // La relance d'un bien envoyé (auteur « envois », gestion/envois.mjs) suit l'envoi : son jour vit dans envois.rappel.
  // Ni la gestion ni Alix ne la changent par ici (texte, ajout, rappel, corbeille, groupe) ; Alix garde la réservation
  // et l'état du rappel, ses gestes à l'envoi.
  const suitUnEnvoi = avant.auteur === "envois";
  const relanceFermee = () => json({ erreur: "Cette relance se règle dans les Envois." }, 403);
  if (suitUnEnvoi && methode !== "GET" && suite !== "/rappel") return relanceFermee();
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

  if (suite === "/hors-notes" && methode === "POST") {
    const corps = await corpsJson();
    if (typeof corps.hors !== "boolean") throw refus("Requête illisible.");
    try {
      await sortirDeNotes(db, id, courtier, corps.hors, new Date().toISOString());
    } catch (e) {
      if (e instanceof Conflit) return conflit();
      throw e;
    }
    return rendre();
  }

  if ((suite === "/quitter" || suite === "/revenir") && methode === "POST") {
    const corps = await corpsJson();
    if (typeof corps.client !== "string" || !CLIENT.test(corps.client)) throw refus("Requête illisible.");
    const { liens } = await completer(db, [avant]);
    const actifs = (liens.get(id) || []).filter((l) => l.genre === "client" && !l.detache_le);
    try {
      if (suite === "/revenir") {
        await revenirFiche(db, id, courtier, corps.client);
        return rendre();
      }
      if (avant.supprimee_le || !actifs.some((l) => l.cible === corps.client)) return conflit();
      // Un autre client la garde : elle quitte cette fiche seule, sous le nom du client, qui reste lisible dans le texte.
      if (!avant.fiche_de && actifs.some((l) => l.cible !== corps.client)) {
        const c = await db.prepare("SELECT prenom, nom FROM recherches WHERE id = ?1 AND courtier = ?2").bind(corps.client, courtier).first();
        await quitterFiche(db, id, courtier, corps.client, c ? `${c.prenom || ""} ${c.nom || ""}`.trim() : "", new Date().toISOString());
        return json({ note: await uneNote(id), quitte: true });
      }
    } catch (e) {
      if (e instanceof Conflit) return conflit();
      throw e;
    }
    if ((await corbeille(db, id, courtier, true, new Date().toISOString())) && avant.rappel_le) signaler(id);
    return json({ note: await uneNote(id), quitte: false });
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

  if (suite === "/groupe" && methode === "PUT") {
    const corps = await corpsJson();
    if (!("groupe" in corps) || (corps.groupe !== null && !(typeof corps.groupe === "string" && GROUPE.test(corps.groupe)))) throw refus("Requête illisible.");
    if (avant.supprimee_le) return conflit();
    // Une note n'entre que dans un groupe actif de son compte.
    if (corps.groupe) {
      const g = await lireGroupe(db, corps.groupe);
      if (!g || g.courtier !== courtier || g.defait_le) return json({ erreur: "Groupe introuvable." }, 404);
    }
    try {
      await deplacer(db, id, courtier, corps.groupe, new Date().toISOString());
    } catch (e) {
      // Le groupe défait entre la lecture et le batch : introuvable, comme avant le batch.
      if (e instanceof GroupeDisparu) return json({ erreur: "Groupe introuvable." }, 404);
      if (e instanceof Conflit) return conflit();
      throw e;
    }
    return rendre();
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
    if (suitUnEnvoi) return relanceFermee();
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
