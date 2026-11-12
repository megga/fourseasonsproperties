// L'API de la gestion du site (/api/gestion/…), au nom d'un compte de gestion :
// la clé partagée avec le site, et l'adresse du compte. Employé par les outils
// d'Alix (annonces.js, photos.js, transfert.js) et par les demandes
// d'information (demandes.js).

export async function gestion(env, compte, methode, chemin, corps, type) {
  const r = await fetch(`${env.GESTION_URL.replace(/\/$/, "")}/api/gestion${chemin}`, {
    method: methode,
    headers: {
      authorization: `Bearer ${env.GESTION_ALIX_CLE}`,
      "x-gestion-compte": compte,
      // Un formulaire multipart pose lui-même son type, avec sa frontière.
      ...(corps == null || corps instanceof FormData ? {} : { "content-type": type || "application/json" }),
    },
    body: corps == null ? undefined : corps instanceof FormData || type ? corps : JSON.stringify(corps),
  });
  const reponse = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(reponse.erreur || `la gestion répond ${r.status}`);
  return reponse;
}

export const court = (t, n = 200) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);
