// Les mots de passe du site et des biens privés, changés depuis la gestion.
//
// Demande de Julien, 12.11.2026 : Grégory change lui-même, quand il veut, le
// mot de passe d'entrée du site et celui de chaque bien privé, et peut les
// copier pour les transmettre. Ils ne vivent donc plus seulement dans les
// variables de Cloudflare (illisibles, et qu'on ne change que dans le tableau
// de bord) : ils sont rangés dans R2, sous une clé que le worker ne sert
// jamais (le « / » de « acces/… » est refusé par fichier() de _worker.js).
//
// Chiffrés (AES-GCM, clé tirée de GESTION_SECRET) : le bucket n'a pas
// d'adresse publique, mais un mot de passe ne se range pas en clair. Ils
// doivent rester lisibles par la gestion, puisqu'on les copie pour les
// transmettre : ce sont des codes d'accès à partager, pas des identifiants.
//
// Les variables de Cloudflare restent le repli : MYPROPERTIES_ACCES pour le
// site, MYPROPERTIES_OFFMARKET_<CLE> pour un bien, tant que la gestion n'en a
// pas fixé un autre.
//
// Importé par _worker.js (les portes) et par gestion/actions.mjs (les
// changements). Le worker garde ce qu'il a lu quelques secondes : un
// changement fait ailleurs s'applique partout en moins de 10 secondes, et
// tout de suite dans l'instance qui l'a fait.

const CLE_R2 = "acces/mots-de-passe.json";
const DUREE_CACHE = 10 * 1000;
let cache = { expire: 0, valeur: null };

const vide = () => ({ site: "", biens: {} });

async function cleChiffrement(secret) {
  const brut = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("acces:" + secret));
  return crypto.subtle.importKey("raw", brut, "AES-GCM", false, ["encrypt", "decrypt"]);
}

const b64 = (octets) => btoa(String.fromCharCode(...new Uint8Array(octets)));
const deb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Les mots de passe enregistrés : { site, biens: { <slug>: <mot de passe> } }. */
export async function lireAcces(env) {
  if (cache.valeur && cache.expire > Date.now()) return cache.valeur;
  let valeur = vide();
  const secret = env.GESTION_SECRET || "";
  if (env.PHOTOS && secret.length >= 32) {
    try {
      const objet = await env.PHOTOS.get(CLE_R2);
      if (objet) {
        const { iv, donnees } = JSON.parse(new TextDecoder().decode(await new Response(objet.body).arrayBuffer()));
        const clair = await crypto.subtle.decrypt({ name: "AES-GCM", iv: deb64(iv) }, await cleChiffrement(secret), deb64(donnees));
        const lu = JSON.parse(new TextDecoder().decode(clair));
        valeur = { site: String(lu.site || ""), biens: lu.biens && typeof lu.biens === "object" ? lu.biens : {} };
      }
    } catch (e) {
      // Illisible (secret changé, objet abîmé) : on retombe sur les variables.
      console.error("acces", e.message);
    }
  }
  cache = { expire: Date.now() + DUREE_CACHE, valeur };
  return valeur;
}

export async function ecrireAcces(env, valeur) {
  const secret = env.GESTION_SECRET || "";
  if (!env.PHOTOS || secret.length < 32) throw new Error("Le stockage des mots de passe n'est pas configuré.");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const donnees = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cleChiffrement(secret),
    new TextEncoder().encode(JSON.stringify(valeur)));
  await env.PHOTOS.put(CLE_R2, new TextEncoder().encode(JSON.stringify({ v: 1, iv: b64(iv), donnees: b64(donnees) })),
    { httpMetadata: { contentType: "application/json" } });
  cache = { expire: Date.now() + DUREE_CACHE, valeur };
}

/** Pour les tests : oublier ce qui a été lu. */
export function oublierAcces() {
  cache = { expire: 0, valeur: null };
}

/** Un mot de passe acceptable : 6 à 64 caractères, sans espace au bord. */
export function erreurMotDePasse(motDePasse) {
  const m = String(motDePasse ?? "");
  if (m !== m.trim()) return "Pas d'espace au début ni à la fin du mot de passe.";
  if (m.length < 6) return "Le mot de passe doit faire au moins 6 caractères.";
  if (m.length > 64) return "Le mot de passe doit faire 64 caractères au plus.";
  return null;
}

/** La clé d'un bien privé (nom de son cookie et de sa variable de repli). */
export function cleAccesDe(slug) {
  return String(slug).toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 48);
}
