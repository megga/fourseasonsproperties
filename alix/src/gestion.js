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

// Les trois sites (Julien, 13.11.2026 : Alix les gère de A à Z). Les biens de
// Marbella et de Dubaï ont leur propre site, public (SITE_MARBELLA, SITE_DUBAI :
// les adresses pages.dev en attendant les domaines) ; les autres sont sur le
// site principal (GESTION_URL), fermé par son mot de passe. Le slug d'un bien
// commence par sa commune (« marbella-villa-olie »), comme le veut la gestion.
/** « marbella », « dubai » ou « suisse » (le site principal, Chamonix compris). */
export function siteDe(slug) {
  const s = String(slug ?? "");
  return s.startsWith("marbella-") ? "marbella" : s.startsWith("dubai-") ? "dubai" : "suisse";
}

export function siteDuBien(env, slug) {
  const site = siteDe(slug);
  const propre = site === "marbella" ? env.SITE_MARBELLA : site === "dubai" ? env.SITE_DUBAI : "";
  return String(propre || env.GESTION_URL).replace(/\/$/, "");
}

/** Vrai pour un bien de Marbella ou de Dubaï : son site est public, sans mot de passe. */
export const siteOuvert = (env, slug) => siteDuBien(env, slug) !== String(env.GESTION_URL).replace(/\/$/, "");

/** Le lien de la fiche d'un bien, sur son site, dans la langue voulue. */
export const lienFiche = (env, slug, langue) => `${siteDuBien(env, slug)}${langue === "en" ? "/en" : ""}/property/${slug}`;

/** « fsp-marbella.pages.dev », « fourseasonsproperties.ch » : le site d'un bien, tel qu'il s'écrit. */
export const nomDuSite = (env, slug) => siteDuBien(env, slug).replace(/^https?:\/\//, "").replace(/^www\./, "");

export const court = (t, n = 200) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);
