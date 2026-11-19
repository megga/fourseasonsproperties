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

/** Le coffre d'un objet : `lire(env)` rend sa valeur, ou null s'il n'existe pas ; `ecrire(env, valeur)` le remplace. */
export function coffre(cleR2, sel) {
  return {
    async lire(env) {
      const secret = secretDe(env);
      const objet = await env.PHOTOS.get(cleR2);
      if (!objet) return null;
      const { iv, donnees } = JSON.parse(new TextDecoder().decode(await new Response(objet.body).arrayBuffer()));
      const clair = await crypto.subtle.decrypt({ name: "AES-GCM", iv: deb64(iv) }, await cleDe(sel, secret), deb64(donnees));
      return JSON.parse(new TextDecoder().decode(clair));
    },
    async ecrire(env, valeur) {
      const secret = secretDe(env);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const donnees = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cleDe(sel, secret), new TextEncoder().encode(JSON.stringify(valeur)));
      await env.PHOTOS.put(cleR2, new TextEncoder().encode(JSON.stringify({ v: 1, iv: b64(iv), donnees: b64(donnees) })),
        { httpMetadata: { contentType: "application/json" } });
    },
  };
}
