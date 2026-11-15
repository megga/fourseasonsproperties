// Le profil professionnel WhatsApp d'Alix (numéro +1 650 710 7070) : sous son
// nom, « Megga » devient « Four Seasons Properties » (Greg, 15.11.2026), le
// reste du profil ne bouge pas. Le changement se fait chez Meta, par l'API
// Cloud (whatsapp_business_profile) ; rien dans le Worker.
//
//   META_TOKEN=… node scripts/alix-profil-whatsapp.mjs
//       lit le profil actuel et montre ce qui changerait, sans rien envoyer
//   META_TOKEN=… node scripts/alix-profil-whatsapp.mjs --appliquer
//       envoie seulement les champs qui changent (about, description)
//
// META_NUMERO_ID : l'identifiant du numéro (celui d'alix/wrangler.jsonc par défaut).
// Le nom affiché (« Alix ») et la catégorie ne se changent pas ici : le nom passe
// par une revue de Meta (WhatsApp Manager › Numéros › Profil).
//
// Seul le mot Megga (ou MEGGA) isolé est remplacé, jamais dans un domaine ni
// une adresse : « megga.ch », « www.megga.ai », « hello@megga.ch » restent tels
// quels. Vérification : node tests/alix-profil-whatsapp.test.mjs
import { pathToFileURL } from "node:url";

const NUMERO = process.env.META_NUMERO_ID || "1391058037432148";
const GRAPH = process.env.GRAPH || "v26.0";
const CHAMPS = ["about", "description", "address", "email", "websites", "vertical"];
const TEXTES = ["about", "description"]; // les seuls où « Megga » est remplacé
// Ni précédé d'une lettre, d'un chiffre, d'un point, d'un @, d'une barre ou d'un trait d'union ;
// ni suivi d'une lettre, d'un chiffre, d'un @, d'un trait d'union ou d'un point qui ouvre un domaine.
const ANCIEN = /(?<![\p{L}\p{N}_.@\/-])megga(?![\p{L}\p{N}_@-]|\.[\p{L}\p{N}])/giu;
const NOUVEAU = "Four Seasons Properties";

/** Le texte, avec le seul mot Megga isolé remplacé. */
export const remplace = (texte) => String(texte ?? "").replace(ANCIEN, NOUVEAU);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await principal();

async function principal() {
  const jeton = process.env.META_TOKEN;
  if (!jeton) {
    console.error("Il faut META_TOKEN (le jeton de l'utilisateur système du numéro), dans l'environnement.");
    process.exit(1);
  }
  const adresse = `https://graph.facebook.com/${GRAPH}/${NUMERO}/whatsapp_business_profile`;
  const auth = { authorization: `Bearer ${jeton}` };

  const r = await fetch(`${adresse}?fields=${CHAMPS.join(",")}`, { headers: auth });
  const lu = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error(`Meta refuse la lecture (${r.status}) : ${JSON.stringify(lu.error ?? lu).slice(0, 600)}`);
    process.exit(1);
  }
  const profil = lu.data?.[0] ?? {};
  console.log("Profil actuel :");
  for (const c of CHAMPS) console.log(`  ${c} : ${JSON.stringify(profil[c] ?? "")}`);

  const changements = {};
  for (const c of TEXTES) {
    const avant = String(profil[c] ?? "");
    const apres = remplace(avant);
    if (apres !== avant) changements[c] = apres;
  }
  if (changements.about && changements.about.length > 139) {
    console.error(`Le nouvel « about » dépasse les 139 caractères de WhatsApp (${changements.about.length}) : à raccourcir à la main.`);
    process.exit(1);
  }
  if (!Object.keys(changements).length) {
    console.log("\n« Megga » n'est ni dans about ni dans description : la mention vient d'ailleurs (le nom affiché ou le portefeuille Meta), rien à envoyer ici.");
    process.exit(0);
  }
  console.log("\nCe qui changerait :");
  for (const [c, v] of Object.entries(changements)) console.log(`  ${c} : ${JSON.stringify(profil[c])} devient ${JSON.stringify(v)}`);

  if (!process.argv.includes("--appliquer")) {
    console.log("\nRien n'est envoyé. Relancer avec --appliquer pour l'enregistrer chez Meta.");
    process.exit(0);
  }
  const e = await fetch(adresse, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", ...changements }),
  });
  const reponse = await e.json().catch(() => ({}));
  if (!e.ok || reponse.success !== true) {
    console.error(`Meta refuse (${e.status}) : ${JSON.stringify(reponse.error ?? reponse).slice(0, 600)}`);
    process.exit(1);
  }
  console.log("\nEnregistré chez Meta. WhatsApp montre le nouveau profil dans les minutes qui suivent.");
}
