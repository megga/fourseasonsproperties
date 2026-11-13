// L'effet réseau (phase 2) : quand Greg rentre un bien, Alix lui dit quels
// partenaires avaient un client pour ça.
//
// Le site signale chaque bien qui entre en ligne (sa première photo) par la
// liaison de service ALIX : POST /bien, avec la clé GESTION_ALIX_CLE. Le
// registre planifie aussitôt la recherche des correspondances (une tâche du
// SDK, qui survit à un redémarrage) : les recherches gardées des partenaires
// partent à la gestion (POST /api/gestion/vitrine/correspondances), qui dit
// lesquelles le bien sert, selon la règle « plus ou moins » ; le prix reste
// sur le serveur. Chaque partenaire concerné devient une demande pour Greg,
// comme s'il venait de demander ce bien : liste à toucher, ou sa règle.
// Un bien déjà proposé à un partenaire ce mois-ci ne lui est pas reproposé.
import { compteDe } from "../annonces.js";
import { egal } from "../demandes.js";
import { gestion } from "../gestion.js";
import { conversationDe, registreDe } from "../joindre.js";
import { parametresVitrine } from "./vitrine.js";

const texte = (t, status) => new Response(t, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

/** POST /bien, depuis le site : {reference}. */
export async function routeBien(requete, env) {
  if (requete.method !== "POST") return texte("méthode", 405);
  const cle = String(env.GESTION_ALIX_CLE || "");
  const donnee = (requete.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (cle.length < 32 || !egal(donnee, cle)) return texte("clé", 401);
  const corps = await requete.json().catch(() => null);
  const reference = String(corps?.reference ?? "").trim().slice(0, 40);
  if (!reference) return texte("référence", 400);
  // Les clients en mémoire de Greg et de Julien (rapprochement.js) : chaque numéro juge avec sa propre mémoire.
  let numeros = [];
  try {
    numeros = Object.keys(JSON.parse(env.ANNONCES_COMPTES || "{}"));
  } catch { /* pas de comptes */ }
  for (const n of numeros) await (await conversationDe(env, n)).signalerBien(n, reference).catch((e) => console.error("rapprochement", e.message));
  if (!env.PARTENAIRES) return texte(numeros.length ? "signalé" : "pas de registre", 202);
  await (await registreDe(env)).signalerBien(reference);
  return texte("signalé", 202);
}

/** Les partenaires dont une recherche gardée répond au bien : une demande chacun, chez Greg. */
export async function correspondances(registre, reference) {
  const env = registre.env;
  if (!reference) return 0;
  const actives = await registre.recherchesActives();
  if (!actives.length) return 0;
  // Les recherches, par compte de gestion (celui de Greg, en pratique un seul).
  const parCompte = new Map();
  for (const r of actives) {
    const compte = compteDe(env, r.par);
    if (!compte) continue;
    parCompte.set(compte, [...(parCompte.get(compte) || []), r]);
  }
  let n = 0;
  for (const [compte, recherches] of parCompte) {
    const v = await gestion(env, compte, "POST", "/vitrine/correspondances", {
      parmi: [reference],
      recherches: recherches.map((r) => ({ id: r.id, ...parametresVitrine(r.criteres) })),
    });
    const telephone = `+${String(v.courtier?.telephone || "").replace(/\D/g, "")}`;
    const vues = new Set();
    for (const c of v.correspondances || []) {
      const r = recherches.find((x) => x.id === c.recherche);
      const bien = v.biens?.[c.reference];
      // Un partenaire, une demande par bien, même si plusieurs de ses recherches y répondent.
      if (!r || !bien || vues.has(r.partenaire)) continue;
      vues.add(r.partenaire);
      if (await registre.dejaPropose(r.partenaire, bien.reference)) continue;
      const greg = compteDe(env, telephone) ? telephone : r.par;
      const id = await registre.creerDemande({ partenaire: r.partenaire, courtier: greg, compte, recherche: r.resume, biens: [bien], suite: { recherche: r.id, depuis: r.derniere } });
      await (await conversationDe(env, greg)).demandePartenaire(id, greg).catch((e) => console.error("réseau → Greg", e.message));
      n++;
    }
  }
  return n;
}
