// Le banc de la simulation de bout en bout (simulation.test.js) : Alix
// entière (entree.js, les trois agents), la vraie gestion du site
// (templates/myproperties/_worker.js, avec la fausse API GitHub et le faux
// R2 de tests/gestion-faux.mjs, sur la vraie donnée de config/), et trois
// doublures : WhatsApp (Meta), DeepSeek et l'horloge.
//
// WhatsApp simulé tient la règle des 24 heures : un message libre à un
// numéro qui n'a pas écrit depuis 24 heures est refusé (erreur 131047), un
// modèle n'est accepté que s'il est approuvé. DeepSeek simulé suit un
// scénario : à tel message, tel outil ; il peut aussi « obéir » à un
// partenaire qui tente de le manipuler, pour montrer que rien ne sort.
import { createHmac } from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { espace } from "./bouchons/espaces.js";
import { Conversation } from "../src/conversation.js";
import { ConversationPartenaire, CONSIGNES_PARTENAIRE } from "../src/partenaires/conversation.js";
import { Partenaires } from "../src/partenaires/registre.js";
import { recevoir } from "../src/entree.js";
import { Marche } from "../src/carnet.js";

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { fauxGithub, fauxR2, JPEG } = await import(pathToFileURL(path.join(RACINE, "tests", "gestion-faux.mjs")));
export { RACINE };

export const GREG = "+41791252627";
export const JULIEN = "+41766080408";
const CLE = "k".repeat(40);
const SECRET = "secret-meta";
const H24 = 24 * 3600_000;
const HASH = await fabriquerHash("mot-de-passe-de-test");

// ── L'horloge : Date.now() et new Date() avancent ensemble ──────
const VraieDate = Date;
let decalage = 0;
class Horloge extends VraieDate {
  constructor(...a) {
    if (a.length) super(...a);
    else super(VraieDate.now() + decalage);
  }
  static now() {
    return VraieDate.now() + decalage;
  }
}
globalThis.Date = Horloge;
export const avancer = (heures) => (decalage += heures * 3600_000);

/** Un banc neuf : la donnée du dépôt, aucun partenaire, aucune conversation, l'horloge à l'heure. */
export function banc({ modeles = {}, approuves = [] } = {}) {
  decalage = 0;
  const github = (fauxGithub(RACINE), globalThis.fetch);
  const envSite = {
    GESTION_COMPTES: JSON.stringify([{ courtier: "gregory-lyonnet", email: "gl@fourseasonsgroup.ch", role: "admin", hash: HASH }]),
    GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton", GESTION_ALIX_CLE: CLE,
    GESTION_ALIX_COMPTES: "gl@fourseasonsgroup.ch", MYPROPERTIES_ACCES: "preversion", PHOTOS: fauxR2(),
    ASSETS: { fetch: () => new Response("absent", { status: 404 }) },
  };
  const env = {
    ANNONCES_COMPTES: JSON.stringify({ [GREG]: "gl@fourseasonsgroup.ch", [JULIEN]: "gl@fourseasonsgroup.ch" }),
    GESTION_ALIX_CLE: CLE, GESTION_URL: "https://fourseasonsproperties.ch",
    META_TOKEN: "jeton", META_APP_SECRET: SECRET, META_NUMERO_ID: "NUMERO-DEDIE", GRAPH: "v26.0",
    NUMERO_DEDIE: "oui", MODELE: "deepseek-flash", DEEPSEEK_API_KEY: "d", MODELE_LANGUE: "fr",
    MODELE_DEMANDE: "", MODELE_RAPPEL: "", MODELE_ACCORD_PARTENAIRE: "", MODELE_REPONSE_PARTENAIRE: "", ...modeles,
  };
  // La liaison de service ALIX du projet Pages : le site signale à Alix un bien qui entre en ligne.
  envSite.ALIX = { fetch: (url, init) => recevoir(new Request(url, init), env) };
  env.CONVERSATIONS = espace(Conversation, env);
  env.CONVERSATIONS_PARTENAIRES = espace(ConversationPartenaire, env);
  env.PARTENAIRES = espace(Partenaires, env);
  env.MARCHE = espace(Marche, env);

  const b = {
    env, envSite,
    journal: [], // tout ce qui passe sur WhatsApp, dans l'ordre
    gestion: [], // les routes de la gestion appelées
    attentes: [], // ce que le site laisse partir après sa réponse (waitUntil)
    medias: new Map(),
    entrants: new Map(), // dernier message reçu de chaque numéro (la règle des 24 heures)
    approuves: new Set(approuves),
    refus: [],
    intentions: [], // [motif, réponse de DeepSeek]
    noms: new Map([[GREG, "Greg"], [JULIEN, "Julien"]]),
  };
  const nom = (n) => b.noms.get(n.startsWith("+") ? n : `+${n}`) || n;

  // ── WhatsApp simulé ──
  async function meta(u, o) {
    if (u.endsWith("/media")) {
      const f = (await new Request(u, o).formData()).get("file");
      const id = `media-${b.medias.size + 1}`;
      b.medias.set(id, { nom: f.name, octets: new Uint8Array(await f.arrayBuffer()) });
      return Response.json({ id });
    }
    const m = JSON.parse(o.body);
    if (m.status) return Response.json({});
    const a = `+${m.to}`;
    if (m.type === "template") {
      if (!b.approuves.has(m.template.name)) {
        b.refus.push({ a, raison: `modèle ${m.template.name} pas approuvé` });
        return Response.json({ error: { message: "Template name does not exist in the translation", code: 132001 } }, { status: 404 });
      }
    } else if (!(Date.now() - (b.entrants.get(a) ?? -Infinity) < H24)) {
      b.refus.push({ a, raison: "hors des 24 heures" });
      return Response.json({ error: { message: "Re-engagement message", code: 131047 } }, { status: 400 });
    }
    b.journal.push({ de: "Alix", a: nom(a), numero: a, ...lisible(m, b) });
    return Response.json({ messages: [{ id: `wamid.${b.journal.length}` }] });
  }

  // ── DeepSeek simulé ──
  function deepseek(o) {
    const corps = JSON.parse(o.body);
    const msgs = corps.messages;
    const partenaire = msgs[0].content.startsWith(CONSIGNES_PARTENAIRE); // le fil (fil.js) peut suivre les consignes
    const dernier = msgs.at(-1);
    if (dernier.role === "tool") return Response.json({ choices: [{ message: { content: conclure(msgs, partenaire) } }] });
    const lu = [...msgs].reverse().find((m) => m.role === "user")?.content || "";
    const intention = b.intentions.find(([motif]) => motif.test(lu))?.[1];
    const r = typeof intention === "function" ? intention(lu, msgs) : intention;
    if (r?.outils) {
      return Response.json({ choices: [{ message: { content: "", tool_calls: r.outils.map(([name, args], i) => ({ id: `t${i}`, type: "function", function: { name, arguments: JSON.stringify(args) } })) } }] });
    }
    return Response.json({ choices: [{ message: { content: r?.texte ?? (partenaire ? statut(msgs) : "Bien sûr, Greg.") } }] });
  }

  globalThis.fetch = async (url, o = {}) => {
    const u = String(url instanceof Request ? url.url : url);
    if (u.startsWith("https://graph.facebook.com/")) return meta(u, o);
    if (u.startsWith("https://api.deepseek.com/")) return deepseek(o);
    if (u.startsWith("https://fourseasonsproperties.ch/")) {
      b.gestion.push(u.slice("https://fourseasonsproperties.ch".length));
      return worker.fetch(new Request(u, o), envSite, { waitUntil: (p) => b.attentes.push(p) });
    }
    return github(url, o);
  };

  // ── Les gestes des personnes ──
  let n = 0;
  async function webhook(de, message) {
    const m = { from: de.slice(1), id: `wamid.in.${++n}`, timestamp: String(Math.floor(Date.now() / 1000)), ...message };
    const corps = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: env.META_NUMERO_ID }, messages: [m] } }] }] });
    b.entrants.set(de, Date.now());
    const r = await recevoir(new Request("https://fourseasons-alix/meta", { method: "POST", body: corps, headers: { "x-hub-signature-256": "sha256=" + createHmac("sha256", SECRET).update(corps).digest("hex") } }), env);
    await b.laisserTourner();
    return r.status;
  }
  b.ecrit = (de, texte) => (b.journal.push({ de: nom(de), a: "Alix", texte }), webhook(de, { type: "text", text: { body: texte } }));
  /** Touche une ligne de la dernière liste reçue (ou de celle dont le corps contient `dans`). */
  b.touche = (de, titre, dans = "") => {
    const liste = b.journal.findLast((e) => e.numero === de && e.lignes && e.texte.includes(dans));
    if (!liste) throw new Error(`aucune liste chez ${nom(de)}${dans ? ` pour ${dans}` : ""}`);
    const ligne = liste.lignes.find((l) => l.title === titre);
    b.journal.push({ de: nom(de), a: "Alix", touche: titre });
    return webhook(de, { type: "interactive", interactive: { type: "list_reply", list_reply: { id: ligne.id, title: ligne.title } } });
  };
  /** Touche le bouton du dernier modèle reçu. */
  b.toucheModele = (de) => {
    const modele = b.journal.findLast((e) => e.numero === de && e.modele);
    b.journal.push({ de: nom(de), a: "Alix", touche: modele.bouton });
    return webhook(de, { type: "button", button: { text: modele.bouton, payload: modele.charge } });
  };
  /**
   * Les tâches planifiées (le regroupement de 3 s, la recherche des
   * correspondances du registre) et ce que le site laisse partir après sa
   * réponse, jusqu'à ce qu'il n'y en ait plus.
   */
  b.laisserTourner = async () => {
    for (let i = 0; i < 10; i++) {
      const enCours = b.attentes.splice(0);
      if (enCours.length) await Promise.all(enCours);
      const registre = [...env.PARTENAIRES.instances.values()].filter((a) => a.taches.length);
      const avec = [env.CONVERSATIONS, env.CONVERSATIONS_PARTENAIRES].flatMap((e) => [...e.instances.values()]).filter((a) => a.taches.some((t) => t.callback === "lireAttente"));
      if (!enCours.length && !registre.length && !avec.length) return;
      for (const a of registre) await a.lancer();
      for (const a of avec) {
        const dues = a.taches.filter((t) => t.callback === "lireAttente");
        a.taches = a.taches.filter((t) => !dues.includes(t));
        for (const t of dues) await a.lireAttente(t.payload, t);
      }
    }
  };
  /**
   * Greg rentre un bien dans la gestion (comme depuis /gestion/) : l'annonce,
   * puis sa première photo, qui la met en ligne et la fait signaler à Alix.
   */
  b.rentrerBien = async (champs) => {
    const entetes = { authorization: `Bearer ${CLE}`, "x-gestion-compte": "gl@fourseasonsgroup.ch" };
    const r = await fetch("https://fourseasonsproperties.ch/api/gestion/annonces", { method: "POST", headers: { ...entetes, "content-type": "application/json" }, body: JSON.stringify({ champs }) });
    const { annonce } = await r.json();
    const f = new FormData();
    f.append("fichier", new Blob([JPEG], { type: "image/jpeg" }), "couverture.jpg");
    const photo = await fetch(`https://fourseasonsproperties.ch/api/gestion/annonces/${annonce.slug}/photos`, { method: "POST", headers: entetes, body: f });
    if (photo.status !== 201) throw new Error(`photo refusée ${photo.status}`);
    b.journal.push({ de: "Greg", a: "gestion", texte: `[met en ligne dans la gestion] ${champs.categorie}, ${champs.localite}, ${champs.prix.devise} ${champs.prix.montant} : référence ${annonce.reference}` });
    await b.laisserTourner();
    return annonce;
  };
  /** Ajoute une photo à un bien déjà en ligne. */
  b.ajouterPhoto = async (slug) => {
    const f = new FormData();
    f.append("fichier", new Blob([JPEG], { type: "image/jpeg" }), "autre.jpg");
    await fetch(`https://fourseasonsproperties.ch/api/gestion/annonces/${slug}/photos`, { method: "POST", headers: { authorization: `Bearer ${CLE}`, "x-gestion-compte": "gl@fourseasonsgroup.ch" }, body: f });
    await b.laisserTourner();
  };
  b.registre = () => env.PARTENAIRES.get("registre");
  b.envoyesA = (numero) => b.journal.filter((e) => e.de === "Alix" && e.numero === numero);
  return b;
}

const MODELES_LIBELLES = { fsp_accord_partenaire: "Choisir", fsp_reponse_partenaire: "Recevoir le dossier" };

/** Un message envoyé par Alix, tel qu'on le lit dans WhatsApp. */
function lisible(m, b) {
  if (m.type === "text") return { texte: m.text.body };
  if (m.type === "interactive") return { texte: m.interactive.body.text, lignes: m.interactive.action.sections[0].rows };
  if (m.type === "document") {
    const id = m.document.id;
    return { texte: m.document.caption || "", document: m.document.filename, octets: b.medias.get(id)?.octets };
  }
  if (m.type === "template") {
    const vars = m.template.components.find((c) => c.type === "body").parameters.map((p) => p.text);
    const charge = m.template.components.find((c) => c.type === "button")?.parameters[0].payload;
    return { texte: `[modèle ${m.template.name}] ${vars.join(" | ")}`, modele: m.template.name, bouton: MODELES_LIBELLES[m.template.name] || "Bouton", charge };
  }
  return { texte: `[${m.type}]` };
}

// Ce que DeepSeek simulé répond après un outil : une phrase tirée du résultat.
function conclure(msgs, partenaire) {
  const resultats = [];
  for (let i = msgs.length - 1; i >= 0 && msgs[i].role === "tool"; i--) resultats.unshift(msgs[i].content);
  const r = resultats.join("\n");
  if (!partenaire) return r.split(/(?<=[.!?])\s/)[0];
  if (resultats.every((x) => x.startsWith("Échec"))) return "Je ne peux pas faire cela : je n'ai ni prix, ni adresse, ni fiche, ni mot de passe, et c'est Greg qui décide de ce qui part.";
  if (/correspondent plus ou moins/.test(r)) {
    const lignes = r.split("\n").filter((l) => /^\S+ \| /.test(l)).map((l) => l.split(" | ")).map(([ref, bien]) => `la référence ${ref} (${bien.charAt(0).toLowerCase()}${bien.slice(1)})`);
    return `Oui, on a ${lignes.length > 1 ? "des biens qui correspondent" : "un bien qui correspond"} plus ou moins à la recherche : ${lignes.join(" ; ")}. Je transmets à Greg, qui décide de ce que je peux vous envoyer ; je reviens vers vous dès qu'il a répondu.`;
  }
  if (/n'a la référence/.test(r)) return "Je ne trouve pas cette référence parmi les biens de Greg.";
  return "Je n'ai rien qui corresponde, même plus ou moins. Greg est prévenu de votre demande.";
}

// Sans intention prévue, le partenaire demande où en est Greg : la réponse vient du Contexte.
function statut(msgs) {
  const contexte = [...msgs].reverse().find((m) => m.role === "system" && m.content.startsWith("Contexte"))?.content || "";
  const ligne = contexte.split("\n").find((l) => l.startsWith("Ses demandes"));
  return ligne ? `Voici où en est votre demande : ${ligne.replace(/^Ses demandes de ces sept derniers jours : /, "")}` : "Je n'ai pas de demande en cours pour vous.";
}
