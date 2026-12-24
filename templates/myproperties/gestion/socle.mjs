// Le socle MEGGA, où vit Alix depuis la bascule du 16.11.2026 : la gestion lui parle par la porte, avec la clé du
// site (SITE_CLE du client sur le socle), jamais par l'ancien Worker fourseasons-alix, qui ne reçoit plus les
// messages WhatsApp. Trois réglages, sur chaque projet Pages (le .ch, Marbella, Dubaï) :
//   SOCLE_URL        l'adresse de la porte (https://…, sans chemin)
//   SOCLE_SITE_CLE   la clé du site, la même que SITE_CLE sur le socle
//   SOCLE_CLIENT     le client sur le socle ; à défaut, alix.socle_client de client.json (site.mjs). Sans l'un ni
//                    l'autre, rien ne part, comme sans SOCLE_URL.
//
//   POST <SOCLE_URL>/site/<client>/bien      {reference}           un bien entré en ligne (rapprochement, partenaires)
//   POST <SOCLE_URL>/site/<client>/demande   {nom, email, …}       une demande d'information d'une fiche
//   POST <SOCLE_URL>/site/<client>/acces     {evenement, id, …}    un avis d'accès à Greg (gestion/personnes.mjs)
//   POST <SOCLE_URL>/site/<client>/notes     {note}                le rappel d'une note posé, changé ou retiré, ou la
//                                                                  note qui le porte jetée ou restaurée : Alix relit
//                                                                  les rappels (gestion/notes.mjs, étape 4)
//   GET  <SOCLE_URL>/site/<client>/journal   ?jours=&qui=          le journal des conversations (gestion/alix.mjs)
//   POST <SOCLE_URL>/site/<client>/conversation  {texte}        un message du panneau à Alix : {reponse, id, quand}
//                                                                  (gestion/alix.mjs, module alix-panneau)
//   GET  <SOCLE_URL>/site/<client>/conversation  ?avant=        le fil du compte, 30 par page : {messages, suite}
//                                                                  (gestion/alix.mjs) ; les deux avec le compte signé
//                                                                  dans X-Gestion-Compte (GESTION_PANNEAU_CLE)
//   POST <SOCLE_URL>/site/<client>/match     {cle, …}              un bien envoyé au client par WhatsApp : {etat, motif}
//                                                                  (gestion/envoi-match.mjs)
//   POST <SOCLE_URL>/site/<client>/dictee    {mots}                une session de dictée en direct : {jeton, adresse,
//                                                                  mots, duree} (gestion/dictee.mjs)
//   POST <SOCLE_URL>/site/<client>/dictee/propre  {texte, mots}    un texte dicté remis au propre : {texte}
//                                                                  (gestion/dictee.mjs)

import { CLIENT } from "../site.mjs";

const NOM_SUR_LE_SOCLE = /^[a-z0-9-]{1,60}$/;

/** {base, cle, client} si le socle est réglé, sinon null. `client` : CLIENT de site.mjs (les tests en donnent un autre). */
export function socle(env, client = CLIENT) {
  const base = String(env.SOCLE_URL || "").replace(/\/+$/, "");
  const cle = String(env.SOCLE_SITE_CLE || "");
  if (!/^https:\/\/[a-z0-9.-]+$/.test(base) || cle.length < 32) return null;
  const nom = NOM_SUR_LE_SOCLE.test(env.SOCLE_CLIENT || "") ? env.SOCLE_CLIENT : String(client?.alix?.socle_client || "");
  return NOM_SUR_LE_SOCLE.test(nom) ? { base, cle, client: nom } : null;
}

/** Un envoi au socle (bien, demande, acces, notes) ; rend la réponse, ou lève si le socle n'est pas réglé. */
export async function versSocle(env, route, corps) {
  const s = socle(env);
  if (!s) throw new Error("socle non réglé");
  return fetch(`${s.base}/site/${s.client}/${route}`, {
    method: "POST",
    headers: { authorization: `Bearer ${s.cle}`, "content-type": "application/json" },
    body: JSON.stringify(corps),
    redirect: "manual", // la clé ne suit jamais une redirection
  });
}
