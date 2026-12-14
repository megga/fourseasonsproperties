// L'espace Notes de la gestion (gestion/notes.mjs et gestion/notes-d1.mjs, contrat de l'étape 1 du 14.12.2026) : les
// routes, les droits (chaque compte ses notes seules, admin compris ; Alix comme le compte, sans l'effacement pour de
// bon), la garde de version (409, la séquence inchangée), la clé rejouée, la corbeille et sa purge à 30 jours, la
// relecture ?depuis= (légère, sans prolonger la session), le rappel, les mentions refaites, les noms d'aujourd'hui, et
// le détachement d'un lien quand un client ou un bien est supprimé. Étape 4 : la réservation de l'envoi d'un rappel et
// son état (réservés à Alix), et le signal au socle après les écritures qui touchent un rappel. Étape des groupes : la
// table des groupes et la colonne notes.groupe (ajoutée sur une base d'avant), leurs routes et leurs refus, ?depuis=
// avec les groupes et la règle de rechargement, un groupe vidé (sortie, effacement, purge) et « Annuler ». La toile
// libre (docs/myproperties/notes-toile-libre.md) : les places au POST, PUT /notes/places (bornes, 400, notes et groupes
// ignorés, version et modifie_le inchangés, rev qui avance, relecture), les colonnes ajoutées sur une base d'avant.
//
// Usage : node tests/gestion-notes.test.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash, signer } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { ajouter, baseNotes, creer: creerNote, ecartsFiche, ecrireFiche, migrerTexte, oublierBaseNotes } = await import(pathToFileURL(path.join(SITE, "gestion", "notes-d1.mjs")));
const { base: baseRecherches, oublierBase } = await import(pathToFileURL(path.join(SITE, "gestion", "recherches-d1.mjs")));
const { reprise: repriseR2 } = await import(pathToFileURL(path.join(SITE, "gestion", "clients.mjs")));
const { fauxD1, fauxGithub, fauxR2 } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

const ORIGINE = "https://gestion.fourseasonsproperties.ch";
const HASH = await fabriquerHash("mot-de-passe-de-test");
const CLE = "k".repeat(40);
const COMPTES = [
  { courtier: "gregory-lyonnet", email: "gl@fourseasonsgroup.ch", role: "admin", hash: HASH },
  { courtier: "lea-frossard", email: "lea@fourseasonsproperties.ch", role: "courtier", hash: HASH },
];
const R2 = fauxR2();
const D1 = await fauxD1();
const env = (extra = {}) => ({
  GESTION_COMPTES: JSON.stringify(COMPTES), GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton",
  GESTION_ALIX_CLE: CLE, GESTION_ALIX_COMPTES: "gl@fourseasonsgroup.ch, lea@fourseasonsproperties.ch",
  PHOTOS: R2, RECHERCHES: D1, ...extra,
  ASSETS: { fetch: (r) => new Response(`CONTENU:${new URL(r.url).pathname}`) },
});
const GREG = "gregory-lyonnet", LEA = "lea-frossard";
const cookie = async (courtier) => `mp_gestion=${await signer({ c: courtier, exp: Math.floor(Date.now() / 1000) + 600 }, "s".repeat(40))}`;
const ALIX = { Authorization: `Bearer ${CLE}`, "X-Gestion-Compte": "gl@fourseasonsgroup.ch" };
async function appel(chemin, { methode = "GET", qui = GREG, alix = false, corps, brut, e = env(), ctx } = {}) {
  const r = await worker.fetch(new Request(ORIGINE + "/api/gestion" + chemin, {
    method: methode,
    headers: { ...(alix ? ALIX : { Cookie: await cookie(qui) }), ...(corps || brut ? { "Content-Type": "application/json" } : {}) },
    body: brut ?? (corps ? JSON.stringify(corps) : undefined),
  }), e, ctx);
  return { status: r.status, corps: await r.json().catch(() => null), cookie: r.headers.get("Set-Cookie") };
}

// La note de la fiche mise à la corbeille, directement (une base sans les routes).
async function corbeilleB(db, id) {
  const { corbeille } = await import(pathToFileURL(path.join(SITE, "gestion", "notes-d1.mjs")));
  return corbeille(db, id, "gregory-lyonnet", true, new Date().toISOString());
}

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

const github = fauxGithub(RACINE);
const sequence = () => D1.sqlite.prepare("SELECT n FROM notes_sequence WHERE id = 1").get().n;
const compter = (sql, ...v) => D1.sqlite.prepare(sql).get(...v).n;

// Des biens de la donnée de test, et un client de Greg.
const donnees = github.donnees();
const bien = donnees.annonces.find((a) => a.courtier === GREG && a.titre && !a.prive);
const autreBien = donnees.annonces.find((a) => a.courtier === GREG && a.titre && !a.prive && a.slug !== bien.slug);
const renomme = donnees.annonces.find((a) => a.slug === "satigny-demeure-xviiie-siecle");
const client = (await appel("/clients/recherches", { methode: "POST", corps: { client: { prenom: "Anne", nom: "Martin" } } })).corps.recherche;
const autreClient = (await appel("/clients/recherches", { methode: "POST", corps: { client: { prenom: "Paul", nom: "Rochat" } } })).corps.recherche;
cas("les données de l'essai sont là (deux biens, le bien renommé, deux clients)", !!bien && !!autreBien && !!renomme && /^r[0-9a-f]{10}$/.test(client?.id || "") && !!autreClient);

console.log("La liste et la création");
const vide = await appel("/notes");
cas("au premier appel, les tables se créent et la liste est vide", vide.status === 200 && vide.corps.rev === 0 && Array.isArray(vide.corps.notes) && !vide.corps.notes.length
  && ["notes", "notes_liens", "notes_ajouts", "notes_sequence", "notes_garde"].every((t) => D1.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(t)));

const appelsPost = github.appels;
const creee = await appel("/notes", { methode: "POST", corps: { texte: `  Visite de @[bien:${bien.slug}] avec @[client:${client.id}] jeudi  `, liens: [{ genre: "client", cible: autreClient.id }] } });
const n1 = creee.corps?.note;
cas("la réponse du POST ne lit pas le dépôt : le bien y garde son slug, le client a son nom", github.appels === appelsPost
  && n1?.texte_lu === `Visite de ${bien.slug} avec Anne Martin jeudi` && n1.liens.find((l) => l.genre === "bien").nom === "");
const lu1 = (await appel(`/notes/${n1.id}`)).corps.note;
cas("une note se crée : 201, son id, son texte, sa version et sa rev", creee.status === 201 && /^n[0-9a-f]{12}$/.test(n1.id)
  && n1.texte === `Visite de @[bien:${bien.slug}] avec @[client:${client.id}] jeudi` && n1.version === 1 && n1.rev === 1 && sequence() === 1
  && n1.origine === "gestion" && n1.auteur === GREG && n1.modifie_par === GREG && n1.rappel === null && n1.supprimee_le === null
  && Array.isArray(n1.actions) && !n1.actions.length && Array.isArray(n1.ajouts) && !n1.ajouts.length && n1.fiche_de === null && n1.epinglee_le === null);
cas("GET /notes/<id> : texte_lu porte le titre du bien et le prénom et le nom du client", lu1.texte_lu === `Visite de ${bien.titre} avec Anne Martin jeudi`);
const lien = (n, genre, cible) => n.liens.find((l) => l.genre === genre && l.cible === cible);
cas("les mentions deviennent des liens « mention », les liens donnés des liens « fiche », avec leur nom", lu1.liens.length === 3
  && lien(lu1, "bien", bien.slug)?.par === "mention" && lien(lu1, "bien", bien.slug).nom === bien.titre
  && lien(lu1, "client", client.id)?.par === "mention" && lien(lu1, "client", client.id).nom === "Anne Martin"
  && lien(lu1, "client", autreClient.id)?.par === "fiche" && lien(lu1, "client", autreClient.id).nom === "Paul Rochat" && lien(lu1, "client", autreClient.id).detache_le === null);
cas("?client= : la note liée par mention, et celle liée par la fiche", (await appel(`/notes?client=${client.id}`)).corps.notes.map((n) => n.id).join() === n1.id
  && (await appel(`/notes?client=${autreClient.id}`)).corps.notes.map((n) => n.id).join() === n1.id);
cas("rien dans le dépôt ni dans R2", github.commits.length === 0 && ![...R2.objets.keys()].some((k) => k.includes("note")));

cas("un texte vide : 400", (await appel("/notes", { methode: "POST", corps: { texte: "   " } })).status === 400);
const trop = await appel("/notes", { methode: "POST", corps: { texte: "a".repeat(100001) } });
cas("un texte de plus de 100 000 caractères : 400, rien d'écrit", trop.status === 400 && /100 000/.test(trop.corps.erreur) && sequence() === 1);
// 100 000 caractères, dont des emojis : deux unités UTF-16 chacun, un caractère pour la base.
const juste = await appel("/notes", { methode: "POST", corps: { texte: "🏠".repeat(10) + "a".repeat(99990) } });
cas("100 000 caractères, emojis compris, passent", juste.status === 201);
await appel(`/notes/${juste.corps.note.id}/corbeille`, { methode: "POST" });
await appel(`/notes/${juste.corps.note.id}`, { methode: "DELETE" });
cas("une requête illisible ou un lien mal formé : 400", (await appel("/notes", { methode: "POST", brut: "{pas du json" })).status === 400
  && (await appel("/notes", { methode: "POST", corps: { texte: "x", liens: [{ genre: "voiture", cible: "x" }] } })).status === 400
  && (await appel("/notes", { methode: "POST", corps: { texte: "x", liens: [{ genre: "client", cible: "pas-un-id" }] } })).status === 400
  && (await appel("/notes", { methode: "POST", corps: { texte: "x", rappel: "demain" } })).status === 400);

console.log("La clé rejouée");
const avecCle = await appel("/notes", { methode: "POST", corps: { texte: `Appeler le notaire pour @[bien:${bien.slug}]`, cle: "wamid.HBgM#1" } });
const rejouee = await appel("/notes", { methode: "POST", corps: { texte: "Autre texte", cle: "wamid.HBgM#1" } });
cas("une clé rejouée rend la note existante (200, deja), sans en créer une autre ni toucher ses liens", avecCle.status === 201 && rejouee.status === 200 && rejouee.corps.deja === true
  && rejouee.corps.note.id === avecCle.corps.note.id && rejouee.corps.note.texte === avecCle.corps.note.texte
  && compter("SELECT count(*) n FROM notes WHERE cle = ?", `${GREG}:wamid.HBgM#1`) === 1 && compter("SELECT count(*) n FROM notes_liens WHERE note = ?", avecCle.corps.note.id) === 1);
const cleDeLea = await appel("/notes", { methode: "POST", qui: LEA, corps: { texte: "Essai", cle: "wamid.HBgM#1" } });
const rejoueeLea = await appel("/notes", { methode: "POST", qui: LEA, corps: { texte: "Essai encore", cle: "wamid.HBgM#1" } });
cas("la même clé chez Greg et chez Léa : deux notes, chacune rejouée chez son compte", cleDeLea.status === 201 && cleDeLea.corps.note.id !== avecCle.corps.note.id
  && cleDeLea.corps.note.texte === "Essai" && rejoueeLea.status === 200 && rejoueeLea.corps.deja === true && rejoueeLea.corps.note.id === cleDeLea.corps.note.id
  && compter("SELECT count(*) n FROM notes WHERE cle LIKE '%:wamid.HBgM#1'") === 2
  && (await appel("/notes", { methode: "POST", corps: { texte: "x", cle: "wamid.HBgM#1" } })).corps.note.id === avecCle.corps.note.id);
await appel(`/notes/${cleDeLea.corps.note.id}/corbeille`, { methode: "POST", qui: LEA });
await appel(`/notes/${cleDeLea.corps.note.id}`, { methode: "DELETE", qui: LEA });

console.log("Les droits");
const deLeaMention = await appel("/notes", { methode: "POST", qui: LEA, corps: { texte: `Appeler @[client:${autreClient.id}]` } });
const listeLea = (await appel("/notes", { qui: LEA })).corps.notes.find((n) => n.id === deLeaMention.corps.note.id);
cas("Léa ne reçoit pas le nom d'un client de Greg, ni à l'écriture ni dans la liste", deLeaMention.status === 201
  && [deLeaMention.corps.note, listeLea].every((n) => n?.texte_lu === `Appeler ${autreClient.id}` && n.liens[0].nom === ""));
await appel(`/notes/${deLeaMention.corps.note.id}/corbeille`, { methode: "POST", qui: LEA });
await appel(`/notes/${deLeaMention.corps.note.id}`, { methode: "DELETE", qui: LEA });
const deLea = (await appel("/notes", { methode: "POST", qui: LEA, corps: { texte: "Note de Léa" } })).corps.note;
cas("un autre courtier ne voit ni ne touche une note de Greg : 404", (await appel(`/notes/${n1.id}`, { qui: LEA })).status === 404
  && (await appel(`/notes/${n1.id}`, { methode: "PUT", qui: LEA, corps: { texte: "x", version: 1 } })).status === 404
  && (await appel(`/notes/${n1.id}/corbeille`, { methode: "POST", qui: LEA })).status === 404
  && (await appel(`/notes/${n1.id}/rappel`, { methode: "PUT", qui: LEA, corps: { quand: "2027-01-01T08:00Z" } })).status === 404
  && !(await appel("/notes", { qui: LEA })).corps.notes.some((n) => n.id === n1.id));
cas("un admin ne voit pas non plus les notes d'un autre compte", (await appel(`/notes/${deLea.id}`)).status === 404
  && !(await appel("/notes")).corps.notes.some((n) => n.id === deLea.id)
  && !(await appel("/notes?corbeille=1")).corps.notes.some((n) => n.id === deLea.id)
  && !(await appel("/notes?depuis=0")).corps.notes.some((n) => n.id === deLea.id));
const parAlix = await appel("/notes", { methode: "POST", alix: true, corps: { texte: "Dicté dans la voiture", origine: "whatsapp_vocal" } });
cas("Alix écrit au nom de Greg : la note est à Greg, auteur « alix », origine donnée", parAlix.status === 201 && parAlix.corps.note.auteur === "alix"
  && parAlix.corps.note.origine === "whatsapp_vocal" && (await appel(`/notes/${parAlix.corps.note.id}`)).status === 200
  && (await appel(`/notes/${n1.id}`, { alix: true })).status === 200);
cas("l'écran ne choisit pas l'origine", (await appel("/notes", { methode: "POST", corps: { texte: "Depuis l'écran", origine: "whatsapp_vocal" } })).corps.note.origine === "gestion");

console.log("La modification gardée par la version");
const s0 = sequence();
const appelsPut = github.appels;
const modifiee = await appel(`/notes/${n1.id}`, { methode: "PUT", corps: { texte: `Visite de @[bien:${autreBien.slug}] seulement`, version: 1 } });
const n2 = modifiee.corps?.note;
cas("un PUT à la bonne version : version 2, rev = la séquence avancée d'un cran", modifiee.status === 200 && n2.version === 2 && n2.rev === s0 + 1 && sequence() === s0 + 1);
cas("la réponse du PUT ne lit pas le dépôt : le bien y garde son slug", github.appels === appelsPut && n2.texte_lu === `Visite de ${autreBien.slug} seulement`);
cas("les mentions sont refaites d'après le texte, le lien de la fiche reste", n2.liens.length === 2 && lien(n2, "bien", autreBien.slug)?.par === "mention"
  && !lien(n2, "bien", bien.slug) && !lien(n2, "client", client.id) && lien(n2, "client", autreClient.id)?.par === "fiche");
const s1 = sequence();
const perimee = await appel(`/notes/${n1.id}`, { methode: "PUT", alix: true, corps: { texte: "Écrit sur la version 1", version: 1 } });
cas("une version périmée : 409 avec la note à jour, la séquence et la note inchangées", perimee.status === 409 && perimee.corps.erreur && perimee.corps.note?.version === 2
  && perimee.corps.note.texte === n2.texte && sequence() === s1 && compter("SELECT count(*) n FROM notes_garde") === 0);
// La garde de la base elle-même : la version lue juste avant, changée au même instant par une autre écriture.
const { modifier } = await import(pathToFileURL(path.join(SITE, "gestion", "notes-d1.mjs")));
const ligne = D1.sqlite.prepare("SELECT * FROM notes WHERE id = ?").get(n1.id);
let refusee = false;
try { await modifier(D1, { ...ligne, liens: [] }, { version: 1, texte: "concurrente", maintenant: "2026-12-14T12:00:00Z", par: GREG }); } catch (e) { refusee = e.constructor.name === "Conflit"; }
cas("la garde du batch refuse une écriture sur une version périmée, sans rien laisser", refusee && sequence() === s1
  && D1.sqlite.prepare("SELECT texte FROM notes WHERE id = ?").get(n1.id).texte === n2.texte);
cas("sans version : 400", (await appel(`/notes/${n1.id}`, { methode: "PUT", corps: { texte: "x" } })).status === 400);
cas("un texte trop long au PUT : 400", (await appel(`/notes/${n1.id}`, { methode: "PUT", corps: { texte: "b".repeat(100001), version: 2 } })).status === 400);
const liensSeuls = await appel(`/notes/${n1.id}`, { methode: "PUT", corps: { liens: [{ genre: "bien", cible: bien.slug }], version: 2 } });
const n3 = liensSeuls.corps?.note;
cas("les liens donnés remplacent ceux de la fiche ; les mentions du texte restent", liensSeuls.status === 200 && n3.version === 3 && n3.texte === n2.texte
  && n3.liens.length === 2 && lien(n3, "bien", bien.slug)?.par === "fiche" && lien(n3, "bien", autreBien.slug)?.par === "mention" && !lien(n3, "client", autreClient.id));

console.log("L'épingle et les filtres");
const epinglee = await appel(`/notes/${parAlix.corps.note.id}`, { methode: "PUT", corps: { epinglee: true, version: 1 } });
const liste = (await appel("/notes")).corps.notes;
cas("une note épinglée passe en tête, puis la plus récemment modifiée", epinglee.status === 200 && epinglee.corps.note.epinglee_le
  && liste[0].id === parAlix.corps.note.id && liste[1].id === n1.id);
const desepinglee = await appel(`/notes/${parAlix.corps.note.id}`, { methode: "PUT", corps: { epinglee: false, version: 2 } });
cas("…et se désépingle", desepinglee.corps.note.epinglee_le === null);
const duBien = await appel(`/notes?bien=${bien.slug}`);
cas("?bien= : les notes liées au bien", duBien.status === 200 && duBien.corps.notes.map((n) => n.id).sort().join() === [n1.id, avecCle.corps.note.id].sort().join());
cas("?client= : plus rien une fois les liens retirés", (await appel(`/notes?client=${client.id}`)).corps.notes.length === 0
  && (await appel(`/notes?client=${autreClient.id}`)).corps.notes.length === 0);
cas("un filtre mal formé : 400", (await appel("/notes?client=x")).status === 400 && (await appel("/notes?bien=A%20B")).status === 400 && (await appel("/notes?depuis=abc")).status === 400);

console.log("Le bien renommé");
const ancienne = await appel("/notes", { methode: "POST", corps: { texte: "Revoir @[bien:satigny-chateau-de-choully] avant vendredi" } });
const ancienneLue = (await appel(`/notes/${ancienne.corps.note.id}`)).corps.note;
cas("un marqueur sous l'ancien slug porte le titre d'aujourd'hui, le lien est rangé sous le nouveau slug", ancienne.status === 201
  && ancienneLue.texte === "Revoir @[bien:satigny-chateau-de-choully] avant vendredi"
  && ancienneLue.texte_lu === `Revoir ${renomme.titre} avant vendredi`
  && ancienneLue.liens[0].cible === "satigny-demeure-xviiie-siecle" && ancienneLue.liens[0].nom === renomme.titre);
{
  const fetchGithub = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("GitHub en panne"); };
  const enPanne = await appel("/notes");
  const uneEnPanne = await appel(`/notes/${ancienne.corps.note.id}`);
  globalThis.fetch = fetchGithub;
  cas("GitHub en panne : GET /notes et GET /notes/<id> répondent 200, les biens sous leur slug", enPanne.status === 200 && uneEnPanne.status === 200
    && uneEnPanne.corps.note.texte_lu === "Revoir satigny-chateau-de-choully avant vendredi");
}
cas("…et se retrouve par l'un ou l'autre slug", (await appel("/notes?bien=satigny-chateau-de-choully")).corps.notes.some((n) => n.id === ancienne.corps.note.id)
  && (await appel("/notes?bien=satigny-demeure-xviiie-siecle")).corps.notes.some((n) => n.id === ancienne.corps.note.id));

console.log("La corbeille");
const v = (await appel(`/notes/${avecCle.corps.note.id}`)).corps.note;
const jetee = await appel(`/notes/${v.id}/corbeille`, { methode: "POST", alix: true });
cas("à la corbeille (Alix comprise) : supprimee_le, rev avance, version reste", jetee.status === 200 && jetee.corps.note.supprimee_le && jetee.corps.note.rev > v.rev
  && jetee.corps.note.version === v.version);
cas("elle quitte la liste et ses filtres, et paraît dans ?corbeille=1", !(await appel("/notes")).corps.notes.some((n) => n.id === v.id)
  && !(await appel(`/notes?bien=${bien.slug}`)).corps.notes.some((n) => n.id === v.id)
  && (await appel("/notes?corbeille=1")).corps.notes.some((n) => n.id === v.id));
const sC = sequence();
cas("une note à la corbeille ne se modifie pas : 409, séquence inchangée", (await appel(`/notes/${v.id}`, { methode: "PUT", corps: { texte: "x", version: v.version } })).status === 409 && sequence() === sC);
const restauree = await appel(`/notes/${v.id}/restaurer`, { methode: "POST" });
cas("restaurée : de retour dans la liste, version inchangée", restauree.status === 200 && restauree.corps.note.supprimee_le === null
  && restauree.corps.note.version === v.version && (await appel("/notes")).corps.notes.some((n) => n.id === v.id));
const horsCorbeille = await appel(`/notes/${v.id}`, { methode: "DELETE" });
cas("effacer une note hors de la corbeille : 409", horsCorbeille.status === 409 && (await appel(`/notes/${v.id}`)).status === 200);
await appel(`/notes/${v.id}/corbeille`, { methode: "POST" });
cas("Alix n'efface jamais pour de bon : 403", (await appel(`/notes/${v.id}`, { methode: "DELETE", alix: true })).status === 403 && (await appel(`/notes/${v.id}`)).status === 200);
const sE = sequence();
const effacee = await appel(`/notes/${v.id}`, { methode: "DELETE" });
cas("depuis la corbeille, Greg l'efface : la note et ses liens partent, la séquence avance d'un cran", effacee.status === 200 && effacee.corps.supprimee === v.id
  && sequence() === sE + 1 && (await appel(`/notes/${v.id}`)).status === 404 && compter("SELECT count(*) n FROM notes_liens WHERE note = ?", v.id) === 0);

console.log("Les ajouts d'Alix");
await baseNotes(env());
const avantAjout = (await appel(`/notes/${parAlix.corps.note.id}`)).corps.note;
const neuf = await ajouter(D1, { note: avantAjout.id, courtier: GREG, texte: "Le notaire confirme jeudi", cle: "wamid.AJOUT#1" });
const rejoue = await ajouter(D1, { note: avantAjout.id, courtier: GREG, texte: "Le notaire confirme jeudi", cle: "wamid.AJOUT#1" });
const apresAjout = (await appel(`/notes/${avantAjout.id}`)).corps.note;
cas("un ajout d'Alix est gardé à part, une seule fois, et la version avance", neuf && !rejoue && apresAjout.version === avantAjout.version + 1
  && apresAjout.modifie_par === "alix" && apresAjout.ajouts.length === 1 && apresAjout.ajouts[0].texte === "Le notaire confirme jeudi" && apresAjout.texte === avantAjout.texte);
cas("un ajout sur la note d'un autre compte ne s'écrit pas", !(await ajouter(D1, { note: deLea.id, courtier: GREG, texte: "x", cle: "wamid.AJOUT#2" })));

console.log("La route des ajouts (étape 3)");
{
  const cible = (await appel(`/notes/${parAlix.corps.note.id}`)).corps.note;
  const sA = sequence();
  const r0A = (await appel("/notes")).corps.rev;
  const ajoute = await appel(`/notes/${cible.id}/ajouts`, { methode: "POST", alix: true, corps: { texte: "  Le vendeur baisse à 1,2 M  ", cle: "wamid.ROUTE#1" } });
  const a = ajoute.corps?.note;
  cas("POST /notes/<id>/ajouts par Alix : 201, l'ajout rangé sous le texte, la version avance d'un cran", ajoute.status === 201 && a?.id === cible.id
    && a.version === cible.version + 1 && a.texte === cible.texte && a.modifie_par === "alix" && a.ajouts.length === cible.ajouts.length + 1
    && a.ajouts.at(-1).texte === "Le vendeur baisse à 1,2 M" && sequence() === sA + 1 && a.rev === sA + 1
    && compter("SELECT count(*) n FROM notes_ajouts WHERE cle = ?", `${GREG}:wamid.ROUTE#1`) === 1);
  const vu = (await appel(`/notes?depuis=${r0A}`)).corps;
  cas("…et la note complétée revient dans ?depuis=, avec son ajout", vu.notes.length === 1 && vu.notes[0].id === cible.id
    && vu.notes[0].ajouts.at(-1)?.texte === "Le vendeur baisse à 1,2 M" && vu.rev === a.rev);
  const rejouee = await appel(`/notes/${cible.id}/ajouts`, { methode: "POST", alix: true, corps: { texte: "Le vendeur baisse à 1,2 M", cle: "wamid.ROUTE#1" } });
  cas("la même clé rejouée : 200, deja, un seul ajout, la version avancée une seule fois", rejouee.status === 200 && rejouee.corps.deja === true
    && rejouee.corps.note.id === cible.id && rejouee.corps.note.version === cible.version + 1 && rejouee.corps.note.ajouts.length === a.ajouts.length
    && compter("SELECT count(*) n FROM notes_ajouts WHERE cle = ?", `${GREG}:wamid.ROUTE#1`) === 1);
  const autreNote = (await appel("/notes", { methode: "POST", corps: { texte: "Une autre note" } })).corps.note;
  const sK = sequence();
  const volee = await appel(`/notes/${autreNote.id}/ajouts`, { methode: "POST", alix: true, corps: { texte: "Le vendeur baisse à 1,2 M", cle: "wamid.ROUTE#1" } });
  cas("la même clé sur une autre note : 409, l'erreur et la note demandée, rien d'ajouté", volee.status === 409
    && volee.corps.erreur === "Cette clé sert déjà à une autre note." && volee.corps.deja === undefined
    && volee.corps.note?.id === autreNote.id && volee.corps.note.ajouts.length === 0 && volee.corps.note.version === autreNote.version
    && sequence() === sK && compter("SELECT count(*) n FROM notes_ajouts WHERE note = ?", autreNote.id) === 0);
  await appel(`/notes/${autreNote.id}/corbeille`, { methode: "POST" });
  const voleeJetee = await appel(`/notes/${autreNote.id}/ajouts`, { methode: "POST", alix: true, corps: { texte: "x", cle: "wamid.ROUTE#1" } });
  cas("…et sur une autre note à la corbeille : le même 409", voleeJetee.status === 409 && voleeJetee.corps.erreur === "Cette clé sert déjà à une autre note."
    && voleeJetee.corps.note?.id === autreNote.id && voleeJetee.corps.note.supprimee_le !== null);
  await appel(`/notes/${autreNote.id}`, { methode: "DELETE" });
  const sH = sequence();
  cas("hors Alix : 403, rien d'écrit", (await appel(`/notes/${cible.id}/ajouts`, { methode: "POST", corps: { texte: "Par l'écran", cle: "wamid.ROUTE#2" } })).status === 403
    && compter("SELECT count(*) n FROM notes_ajouts WHERE cle LIKE '%wamid.ROUTE#2'") === 0 && sequence() === sH);
  const sans = await appel(`/notes/${cible.id}/ajouts`, { methode: "POST", alix: true, corps: { texte: "Sans clé" } });
  cas("sans clé, avec une clé trop longue, un texte vide ou trop long : 400, rien d'écrit", sans.status === 400
    && (await appel(`/notes/${cible.id}/ajouts`, { methode: "POST", alix: true, corps: { texte: "x", cle: "c".repeat(201) } })).status === 400
    && (await appel(`/notes/${cible.id}/ajouts`, { methode: "POST", alix: true, corps: { texte: "   ", cle: "wamid.ROUTE#3" } })).status === 400
    && (await appel(`/notes/${cible.id}/ajouts`, { methode: "POST", alix: true, corps: { texte: "a".repeat(100001), cle: "wamid.ROUTE#3" } })).status === 400
    && sequence() === sH && (await appel(`/notes/${cible.id}`)).corps.note.version === cible.version + 1);
  cas("la note d'un autre compte : 404", (await appel(`/notes/${deLea.id}/ajouts`, { methode: "POST", alix: true, corps: { texte: "x", cle: "wamid.ROUTE#4" } })).status === 404
    && (await appel("/notes/n000000000000/ajouts", { methode: "POST", alix: true, corps: { texte: "x", cle: "wamid.ROUTE#4" } })).status === 404
    && compter("SELECT count(*) n FROM notes_ajouts WHERE note = ?", deLea.id) === 0);
  const jetee = (await appel("/notes", { methode: "POST", corps: { texte: "À jeter" } })).corps.note;
  await appel(`/notes/${jetee.id}/ajouts`, { methode: "POST", alix: true, corps: { texte: "Avant la corbeille", cle: "wamid.ROUTE#5" } });
  await appel(`/notes/${jetee.id}/corbeille`, { methode: "POST" });
  const sJ = sequence();
  const refusee = await appel(`/notes/${jetee.id}/ajouts`, { methode: "POST", alix: true, corps: { texte: "Après", cle: "wamid.ROUTE#6" } });
  const rejoueeJetee = await appel(`/notes/${jetee.id}/ajouts`, { methode: "POST", alix: true, corps: { texte: "Avant la corbeille", cle: "wamid.ROUTE#5" } });
  cas("une note à la corbeille : 409 et la note, rien d'ajouté ; une clé déjà employée y rend deja", refusee.status === 409 && refusee.corps.note?.id === jetee.id
    && refusee.corps.note.supprimee_le !== null && refusee.corps.note.ajouts.length === 1 && sequence() === sJ
    && rejoueeJetee.status === 200 && rejoueeJetee.corps.deja === true && rejoueeJetee.corps.note.ajouts.length === 1);
  // La garde du batch lui-même : la note passée à la corbeille juste après la lecture de la route.
  cas("ajouter() refuse dans son batch une note à la corbeille", !(await ajouter(D1, { note: jetee.id, courtier: GREG, texte: "x", cle: "wamid.ROUTE#7" }))
    && compter("SELECT count(*) n FROM notes_ajouts WHERE note = ?", jetee.id) === 1);
  cas("un GET sur …/ajouts : 404", (await appel(`/notes/${cible.id}/ajouts`, { alix: true })).status === 404);
  await appel(`/notes/${jetee.id}`, { methode: "DELETE" });
}

console.log("La purge à 30 jours");
const vieille = (await appel("/notes", { methode: "POST", corps: { texte: `Vieille note sur @[bien:${bien.slug}]`, liens: [{ genre: "client", cible: client.id }] } })).corps.note;
await ajouter(D1, { note: vieille.id, courtier: GREG, texte: "ajout qui partira", cle: "wamid.AJOUT#purge" });
const recente = (await appel("/notes", { methode: "POST", corps: { texte: "Récente à la corbeille" } })).corps.note;
const leaVieille = (await appel("/notes", { methode: "POST", qui: LEA, corps: { texte: "Vieille note de Léa" } })).corps.note;
for (const n of [vieille, recente]) await appel(`/notes/${n.id}/corbeille`, { methode: "POST" });
await appel(`/notes/${leaVieille.id}/corbeille`, { methode: "POST", qui: LEA });
const ilYa = (jours) => new Date(Date.now() - jours * 864e5).toISOString();
D1.sqlite.prepare("UPDATE notes SET supprimee_le = ? WHERE id IN (?, ?)").run(ilYa(31), vieille.id, leaVieille.id);
D1.sqlite.prepare("UPDATE notes SET supprimee_le = ? WHERE id = ?").run(ilYa(29), recente.id);
const avantPurge = { liens: compter("SELECT count(*) n FROM notes_liens WHERE note = ?", vieille.id), ajouts: compter("SELECT count(*) n FROM notes_ajouts WHERE note = ?", vieille.id) };
const sP = sequence();
await appel("/notes");
cas("la liste purge la corbeille de plus de 30 jours : la note, ses liens et ses ajouts partent", avantPurge.liens === 2 && avantPurge.ajouts === 1
  && compter("SELECT count(*) n FROM notes WHERE id = ?", vieille.id) === 0 && compter("SELECT count(*) n FROM notes_liens WHERE note = ?", vieille.id) === 0
  && compter("SELECT count(*) n FROM notes_ajouts WHERE note = ?", vieille.id) === 0);
cas("la purge avance la séquence d'un cran", sequence() === sP + 1);
const sL = sequence();
await appel("/notes");
cas("une liste complète sans rien à purger n'avance pas la séquence", sequence() === sL);
cas("…pas celle de 29 jours, ni celle d'un autre compte", (await appel(`/notes/${recente.id}`)).status === 200 && compter("SELECT count(*) n FROM notes WHERE id = ?", leaVieille.id) === 1);

console.log("La relecture ?depuis=");
const r0 = (await appel("/notes")).corps.rev;
const appelsAvant = github.appels;
// Les instructions envoyées à la base pendant la relecture.
const envoyees = [];
const prepare = D1.prepare;
D1.prepare = (sql) => { envoyees.push(sql.replace(/\s+/g, " ").trim()); return prepare(sql); };
const rien = await appel(`/notes?depuis=${r0}`);
D1.prepare = prepare;
cas("sans changement : {rev, notes, groupes} seulement, listes vides, sans lire le dépôt", rien.status === 200 && rien.corps.rev === r0 && Array.isArray(rien.corps.notes)
  && !rien.corps.notes.length && Array.isArray(rien.corps.groupes) && !rien.corps.groupes.length && Object.keys(rien.corps).sort().join() === "groupes,notes,rev"
  && github.appels === appelsAvant);
const plan = D1.sqlite.prepare("EXPLAIN QUERY PLAN " + envoyees[1]).all(r0, GREG).map((l) => l.detail).join(" | ");
const planGroupes = D1.sqlite.prepare("EXPLAIN QUERY PLAN " + envoyees[2]).all(r0, GREG).map((l) => l.detail).join(" | ");
cas("…et ne lit que la séquence et les index sur rev (notes, groupes)", envoyees.length === 3 && /FROM notes_sequence WHERE id = 1/.test(envoyees[0])
  && /^SELECT \* FROM notes WHERE rev > \?1/.test(envoyees[1]) && /USING INDEX sqlite_autoindex_notes_\d+ \(rev>\?\)/.test(plan)
  && /^SELECT \* FROM notes_groupes WHERE courtier = \?2 AND rev > \?1/.test(envoyees[2]) && /USING INDEX notes_groupes_courtier \(courtier=\? AND rev>\?\)/.test(planGroupes)
  && !envoyees.some((q) => /count\(/i.test(q)));
cas("la relecture ne prolonge pas la session ; une autre lecture, si", rien.cookie === null && (await appel("/notes")).cookie?.startsWith("mp_gestion="));
await appel(`/notes/${recente.id}/restaurer`, { methode: "POST" });
const change = await appel(`/notes?depuis=${r0}`);
cas("après un changement : la note changée seule, avec sa nouvelle rev", change.corps.notes.length === 1 && change.corps.notes[0].id === recente.id
  && change.corps.notes[0].rev === change.corps.rev && change.corps.rev === r0 + 1);
await appel(`/notes/${recente.id}/corbeille`, { methode: "POST" });
cas("une note mise à la corbeille revient aussi dans ?depuis=", (await appel(`/notes?depuis=${r0 + 1}`)).corps.notes[0]?.supprimee_le !== null);
{
  const avecBien = (await appel("/notes", { methode: "POST", corps: { texte: "Revoir @[bien:satigny-demeure-xviiie-siecle]" } })).corps.note;
  const appelsBien = github.appels;
  const lu = (await appel(`/notes?depuis=${avecBien.rev - 1}`)).corps.notes.find((n) => n.id === avecBien.id);
  cas("une note qui nomme un bien revient dans ?depuis= sans lire le dépôt : le bien garde son slug, l'écran a les titres", github.appels === appelsBien
    && lu?.texte_lu === "Revoir satigny-demeure-xviiie-siecle" && lu.liens[0].nom === "");
}

console.log("Le rappel");
const nr = (await appel(`/notes/${n1.id}`)).corps.note;
const sR = sequence();
const regle = await appel(`/notes/${n1.id}/rappel`, { methode: "PUT", corps: { quand: "2026-12-18T08:00:45.120Z" } });
cas("un rappel se règle, ramené à la minute, « programme » ; rev avance, version reste", regle.status === 200
  && JSON.stringify(regle.corps.note.rappel) === JSON.stringify({ le: "2026-12-18T08:00Z", fait_le: null, etat: "programme" })
  && regle.corps.note.version === nr.version && regle.corps.note.rev === sR + 1);
const sSi = sequence();
const mauvaisSi = await appel(`/notes/${n1.id}/rappel`, { methode: "PUT", corps: { quand: "2026-12-19T08:00Z", si: "2026-12-17T08:00Z" } });
cas("avec un si qui ne vaut plus : 409 et la note à jour, rien d'écrit", mauvaisSi.status === 409 && mauvaisSi.corps.note.rappel.le === "2026-12-18T08:00Z" && sequence() === sSi);
cas("avec si null alors qu'un rappel existe : 409", (await appel(`/notes/${n1.id}/rappel`, { methode: "PUT", corps: { quand: "2026-12-19T08:00Z", si: null } })).status === 409);
const bonSi = await appel(`/notes/${n1.id}/rappel`, { methode: "PUT", alix: true, corps: { quand: "2026-12-19T09:30Z", si: "2026-12-18T08:00Z" } });
cas("avec le bon si : écrit", bonSi.status === 200 && bonSi.corps.note.rappel.le === "2026-12-19T09:30Z");
D1.sqlite.prepare("UPDATE notes SET rappel_etat = 'envoye', rappel_fait_le = '2026-12-19T09:30:10Z' WHERE id = ?").run(n1.id);
const reporte = await appel(`/notes/${n1.id}/rappel`, { methode: "PUT", corps: { quand: "2026-12-20T09:30Z" } });
cas("un rappel déjà envoyé, réglé de nouveau, repart « programme »", reporte.corps.note.rappel.etat === "programme" && reporte.corps.note.rappel.fait_le === null);
cas("une date invalide : 400", (await appel(`/notes/${n1.id}/rappel`, { methode: "PUT", corps: { quand: "2026-02-30T08:00Z" } })).status === 400
  && (await appel(`/notes/${n1.id}/rappel`, { methode: "PUT", corps: { quand: "2026-12-20T08:00+01:00" } })).status === 400);
const efface = await appel(`/notes/${n1.id}/rappel`, { methode: "DELETE" });
cas("le rappel s'efface", efface.status === 200 && efface.corps.note.rappel === null);
cas("une note à la corbeille ne reçoit pas de rappel : 409", (await appel(`/notes/${recente.id}/rappel`, { methode: "PUT", corps: { quand: "2026-12-20T08:00Z" } })).status === 409);
const avecRappel = await appel("/notes", { methode: "POST", corps: { texte: "Rappel à la création", rappel: { quand: "2026-12-21T07:00Z" } } });
cas("un rappel donné à la création", avecRappel.status === 201 && avecRappel.corps.note.rappel?.le === "2026-12-21T07:00Z" && avecRappel.corps.note.rappel.etat === "programme");

console.log("Le détachement");
const nomme = (await appel("/notes", { methode: "POST", corps: { texte: `Rappeler @[client:${client.id}] pour @[bien:${bien.slug}]` } })).corps.note;
const chezLea = (await appel("/notes", { methode: "POST", qui: LEA, corps: { texte: `Revoir @[client:${client.id}]` } })).corps.note;
const rD = (await appel("/notes")).corps.rev;
const supp = await appel(`/clients/recherches/${client.id}`, { methode: "DELETE" });
const apresClient = (await appel(`/notes/${nomme.id}`)).corps.note;
const lc = lien(apresClient, "client", client.id);
cas("un client supprimé : le lien reste, détaché, sous son dernier nom", supp.status === 200 && lc?.detache_le && lc.libelle === "Anne Martin" && lc.nom === "");
const lcLea = (await appel(`/notes/${chezLea.id}`, { qui: LEA })).corps.note;
cas("chez un autre compte, le lien se détache sans libellé : le nom du client ne lui parvient pas", lcLea.liens[0].detache_le && lcLea.liens[0].libelle === ""
  && lcLea.texte_lu === `Revoir ${client.id}`);
cas("texte_lu garde le dernier nom, le texte ne change pas", apresClient.texte_lu === `Rappeler Anne Martin pour ${bien.titre}` && apresClient.texte === nomme.texte);
cas("la note ne se trouve plus par ce client, et revient dans ?depuis= avec une rev neuve", !(await appel(`/notes?client=${client.id}`)).corps.notes.length
  && (await appel(`/notes?depuis=${rD}`)).corps.notes.some((n) => n.id === nomme.id) && apresClient.version === nomme.version);
const reecrite = await appel(`/notes/${nomme.id}`, { methode: "PUT", corps: { texte: nomme.texte + " (à faire)", version: nomme.version } });
cas("le texte réécrit, une mention détachée encore nommée reste détachée", lien(reecrite.corps.note, "client", client.id)?.detache_le === lc.detache_le);
const supprimeBien = await appel(`/annonces/${bien.slug}`, { methode: "DELETE" });
const apresBien = (await appel(`/notes/${nomme.id}`)).corps.note;
const lb = lien(apresBien, "bien", bien.slug);
cas("un bien supprimé : le lien reste, détaché, sous son titre", supprimeBien.status === 200 && lb?.detache_le && lb.libelle === bien.titre && lb.nom === "");
cas("texte_lu d'une cible détachée : le libellé", apresBien.texte_lu === `Rappeler Anne Martin pour ${bien.titre} (à faire)`);
const sansMention = await appel(`/notes/${nomme.id}`, { methode: "PUT", corps: { texte: "Plus de mention", version: apresBien.version } });
cas("une mention détachée que le texte ne nomme plus s'en va", sansMention.status === 200 && sansMention.corps.note.liens.length === 0);

console.log("La note de la fiche : la double écriture (étape 2)");
{
  const rid = autreClient.id, fid = "f" + autreClient.id;
  const copieDe = (id) => D1.sqlite.prepare("SELECT notes FROM recherches WHERE id = ?").get(id).notes;
  const ligneF = () => D1.sqlite.prepare("SELECT * FROM notes WHERE id = ?").get(fid);
  const sans = async () => (await ecartsFiche(D1)).length === 0;
  const fiche = { id: rid, courtier: GREG };
  cas("avant toute écriture : la fiche est vide, aucun écart", copieDe(rid) === "" && !ligneF() && await sans());

  const s0 = sequence();
  const ecrite = await ecrireFiche(D1, { recherche: fiche, texte: "  Cherche au calme  ", par: GREG });
  const f1 = ligneF();
  cas("ecrireFiche crée la note de la fiche : f<id>, épinglée, origine gestion, liée au client par la fiche, copiée", ecrite === fid
    && f1.fiche_de === rid && f1.epinglee_le && f1.origine === "gestion" && f1.auteur === GREG && f1.texte === "Cherche au calme" && f1.version === 1
    && f1.rev === s0 + 1 && sequence() === s0 + 1 && copieDe(rid) === "Cherche au calme" && await sans()
    && compter("SELECT count(*) n FROM notes_liens WHERE note = ? AND genre = 'client' AND cible = ? AND par = 'fiche'", fid, rid) === 1);
  const parClient = (await appel(`/notes?client=${rid}`)).corps.notes;
  cas("elle se trouve par le client, en tête (épinglée)", parClient[0]?.id === fid && parClient[0].fiche_de === rid);

  const s1 = sequence();
  cas("le même texte : rien d'écrit, la séquence ne bouge pas", (await ecrireFiche(D1, { recherche: fiche, texte: "Cherche au calme", par: GREG })) === null
    && sequence() === s1 && ligneF().version === 1);

  await ecrireFiche(D1, { recherche: fiche, texte: `Cherche au calme, voir @[bien:${autreBien.slug}]`, par: "alix" });
  const f2 = ligneF();
  cas("un autre texte le remplace sans version : version 2, rev neuve, mention refaite, copie", f2.version === 2 && f2.rev === s1 + 1 && f2.modifie_par === "alix"
    && f2.epinglee_le === f1.epinglee_le && copieDe(rid) === f2.texte && await sans()
    && compter("SELECT count(*) n FROM notes_liens WHERE note = ? AND genre = 'bien' AND cible = ? AND par = 'mention'", fid, autreBien.slug) === 1);

  const put = await appel(`/notes/${fid}`, { methode: "PUT", corps: { texte: "Réécrite dans l'espace Notes", version: 2 } });
  cas("un PUT de l'espace Notes recopie le texte dans la fiche", put.status === 200 && copieDe(rid) === "Réécrite dans l'espace Notes" && await sans());
  const perimee = await appel(`/notes/${fid}`, { methode: "PUT", corps: { texte: "Sur une version périmée", version: 2 } });
  let refusee = false;
  try {
    const { modifier } = await import(pathToFileURL(path.join(SITE, "gestion", "notes-d1.mjs")));
    await modifier(D1, { ...ligneF(), liens: [] }, { version: 2, texte: "concurrente", maintenant: new Date().toISOString(), par: GREG });
  } catch (e) { refusee = e.constructor.name === "Conflit"; }
  cas("une écriture refusée par la garde ne laisse pas sa copie", perimee.status === 409 && refusee && copieDe(rid) === "Réécrite dans l'espace Notes");

  await appel(`/notes/${fid}/corbeille`, { methode: "POST" });
  cas("à la corbeille : la fiche montre ''", copieDe(rid) === "" && await sans());
  await appel(`/notes/${fid}/restaurer`, { methode: "POST" });
  cas("restaurée : la fiche montre son texte", copieDe(rid) === "Réécrite dans l'espace Notes" && await sans());

  const sV = sequence();
  cas("ecrireFiche d'un texte vide la met à la corbeille, avec la copie", (await ecrireFiche(D1, { recherche: fiche, texte: "  ", par: GREG })) === fid
    && ligneF().supprimee_le && sequence() === sV + 1 && copieDe(rid) === "" && await sans());
  const sV2 = sequence();
  cas("…une seconde fois : rien, la séquence ne bouge pas", (await ecrireFiche(D1, { recherche: fiche, texte: "", par: GREG })) === null && sequence() === sV2);
  const vRevenue = ligneF().version;
  await ecrireFiche(D1, { recherche: fiche, texte: "Réécrite dans l'espace Notes", par: GREG });
  cas("un texte, même identique, la sort de la corbeille : version + 1, copie", !ligneF().supprimee_le && ligneF().version === vRevenue + 1
    && copieDe(rid) === "Réécrite dans l'espace Notes" && await sans());

  const lienFiche = () => compter("SELECT count(*) n FROM notes_liens WHERE note = ? AND genre = 'client' AND cible = ? AND par = 'fiche' AND detache_le IS NULL", fid, rid);
  const sansLeClient = await appel(`/notes/${fid}`, { methode: "PUT", corps: { liens: [{ genre: "bien", cible: autreBien.slug }], version: ligneF().version } });
  const parLeClient = (await appel(`/notes?client=${rid}`)).corps.notes;
  cas("un PUT dont les liens omettent le client : la note de la fiche garde son lien, et se trouve encore par le client",
    sansLeClient.status === 200 && lienFiche() === 1 && parLeClient.some((n) => n.id === fid)
    && sansLeClient.corps.note.liens.some((l) => l.genre === "bien" && l.cible === autreBien.slug && l.par === "fiche"));
  const videListe = await appel(`/notes/${fid}`, { methode: "PUT", corps: { liens: [], version: ligneF().version } });
  cas("…même avec une liste vide : seul le lien du client reste", videListe.status === 200 && lienFiche() === 1
    && compter("SELECT count(*) n FROM notes_liens WHERE note = ? AND par = 'fiche'", fid) === 1);
  // Un lien perdu autrement (une base d'avant ce correctif) : ecrireFiche le rend.
  D1.sqlite.prepare("DELETE FROM notes_liens WHERE note = ? AND par = 'fiche'").run(fid);
  const sansLien = compter("SELECT count(*) n FROM notes_liens WHERE note = ? AND par = 'fiche'", fid);
  await ecrireFiche(D1, { recherche: fiche, texte: "Le lien revient", par: GREG });
  cas("ecrireFiche rend son lien de fiche à la note qui l'a perdu", sansLien === 0
    && compter("SELECT count(*) n FROM notes_liens WHERE note = ? AND genre = 'client' AND cible = ? AND par = 'fiche'", fid, rid) === 1);

  await ajouter(D1, { note: fid, courtier: GREG, texte: "Ajout d'Alix", cle: "wamid.FICHE#1" });
  cas("un ajout d'Alix sur la note de la fiche : la copie reste le texte de Greg", copieDe(rid) === "Le lien revient" && await sans());

  await appel(`/notes/${fid}/corbeille`, { methode: "POST" });
  D1.sqlite.prepare("UPDATE recherches SET notes = 'périmée' WHERE id = ?").run(rid);
  const effacee = await appel(`/notes/${fid}`, { methode: "DELETE" });
  cas("effacée pour de bon : la fiche montre ''", effacee.status === 200 && !ligneF() && copieDe(rid) === "" && await sans());

  await ecrireFiche(D1, { recherche: fiche, texte: "Recréée", par: GREG });
  cas("après l'effacement, ecrireFiche la recrée en version 1", ligneF()?.version === 1 && copieDe(rid) === "Recréée" && await sans());
  await appel(`/notes/${fid}/corbeille`, { methode: "POST" });
  D1.sqlite.prepare("UPDATE notes SET supprimee_le = ? WHERE id = ?").run(new Date(Date.now() - 31 * 864e5).toISOString(), fid);
  D1.sqlite.prepare("UPDATE recherches SET notes = 'périmée' WHERE id = ?").run(rid);
  await appel("/notes");
  cas("purgée après 30 jours : la fiche montre ''", !ligneF() && copieDe(rid) === "" && await sans());

  D1.sqlite.prepare("UPDATE recherches SET notes = 'à la main' WHERE id = ?").run(rid);
  const vus = await ecartsFiche(D1);
  D1.sqlite.prepare("UPDATE recherches SET notes = '' WHERE id = ?").run(rid);
  cas("ecartsFiche rend la recherche dont la fiche diffère de sa note", vus.join() === rid && await sans());

  // Une note ordinaire, de bout en bout : aucune instruction n'écrit dans recherches.
  const envoyees = [];
  const prepare = D1.prepare;
  D1.prepare = (sql) => { envoyees.push(sql); return prepare(sql); };
  const o = (await appel("/notes", { methode: "POST", corps: { texte: `Ordinaire, @[bien:${autreBien.slug}]`, liens: [{ genre: "client", cible: rid }] } })).corps.note;
  await appel(`/notes/${o.id}`, { methode: "PUT", corps: { texte: "Ordinaire, réécrite", version: 1 } });
  await appel(`/notes/${o.id}/rappel`, { methode: "PUT", corps: { quand: "2027-01-04T08:00Z" } });
  await ajouter(D1, { note: o.id, courtier: GREG, texte: "Ajout", cle: "wamid.ORDINAIRE#1" });
  await appel(`/notes/${o.id}/corbeille`, { methode: "POST" });
  await appel(`/notes/${o.id}/restaurer`, { methode: "POST" });
  await appel(`/notes/${o.id}/corbeille`, { methode: "POST" });
  await appel(`/notes/${o.id}`, { methode: "DELETE" });
  D1.prepare = prepare;
  cas("une note ordinaire n'écrit jamais dans recherches", envoyees.length > 10 && !envoyees.some((q) => /(UPDATE|INTO|FROM)\s+recherches\b/i.test(q) && !/^\s*SELECT/i.test(q))
    && copieDe(rid) === "" && await sans());
}

console.log("La note de la fiche : la reprise (étape 2)");
{
  const B = await fauxD1();
  const reglage = () => B.sqlite.prepare("SELECT valeur FROM reglages WHERE cle = 'reprise_notes_fiche'").get();
  oublierBaseNotes();
  await baseNotes({ RECHERCHES: B });
  cas("sans table des recherches : les tables des notes se font, rien n'est repris ni marqué", !reglage()
    && B.sqlite.prepare("SELECT count(*) n FROM notes").get().n === 0 && !B.sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name = 'recherches'").get());
  // Une note ordinaire déjà là, et la liste complète (sa purge) : rien ne touche à une table des recherches absente.
  const deja = await creerNote(B, { id: "n0000000000b1", courtier: GREG, texte: "Déjà là", liens: [], origine: "gestion", auteur: GREG, maintenant: "2026-12-14T09:00:00.000Z", rappel: null, cle: null });
  const { lister } = await import(pathToFileURL(path.join(SITE, "gestion", "notes-d1.mjs")));
  const liste = await lister(B, GREG);
  cas("sans table des recherches, la liste et sa purge passent", deja.neuve && liste.lignes.length === 1 && liste.rev === 1 && (await ecartsFiche(B)).length === 0);

  // Les recherches arrivent (reprise de R2) : deux avec des notes, une sans.
  oublierBase();
  const anciennes = [
    { id: "r00000000b2", courtier: GREG, client: { nom: "Deux" }, criteres: {}, notes: "Notes de Deux", modifie: "2026-12-01T10:00:00.000Z" },
    { id: "r00000000b1", courtier: GREG, client: { nom: "Un" }, criteres: {}, notes: "Notes d'Un", modifie: "2026-12-02T10:00:00.000Z" },
    { id: "r00000000b3", courtier: LEA, client: { nom: "Trois" }, criteres: {}, notes: "" },
  ].map(repriseR2);
  await baseRecherches({ RECHERCHES: B }, async () => anciennes);
  oublierBase();
  cas("avant la reprise des notes : deux écarts", (await ecartsFiche(B)).join() === "r00000000b1,r00000000b2");

  oublierBaseNotes();
  await baseNotes({ RECHERCHES: B });
  const fiches = B.sqlite.prepare("SELECT * FROM notes WHERE fiche_de IS NOT NULL ORDER BY id").all();
  const seqB = () => B.sqlite.prepare("SELECT n FROM notes_sequence").get().n;
  cas("la reprise crée une note épinglée par recherche qui a des notes, après la séquence", fiches.length === 2
    && fiches.map((f) => f.id).join() === "fr00000000b1,fr00000000b2" && fiches.every((f) => f.origine === "reprise" && f.epinglee_le && f.version === 1)
    && fiches[0].texte === "Notes d'Un" && fiches[0].courtier === GREG && fiches.map((f) => f.rev).join() === "2,3" && seqB() === 3);
  cas("…liées au client par la fiche, marquée, sans écart", B.sqlite.prepare("SELECT count(*) n FROM notes_liens WHERE par = 'fiche' AND genre = 'client'").get().n === 2
    && / 2$/.test(reglage()?.valeur || "") && (await ecartsFiche(B)).length === 0);

  const photo = () => JSON.stringify([B.sqlite.prepare("SELECT * FROM notes ORDER BY id").all(), B.sqlite.prepare("SELECT * FROM notes_liens ORDER BY note, genre, cible").all(), seqB()]);
  const avant = photo();
  const envoyees = [];
  const prepare = B.prepare;
  B.prepare = (sql) => { envoyees.push(sql); return prepare(sql); };
  oublierBaseNotes();
  await baseNotes({ RECHERCHES: B });
  B.prepare = prepare;
  cas("marquée, elle ne se rejoue pas", photo() === avant && !envoyees.some((q) => /INSERT OR IGNORE INTO notes \(/.test(q)));
  B.sqlite.prepare("DELETE FROM reglages WHERE cle = 'reprise_notes_fiche'").run();
  oublierBaseNotes();
  await baseNotes({ RECHERCHES: B });
  cas("rejouée quand même (la marque effacée), elle ne change rien", photo() === avant && !!reglage());

  // La double écriture sur une note reprise.
  const f = "fr00000000b1";
  await corbeilleB(B, f);
  cas("une note reprise mise à la corbeille : copie ''", B.sqlite.prepare("SELECT notes FROM recherches WHERE id = 'r00000000b1'").get().notes === "" && (await ecartsFiche(B)).length === 0);
  oublierBaseNotes();
}
{
  // Les recherches de R2 passent dans la base avec la marque reprise_r2 : sans elle, la reprise des notes attend.
  const C = await fauxD1();
  C.sqlite.exec("CREATE TABLE recherches (id TEXT PRIMARY KEY, courtier TEXT NOT NULL, modifie TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '')");
  C.sqlite.exec("CREATE TABLE reglages (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL)");
  C.sqlite.prepare("INSERT INTO recherches VALUES ('r00000000c1', ?, '2026-12-01T10:00:00.000Z', 'Notes de C1')").run(GREG);
  const marque = () => C.sqlite.prepare("SELECT valeur FROM reglages WHERE cle = 'reprise_notes_fiche'").get();
  oublierBaseNotes();
  await baseNotes({ RECHERCHES: C });
  cas("sans la marque reprise_r2 : rien n'est repris ni marqué", !marque() && C.sqlite.prepare("SELECT count(*) n FROM notes").get().n === 0);
  C.sqlite.prepare("INSERT INTO reglages VALUES ('reprise_r2', '2026-12-14T10:00:00.000Z 1')").run();
  oublierBaseNotes();
  await baseNotes({ RECHERCHES: C });
  cas("la marque posée : la reprise se joue", !!marque() && C.sqlite.prepare("SELECT texte FROM notes WHERE id = 'fr00000000c1'").get()?.texte === "Notes de C1");
  oublierBaseNotes();
}
{
  // Une suppression pour de bon avance la séquence au-delà de la plus grande rev ; la reprise ne la fait pas reculer.
  const { corbeille: jeter, effacer } = await import(pathToFileURL(path.join(SITE, "gestion", "notes-d1.mjs")));
  const seqDe = (b) => b.sqlite.prepare("SELECT n FROM notes_sequence").get().n;
  const preparer = async (avecNotes) => {
    const b = await fauxD1();
    b.sqlite.exec("CREATE TABLE recherches (id TEXT PRIMARY KEY, courtier TEXT NOT NULL, modifie TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '')");
    b.sqlite.exec("CREATE TABLE reglages (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL)");
    oublierBaseNotes();
    await baseNotes({ RECHERCHES: b });
    for (const id of ["n0000000000d1", "n0000000000d2"]) {
      await creerNote(b, { id, courtier: GREG, texte: id, liens: [], origine: "gestion", auteur: GREG, maintenant: "2026-12-14T09:00:00.000Z", rappel: null, cle: null });
    }
    await jeter(b, "n0000000000d2", GREG, true, "2026-12-14T09:01:00.000Z");
    await effacer(b, "n0000000000d2", GREG);
    b.sqlite.prepare("INSERT INTO recherches VALUES ('r00000000d1', ?, '2026-12-01T10:00:00.000Z', ?)").run(GREG, avecNotes ? "Notes de D1" : "");
    b.sqlite.prepare("INSERT INTO reglages VALUES ('reprise_r2', '2026-12-14T10:00:00.000Z 1')").run();
    const s = seqDe(b);
    const max = b.sqlite.prepare("SELECT max(rev) m FROM notes").get().m;
    oublierBaseNotes();
    await baseNotes({ RECHERCHES: b });
    oublierBaseNotes();
    return { b, s, max };
  };
  const sans = await preparer(false);
  cas("après une suppression pour de bon, une reprise sans note à reprendre laisse la séquence où elle est", sans.s > sans.max && seqDe(sans.b) === sans.s
    && !!sans.b.sqlite.prepare("SELECT 1 FROM reglages WHERE cle = 'reprise_notes_fiche'").get());
  const avec = await preparer(true);
  const repris = avec.b.sqlite.prepare("SELECT rev FROM notes WHERE id = 'fr00000000d1'").get();
  cas("…avec une note à reprendre : sa rev et la séquence passent au-delà", avec.s > avec.max && repris?.rev === avec.s + 1 && seqDe(avec.b) === avec.s + 1);
}

console.log("Le rappel jusqu'à WhatsApp (étape 4)");
{
  const SOCLE = { SOCLE_URL: "https://porte.socle.test", SOCLE_SITE_CLE: "c".repeat(40) };
  const vrai = globalThis.fetch, erreur = console.error;
  const vers = [], journal = [];
  let reponse = async () => new Response(JSON.stringify({ signale: true }), { status: 202 });
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://porte.socle.test/")) return vrai(url, init);
    vers.push({ url: String(url), init, corps: JSON.parse(init.body) });
    return reponse();
  };
  console.error = (...a) => journal.push(a.join(" "));
  // Ce qui part après la réponse (waitUntil), attendu avant de regarder le faux socle.
  const apres = [];
  const ctx = { waitUntil: (p) => apres.push(p) };
  const ecrire = async (chemin, o = {}) => {
    const r = await appel(chemin, { e: env(SOCLE), ctx, ...o });
    await Promise.all(apres.splice(0));
    return r;
  };
  const signaux = () => vers.splice(0).map((v) => v.corps.note);
  try {
    const sans = (await ecrire("/notes", { methode: "POST", corps: { texte: "Sans rappel" } })).corps.note;
    cas("une note créée sans rappel n'est pas signalée", !!sans && !vers.length);
    const cree = await ecrire("/notes", { methode: "POST", corps: { texte: "Appeler le notaire", rappel: "2026-12-22T08:00Z" } });
    const r4 = cree.corps.note;
    const v = vers[0];
    cas("une note créée avec un rappel est signalée après la réponse : POST /site/<client>/notes {note}, la clé du site, sans redirection",
      cree.status === 201 && vers.length === 1 && v.url === "https://porte.socle.test/site/four-seasons-properties/notes" && v.init.method === "POST"
      && JSON.stringify(v.corps) === JSON.stringify({ note: r4.id }) && v.init.headers.authorization === `Bearer ${"c".repeat(40)}` && v.init.redirect === "manual");
    signaux();
    cas("une clé rejouée avec un rappel n'est pas signalée deux fois", (await ecrire("/notes", { methode: "POST", corps: { texte: "x", rappel: "2026-12-22T08:00Z", cle: "wamid.E4#1" } })).status === 201
      && signaux().length === 1 && (await ecrire("/notes", { methode: "POST", corps: { texte: "x", rappel: "2026-12-22T08:00Z", cle: "wamid.E4#1" } })).corps.deja === true && !vers.length);
    const change = await ecrire(`/notes/${r4.id}/rappel`, { methode: "PUT", corps: { quand: "2026-12-22T09:00Z" } });
    cas("un rappel changé est signalé", change.status === 200 && signaux().join() === r4.id);
    const perime = await ecrire(`/notes/${r4.id}/rappel`, { methode: "PUT", corps: { quand: "2026-12-23T09:00Z", si: "2026-12-22T08:00Z" } });
    cas("un rappel refusé (409) n'est pas signalé", perime.status === 409 && !vers.length);
    const reporteAlix = await ecrire(`/notes/${r4.id}/rappel`, { methode: "PUT", alix: true, corps: { quand: "2026-12-22T10:00Z" } });
    cas("un rappel reporté par Alix ({quand}) est signalé", reporteAlix.status === 200 && signaux().join() === r4.id);

    console.log("  la réservation");
    const sAvant = sequence();
    const perimee = await ecrire(`/notes/${r4.id}/rappel`, { methode: "PUT", alix: true, corps: { reserver: true, si: "2026-12-22T09:00Z" } });
    cas("une réservation périmée (Greg a changé l'heure) : 409 et la note à jour, rien d'écrit", perimee.status === 409 && perimee.corps.erreur
      && perimee.corps.note?.rappel?.le === "2026-12-22T10:00Z" && perimee.corps.note.rappel.fait_le === null && sequence() === sAvant);
    const avantRes = (await appel(`/notes/${r4.id}`)).corps.note;
    const res = await ecrire(`/notes/${r4.id}/rappel`, { methode: "PUT", alix: true, corps: { reserver: true, si: "2026-12-22T10:00Z" } });
    cas("une réservation acceptée : 200, fait_le posé, l'état reste « programme » ; rev avance, version reste", res.status === 200
      && res.corps.note.rappel.le === "2026-12-22T10:00Z" && !!res.corps.note.rappel.fait_le && res.corps.note.rappel.etat === "programme"
      && res.corps.note.version === avantRes.version && res.corps.note.rev === sAvant + 1 && sequence() === sAvant + 1);
    cas("la réservation n'est pas signalée au socle", !vers.length);
    const sRes = sequence();
    const deux = await ecrire(`/notes/${r4.id}/rappel`, { methode: "PUT", alix: true, corps: { reserver: true, si: "2026-12-22T10:00Z" } });
    cas("une seconde réservation du même rappel : 409, une seule passe", deux.status === 409 && deux.corps.note.rappel.fait_le === res.corps.note.rappel.fait_le && sequence() === sRes);
    {
      // Deux conteneurs au même instant : une seule des deux passe.
      const c = (await ecrire("/notes", { methode: "POST", corps: { texte: "Course", rappel: "2026-12-22T11:00Z" } })).corps.note;
      signaux();
      const duo = await Promise.all([1, 2].map(() => appel(`/notes/${c.id}/rappel`, { methode: "PUT", alix: true, corps: { reserver: true, si: "2026-12-22T11:00Z" } })));
      cas("deux réservations au même instant : une 200, une 409", duo.map((r) => r.status).sort().join() === "200,409");
      await ecrire(`/notes/${c.id}/corbeille`, { methode: "POST" });
      signaux();
    }

    console.log("  l'état");
    const sEtat = sequence();
    const envoye = await ecrire(`/notes/${r4.id}/rappel`, { methode: "PUT", alix: true, corps: { etat: "envoye", si: "2026-12-22T10:00Z" } });
    cas("l'état s'écrit : 200, « envoye » ; rev avance, rien n'est signalé", envoye.status === 200 && envoye.corps.note.rappel.etat === "envoye"
      && D1.sqlite.prepare("SELECT rappel_etat e FROM notes WHERE id = ?").get(r4.id).e === "envoye" && sequence() === sEtat + 1 && !vers.length);
    const attente = await ecrire(`/notes/${r4.id}/rappel`, { methode: "PUT", alix: true, corps: { etat: "en_attente", si: "2026-12-22T10:00Z" } });
    cas("…puis « en_attente » et « en_echec », sans accent", attente.corps.note.rappel.etat === "en_attente"
      && (await ecrire(`/notes/${r4.id}/rappel`, { methode: "PUT", alix: true, corps: { etat: "en_echec", si: "2026-12-22T10:00Z" } })).corps.note.rappel.etat === "en_echec");
    // Greg reprogramme pendant l'envoi : son nouveau rappel reste « programme ».
    await ecrire(`/notes/${r4.id}/rappel`, { methode: "PUT", corps: { quand: "2026-12-23T08:00Z" } });
    signaux();
    const sRepro = sequence();
    const tard = await ecrire(`/notes/${r4.id}/rappel`, { methode: "PUT", alix: true, corps: { etat: "envoye", si: "2026-12-22T10:00Z" } });
    cas("l'état après une reprogrammation : 409, le nouveau rappel reste « programme », rien d'écrit", tard.status === 409
      && tard.corps.note.rappel.le === "2026-12-23T08:00Z" && tard.corps.note.rappel.etat === "programme" && tard.corps.note.rappel.fait_le === null && sequence() === sRepro);
    cas("l'état d'un rappel pas encore réservé : 409", (await ecrire(`/notes/${r4.id}/rappel`, { methode: "PUT", alix: true, corps: { etat: "envoye", si: "2026-12-23T08:00Z" } })).status === 409);

    console.log("  les droits et les corps");
    const sDroits = sequence();
    const g1 = await ecrire(`/notes/${r4.id}/rappel`, { methode: "PUT", corps: { reserver: true, si: "2026-12-23T08:00Z" } });
    const g2 = await ecrire(`/notes/${r4.id}/rappel`, { methode: "PUT", corps: { etat: "envoye", si: "2026-12-23T08:00Z" } });
    cas("la gestion ne réserve pas et n'écrit pas l'état : 403 « Réservé à Alix. », rien d'écrit", g1.status === 403 && g2.status === 403
      && g1.corps.erreur === "Réservé à Alix." && g2.corps.erreur === "Réservé à Alix." && sequence() === sDroits && !vers.length);
    const illisibles = await Promise.all([
      { reserver: false, si: "2026-12-23T08:00Z" }, { reserver: true }, { etat: "programme", si: "2026-12-23T08:00Z" }, { etat: "envoyé", si: "2026-12-23T08:00Z" },
      { reserver: true, etat: "envoye", si: "2026-12-23T08:00Z" }, { reserver: true, quand: "2026-12-24T08:00Z", si: "2026-12-23T08:00Z" },
    ].map((corps) => appel(`/notes/${r4.id}/rappel`, { methode: "PUT", alix: true, corps })));
    cas("un corps mal formé (reserver faux, sans si, un état inconnu ou accentué, deux gestes à la fois) : 400, rien d'écrit",
      illisibles.every((r) => r.status === 400) && sequence() === sDroits);
    const deLea = (await appel("/notes", { methode: "POST", qui: LEA, corps: { texte: "Léa", rappel: "2026-12-23T08:00Z" } })).corps.note;
    cas("la note d'un autre compte : 404", (await appel(`/notes/${deLea.id}/rappel`, { methode: "PUT", alix: true, corps: { reserver: true, si: "2026-12-23T08:00Z" } })).status === 404);

    console.log("  la corbeille et le retrait");
    const jetee = await ecrire(`/notes/${r4.id}/corbeille`, { methode: "POST" });
    cas("une note qui a un rappel, mise à la corbeille : signalée", jetee.status === 200 && signaux().join() === r4.id);
    cas("…et sa réservation est refusée : 409", (await ecrire(`/notes/${r4.id}/rappel`, { methode: "PUT", alix: true, corps: { reserver: true, si: "2026-12-23T08:00Z" } })).status === 409);
    cas("…restaurée : signalée", (await ecrire(`/notes/${r4.id}/restaurer`, { methode: "POST" })).status === 200 && signaux().join() === r4.id);
    cas("…restaurée une seconde fois (rien ne change) : pas de signal", (await ecrire(`/notes/${r4.id}/restaurer`, { methode: "POST" })).status === 200 && !vers.length);
    cas("une note sans rappel, mise à la corbeille et restaurée : pas de signal", (await ecrire(`/notes/${sans.id}/corbeille`, { methode: "POST" })).status === 200
      && (await ecrire(`/notes/${sans.id}/restaurer`, { methode: "POST" })).status === 200 && !vers.length);
    {
      // « Supprimer le groupe » : un signal si une note jetée a un rappel, aucun sinon.
      const avecR = (await ecrire("/notes", { methode: "POST", corps: { texte: "Groupe, avec rappel", rappel: "2026-12-26T08:00Z" } })).corps.note;
      const sansR = (await ecrire("/notes", { methode: "POST", corps: { texte: "Groupe, sans rappel" } })).corps.note;
      const sansR2 = (await ecrire("/notes", { methode: "POST", corps: { texte: "Groupe, sans rappel non plus" } })).corps.note;
      signaux();
      const gR = (await ecrire("/notes/groupes", { methode: "POST", corps: { notes: [avecR.id, sansR.id] } })).corps.groupe;
      const gS = (await ecrire("/notes/groupes", { methode: "POST", corps: { notes: [sansR2.id] } })).corps.groupe;
      cas("créer un groupe n'est pas signalé, même avec une note qui a un rappel", !!gR && !!gS && !vers.length);
      const jeteR = await ecrire(`/notes/groupes/${gR.id}/corbeille`, { methode: "POST" });
      cas("« Supprimer le groupe » avec une note qui a un rappel : un signal après la réponse", jeteR.status === 200 && jeteR.corps.notes.length === 2
        && signaux().join() === avecR.id);
      const jeteS = await ecrire(`/notes/groupes/${gS.id}/corbeille`, { methode: "POST" });
      cas("« Supprimer le groupe » sans aucun rappel : aucun signal", jeteS.status === 200 && jeteS.corps.notes.length === 1 && !vers.length);
      cas("…ni une seconde fois, quand plus rien ne part à la corbeille", (await ecrire(`/notes/groupes/${gR.id}/corbeille`, { methode: "POST" })).corps.notes.length === 0
        && !vers.length);
      // Défaits, pour que les essais des groupes partent d'un compte sans groupe actif.
      for (const x of [gR, gS]) await ecrire(`/notes/groupes/${x.id}/defaire`, { methode: "POST" });
      cas("…et « Dégrouper » n'est pas signalé", !vers.length);
    }
    const retire = await ecrire(`/notes/${r4.id}/rappel`, { methode: "DELETE" });
    cas("un rappel retiré : signalé", retire.status === 200 && retire.corps.note.rappel === null && signaux().join() === r4.id);

    console.log("  un socle en panne");
    reponse = async () => new Response("panne", { status: 503 });
    journal.length = 0;
    const p1 = await ecrire(`/notes/${r4.id}/rappel`, { methode: "PUT", corps: { quand: "2026-12-24T08:00Z" } });
    cas("le socle répond 503 : la réponse reste 200 et la note, une ligne au journal", p1.status === 200 && p1.corps.note.rappel.le === "2026-12-24T08:00Z"
      && vers.length === 1 && journal.length === 1 && /note non signalée au socle 503/.test(journal[0]));
    signaux();
    reponse = async () => { throw new Error("réseau coupé"); };
    journal.length = 0;
    const p2 = await ecrire("/notes", { methode: "POST", corps: { texte: "Panne", rappel: "2026-12-24T09:00Z" } });
    cas("le socle injoignable : 201 et la note, une ligne au journal", p2.status === 201 && p2.corps.note.rappel.le === "2026-12-24T09:00Z"
      && journal.length === 1 && /réseau coupé/.test(journal[0]));
    signaux();
    journal.length = 0;
    const p3 = await appel(`/notes/${r4.id}/rappel`, { methode: "DELETE", ctx });
    await Promise.all(apres.splice(0));
    cas("le socle non réglé : 200, rien ne part, une ligne au journal", p3.status === 200 && !vers.length && journal.length === 1 && /socle non réglé/.test(journal[0]));
  } finally {
    globalThis.fetch = vrai;
    console.error = erreur;
  }
}


console.log("Les groupes");
{
  const d1 = await import(pathToFileURL(path.join(SITE, "gestion", "notes-d1.mjs")));
  const nouvelle = async (texte, qui = GREG) => (await appel("/notes", { methode: "POST", qui, corps: { texte } })).corps.note;
  const ligneG = (id) => D1.sqlite.prepare("SELECT * FROM notes_groupes WHERE id = ?").get(id);
  const groupeDe = (id) => D1.sqlite.prepare("SELECT groupe FROM notes WHERE id = ?").get(id)?.groupe ?? null;
  const ids = (notes) => notes.map((n) => n.id).sort().join();
  const maxRev = (r) => Math.max(0, ...r.notes.map((n) => n.rev), ...r.groupes.map((g) => g.rev));

  const a = await nouvelle("Groupe, première"), b = await nouvelle("Groupe, deuxième"), c = await nouvelle("Groupe, troisième");
  const liste0 = (await appel("/notes")).corps;
  cas("GET /notes : {rev, notes, groupes, disposition}, « pleine » par défaut, chaque note dit son groupe (null)", Object.keys(liste0).sort().join() === "disposition,groupes,notes,rev"
    && liste0.disposition === "pleine" && Array.isArray(liste0.groupes) && !liste0.groupes.length && liste0.notes.every((n) => n.groupe === null));
  cas("?bien=, ?client= et ?corbeille=1 rendent aussi les groupes, sans la disposition", (await Promise.all([`/notes?bien=${autreBien.slug}`, `/notes?client=${autreClient.id}`, "/notes?corbeille=1"]
    .map((q) => appel(q)))).every((r) => r.status === 200 && Object.keys(r.corps).sort().join() === "groupes,notes,rev"));

  console.log("  la création");
  const s0 = sequence();
  const r0 = (await appel("/notes")).corps.rev;
  const cree = await appel("/notes/groupes", { methode: "POST", corps: { notes: [a.id, b.id, a.id], nom: "  Affaires  " } });
  const g = cree.corps?.groupe;
  cas("POST groupes : 201, le groupe (g + 12 hexadécimaux, nom rogné, teinte 0, déplié) et ses notes, doublon compris une fois", cree.status === 201
    && /^g[0-9a-f]{12}$/.test(g?.id || "") && g.nom === "Affaires" && g.teinte === 0 && g.plie === false && g.defait_le === null && g.cree_le === g.modifie_le
    && ids(cree.corps.notes) === [a.id, b.id].sort().join() && cree.corps.notes.every((n) => n.groupe === g.id && n.version === 1));
  cas("…en un batch : deux rev de notes qui se suivent, le groupe prend la séquence rattrapée", sequence() === s0 + 2
    && cree.corps.notes.map((n) => n.rev).sort().join() === `${s0 + 1},${s0 + 2}` && g.rev === s0 + 2);
  const vu0 = (await appel(`/notes?depuis=${r0}`)).corps;
  cas("?depuis= rend les notes et le groupe, et rev ne dépasse pas la plus grande rev rendue : pas de rechargement", ids(vu0.notes) === [a.id, b.id].sort().join()
    && vu0.groupes.map((x) => x.id).join() === g.id && vu0.rev === maxRev(vu0));
  const g2 = (await appel("/notes/groupes", { methode: "POST", corps: { notes: [c.id] } })).corps.groupe;
  cas("un groupe neuf sans teinte prend la première qu'aucun groupe actif n'a ; sans nom : ''", g2.teinte === 1 && g2.nom === "");
  cas("GET /notes : les groupes actifs, le plus récemment modifié d'abord", (await appel("/notes")).corps.groupes.map((x) => x.id).join() === [g2.id, g.id].join());
  const parAlixG = await appel("/notes/groupes", { methode: "POST", alix: true, corps: { notes: [parAlix.corps.note.id], nom: "Dictées", teinte: 4 } });
  cas("Alix crée un groupe au nom de Greg, teinte donnée", parAlixG.status === 201 && parAlixG.corps.groupe.teinte === 4
    && ligneG(parAlixG.corps.groupe.id).courtier === GREG);

  console.log("  les refus de la création");
  const sR = sequence();
  const jeteeG = await nouvelle("À la corbeille avant le groupe");
  await appel(`/notes/${jeteeG.id}/corbeille`, { methode: "POST" });
  const sR2 = sequence();
  const refus = await Promise.all([
    appel("/notes/groupes", { methode: "POST", corps: { notes: [a.id, deLea.id] } }),
    appel("/notes/groupes", { methode: "POST", corps: { notes: ["n000000000000"] } }),
    appel("/notes/groupes", { methode: "POST", qui: LEA, corps: { notes: [a.id] } }),
  ]);
  const corbeilleRefus = await appel("/notes/groupes", { methode: "POST", corps: { notes: [a.id, jeteeG.id] } });
  cas("une note d'un autre compte ou inconnue : 404 ; à la corbeille : 409 ; rien d'écrit", refus.every((r) => r.status === 404) && corbeilleRefus.status === 409
    && sequence() === sR2 && groupeDe(a.id) === g.id && groupeDe(jeteeG.id) === null && sR2 === sR + 2);
  const illisibles = await Promise.all([
    {}, { notes: [] }, { notes: "x" }, { notes: [a.id, "pas-un-id"] }, { notes: Array.from({ length: 101 }, (_, i) => "n" + i.toString(16).padStart(12, "0")) },
    { notes: [a.id], teinte: 6 }, { notes: [a.id], teinte: "1" }, { notes: [a.id], nom: "x".repeat(81) }, { notes: [a.id], nom: 3 }, { notes: [a.id], id: "g123" },
  ].map((corps) => appel("/notes/groupes", { methode: "POST", corps })));
  cas("un corps mal formé (sans notes, plus de 100, un id faux, teinte hors de 0 à 5, nom de plus de 80 caractères, id mal formé) : 400, rien d'écrit",
    illisibles.every((r) => r.status === 400) && sequence() === sR2);
  cas("80 caractères, emojis compris, passent", (await appel(`/notes/groupes/${g2.id}`, { methode: "PUT", corps: { nom: "🏠".repeat(80) } })).corps.groupe?.nom === "🏠".repeat(80));
  {
    const { grouper, deplacer, Conflit } = d1;
    const sB = sequence();
    let refuseGrouper = false, refuseDeplacer = false;
    try { await grouper(D1, { id: "g0000000000e1", courtier: GREG, notes: [a.id, deLea.id], maintenant: new Date().toISOString() }); } catch (e) { refuseGrouper = e instanceof Conflit; }
    const groupeLea = (await appel("/notes/groupes", { methode: "POST", qui: LEA, corps: { notes: [deLea.id] } })).corps.groupe;
    const sB2 = sequence();
    try { await deplacer(D1, a.id, GREG, groupeLea.id, new Date().toISOString()); } catch (e) { refuseDeplacer = e instanceof Conflit; }
    cas("la garde du batch refuse une note d'un autre compte, et un groupe d'un autre compte, sans rien laisser", refuseGrouper && refuseDeplacer
      && sB2 === sB + 1 && sequence() === sB2 && !ligneG("g0000000000e1") && groupeDe(a.id) === g.id && groupeDe(deLea.id) === groupeLea.id
      && compter("SELECT count(*) n FROM notes_garde") === 0);
    const versLea = await appel(`/notes/${a.id}/groupe`, { methode: "PUT", corps: { groupe: groupeLea.id } });
    cas("PUT …/groupe vers un groupe d'un autre compte : 404, rien d'écrit", versLea.status === 404 && sequence() === sB2 && groupeDe(a.id) === g.id);
    cas("le groupe d'un autre compte : 404 pour le renommer, le défaire ou le jeter", (await Promise.all([
      appel(`/notes/groupes/${groupeLea.id}`, { methode: "PUT", corps: { nom: "x" } }),
      appel(`/notes/groupes/${groupeLea.id}/defaire`, { methode: "POST" }),
      appel(`/notes/groupes/${groupeLea.id}/corbeille`, { methode: "POST" }),
    ])).every((r) => r.status === 404) && ligneG(groupeLea.id).nom === "" && !ligneG(groupeLea.id).defait_le && sequence() === sB2);
    const sansLea = (await appel("/notes")).corps;
    cas("…et il ne paraît ni dans la liste ni dans ?depuis= de Greg", !sansLea.groupes.some((x) => x.id === groupeLea.id)
      && !(await appel("/notes?depuis=0")).corps.groupes.some((x) => x.id === groupeLea.id));
  }
  {
    // Les six teintes prises : la suivante prend 0.
    const sept = [];
    for (let i = 0; i < 7; i++) sept.push((await appel("/notes/groupes", { methode: "POST", qui: LEA, corps: { notes: [(await nouvelle(`Léa ${i}`, LEA)).id] } })).corps.groupe.teinte);
    cas("les six teintes prises par des groupes actifs : la suivante prend 0", sept.join() === "1,2,3,4,5,0,0");
  }

  console.log("  la modification");
  const sM = sequence();
  const renomme = await appel(`/notes/groupes/${g.id}`, { methode: "PUT", corps: { nom: "Ventes", teinte: 3 } });
  cas("PUT groupes/<id> : 200, nom et teinte, modifie_le et rev changent", renomme.status === 200 && renomme.corps.groupe.nom === "Ventes"
    && renomme.corps.groupe.teinte === 3 && renomme.corps.groupe.modifie_le > g.modifie_le && renomme.corps.groupe.rev === sM + 1 && sequence() === sM + 1);
  const r1 = sequence();
  const plie = await appel(`/notes/groupes/${g.id}`, { methode: "PUT", alix: true, corps: { plie: true } });
  cas("le pli : plie vrai, modifie_le reste (le rang des groupes ne bouge pas)", plie.status === 200 && plie.corps.groupe.plie === true
    && plie.corps.groupe.modifie_le === renomme.corps.groupe.modifie_le && ligneG(g.id).plie === 1);
  const vu1 = (await appel(`/notes?depuis=${r1}`)).corps;
  cas("?depuis= : le groupe seul, et pas de rechargement", !vu1.notes.length && vu1.groupes.map((x) => x.id).join() === g.id && vu1.rev === maxRev(vu1));
  const sP = sequence();
  cas("un corps vide, plie non booléen, une teinte hors bornes : 400, rien d'écrit", (await Promise.all([{}, { plie: 1 }, { teinte: 9 }, { nom: null }]
    .map((corps) => appel(`/notes/groupes/${g.id}`, { methode: "PUT", corps })))).every((r) => r.status === 400) && sequence() === sP);
  cas("un id de groupe inconnu : 404", (await appel("/notes/groupes/g000000000000", { methode: "PUT", corps: { nom: "x" } })).status === 404
    && (await appel(`/notes/groupes/${g.id}`)).status === 404);

  console.log("  la note dans un groupe, et le groupe vidé");
  const rV = sequence();
  const entre = await appel(`/notes/${c.id}/groupe`, { methode: "PUT", corps: { groupe: g.id } });
  const g2Apres = ligneG(g2.id);
  cas("PUT …/groupe : la note entre, sans version ; son groupe d'avant, vidé, est défait dans le même batch", entre.status === 200 && entre.corps.note.groupe === g.id
    && entre.corps.note.version === c.version && sequence() === rV + 1 && !!g2Apres.defait_le && g2Apres.rev === entre.corps.note.rev);
  const vuV = (await appel(`/notes?depuis=${rV}`)).corps;
  cas("?depuis= rend le groupe défait, avec defait_le, et la note", vuV.groupes.length === 1 && vuV.groupes[0].id === g2.id && vuV.groupes[0].defait_le === g2Apres.defait_le
    && vuV.notes.map((n) => n.id).join() === c.id && vuV.rev === maxRev(vuV));
  cas("un groupe défait ne paraît plus dans la liste", !(await appel("/notes")).corps.groupes.some((x) => x.id === g2.id));
  const sD = sequence();
  cas("vers un groupe défait, inconnu, ou un corps mal formé : 404, 404, 400, rien d'écrit", (await appel(`/notes/${a.id}/groupe`, { methode: "PUT", corps: { groupe: g2.id } })).status === 404
    && (await appel(`/notes/${a.id}/groupe`, { methode: "PUT", corps: { groupe: "g000000000000" } })).status === 404
    && (await Promise.all([{}, { groupe: "x" }, { groupe: 1 }].map((corps) => appel(`/notes/${a.id}/groupe`, { methode: "PUT", corps })))).every((r) => r.status === 400)
    && sequence() === sD && groupeDe(a.id) === g.id);
  cas("…et le renommer : 404", (await appel(`/notes/groupes/${g2.id}`, { methode: "PUT", corps: { nom: "x" } })).status === 404);
  cas("une note à la corbeille ne change pas de groupe : 409", (await appel(`/notes/${jeteeG.id}/groupe`, { methode: "PUT", corps: { groupe: g.id } })).status === 409
    && sequence() === sD && groupeDe(jeteeG.id) === null);
  {
    // Le groupe défait entre la lecture de la route et le batch : 404 « Groupe introuvable. », rien d'écrit.
    const lib = await nouvelle("Course avec un dégroupement");
    const cible = (await appel("/notes/groupes", { methode: "POST", corps: { notes: [await nouvelle("Garde le groupe").then((n) => n.id)] } })).corps.groupe;
    const sC = sequence();
    const batch = D1.batch;
    D1.batch = async (liste) => {
      D1.batch = batch;
      D1.sqlite.prepare("UPDATE notes_groupes SET defait_le = ? WHERE id = ?").run(new Date().toISOString(), cible.id);
      return batch(liste);
    };
    const course = await appel(`/notes/${lib.id}/groupe`, { methode: "PUT", corps: { groupe: cible.id } });
    D1.batch = batch;
    cas("PUT …/groupe vers un groupe défait entre la lecture et le batch : 404 « Groupe introuvable. », rien d'écrit", course.status === 404
      && course.corps.erreur === "Groupe introuvable." && sequence() === sC && groupeDe(lib.id) === null && compter("SELECT count(*) n FROM notes_garde") === 0);
    const { deplacer, Conflit, GroupeDisparu } = d1;
    await appel(`/notes/${lib.id}/corbeille`, { methode: "POST" });
    let deLaNote = null;
    try { await deplacer(D1, lib.id, GREG, null, new Date().toISOString()); } catch (e) { deLaNote = e; }
    cas("…une note passée à la corbeille avant le batch reste un conflit de la note (409)", deLaNote instanceof Conflit && !(deLaNote instanceof GroupeDisparu));
  }
  const d = await nouvelle("Seule dans son groupe");
  const g3 = (await appel("/notes/groupes", { methode: "POST", corps: { notes: [d.id], nom: "Trois" } })).corps.groupe;
  const g4 = (await appel("/notes/groupes", { methode: "POST", corps: { notes: [d.id], nom: "Quatre" } })).corps.groupe;
  cas("POST groupes avec la dernière note d'un autre groupe : celui-ci est défait dans le même batch", !!ligneG(g3.id).defait_le && ligneG(g3.id).rev === g4.rev
    && groupeDe(d.id) === g4.id);
  const sortie = await appel(`/notes/${d.id}/groupe`, { methode: "PUT", corps: { groupe: null } });
  cas("la dernière note sortie (groupe null) : la note est libre, le groupe défait", sortie.status === 200 && sortie.corps.note.groupe === null
    && !!ligneG(g4.id).defait_le && ligneG(g4.id).rev === sortie.corps.note.rev);

  console.log("  la corbeille, l'effacement et la purge");
  const e = await nouvelle("Dans un groupe, puis à la corbeille");
  const g5 = (await appel("/notes/groupes", { methode: "POST", corps: { notes: [e.id], nom: "Cinq" } })).corps.groupe;
  await appel(`/notes/${e.id}/corbeille`, { methode: "POST" });
  cas("une note à la corbeille garde son groupe, qui reste actif", groupeDe(e.id) === g5.id && !ligneG(g5.id).defait_le);
  const restauree = await appel(`/notes/${e.id}/restaurer`, { methode: "POST" });
  cas("…restaurée, elle y revient", restauree.corps.note.groupe === g5.id);
  await appel(`/notes/${e.id}/corbeille`, { methode: "POST" });
  const sEf = sequence();
  await appel(`/notes/${e.id}`, { methode: "DELETE" });
  cas("effacée pour de bon, sa dernière note : le groupe est défait dans le même batch, et la séquence passe au-delà de sa rev",
    !!ligneG(g5.id).defait_le && ligneG(g5.id).rev === sEf + 1 && sequence() === sEf + 2);
  const vuEf = (await appel(`/notes?depuis=${sEf}`)).corps;
  cas("…?depuis= rend le groupe défait, sans la note effacée, et rev dépasse ce qui est rendu : l'écran et Alix rechargent tout",
    !vuEf.notes.length && vuEf.groupes.map((x) => x.id).join() === g5.id && vuEf.groupes[0].defait_le && vuEf.rev > maxRev(vuEf));
  const f = await nouvelle("Purgée dans un groupe"), f2 = await nouvelle("Reste dans un autre groupe");
  const g6 = (await appel("/notes/groupes", { methode: "POST", corps: { notes: [f.id], nom: "Six" } })).corps.groupe;
  const g7 = (await appel("/notes/groupes", { methode: "POST", corps: { notes: [f2.id], nom: "Sept" } })).corps.groupe;
  await appel(`/notes/${f.id}/corbeille`, { methode: "POST" });
  await appel(`/notes/${f2.id}/corbeille`, { methode: "POST" });
  D1.sqlite.prepare("UPDATE notes SET supprimee_le = ? WHERE id = ?").run(new Date(Date.now() - 31 * 864e5).toISOString(), f.id);
  const rP = sequence();
  const apresPurge = (await appel("/notes")).corps;
  const vuP = (await appel(`/notes?depuis=${rP}`)).corps;
  cas("la purge de la corbeille : le groupe vidé est défait dans le même batch ; celui dont la note est encore à la corbeille reste",
    compter("SELECT count(*) n FROM notes WHERE id = ?", f.id) === 0 && !!ligneG(g6.id).defait_le && ligneG(g6.id).rev === rP + 1 && sequence() === rP + 2
    && !ligneG(g7.id).defait_le && !apresPurge.groupes.some((x) => x.id === g6.id) && apresPurge.groupes.some((x) => x.id === g7.id));
  cas("…?depuis= rend le groupe défait, et rev dépasse sa rev : la note purgée a disparu, l'écran et Alix rechargent tout",
    vuP.groupes.map((x) => x.id).join() === g6.id && !vuP.notes.length && vuP.rev > maxRev(vuP));
  await appel(`/notes/${f2.id}/restaurer`, { methode: "POST" });
  const rEf = sequence();
  const h = await nouvelle("Effacée, le groupe garde une note");
  await appel(`/notes/${h.id}/groupe`, { methode: "PUT", corps: { groupe: g7.id } });
  await appel(`/notes/${h.id}/corbeille`, { methode: "POST" });
  const rH = sequence();
  await appel(`/notes/${h.id}`, { methode: "DELETE" });
  const vuH = (await appel(`/notes?depuis=${rH}`)).corps;
  cas("une note effacée d'un groupe qui garde des notes : rev dépasse ce qui est rendu, l'écran recharge tout", rEf < rH && !vuH.notes.length && !vuH.groupes.length
    && vuH.rev > maxRev(vuH) && !ligneG(g7.id).defait_le);

  console.log("  « Supprimer le groupe »");
  const i1 = await nouvelle("Groupe jeté, une"), i2 = await nouvelle("Groupe jeté, deux"), i3 = await nouvelle("Groupe jeté, déjà à la corbeille");
  const g8 = (await appel("/notes/groupes", { methode: "POST", corps: { notes: [i1.id, i2.id, i3.id], nom: "Huit" } })).corps.groupe;
  await appel(`/notes/${i3.id}/corbeille`, { methode: "POST" });
  const sJ = sequence();
  const jete = await appel(`/notes/groupes/${g8.id}/corbeille`, { methode: "POST" });
  cas("POST groupes/<id>/corbeille : ses notes hors corbeille y vont, en gardant leur groupe ; le groupe reste actif", jete.status === 200
    && ids(jete.corps.notes) === [i1.id, i2.id].sort().join() && jete.corps.notes.every((n) => n.supprimee_le && n.groupe === g8.id)
    && sequence() === sJ + 2 && !ligneG(g8.id).defait_le && ligneG(g8.id).rev === g8.rev);
  const sJ2 = sequence();
  cas("…une seconde fois : aucune note, la séquence ne bouge pas", (await appel(`/notes/groupes/${g8.id}/corbeille`, { methode: "POST" })).corps.notes.length === 0 && sequence() === sJ2);
  const annule = await Promise.all([i1, i2].map((n) => appel(`/notes/${n.id}/restaurer`, { methode: "POST" })));
  cas("« Annuler » : chaque note restaurée revient dans son groupe", annule.every((r) => r.status === 200 && r.corps.note.groupe === g8.id && r.corps.note.supprimee_le === null));

  console.log("  « Dégrouper » et « Annuler »");
  const avantDefaire = (await appel("/notes")).corps.notes.filter((n) => n.groupe === g8.id);
  const sDf = sequence();
  const defait = await appel(`/notes/groupes/${g8.id}/defaire`, { methode: "POST" });
  cas("POST groupes/<id>/defaire : toutes ses notes, corbeille comprise, redeviennent libres ; le groupe est défait, en un batch", defait.status === 200
    && ids(defait.corps.notes) === [i1.id, i2.id, i3.id].sort().join() && defait.corps.notes.every((n) => n.groupe === null)
    && !!ligneG(g8.id).defait_le && sequence() === sDf + 3 && ligneG(g8.id).rev === sDf + 3);
  const vuDf = (await appel(`/notes?depuis=${sDf}`)).corps;
  cas("…?depuis= rend les trois notes et le groupe défait, sans rechargement", vuDf.notes.length === 3 && vuDf.groupes.map((x) => x.id).join() === g8.id
    && vuDf.groupes[0].defait_le && vuDf.rev === maxRev(vuDf));
  cas("un groupe défait : 404 pour le défaire, le jeter ou le modifier", (await Promise.all([
    appel(`/notes/groupes/${g8.id}/defaire`, { methode: "POST" }), appel(`/notes/groupes/${g8.id}/corbeille`, { methode: "POST" }),
    appel(`/notes/groupes/${g8.id}`, { methode: "PUT", corps: { plie: true } }),
  ])).every((r) => r.status === 404));
  const sAn = sequence();
  const revit = await appel("/notes/groupes", { methode: "POST", corps: { id: g8.id, notes: avantDefaire.map((n) => n.id) } });
  cas("« Annuler » (POST groupes avec id et les notes d'avant) : 201, le même groupe revit, nom, teinte et rang gardés", revit.status === 201
    && revit.corps.groupe.id === g8.id && revit.corps.groupe.defait_le === null && revit.corps.groupe.nom === "Huit" && revit.corps.groupe.teinte === g8.teinte
    && revit.corps.groupe.modifie_le === g8.modifie_le && ids(revit.corps.notes) === ids(avantDefaire) && revit.corps.notes.every((n) => n.groupe === g8.id)
    && sequence() === sAn + 2 && revit.corps.groupe.rev === sAn + 2 && (await appel("/notes")).corps.groupes.some((x) => x.id === g8.id));
  const sAn2 = sequence();
  cas("avec l'id d'un groupe actif, d'un groupe inconnu ou d'un autre compte : 409, rien d'écrit", (await Promise.all([
    appel("/notes/groupes", { methode: "POST", corps: { id: g8.id, notes: [i1.id] } }),
    appel("/notes/groupes", { methode: "POST", corps: { id: "g000000000000", notes: [i1.id] } }),
    appel("/notes/groupes", { methode: "POST", qui: LEA, corps: { id: g2.id, notes: [deLea.id] } }),
  ])).every((r) => r.status === 409) && sequence() === sAn2);
  {
    const { grouper, Conflit } = d1;
    let refuse = false;
    try { await grouper(D1, { id: g8.id, courtier: GREG, notes: [i1.id], revivre: true, maintenant: new Date().toISOString() }); } catch (e) { refuse = e instanceof Conflit; }
    cas("la garde du batch refuse de faire revivre un groupe actif, sans rien laisser", refuse && sequence() === sAn2 && compter("SELECT count(*) n FROM notes_garde") === 0);
  }

  console.log("  la disposition");
  const parmi = await appel("/notes/reglages", { methode: "PUT", corps: { disposition: "parmi" } });
  cas("PUT /notes/reglages : 200, gardée par compte, hors de la séquence", parmi.status === 200 && parmi.corps.disposition === "parmi"
    && (await appel("/notes")).corps.disposition === "parmi" && (await appel("/notes", { qui: LEA })).corps.disposition === "pleine"
    && D1.sqlite.prepare("SELECT valeur FROM reglages WHERE cle = ?").get(`notes_disposition:${GREG}`)?.valeur === "parmi");
  cas("une disposition inconnue : 400", (await appel("/notes/reglages", { methode: "PUT", corps: { disposition: "grille" } })).status === 400
    && (await appel("/notes/reglages", { methode: "PUT", corps: {} })).status === 400 && (await appel("/notes")).corps.disposition === "parmi");
  await appel("/notes/reglages", { methode: "PUT", corps: { disposition: "pleine" } });
}
{
  // Une base d'avant les groupes : la colonne notes.groupe et son index s'ajoutent, une fois, sans rien perdre.
  const B = await fauxD1();
  oublierBaseNotes();
  await baseNotes({ RECHERCHES: B });
  await creerNote(B, { id: "n0000000000f1", courtier: GREG, texte: "D'avant les groupes", liens: [], origine: "gestion", auteur: GREG, maintenant: "2026-12-14T09:00:00.000Z", rappel: null, cle: null });
  B.sqlite.exec("DROP INDEX notes_groupe; ALTER TABLE notes DROP COLUMN groupe");
  const colonnes = () => B.sqlite.prepare("PRAGMA table_info(notes)").all().map((c) => c.name);
  const index = () => !!B.sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = 'notes_groupe'").get();
  const sans = !colonnes().includes("groupe") && !index();
  oublierBaseNotes();
  await baseNotes({ RECHERCHES: B });
  const note = B.sqlite.prepare("SELECT * FROM notes WHERE id = 'n0000000000f1'").get();
  cas("une base sans la colonne : groupe et son index s'ajoutent, la note reste, libre", sans && colonnes().filter((c) => c === "groupe").length === 1 && index()
    && note?.texte === "D'avant les groupes" && note.groupe === null && note.rev === 1);
  oublierBaseNotes();
  await baseNotes({ RECHERCHES: B });
  cas("rejouée : rien ne change", colonnes().filter((c) => c === "groupe").length === 1 && B.sqlite.prepare("SELECT count(*) n FROM notes").get().n === 1);
  // Un autre isolat a ajouté la colonne entre la lecture des colonnes et l'ALTER : « duplicate column », pris pour fait.
  B.sqlite.exec("DROP INDEX notes_groupe");
  const prepare = B.prepare;
  B.prepare = (sql) => prepare(/PRAGMA table_info/.test(sql) ? "SELECT 1 WHERE 0" : sql);
  oublierBaseNotes();
  let passe = true;
  try { await baseNotes({ RECHERCHES: B }); } catch { passe = false; }
  B.prepare = prepare;
  cas("la colonne ajoutée entre-temps par un autre isolat : pas d'erreur, l'index se fait", passe && index() && colonnes().filter((c) => c === "groupe").length === 1);
  oublierBaseNotes();
}

console.log("La toile libre : les places");
{
  const ligne = (id) => D1.sqlite.prepare("SELECT * FROM notes WHERE id = ?").get(id);
  const sansPlace = await appel("/notes", { methode: "POST", corps: { texte: "Sans place" } });
  cas("une note neuve sans place : x, y, w, h à null", sansPlace.status === 201 && ["x", "y", "w", "h"].every((c) => sansPlace.corps.note[c] === null));
  const placee = await appel("/notes", { methode: "POST", corps: { texte: "Née à sa place", x: -40, y: 120, w: 260, h: 200 } });
  cas("POST /notes avec x, y, w, h : la note naît à sa place, rendue et gardée", placee.status === 201
    && placee.corps.note.x === -40 && placee.corps.note.y === 120 && placee.corps.note.w === 260 && placee.corps.note.h === 200
    && ligne(placee.corps.note.id).x === -40 && ligne(placee.corps.note.id).h === 200);
  const enPartie = await appel("/notes", { methode: "POST", corps: { texte: "En partie", x: 10, y: 20, w: null } });
  cas("POST /notes : un champ absent ou null reste sans place", enPartie.status === 201 && enPartie.corps.note.x === 10 && enPartie.corps.note.w === null && enPartie.corps.note.h === null);
  const sPost = sequence();
  const refusesPost = await Promise.all([{ x: 1.5 }, { x: "3" }, { w: 159 }, { h: 6001 }, { y: 1000001 }].map((p) => appel("/notes", { methode: "POST", corps: { texte: "Hors bornes", ...p } })));
  cas("POST /notes hors bornes ou non entier : 400, rien d'écrit", refusesPost.every((r) => r.status === 400) && sequence() === sPost);

  // a et b de Greg, c à la corbeille, d de Léa, un groupe G avec a, un groupe défait, un groupe de Léa.
  const nouvelle = async (texte, qui = GREG) => (await appel("/notes", { methode: "POST", qui, corps: { texte } })).corps.note;
  const a = await nouvelle("Note a"), b = await nouvelle("Note b"), c = await nouvelle("Note c"), d = await nouvelle("Note de Léa", LEA), e = await nouvelle("Note e");
  await appel(`/notes/${c.id}/corbeille`, { methode: "POST" });
  const G = (await appel("/notes/groupes", { methode: "POST", corps: { notes: [a.id], nom: "Visites" } })).corps.groupe;
  const defait = (await appel("/notes/groupes", { methode: "POST", corps: { notes: [e.id] } })).corps.groupe;
  await appel(`/notes/groupes/${defait.id}/defaire`, { methode: "POST" });
  const deLea = (await appel("/notes/groupes", { methode: "POST", qui: LEA, corps: { notes: [d.id] } })).corps.groupe;
  cas("un groupe neuf porte px et py à null", G.px === null && G.py === null && (await appel("/notes")).corps.groupes.find((x) => x.id === G.id)?.px === null);
  const avantLea = D1.sqlite.prepare("SELECT * FROM notes_groupes WHERE id = ?").get(deLea.id);
  const avantDefait = D1.sqlite.prepare("SELECT * FROM notes_groupes WHERE id = ?").get(defait.id);
  // a et b nées dans la même milliseconde se départagent par rev, comme après un rappel ou une corbeille : le tri ne
  // dépend que de modifie_le quand elles en ont deux.
  D1.sqlite.prepare("UPDATE notes SET modifie_le = ? WHERE id = ?").run("2026-12-14T08:00:00.002Z", a.id);
  D1.sqlite.prepare("UPDATE notes SET modifie_le = ? WHERE id = ?").run("2026-12-14T08:00:00.001Z", b.id);
  const avantA = ligne(a.id), avantB = ligne(b.id), avantC = ligne(c.id), avantD = ligne(d.id);
  const ordreAvant = (await appel("/notes")).corps.notes.map((n) => n.id).join();
  const s0 = sequence();
  const place = (id, x, y, w = 260, h = 200) => ({ id, x, y, w, h });
  const mis = await appel("/notes/places", { methode: "PUT", corps: {
    notes: [place(b.id, 300, 40), place(a.id, 0, 0), place(a.id, -1000000, 1000000, 160, 6000), place(c.id, 5, 5), place(d.id, 6, 6), place("n00000000beef", 7, 7)],
    groupes: [{ id: G.id, px: -20, py: 30 }, { id: deLea.id, px: 1, py: 1 }, { id: defait.id, px: 2, py: 2 }, { id: "g00000000beef", px: 3, py: 3 }],
  } });
  const [ra, rb] = [ligne(a.id), ligne(b.id)];
  const ids = [a.id, b.id].sort();
  cas("PUT /notes/places : 200, les seules lignes écrites (a et b, le groupe G)", mis.status === 200
    && mis.corps.notes.map((n) => n.id).sort().join() === ids.join() && mis.corps.groupes.map((x) => x.id).join() === G.id);
  cas("un id donné deux fois : la dernière place gagne, aux bornes exactes", ra.x === -1000000 && ra.y === 1000000 && ra.w === 160 && ra.h === 6000
    && mis.corps.notes.find((n) => n.id === a.id).x === -1000000 && rb.x === 300 && rb.y === 40 && rb.w === 260 && rb.h === 200);
  cas("la réponse porte x, y, w, h des notes et px, py du groupe", mis.corps.notes.find((n) => n.id === b.id).h === 200
    && mis.corps.groupes[0].px === -20 && mis.corps.groupes[0].py === 30 && mis.corps.groupes[0].nom === "Visites");
  cas("ni version ni modifie_le ne bougent, ni modifie_par", ra.version === avantA.version && rb.version === avantB.version
    && ra.modifie_le === avantA.modifie_le && rb.modifie_le === avantB.modifie_le && ra.modifie_par === avantA.modifie_par
    && D1.sqlite.prepare("SELECT modifie_le FROM notes_groupes WHERE id = ?").get(G.id).modifie_le === G.modifie_le);
  cas("chaque note écrite prend une rev neuve, dans l'ordre des ids ; le groupe et la séquence la plus grande", sequence() === s0 + 2
    && ligne(ids[0]).rev === s0 + 1 && ligne(ids[1]).rev === s0 + 2 && D1.sqlite.prepare("SELECT rev FROM notes_groupes WHERE id = ?").get(G.id).rev === s0 + 2);
  cas("la note à la corbeille et celle de Léa sont ignorées, rien n'y change", JSON.stringify(ligne(c.id)) === JSON.stringify(avantC)
    && JSON.stringify(ligne(d.id)) === JSON.stringify(avantD) && !D1.sqlite.prepare("SELECT 1 FROM notes WHERE id = 'n00000000beef'").get());
  cas("le groupe de Léa, le groupe défait et l'inconnu sont ignorés", JSON.stringify(D1.sqlite.prepare("SELECT * FROM notes_groupes WHERE id = ?").get(deLea.id)) === JSON.stringify(avantLea)
    && JSON.stringify(D1.sqlite.prepare("SELECT * FROM notes_groupes WHERE id = ?").get(defait.id)) === JSON.stringify(avantDefait)
    && !D1.sqlite.prepare("SELECT 1 FROM notes_groupes WHERE id = 'g00000000beef'").get() && compter("SELECT count(*) n FROM notes_garde") === 0);
  cas("le tri « plus récent » ne change pas", (await appel("/notes")).corps.notes.map((n) => n.id).join() === ordreAvant);
  const relue = await appel(`/notes?depuis=${s0}`);
  cas("la relecture ?depuis= porte les places des notes et du groupe aux autres écrans", relue.status === 200 && relue.corps.rev === s0 + 2
    && relue.corps.notes.map((n) => n.id).join() === ids.join() && relue.corps.notes.find((n) => n.id === b.id).x === 300
    && relue.corps.groupes.length === 1 && relue.corps.groupes[0].id === G.id && relue.corps.groupes[0].px === -20 && relue.corps.groupes[0].py === 30);
  cas("Léa ne relit rien de ce que Greg a placé", (await appel(`/notes?depuis=${s0}`, { qui: LEA })).corps.notes.length === 0
    && (await appel(`/notes?depuis=${s0}`, { qui: LEA })).corps.groupes.length === 0);
  const liste = (await appel("/notes")).corps;
  cas("GET /notes rend les places des notes et des groupes", liste.notes.find((n) => n.id === b.id)?.y === 40 && liste.groupes.find((x) => x.id === G.id)?.py === 30);

  // Un texte écrit avec la version lue avant le déplacement passe : la place ne fait pas échouer l'écriture.
  const texte = await appel(`/notes/${b.id}`, { methode: "PUT", corps: { texte: "Note b, reprise", version: b.version } });
  cas("une écriture de texte à la version d'avant le déplacement : 200, la place reste", texte.status === 200 && texte.corps.note.texte === "Note b, reprise"
    && texte.corps.note.x === 300 && texte.corps.note.w === 260 && texte.corps.note.version === b.version + 1);
  cas("le texte écrit ensuite change modifie_le, pas la place", ligne(b.id).modifie_le !== avantB.modifie_le && ligne(b.id).x === 300);

  const s1 = sequence();
  const rien = await appel("/notes/places", { methode: "PUT", corps: { notes: [place(c.id, 1, 1), place(d.id, 1, 1)], groupes: [{ id: defait.id, px: 0, py: 0 }] } });
  const vide = await appel("/notes/places", { methode: "PUT", corps: {} });
  cas("rien à écrire (tout ignoré, ou corps vide) : 200, listes vides, la séquence ne bouge pas", rien.status === 200 && !rien.corps.notes.length && !rien.corps.groupes.length
    && vide.status === 200 && !vide.corps.notes.length && sequence() === s1);
  const seulGroupe = await appel("/notes/places", { methode: "PUT", corps: { groupes: [{ id: G.id, px: 100, py: 200 }] } });
  cas("un groupe seul : la séquence avance d'un cran, le groupe la prend, ?depuis le rend", seulGroupe.status === 200 && sequence() === s1 + 1
    && seulGroupe.corps.groupes[0].rev === s1 + 1 && (await appel(`/notes?depuis=${s1}`)).corps.groupes[0]?.px === 100);

  const s2 = sequence();
  const refuses = await Promise.all([
    { notes: [place(a.id, 1000001, 0)] }, { notes: [place(a.id, 0, -1000001)] }, { notes: [place(a.id, 0, 0, 159)] }, { notes: [place(a.id, 0, 0, 1201)] },
    { notes: [place(a.id, 0, 0, 260, 99)] }, { notes: [place(a.id, 0, 0, 260, 6001)] }, { notes: [place(a.id, 0.5, 0)] }, { notes: [place(a.id, "1", 0)] },
    { notes: [{ id: a.id, x: 0, y: 0, w: 260 }] }, { notes: [place(a.id, null, 0)] }, { notes: [place("pas-un-id", 0, 0)] }, { notes: [place(G.id, 0, 0)] },
    { notes: "a" }, { notes: [null] }, { groupes: [{ id: G.id, px: 0 }] }, { groupes: [{ id: G.id, px: 1000001, py: 0 }] }, { groupes: [{ id: G.id, px: -1000001, py: 0 }] },
    { groupes: [{ id: G.id, px: 0, py: 1.2 }] }, { groupes: [{ id: a.id, px: 0, py: 0 }] }, { groupes: {} },
    // Une note valide et un groupe hors bornes : tout le corps est refusé.
    { notes: [place(a.id, 1, 1)], groupes: [{ id: G.id, px: 0, py: 1e7 }] },
  ].map((corps) => appel("/notes/places", { methode: "PUT", corps })));
  const illisible = await appel("/notes/places", { methode: "PUT", brut: "[1, 2]" });
  cas("hors bornes, non entier, champ manquant, id mal formé ou corps illisible : 400, rien d'écrit", refuses.every((r) => r.status === 400) && illisible.status === 400
    && sequence() === s2 && ligne(a.id).x === -1000000 && D1.sqlite.prepare("SELECT px FROM notes_groupes WHERE id = ?").get(G.id).px === 100);

  // 500 éléments en tout passent en un batch (bien plus de 100 notes : une seule valeur liée par liste), 501 non.
  for (let i = 0; i < 499; i++) {
    await creerNote(D1, { id: `n${(0xa00000000000 + i).toString(16)}`, courtier: GREG, texte: `Lot ${i}`, liens: [], origine: "gestion", auteur: GREG, maintenant: "2026-12-14T10:00:00.000Z", rappel: null, cle: null });
  }
  const lot = Array.from({ length: 499 }, (_, i) => place(`n${(0xa00000000000 + i).toString(16)}`, i * 10, i * 5));
  const s3 = sequence();
  const trop = await appel("/notes/places", { methode: "PUT", corps: { notes: [...lot, place(a.id, 0, 0)], groupes: [{ id: G.id, px: 0, py: 0 }] } });
  cas("501 éléments : 400, rien d'écrit", trop.status === 400 && sequence() === s3);
  const cinqCents = await appel("/notes/places", { methode: "PUT", corps: { notes: lot, groupes: [{ id: G.id, px: 7, py: 8 }] } });
  const revs = D1.sqlite.prepare("SELECT rev FROM notes WHERE texte LIKE 'Lot %' ORDER BY id").all().map((x) => x.rev);

  cas("500 éléments : 200, 499 notes et le groupe en un batch, des rev qui se suivent", cinqCents.status === 200 && cinqCents.corps.notes.length === 499
    && cinqCents.corps.groupes[0]?.px === 7 && sequence() === s3 + 499 && revs.every((r, i) => r === s3 + 1 + i)
    && D1.sqlite.prepare("SELECT x FROM notes WHERE id = ?").get(lot[498].id).x === 4980);
  for (const { id } of lot) D1.sqlite.prepare("DELETE FROM notes WHERE id = ?").run(id);
}
{
  // Une base d'avant la toile : x, y, w, h sur notes et px, py sur notes_groupes s'ajoutent, une fois, sans rien perdre.
  const B = await fauxD1();
  oublierBaseNotes();
  await baseNotes({ RECHERCHES: B });
  await creerNote(B, { id: "n0000000000f2", courtier: GREG, texte: "D'avant la toile", liens: [], origine: "gestion", auteur: GREG, maintenant: "2026-12-14T09:00:00.000Z", rappel: null, cle: null });
  B.sqlite.prepare("INSERT INTO notes_groupes (id, courtier, cree_le, modifie_le, rev) VALUES ('g0000000000f2', ?, '2026-12-14', '2026-12-14', 1)").run(GREG);
  B.sqlite.exec("ALTER TABLE notes DROP COLUMN x; ALTER TABLE notes DROP COLUMN y; ALTER TABLE notes DROP COLUMN w; ALTER TABLE notes DROP COLUMN h;"
    + " ALTER TABLE notes_groupes DROP COLUMN px; ALTER TABLE notes_groupes DROP COLUMN py");
  const colonnes = (t) => B.sqlite.prepare(`PRAGMA table_info(${t})`).all();
  const nom = (t) => colonnes(t).map((c) => c.name);
  const sans = !["x", "y", "w", "h"].some((c) => nom("notes").includes(c)) && !["px", "py"].some((c) => nom("notes_groupes").includes(c));
  oublierBaseNotes();
  await baseNotes({ RECHERCHES: B });
  const note = B.sqlite.prepare("SELECT * FROM notes WHERE id = 'n0000000000f2'").get();
  const groupe = B.sqlite.prepare("SELECT * FROM notes_groupes WHERE id = 'g0000000000f2'").get();
  const entieres = (t, cs) => cs.every((c) => colonnes(t).filter((x) => x.name === c).length === 1 && colonnes(t).find((x) => x.name === c).type === "INTEGER"
    && colonnes(t).find((x) => x.name === c).notnull === 0 && colonnes(t).find((x) => x.name === c).dflt_value === null);
  cas("une base sans les colonnes de la toile : elles s'ajoutent (INTEGER, NULL), la note et le groupe restent, sans place", sans
    && entieres("notes", ["x", "y", "w", "h"]) && entieres("notes_groupes", ["px", "py"])
    && note?.texte === "D'avant la toile" && note.rev === 1 && note.version === 1 && [note.x, note.y, note.w, note.h].every((v) => v === null)
    && groupe?.px === null && groupe.py === null && groupe.rev === 1);
  const formeApres = JSON.stringify([colonnes("notes"), colonnes("notes_groupes")]);
  oublierBaseNotes();
  await baseNotes({ RECHERCHES: B });
  cas("rejouée : rien ne change", JSON.stringify([colonnes("notes"), colonnes("notes_groupes")]) === formeApres && B.sqlite.prepare("SELECT count(*) n FROM notes").get().n === 1);
  // Un autre isolat a ajouté les colonnes entre la lecture et l'ALTER : « duplicate column », pris pour fait.
  const prepare = B.prepare;
  B.prepare = (sql) => prepare(/PRAGMA table_info/.test(sql) ? "SELECT 1 WHERE 0" : sql);
  oublierBaseNotes();
  let passe = true;
  try { await baseNotes({ RECHERCHES: B }); } catch { passe = false; }
  B.prepare = prepare;
  cas("les colonnes ajoutées entre-temps par un autre isolat : pas d'erreur, rien en double", passe && JSON.stringify([colonnes("notes"), colonnes("notes_groupes")]) === formeApres);
  // Les routes marchent sur la base migrée.
  const { placer } = await import(pathToFileURL(path.join(SITE, "gestion", "notes-d1.mjs")));
  const placee = await placer(B, GREG, [{ id: "n0000000000f2", x: 12, y: 1, w: 260, h: 200 }], [{ id: "g0000000000f2", px: 34, py: 0 }]);
  cas("sur la base migrée, les places s'écrivent", placee.notes.length === 1 && placee.groupes.length === 1
    && B.sqlite.prepare("SELECT x FROM notes WHERE id = 'n0000000000f2'").get().x === 12 && B.sqlite.prepare("SELECT px FROM notes_groupes").get().px === 34);
  oublierBaseNotes();
}

console.log("La migration à 100 000 caractères");
{
  // La base de l'essai, pleine de tout (notes, liens, ajouts, groupes, notes de la fiche, corbeille), remise à l'ancien
  // schéma (10 000 dans les deux CHECK), comme la base de production avant le déploiement. Ici, et ici seulement, les
  // clés étrangères se coupent le temps de la remise : D1 ne le permet pas, la migration fait sans.
  const S = D1.sqlite;
  const TROIS = ["notes", "notes_liens", "notes_ajouts"];
  const versAncien = () => {
    // Un texte de plus de 10 000 caractères (les essais d'avant celui-ci) n'existe pas sous l'ancien schéma.
    for (const t of ["notes", "notes_ajouts"]) S.exec(`UPDATE ${t} SET texte = substr(texte, 1, 10000) WHERE length(texte) > 10000`);
    const index = S.prepare(`SELECT sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL AND tbl_name IN ('notes', 'notes_liens', 'notes_ajouts')`).all();
    S.exec("PRAGMA foreign_keys = OFF");
    S.exec("BEGIN");
    for (const t of TROIS) {
      const sql = S.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(t).sql;
      S.exec(sql.replaceAll("<= 100000)", "<= 10000)").replace(/^CREATE TABLE "?\w+"?/, `CREATE TABLE ${t}_v`));
      S.exec(`INSERT INTO ${t}_v SELECT * FROM ${t}; DROP TABLE ${t}; ALTER TABLE ${t}_v RENAME TO ${t}`);
    }
    for (const { sql } of index) S.exec(sql);
    S.exec("COMMIT");
    S.exec("PRAGMA foreign_keys = ON");
  };
  const lignes = (t) => JSON.stringify(S.prepare(`SELECT * FROM ${t} ORDER BY ${S.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name).join(", ")}`).all());
  const TOUTES = [...TROIS, "notes_groupes", "notes_sequence", "recherches"];
  const photo = () => Object.fromEntries(TOUTES.map((t) => [t, lignes(t)]));
  const comptes = () => Object.fromEntries(TOUTES.map((t) => [t, S.prepare(`SELECT count(*) n FROM ${t}`).get().n]));
  // La forme des trois tables : colonnes, index (UNIQUE et partiels compris), clés étrangères, et le texte des index.
  const forme = () => JSON.stringify(TROIS.map((t) => [
    S.prepare(`PRAGMA table_info(${t})`).all(),
    S.prepare(`PRAGMA index_list(${t})`).all().map(({ seq, ...i }) => i).sort((a, b) => a.name.localeCompare(b.name)),
    S.prepare(`PRAGMA foreign_key_list(${t})`).all(),
    S.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL ORDER BY name").all(t),
  ]));
  const anciens = () => S.prepare("SELECT count(*) n FROM sqlite_master WHERE type = 'table' AND sql LIKE '%length(texte) <= 10000)%'").get().n;
  const marque = () => S.prepare("SELECT valeur FROM reglages WHERE cle = 'notes_texte_100000'").get()?.valeur ?? null;

  // Le piège que la migration évite : clés étrangères allumées (comme sur D1), DROP TABLE d'une table visée vide d'abord
  // la table, cascades comprises, même avec defer_foreign_keys.
  {
    const P = await fauxD1();
    await P.batch(["CREATE TABLE p (id TEXT PRIMARY KEY)", "CREATE TABLE e (p TEXT REFERENCES p(id) ON DELETE CASCADE)",
      "INSERT INTO p VALUES ('x')", "INSERT INTO e VALUES ('x')"].map((q) => P.prepare(q)));
    await P.batch(["PRAGMA defer_foreign_keys = ON", "CREATE TABLE p2 (id TEXT PRIMARY KEY)", "INSERT INTO p2 SELECT * FROM p", "DROP TABLE p",
      "ALTER TABLE p2 RENAME TO p"].map((q) => P.prepare(q)));
    cas("le piège est réel ici : DROP TABLE de la table visée efface les lignes qui la visent", P.sqlite.prepare("SELECT count(*) n FROM e").get().n === 0);
  }
  // Une note de la fiche, comme celles reprises de recherches.notes en production.
  const recherche = S.prepare("SELECT id, courtier FROM recherches LIMIT 1").get();
  await ecrireFiche(D1, { recherche, texte: "La fiche, avant la migration", par: recherche.courtier });
  const formeNeuve = forme();
  versAncien();
  const avant = photo(), nAvant = comptes();
  cas("la base remise à l'ancien schéma : deux CHECK à 10 000, et de tout dedans", anciens() === 2 && forme() === formeNeuve
    && nAvant.notes > 5 && nAvant.notes_liens > 0 && nAvant.notes_ajouts > 0 && nAvant.notes_groupes > 0 && nAvant.recherches > 0
    && S.prepare("SELECT count(*) n FROM notes WHERE fiche_de IS NOT NULL").get().n > 0 && S.prepare("SELECT count(*) n FROM notes WHERE groupe IS NOT NULL").get().n > 0
    && S.prepare("SELECT count(*) n FROM notes WHERE supprimee_le IS NOT NULL").get().n > 0 && marque() === null);
  let refus = "";
  try { S.prepare("UPDATE notes SET texte = ? WHERE id = (SELECT min(id) FROM notes)").run("a".repeat(10001)); } catch (e) { refus = e.message; }
  cas("l'ancien schéma refuse 10 001 caractères", /CHECK constraint failed/.test(refus));

  // La migration, au premier appel de baseNotes, comme au déploiement.
  oublierBaseNotes();
  await baseNotes(env());
  const apres = photo();
  cas("migrée : plus aucun CHECK à 10 000, la marque posée avec les comptes", anciens() === 0
    && marque() === `${marque().split(" ")[0]} ${nAvant.notes} ${nAvant.notes_liens} ${nAvant.notes_ajouts}`);
  cas("chaque ligne est là, à l'identique (notes, liens, ajouts, groupes, séquence, recherches)", TOUTES.every((t) => apres[t] === avant[t]));
  cas("les places de la toile passent la migration (notes et groupes placés)", S.prepare("SELECT count(*) n FROM notes WHERE x IS NOT NULL AND w IS NOT NULL").get().n > 0
    && S.prepare("SELECT count(*) n FROM notes_groupes WHERE px IS NOT NULL").get().n > 0);
  cas("la même forme qu'une base neuve : colonnes, index partiels, UNIQUE, clés étrangères vers notes", forme() === formeNeuve
    && S.prepare("PRAGMA foreign_key_list(notes_liens)").get().table === "notes" && S.prepare("PRAGMA foreign_key_list(notes_ajouts)").get().table === "notes"
    && !S.prepare("SELECT 1 FROM sqlite_master WHERE name LIKE '%\\_m' ESCAPE '\\'").get() && S.prepare("PRAGMA foreign_key_check").all().length === 0
    && S.prepare("PRAGMA integrity_check").get().integrity_check === "ok" && !S.prepare("SELECT 1 FROM notes_garde").get());

  const s0 = sequence();
  const cent = await appel("/notes", { methode: "POST", corps: { texte: "é".repeat(100000) } });
  const plus = await appel("/notes", { methode: "POST", corps: { texte: "é".repeat(100001) } });
  cas("après la migration : 100 000 caractères passent, 100 001 non", cent.status === 201 && [...cent.corps.note.texte].length === 100000
    && plus.status === 400 && /100 000/.test(plus.corps.erreur) && sequence() === s0 + 1);
  const ajoutLong = await ajouter(D1, { note: cent.corps.note.id, courtier: GREG, texte: "o".repeat(100000), cle: "wamid.MIGRATION#1" });
  let refusBase = "";
  try { S.prepare("UPDATE notes SET texte = ? WHERE id = ?").run("a".repeat(100001), cent.corps.note.id); } catch (e) { refusBase = e.message; }
  cas("un ajout de 100 000 caractères passe ; la base refuse 100 001", ajoutLong && /CHECK constraint failed/.test(refusBase));
  // Les cascades tiennent : une note effacée pour de bon emporte ses liens et ses ajouts.
  S.prepare("INSERT INTO notes_liens (note, genre, cible, par) VALUES (?, 'bien', 'cascade', 'mention')").run(cent.corps.note.id);
  await appel(`/notes/${cent.corps.note.id}/corbeille`, { methode: "POST" });
  await appel(`/notes/${cent.corps.note.id}`, { methode: "DELETE" });
  cas("après la migration, l'effacement emporte encore les liens et les ajouts (ON DELETE CASCADE)", !S.prepare("SELECT 1 FROM notes_ajouts WHERE note = ?").get(cent.corps.note.id)
    && !S.prepare("SELECT 1 FROM notes_liens WHERE note = ?").get(cent.corps.note.id)
    && !S.prepare("SELECT 1 FROM notes WHERE id = ?").get(cent.corps.note.id));

  // Rejouée : rien ne change. Deux isolats l'un après l'autre : le second trouve le nouveau schéma.
  const rejouee = photo(), formeRejouee = forme(), marqueRejouee = marque();
  oublierBaseNotes();
  await baseNotes(env());
  const second = await migrerTexte(D1);
  cas("rejouée (baseNotes, puis migrerTexte d'un second isolat) : rien ne change", second === false && forme() === formeRejouee
    && marque() === marqueRejouee && TOUTES.every((t) => lignes(t) === rejouee[t]) && !S.prepare("SELECT 1 FROM notes_garde").get());

  // Deux isolats qui lisent l'ancien schéma en même temps : le premier batch migre, le second ne fait rien.
  versAncien();
  const avant2 = photo();
  const [a, b] = await Promise.all([migrerTexte(D1), migrerTexte(D1)]);
  cas("deux migrations lancées ensemble : une seule fait, rien de perdu", [a, b].filter(Boolean).length === 1 && anciens() === 0
    && TOUTES.every((t) => lignes(t) === avant2[t]) && forme() === formeNeuve);

  // Une colonne que la migration ne connaît pas : elle s'arrête, sans rien toucher.
  versAncien();
  S.exec("ALTER TABLE notes_ajouts ADD COLUMN autre TEXT");
  const avant3 = photo();
  let arret = "";
  try { await migrerTexte(D1); } catch (e) { arret = e.message; }
  cas("une colonne inconnue : la migration s'arrête, rien ne bouge", /Migration des notes arrêtée : notes_ajouts/.test(arret) && anciens() === 2
    && TOUTES.every((t) => lignes(t) === avant3[t]));
  S.exec("ALTER TABLE notes_ajouts DROP COLUMN autre");

  // Une ligne de liens dont la note manque : sa copie viole la clé étrangère de notes_liens_m, tout le batch échoue,
  // l'ancien schéma reste.
  S.exec("PRAGMA foreign_keys = OFF");
  S.prepare("INSERT INTO notes_liens (note, genre, cible, par) VALUES ('n00000000dead', 'bien', 'perdu', 'mention')").run();
  S.exec("PRAGMA foreign_keys = ON");
  const avant4 = photo();
  let echec = "";
  try { await migrerTexte(D1); } catch (e) { echec = e.message; }
  cas("une ligne orpheline : la clé étrangère fait échouer la migration d'un bloc, l'ancien schéma et ses lignes restent", /FOREIGN KEY/.test(echec) && anciens() === 2
    && TOUTES.every((t) => lignes(t) === avant4[t]) && !S.prepare("SELECT 1 FROM sqlite_master WHERE name LIKE '%\\_m' ESCAPE '\\'").get());
  S.prepare("DELETE FROM notes_liens WHERE note = 'n00000000dead'").run();

  // Une copie qui perd des lignes (simulée : la copie des liens ne copie rien) : le contrôle des comptes fait échouer
  // tout le batch, avec son message.
  const troue = { ...D1, prepare: (sql) => D1.prepare(/^INSERT INTO notes_liens_m /.test(sql) ? "SELECT 1" : sql) };
  const avant5 = photo();
  let manque = "";
  try { await migrerTexte(troue); } catch (e) { manque = e.message; }
  cas("une copie incomplète : le contrôle des comptes arrête la migration, rien ne bouge",
    S.prepare("SELECT count(*) n FROM notes_liens").get().n > 0 && /la copie n'a pas toutes les lignes/.test(manque) && anciens() === 2
    && TOUTES.every((t) => lignes(t) === avant5[t]) && !S.prepare("SELECT 1 FROM sqlite_master WHERE name LIKE '%\\_m' ESCAPE '\\'").get());
  oublierBaseNotes();
  await baseNotes(env());
  cas("la ligne orpheline retirée : la migration passe au premier appel suivant", anciens() === 0 && forme() === formeNeuve);
}

console.log("Effacer depuis la fiche d'un client ou depuis Notes (décision de Julien du 14.12.2026)");
{
  oublierBaseNotes();
  const c1 = (await appel("/clients/recherches", { methode: "POST", corps: { client: { prenom: "Claire", nom: "Martin" } } })).corps.recherche;
  const c2 = (await appel("/clients/recherches", { methode: "POST", corps: { client: { prenom: "Marc", nom: "Rochat" } } })).corps.recherche;
  const lire = (id) => D1.sqlite.prepare("SELECT * FROM notes WHERE id = ?").get(id);
  const lien = (id, c) => D1.sqlite.prepare("SELECT * FROM notes_liens WHERE note = ? AND genre = 'client' AND cible = ?").get(id, c);
  const deux = (await appel("/notes", { methode: "POST", corps: { texte: `Visite avec @[client:${c1.id}] et @[client:${c2.id}]` } })).corps.note;
  const une = (await appel("/notes", { methode: "POST", corps: { texte: "Rappeler", liens: [{ genre: "client", cible: c1.id }], rappel: "2026-12-30T08:00Z" } })).corps.note;
  const libre = (await appel("/notes", { methode: "POST", corps: { texte: "Sans client" } })).corps.note;
  cas("la colonne hors_notes_le existe, vide pour une note neuve", deux.hors_notes_le === null && lire(deux.id).hors_notes_le === null);

  console.log("  Retirer de Notes");
  const s0 = sequence();
  const hors = await appel(`/notes/${une.id}/hors-notes`, { methode: "POST", corps: { hors: true } });
  cas("POST /hors-notes {hors: true} : posée, la note reste liée, son rappel reste, rev avance, version reste", hors.status === 200 && !!hors.corps.note.hors_notes_le
    && hors.corps.note.rappel?.le === une.rappel?.le && !!une.rappel && hors.corps.note.version === une.version && hors.corps.note.rev === s0 + 1 && sequence() === s0 + 1
    && !lien(une.id, c1.id).detache_le && !hors.corps.note.supprimee_le);
  const fiche1 = (await appel(`/notes?client=${c1.id}`)).corps.notes.map((n) => n.id);
  cas("sortie de Notes, elle reste dans la fiche du client (GET ?client=)", fiche1.includes(une.id) && fiche1.includes(deux.id));
  const s1 = sequence();
  cas("une note sans client : 409, rien ne change", (await appel(`/notes/${libre.id}/hors-notes`, { methode: "POST", corps: { hors: true } })).status === 409
    && lire(libre.id).hors_notes_le === null && sequence() === s1);
  cas("un corps sans booléen : 400", (await appel(`/notes/${une.id}/hors-notes`, { methode: "POST", corps: { hors: "oui" } })).status === 400);
  cas("une autre courtière : 404", (await appel(`/notes/${une.id}/hors-notes`, { methode: "POST", qui: LEA, corps: { hors: false } })).status === 404
    && !!lire(une.id).hors_notes_le);
  const remise = await appel(`/notes/${une.id}/hors-notes`, { methode: "POST", corps: { hors: false } });
  cas("« Annuler » : {hors: false} la remet dans Notes", remise.status === 200 && remise.corps.note.hors_notes_le === null);
  await appel(`/notes/${une.id}/hors-notes`, { methode: "POST", corps: { hors: true } });
  await appel(`/notes/${une.id}`, { methode: "PUT", corps: { texte: "Rappeler, sans client", liens: [], version: lire(une.id).version } });
  cas("son dernier client retiré, elle revient dans Notes pour de bon", lire(une.id).hors_notes_le === null);
  await appel(`/notes/${une.id}`, { methode: "PUT", corps: { texte: "Rappeler", liens: [{ genre: "client", cible: c1.id }], version: lire(une.id).version } });

  console.log("  Supprimer depuis la fiche d'un client");
  const s2 = sequence();
  const quitte = await appel(`/notes/${deux.id}/quitter`, { methode: "POST", corps: { client: c1.id } });
  const l1 = lien(deux.id, c1.id);
  cas("liée à deux clients : elle quitte cette fiche seule, sous le nom du client, hors de la corbeille", quitte.status === 200 && quitte.corps.quitte === true
    && !!l1.detache_le && l1.libelle === "Claire Martin" && !lien(deux.id, c2.id).detache_le && !lire(deux.id).supprimee_le
    && quitte.corps.note.rev === s2 + 1 && sequence() === s2 + 1);
  cas("…elle n'est plus dans la fiche de ce client, encore dans l'autre", !(await appel(`/notes?client=${c1.id}`)).corps.notes.some((n) => n.id === deux.id)
    && (await appel(`/notes?client=${c2.id}`)).corps.notes.some((n) => n.id === deux.id));
  const s3 = sequence();
  cas("…une seconde fois pour ce client : 409, rien ne change", (await appel(`/notes/${deux.id}/quitter`, { methode: "POST", corps: { client: c1.id } })).status === 409
    && sequence() === s3);
  const revenue = await appel(`/notes/${deux.id}/revenir`, { methode: "POST", corps: { client: c1.id } });
  cas("« Annuler » : /revenir rattache le lien", revenue.status === 200 && !lien(deux.id, c1.id).detache_le && lien(deux.id, c1.id).libelle === ""
    && revenue.corps.note.liens.filter((l) => l.genre === "client" && !l.detache_le).length === 2);
  cas("un client mal écrit : 400 ; un client sans lien avec la note : 409", (await appel(`/notes/${deux.id}/quitter`, { methode: "POST", corps: { client: "x" } })).status === 400
    && (await appel(`/notes/${libre.id}/quitter`, { methode: "POST", corps: { client: c1.id } })).status === 409);
  await appel(`/notes/${une.id}/hors-notes`, { methode: "POST", corps: { hors: true } });
  const jetee = await appel(`/notes/${une.id}/quitter`, { methode: "POST", corps: { client: c1.id } });
  cas("liée à ce seul client : à la corbeille, partout, sortie de Notes ou non ; le rappel reste", jetee.status === 200 && jetee.corps.quitte === false
    && !!lire(une.id).supprimee_le && jetee.corps.note.rappel?.le === une.rappel.le && !(await appel(`/notes?client=${c1.id}`)).corps.notes.some((n) => n.id === une.id));
  cas("…à la corbeille : /quitter et /hors-notes répondent 409", (await appel(`/notes/${une.id}/quitter`, { methode: "POST", corps: { client: c1.id } })).status === 409
    && (await appel(`/notes/${une.id}/hors-notes`, { methode: "POST", corps: { hors: true } })).status === 409);
  cas("…« Annuler » : /restaurer la rend à la fiche", (await appel(`/notes/${une.id}/restaurer`, { methode: "POST" })).status === 200
    && (await appel(`/notes?client=${c1.id}`)).corps.notes.some((n) => n.id === une.id));
  // La note de la fiche ne quitte pas la sienne, même liée à un autre client : elle va à la corbeille.
  await ecrireFiche(D1, { recherche: { id: c1.id, courtier: GREG }, texte: `Notes de Claire, voir @[client:${c2.id}]`, par: GREG });
  const fid = "f" + c1.id;
  const ficheJetee = await appel(`/notes/${fid}/quitter`, { methode: "POST", corps: { client: c1.id } });
  cas("la note de la fiche, liée à un autre client aussi : à la corbeille", ficheJetee.status === 200 && ficheJetee.corps.quitte === false && !!lire(fid).supprimee_le);
  await appel(`/notes/${fid}/restaurer`, { methode: "POST" });

  console.log("  Supprimer le groupe, et un client supprimé");
  const g = (await appel("/notes/groupes", { methode: "POST", corps: { notes: [deux.id, libre.id] } })).corps.groupe;
  const jete = await appel(`/notes/groupes/${g.id}/corbeille`, { methode: "POST" });
  cas("« Supprimer le groupe » : la note liée à un client sort de Notes seulement, l'autre va à la corbeille", jete.status === 200 && jete.corps.notes.length === 2
    && !!lire(deux.id).hors_notes_le && !lire(deux.id).supprimee_le && !!lire(libre.id).supprimee_le);
  await appel(`/notes/groupes/${g.id}/defaire`, { methode: "POST" });
  await appel(`/notes/${deux.id}/quitter`, { methode: "POST", corps: { client: c1.id } });
  await appel(`/clients/recherches/${c2.id}`, { methode: "DELETE" });
  cas("son dernier client supprimé, une note sortie de Notes y revient", lire(deux.id).hors_notes_le === null && !!lien(deux.id, c2.id).detache_le);
  cas("…et /revenir vers un client supprimé : 409", (await appel(`/notes/${deux.id}/revenir`, { methode: "POST", corps: { client: c2.id } })).status === 409);
}

console.log("La base");
oublierBaseNotes();
cas("sans la base branchée : 503", (await appel("/notes", { e: env({ RECHERCHES: undefined }) })).status === 503);
oublierBaseNotes();
cas("une route inconnue : 404", (await appel("/notes/n000000000000/autre")).status === 404 && (await appel("/notes/inconnue")).status === 404
  && (await appel("/notes/n00000000000a")).status === 404);

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
