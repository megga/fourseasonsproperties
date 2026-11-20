// La page « Alix » de la gestion (Greg, 16.11.2026) : qui a écrit à Alix, son nom WhatsApp, son numéro, ce qu'il a
// écrit, pour pouvoir le recontacter. Et les appels (V2.3.0) : qui a appelé, quand, combien de temps, le résumé envoyé. Alix vit sur le socle MEGGA : la gestion lit son journal par la porte,
//   GET <SOCLE_URL>/site/<SOCLE_CLIENT>/journal?jours=&qui=     (clé du site, SOCLE_SITE_CLE)
// et ne garde rien (ni R2, ni cache). Réservée à un admin connecté à la gestion : jamais à Alix elle-même, jamais
// à un courtier (ce sont les contacts de toute l'agence).
//
//   GET /api/gestion/alix/journal[?jours=1|7|30&qui=…]

import { json } from "./serveur.mjs";
import { socle } from "./socle.mjs";

export const relevantDAlix = (route) => route === "/alix/journal";

export async function alixRoute(request, env, route, session, appeler = fetch) {
  if (request.method !== "GET") return json({ erreur: "Introuvable." }, 404);
  if (session.via === "alix" || session.role !== "admin") return json({ erreur: "Réservé à l'administrateur de l'agence." }, 403);
  const s = socle(env);
  if (!s) return json({ erreur: "Le journal d'Alix n'est pas encore relié à la gestion (réglage de MEGGA)." }, 503);
  const { base, cle, client } = s;
  const url = new URL(request.url);
  const jours = ["1", "7", "30"].includes(url.searchParams.get("jours")) ? url.searchParams.get("jours") : "1";
  const qui = String(url.searchParams.get("qui") || "").slice(0, 80);
  let r;
  try {
    r = await appeler(`${base}/site/${client}/journal?${new URLSearchParams({ jours, qui })}`, {
      headers: { authorization: `Bearer ${cle}` },
      redirect: "manual", // la clé ne suit jamais une redirection
    });
  } catch {
    return json({ erreur: "Alix ne répond pas. Réessayez dans un instant." }, 502);
  }
  if (!r.ok) return json({ erreur: r.status === 401 ? "La clé du journal d'Alix est refusée (réglage de MEGGA)." : "Alix ne répond pas. Réessayez dans un instant." }, 502);
  const j = await r.json().catch(() => null);
  if (!j || !Array.isArray(j.personnes)) return json({ erreur: "Le journal d'Alix est illisible." }, 502);
  const texte = (v, n) => String(v ?? "").slice(0, n);
  return new Response(JSON.stringify({
    periode: texte(j.periode, 40), total: Number(j.total) || 0,
    personnes: j.personnes.slice(0, 200).map((p) => ({
      personne: texte(p.personne, 24), nom: texte(p.nom, 80), role: texte(p.role, 20), dernier: Number(p.dernier) || 0,
      messages: Number(p.messages) || 0,
      extraits: (Array.isArray(p.extraits) ? p.extraits : []).slice(0, 16).map((m) => ({ quand: Number(m.quand) || 0, sens: m.sens === "envoye" ? "envoye" : "recu", texte: texte(m.texte, 300) })),
    })),
    appels: (Array.isArray(j.appels) ? j.appels : []).slice(0, 100).map((a) => ({
      personne: texte(a.personne, 24), nom: texte(a.nom, 80), role: texte(a.role, 20), quand: Number(a.quand) || 0,
      duree: Math.max(0, Math.round(Number(a.duree) || 0)), resume: texte(a.resume, 1500), statut: texte(a.statut, 20),
    })),
  }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
