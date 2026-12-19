// Mots de passe et sessions de la gestion : l'empreinte PBKDF2 des mots de
// passe, la signature HMAC du cookie de session, et leurs outils. Sorti de
// serveur.mjs, qui les réexporte (les tests et le banc les prennent là).
// hmacHex, sha256Hex et requeteCanonique : le compte signé du panneau d'Alix (alix.mjs).

export const ITERATIONS = 100000; // le plafond de PBKDF2 dans un Worker

export async function empreinte(motDePasse, sel, iterations = ITERATIONS) {
  const cle = await crypto.subtle.importKey("raw", new TextEncoder().encode(motDePasse), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: sel, iterations }, cle, 256);
  return new Uint8Array(bits);
}

export async function fabriquerHash(motDePasse) {
  const sel = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2-sha256$${ITERATIONS}$${b64url(sel)}$${b64url(await empreinte(motDePasse, sel))}`;
}

export async function verifierMotDePasse(motDePasse, hash) {
  const [algo, iter, sel, attendu] = String(hash || "").split("$");
  const n = Number(iter);
  if (algo !== "pbkdf2-sha256" || !(n > 0 && n <= ITERATIONS) || !sel || !attendu) return false;
  const calcule = b64url(await empreinte(motDePasse, deb64url(sel), n));
  return egal(calcule, attendu);
}

async function cleHmac(secret) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

export async function signer(charge, secret) {
  const corps = b64url(new TextEncoder().encode(JSON.stringify(charge)));
  const sig = await crypto.subtle.sign("HMAC", await cleHmac(secret), new TextEncoder().encode(corps));
  return `${corps}.${b64url(new Uint8Array(sig))}`;
}

export async function verifierSignature(jeton, secret) {
  const [corps, sig] = String(jeton).split(".");
  if (!corps || !sig) return null;
  const attendu = await crypto.subtle.sign("HMAC", await cleHmac(secret), new TextEncoder().encode(corps));
  if (!egal(b64url(new Uint8Array(attendu)), sig)) return null;
  try {
    return JSON.parse(new TextDecoder().decode(deb64url(corps)));
  } catch {
    return null;
  }
}

/** Le HMAC-SHA256 d'un texte, en hexadécimal minuscule. */
export async function hmacHex(texte, secret) {
  const sig = await crypto.subtle.sign("HMAC", await cleHmac(secret), new TextEncoder().encode(texte));
  return hex(new Uint8Array(sig));
}

/** Les paramètres d'une adresse comme le noyau les relit pour la signature v3 du panneau (noyau/app.py,
 *  requete_canonique) : chaque nom et chaque valeur encodés par encodeURIComponent, triés par nom puis par valeur
 *  (encodés, donc en ASCII : le même ordre qu'en Python), « nom=valeur » joints par &, "" sans paramètre.
 *  `params` : URLSearchParams, objet {nom: valeur}, ou null. */
export function requeteCanonique(params) {
  if (!params) return "";
  const entrees = params instanceof URLSearchParams ? [...params] : Object.entries(params);
  return entrees
    .map(([nom, valeur]) => [encodeURIComponent(nom), encodeURIComponent(String(valeur))])
    .sort(([n1, v1], [n2, v2]) => (n1 < n2 ? -1 : n1 > n2 ? 1 : v1 < v2 ? -1 : v1 > v2 ? 1 : 0))
    .map(([nom, valeur]) => `${nom}=${valeur}`)
    .join("&");
}

/** Le SHA-256 d'un texte (en UTF-8), en hexadécimal minuscule. */
export async function sha256Hex(texte) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte))));
}

// ─── Outils ──────────────────────────────────────────────────────

const hex = (octets) => [...octets].map((o) => o.toString(16).padStart(2, "0")).join("");

export function egal(a, b) {
  a = String(a);
  b = String(b);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export const maintenant = () => Math.floor(Date.now() / 1000);

function b64url(octets) {
  let s = "";
  for (const o of octets) s += String.fromCharCode(o);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function deb64url(s) {
  const b = atob(String(s).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
