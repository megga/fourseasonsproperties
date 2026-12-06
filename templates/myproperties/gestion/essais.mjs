// Les essais de mot de passe sur la fiche d'un bien (Julien, 22.11.2026) : ceux du verrou des fiches et ceux des
// mandats hors marché. Un mot de passe de bien est court (un mot et quatre chiffres) : sans limite, un script le
// trouverait en essayant. Dix échecs en quinze minutes ferment la porte des biens pour cette adresse IP seulement ;
// deux cents, toutes adresses confondues, la ferment pour tout le monde le temps de la fenêtre.
//
// Rangés dans R2 (« acces/biens-essais.json »), que les trois sites partagent ; les adresses n'y sont que hachées.
// Sans R2 (essais locaux), rien n'est compté. Importé par _worker.js, jamais servi.

const CLE = "acces/biens-essais.json";
const PAR_ADRESSE = 10;
const POUR_TOUS = 200;
const FENETRE = 15 * 60;
const MAX_ADRESSES = 500;

const maintenant = () => Math.floor(Date.now() / 1000);
const enCours = (v) => !!v && Number.isInteger(v.debut) && Number.isInteger(v.echecs) && v.debut + FENETRE > maintenant();

async function hache(texte) {
  const octets = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("essai-bien:" + texte));
  return Array.from(new Uint8Array(octets)).slice(0, 12).map((o) => o.toString(16).padStart(2, "0")).join("");
}

/** Le compteur : { debut, echecs, adresses, etag, abime }. Un objet abîmé se lit vide (abime) et sera remplacé à la
 *  prochaine écriture ; un stockage qui ne répond pas lève. */
async function lire(env) {
  let lu = null, etag = null, abime = false;
  const objet = await env.PHOTOS.get(CLE);
  if (objet) {
    etag = objet.etag || null;
    try {
      lu = JSON.parse(new TextDecoder().decode(await new Response(objet.body).arrayBuffer()));
    } catch {
      abime = true;
    }
    if (!lu || typeof lu !== "object") {
      abime = true;
      lu = null;
    }
    if (abime) console.error("essais : compteur abîmé, remplacé au prochain échec");
  }
  const adresses = {};
  for (const [h, v] of Object.entries((lu && typeof lu.adresses === "object" && lu.adresses) || {})) {
    if (enCours(v)) adresses[h] = { debut: v.debut, echecs: v.echecs };
  }
  return { ...(enCours(lu) ? { debut: lu.debut, echecs: lu.echecs } : { debut: maintenant(), echecs: 0 }), adresses, etag, abime };
}

const adresseDe = (request) => request.headers.get("CF-Connecting-IP") || "inconnue";

/** Ce visiteur a-t-il trop essayé ? Un compteur qui ne se lit pas (stockage injoignable) ferme la porte des biens :
 *  jamais ouverte en silence, sans plafond. */
export async function tropDEssais(request, env) {
  if (!env.PHOTOS) return false;
  let essais;
  try {
    essais = await lire(env);
  } catch (e) {
    console.error("essais : compteur illisible, porte des biens fermée", e.message);
    return true;
  }
  const h = await hache(adresseDe(request));
  return essais.echecs >= POUR_TOUS || (essais.adresses[h]?.echecs || 0) >= PAR_ADRESSE;
}

/** Un mauvais mot de passe de plus, pour ce visiteur et pour tous. Une écriture conditionnelle (etag) : deux échecs au
 *  même instant ne s'effacent pas l'un l'autre ; R2 rend null quand l'objet a changé, on relit et on recommence. Un
 *  objet abîmé est remplacé (sous la condition de son etag, ou sans condition s'il n'en a pas). */
export async function noterEchec(request, env) {
  if (!env.PHOTOS) return;
  const h = await hache(adresseDe(request));
  try {
    for (let essai = 0; essai < 3; essai++) {
      const essais = await lire(env);
      const a = essais.adresses[h] || { debut: maintenant(), echecs: 0 };
      const adresses = { ...essais.adresses, [h]: { debut: a.debut, echecs: a.echecs + 1 } };
      const gardees = Object.entries(adresses).sort((x, y) => y[1].debut - x[1].debut).slice(0, MAX_ADRESSES);
      const octets = new TextEncoder().encode(JSON.stringify({ debut: essais.debut, echecs: essais.echecs + 1, adresses: Object.fromEntries(gardees) }));
      // Abîmé et sans etag : remplacé sans condition, comme avant ; sinon une écriture conditionnelle.
      const r = await env.PHOTOS.put(CLE, octets, essais.abime && !essais.etag ? {}
        : { onlyIf: essais.etag ? { etagMatches: essais.etag } : new Headers({ "If-None-Match": "*" }) });
      if (r !== null) return;
    }
    console.error("essais : échec non noté après trois essais");
  } catch (e) {
    console.error("essais", e.message);
  }
}
