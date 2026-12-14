// L'espace Notes de la gestion (gestion/notes.mjs et gestion/notes-d1.mjs, contrat de l'étape 1 du 14.12.2026) : les
// routes, les droits (chaque compte ses notes seules, admin compris ; Alix comme le compte, sans l'effacement pour de
// bon), la garde de version (409, la séquence inchangée), la clé rejouée, la corbeille et sa purge à 30 jours, la
// relecture ?depuis= (légère, sans prolonger la session), le rappel, les mentions refaites, les noms d'aujourd'hui, et
// le détachement d'un lien quand un client ou un bien est supprimé.
//
// Usage : node tests/gestion-notes.test.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash, signer } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { ajouter, baseNotes, oublierBaseNotes } = await import(pathToFileURL(path.join(SITE, "gestion", "notes-d1.mjs")));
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
async function appel(chemin, { methode = "GET", qui = GREG, alix = false, corps, brut, e = env() } = {}) {
  const r = await worker.fetch(new Request(ORIGINE + "/api/gestion" + chemin, {
    method: methode,
    headers: { ...(alix ? ALIX : { Cookie: await cookie(qui) }), ...(corps || brut ? { "Content-Type": "application/json" } : {}) },
    body: brut ?? (corps ? JSON.stringify(corps) : undefined),
  }), e);
  return { status: r.status, corps: await r.json().catch(() => null), cookie: r.headers.get("Set-Cookie") };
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

console.log("La base");
oublierBaseNotes();
cas("sans la base branchée : 503", (await appel("/notes", { e: env({ RECHERCHES: undefined }) })).status === 503);
oublierBaseNotes();
cas("une route inconnue : 404", (await appel("/notes/n000000000000/autre")).status === 404 && (await appel("/notes/inconnue")).status === 404
  && (await appel("/notes/n00000000000a")).status === 404);

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
