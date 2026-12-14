// L'espace Notes de la gestion (gestion/notes.mjs et gestion/notes-d1.mjs, contrat de l'étape 1 du 14.12.2026) : les
// routes, les droits (chaque compte ses notes seules, admin compris ; Alix comme le compte, sans l'effacement pour de
// bon), la garde de version (409, la séquence inchangée), la clé rejouée, la corbeille et sa purge à 30 jours, la
// relecture ?depuis= (légère, sans prolonger la session), le rappel, les mentions refaites, les noms d'aujourd'hui, et
// le détachement d'un lien quand un client ou un bien est supprimé. Étape 4 : la réservation de l'envoi d'un rappel et
// son état (réservés à Alix), et le signal au socle après les écritures qui touchent un rappel.
//
// Usage : node tests/gestion-notes.test.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash, signer } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { ajouter, baseNotes, creer: creerNote, ecartsFiche, ecrireFiche, oublierBaseNotes } = await import(pathToFileURL(path.join(SITE, "gestion", "notes-d1.mjs")));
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
const trop = await appel("/notes", { methode: "POST", corps: { texte: "a".repeat(10001) } });
cas("un texte de plus de 10 000 caractères : 400, rien d'écrit", trop.status === 400 && /10 000/.test(trop.corps.erreur) && sequence() === 1);
// 10 000 caractères, dont des emojis : deux unités UTF-16 chacun, un caractère pour la base.
const juste = await appel("/notes", { methode: "POST", corps: { texte: "🏠".repeat(10) + "a".repeat(9990) } });
cas("10 000 caractères, emojis compris, passent", juste.status === 201);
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
cas("un texte trop long au PUT : 400", (await appel(`/notes/${n1.id}`, { methode: "PUT", corps: { texte: "b".repeat(10001), version: 2 } })).status === 400);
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
    && (await appel(`/notes/${cible.id}/ajouts`, { methode: "POST", alix: true, corps: { texte: "a".repeat(10001), cle: "wamid.ROUTE#3" } })).status === 400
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
cas("sans changement : {rev, notes} seulement, liste vide, sans lire le dépôt", rien.status === 200 && rien.corps.rev === r0 && Array.isArray(rien.corps.notes)
  && !rien.corps.notes.length && Object.keys(rien.corps).sort().join() === "notes,rev" && github.appels === appelsAvant);
const plan = D1.sqlite.prepare("EXPLAIN QUERY PLAN " + envoyees[1]).all(r0, GREG).map((l) => l.detail).join(" | ");
cas("…et ne lit que la séquence et l'index sur rev", envoyees.length === 2 && /FROM notes_sequence WHERE id = 1/.test(envoyees[0])
  && /^SELECT \* FROM notes WHERE rev > \?1/.test(envoyees[1]) && /USING INDEX sqlite_autoindex_notes_\d+ \(rev>\?\)/.test(plan) && !envoyees.some((q) => /count\(/i.test(q)));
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

console.log("La base");
oublierBaseNotes();
cas("sans la base branchée : 503", (await appel("/notes", { e: env({ RECHERCHES: undefined }) })).status === 503);
oublierBaseNotes();
cas("une route inconnue : 404", (await appel("/notes/n000000000000/autre")).status === 404 && (await appel("/notes/inconnue")).status === 404
  && (await appel("/notes/n00000000000a")).status === 404);

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
