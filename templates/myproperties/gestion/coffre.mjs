// Un objet JSON rangé chiffré dans R2 (AES-GCM, clé tirée de GESTION_SECRET et d'un sel propre à chaque objet) :
// les clients et les propriétaires (clients.mjs), les paramètres d'Alix (alix-reglages.mjs).
//
// Illisible (secret changé, objet abîmé), la lecture lève : on s'arrête plutôt que d'écraser.
//
// Importé par la gestion, jamais servi.

const b64 = (octets) => btoa(String.fromCharCode(...new Uint8Array(octets)));
const deb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function secretDe(env) {
  const secret = env.GESTION_SECRET || "";
  if (!env.PHOTOS || secret.length < 32) throw Object.assign(new Error("Le stockage privé (R2) n'est pas relié à la gestion."), { statut: 503 });
  return secret;
}

async function cleDe(sel, secret) {
  const brut = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sel + ":" + secret));
  return crypto.subtle.importKey("raw", brut, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** Le coffre d'un objet : `lire(env)` rend sa valeur, ou null s'il n'existe pas ; `ecrire(env, valeur)` le remplace.
 *  `lireAvecEtag` et `ecrireSi` pour une écriture conditionnelle (gestion/personnes.mjs) : `ecrireSi` rend false si
 *  l'objet a changé depuis la lecture (etag null : s'il existe déjà), sans rien écrire. */
export function coffre(cleR2, sel) {
  async function chiffrer(env, valeur) {
    const secret = secretDe(env);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const donnees = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cleDe(sel, secret), new TextEncoder().encode(JSON.stringify(valeur)));
    return new TextEncoder().encode(JSON.stringify({ v: 1, iv: b64(iv), donnees: b64(donnees) }));
  }
  async function lireAvecEtag(env) {
    const secret = secretDe(env);
    const objet = await env.PHOTOS.get(cleR2);
    if (!objet) return { valeur: null, etag: null };
    const { iv, donnees } = JSON.parse(new TextDecoder().decode(await new Response(objet.body).arrayBuffer()));
    const clair = await crypto.subtle.decrypt({ name: "AES-GCM", iv: deb64(iv) }, await cleDe(sel, secret), deb64(donnees));
    return { valeur: JSON.parse(new TextDecoder().decode(clair)), etag: objet.etag || null };
  }
  return {
    lireAvecEtag,
    async lire(env) {
      return (await lireAvecEtag(env)).valeur;
    },
    async ecrire(env, valeur) {
      await env.PHOTOS.put(cleR2, await chiffrer(env, valeur), { httpMetadata: { contentType: "application/json" } });
    },
    async ecrireSi(env, valeur, etag) {
      const r = await env.PHOTOS.put(cleR2, await chiffrer(env, valeur), {
        httpMetadata: { contentType: "application/json" },
        onlyIf: etag ? { etagMatches: etag } : new Headers({ "If-None-Match": "*" }),
      });
      return r !== null;
    },
  };
}
