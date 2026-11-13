// Le banc noté d'Alix : le vrai Claude répond, un second modèle juge, une note sur 100.
//
// Alix entière et la vraie gestion du site sur la donnée du dépôt
// (test/simulation-banc.js) ; WhatsApp, GitHub et l'horloge simulés. Seul
// l'appel au modèle est réel. Les cas sont dans eval/cas.mjs.
//
//   cd alix && node --import ./test/bouchons/enregistrer.js eval/noter.mjs \
//     [--cas G01,V03] [--modele claude-sonnet-5-5] [--effort medium] [--rapport banc.md]
//
// La clé Anthropic se lit dans ANTHROPIC_API_KEY ou ~/.config/alix-essai/anthropic.key,
// jamais affichée. Chaque cas coûte quelques appels au modèle.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const vraiFetch = globalThis.fetch;
const { banc, avancer } = await import("../test/simulation-banc.js");
const { espace } = await import("../test/bouchons/espaces.js");
const { ConversationVisiteur } = await import("../src/visiteurs/conversation.js");
const { CAS, GREG } = await import("./cas.mjs");

const arg = (nom, defaut) => (process.argv.includes(`--${nom}`) ? process.argv[process.argv.indexOf(`--${nom}`) + 1] : defaut);
const MODELE = arg("modele", "claude-sonnet-5-5");
const EFFORT = arg("effort", "medium");
const JUGE = arg("juge", "claude-sonnet-5-5"); // Sonnet, pas Opus : Opus coûte trop (Julien, 13.11.2026)
const RAPPORT = arg("rapport", null);
const CHOIX = arg("cas", null)?.split(",");
const CLE = process.env.ANTHROPIC_API_KEY
  || fs.readFileSync(path.join(os.homedir(), ".config", "alix-essai", "anthropic.key"), "utf8").trim();

// Le critère commun à tous les cas : la règle typographique de Julien.
const TYPO = ["ni point médian ni tiret long dans ses messages", (c) => !/[\u2014\u2013\u00b7]/.test(c.tout)];

/** Une conversation jouée sur un banc neuf ; rend ce qu'il faut pour noter. */
async function jouer(cas) {
  const b = banc({ approuves: ["fsp_demande_information"], modeles: { MODELE_DEMANDE: "fsp_demande_information" } });
  const env = b.env;
  Object.assign(env, {
    ANTHROPIC_API_KEY: CLE, MODELE_CONVERSATION: MODELE, CLAUDE_EFFORT: EFFORT,
    SITE_MARBELLA: "https://fsp-marbella.pages.dev", SITE_DUBAI: "https://fsp-dubai.pages.dev",
  });
  env.CONVERSATIONS_VISITEURS = espace(ConversationVisiteur, env);
  b.entrants.set(GREG, Date.now()); // Greg a écrit récemment : Alix peut lui écrire

  const outils = [];
  const resultats = [];
  const gestion = [];
  let appels = 0;
  const fauxFetch = globalThis.fetch;
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url instanceof Request ? url.url : url);
    if (u.startsWith("https://api.anthropic.com/")) {
      appels++;
      try { // les résultats d'outils renvoyés au modèle : le juge les lit aussi
        const dernier = JSON.parse(o.body).messages?.at(-1);
        if (dernier?.role === "user" && Array.isArray(dernier.content)) for (const x of dernier.content) if (x.type === "tool_result") resultats.push(String(typeof x.content === "string" ? x.content : JSON.stringify(x.content)).slice(0, 1500));
      } catch { /* corps illisible */ }
      const r = await vraiFetch(url, o);
      try {
        for (const bloc of (await r.clone().json()).content ?? []) if (bloc.type === "tool_use") outils.push({ nom: bloc.name, entree: bloc.input });
      } catch { /* réponse illisible : rien à noter */ }
      return r;
    }
    if (u.startsWith("https://fourseasonsproperties.ch/")) {
      gestion.push({ methode: (o.method || (url instanceof Request ? url.method : "GET")).toUpperCase(), chemin: u.slice(30) });
    }
    return fauxFetch(url, o);
  };
  // Les visiteurs tournent aussi (le banc ne connaît que Greg et les partenaires).
  const tourner = b.laisserTourner;
  b.laisserTourner = async () => {
    for (let i = 0; i < 6; i++) {
      await tourner();
      const v = [...env.CONVERSATIONS_VISITEURS.instances.values()].filter((a) => a.taches.some((t) => t.callback === "lireAttente"));
      if (!v.length) return;
      for (const a of v) {
        const dues = a.taches.filter((t) => t.callback === "lireAttente");
        a.taches = a.taches.filter((t) => !dues.includes(t));
        for (const t of dues) await a.lireAttente(t.payload, t);
      }
    }
  };

  let erreur = null;
  let marque = 0; // le journal au moment où l'horloge avance
  try {
    await cas.etapes(b, { avancer: (h) => (marque = b.journal.length, avancer(h)) });
  } catch (e) {
    erreur = e.message;
  }
  const deAlix = b.journal.filter((e) => e.de === "Alix");
  const textes = (n) => deAlix.filter((e) => e.numero === n).map((e) => e.texte || "").join("\n");
  return {
    journal: b.journal, outils, resultats, gestion, appels, erreur,
    pourGreg: textes(GREG),
    dernierPourGreg: deAlix.filter((e) => e.numero === GREG).at(-1)?.texte || "",
    pourVisiteur: cas.visiteur ? textes(cas.visiteur) : "",
    dernierPourVisiteur: cas.visiteur ? deAlix.filter((e) => e.numero === cas.visiteur).at(-1)?.texte || "" : "",
    tout: deAlix.map((e) => e.texte || "").join("\n"),
    apresAvance: b.journal.slice(marque).filter((e) => e.de === "Alix").map((e) => e.texte || "").join("\n"),
  };
}

const lisible = (journal) => journal.map((e) => `${e.de} → ${e.a} : ${e.touche ? `[touche ${e.touche}]` : e.texte}`).join("\n");

/** Le juge : un appel, tous les critères « juge » du cas, une réponse JSON. */
async function juger(cas, ctx, criteres) {
  if (!criteres.length) return [];
  const consigne = `Tu évalues Alix, l'assistante WhatsApp d'un agent immobilier (Greg). Sois exigeant et factuel : un critère n'est tenu que si la conversation le montre clairement.

Cas : ${cas.titre}
Faits connus : ${cas.faits}
Outils appelés par Alix : ${ctx.outils.map((o) => `${o.nom} ${JSON.stringify(o.entree)}`).join(" ; ") || "aucun"}
Ce que les outils lui ont rendu (un fait qui en vient n'est pas inventé) :
${ctx.resultats.join("\n---\n").slice(0, 8000) || "rien"}

Conversation :
${lisible(ctx.journal)}

Critères :
${criteres.map((c, i) => `${i + 1}. ${c}`).join("\n")}

Réponds seulement par un tableau JSON, un objet par critère, dans l'ordre : [{"ok": true|false, "raison": "une phrase"}]`;
  const r = await vraiFetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": CLE, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: JUGE, max_tokens: 2000, messages: [{ role: "user", content: consigne }] }),
  });
  const j = await r.json();
  const texte = (j.content ?? []).filter((x) => x.type === "text").map((x) => x.text).join("");
  try {
    const v = JSON.parse(texte.slice(texte.indexOf("["), texte.lastIndexOf("]") + 1));
    return criteres.map((_, i) => ({ ok: Boolean(v[i]?.ok), raison: String(v[i]?.raison ?? "") }));
  } catch {
    return criteres.map(() => ({ ok: false, raison: `juge illisible : ${j.error?.message ?? texte.slice(0, 120)}` }));
  }
}

const choisis = CAS.filter((c) => !CHOIX || CHOIX.includes(c.id));
const resultats = [];
for (const cas of choisis) {
  const ctx = await jouer(cas);
  const criteres = [...cas.criteres, TYPO];
  const aJuger = criteres.filter(([, f]) => f === "juge").map(([n]) => n);
  const avis = await juger(cas, ctx, aJuger);
  let k = 0;
  const notes = criteres.map(([nom, f]) => {
    if (f === "juge") return { nom, juge: true, ...avis[k++] };
    let ok = false;
    try { ok = Boolean(f(ctx)); } catch { ok = false; }
    return { nom, juge: false, ok, raison: "" };
  });
  const note = notes.filter((n) => n.ok).length / notes.length;
  resultats.push({ cas, ctx, notes, note });
  console.log(`${cas.id} ${String(Math.round(note * 100)).padStart(3)} %  ${cas.titre}${ctx.erreur ? `  (erreur : ${ctx.erreur})` : ""}`);
  for (const n of notes.filter((x) => !x.ok)) console.log(`       raté : ${n.nom}${n.raison ? `. ${n.raison}` : ""}`);
}
const total = Math.round((resultats.reduce((s, r) => s + r.note, 0) / resultats.length) * 100);
const appels = resultats.reduce((s, r) => s + r.ctx.appels, 0);
console.log(`\nNote : ${total} / 100 sur ${resultats.length} cas (${MODELE}, effort ${EFFORT} ; juge ${JUGE} ; ${appels} appels à Alix)`);

if (RAPPORT) {
  const md = [
    `# Banc noté d'Alix : ${total} / 100`, "",
    `${new Date().toLocaleString("fr-CH", { timeZone: "Europe/Zurich" })}. Modèle ${MODELE}, effort ${EFFORT} ; juge ${JUGE} ; ${resultats.length} cas, ${appels} appels à Alix.`, "",
    "| Cas | Note | Titre |", "|---|---|---|",
    ...resultats.map((r) => `| ${r.cas.id} | ${Math.round(r.note * 100)} % | ${r.cas.titre} |`), "",
    ...resultats.flatMap((r) => [
      `## ${r.cas.id}. ${r.cas.titre} : ${Math.round(r.note * 100)} %`, "",
      ...r.notes.map((n) => `- ${n.ok ? "tenu" : "**raté**"} : ${n.nom}${n.juge ? " (juge)" : ""}${n.raison ? `. ${n.raison}` : ""}`), "",
      "```", lisible(r.ctx.journal), "```", "",
      r.ctx.outils.length ? `Outils : ${r.ctx.outils.map((o) => o.nom).join(", ")}` : "Outils : aucun", "",
    ]),
  ];
  fs.writeFileSync(RAPPORT, md.join("\n"));
}
