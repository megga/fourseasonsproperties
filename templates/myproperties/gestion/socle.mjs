// Le socle MEGGA, où vit Alix depuis la bascule du 16.11.2026 : la gestion lui parle par la porte, avec la clé du
// site (SITE_CLE du client sur le socle), jamais par l'ancien Worker fourseasons-alix, qui ne reçoit plus les
// messages WhatsApp. Trois réglages, sur chaque projet Pages (le .ch, Marbella, Dubaï) :
//   SOCLE_URL        l'adresse de la porte (https://…, sans chemin)
//   SOCLE_SITE_CLE   la clé du site, la même que SITE_CLE sur le socle
//   SOCLE_CLIENT     facultatif : four-seasons-properties
//
//   POST <SOCLE_URL>/site/<client>/bien      {reference}           un bien entré en ligne (rapprochement, partenaires)
//   POST <SOCLE_URL>/site/<client>/demande   {nom, email, …}       une demande d'information d'une fiche
//   POST <SOCLE_URL>/site/<client>/acces     {evenement, id, …}    un avis d'accès à Greg (gestion/personnes.mjs)
//   POST <SOCLE_URL>/site/<client>/notes     {note}                le rappel d'une note posé, changé ou retiré, ou la
//                                                                  note qui le porte jetée ou restaurée : Alix relit
//                                                                  les rappels (gestion/notes.mjs, étape 4)
//   GET  <SOCLE_URL>/site/<client>/journal   ?jours=&qui=          le journal des conversations (gestion/alix.mjs)
//   POST <SOCLE_URL>/site/<client>/dictee    {mots}                une session de dictée en direct : {jeton, adresse,
//                                                                  mots, duree} (gestion/dictee.mjs)
//   POST <SOCLE_URL>/site/<client>/dictee/propre  {texte, mots}    un texte dicté remis au propre : {texte}
//                                                                  (gestion/dictee.mjs)

const CLIENT = "four-seasons-properties";

/** {base, cle, client} si le socle est réglé, sinon null. */
export function socle(env) {
  const base = String(env.SOCLE_URL || "").replace(/\/+$/, "");
  const cle = String(env.SOCLE_SITE_CLE || "");
  if (!/^https:\/\/[a-z0-9.-]+$/.test(base) || cle.length < 32) return null;
  return { base, cle, client: /^[a-z0-9-]{1,60}$/.test(env.SOCLE_CLIENT || "") ? env.SOCLE_CLIENT : CLIENT };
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
