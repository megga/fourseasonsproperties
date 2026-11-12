// Les vidéos d'une annonce, sur WhatsApp (Julien, 12.11.2026 : « si Greg
// envoie une vidéo qui pèse, qu'Alix la range, et qu'elle la transmette dans
// la meilleure qualité possible »).
//
// Ranger : la vidéo reçue passe en flux de Meta au bucket R2 du site
// (liaison FICHIERS, sous « videos/<fichier> »), sans être lue en mémoire,
// jusqu'à 100 Mo ; puis la gestion l'inscrit sur l'annonce
// (POST /api/gestion/annonces/<slug>/videos). Un lien (YouTube, Vimeo, visite
// virtuelle) s'inscrit tel quel.
//
// Transmettre : WhatsApp va chercher la vidéo lui-même, par un lien temporaire
// signé (GESTION_ALIX_CLE, deux heures, ce seul fichier) que le site accepte
// sans sa porte. Une MP4 de 16 Mo au plus part en vidéo (elle se lit dans la
// conversation) ; au-delà, ou dans un autre format, en document : le fichier
// d'origine, sans aucune compression, jusqu'à 100 Mo.
import { court, gestion } from "./gestion.js";
import { envoyerDocumentLien, envoyerTexte, envoyerVideoLien, fluxMedia } from "./meta.js";
import { sansArtefacts } from "./typographie.js";

const MAX_RANGE = 100 * 1024 * 1024; // un document WhatsApp, au plus
const MAX_VIDEO = 16 * 1024 * 1024; // une vidéo WhatsApp, au plus
const DUREE_LIEN = 3600;
const EXTENSIONS = { "video/mp4": "mp4", "video/quicktime": "mov", "video/x-m4v": "m4v", "video/webm": "webm", "video/3gpp": "mp4" };

export const CONSIGNES_VIDEOS = `

# Vidéos
- Une vidéo reçue (« [Vidéo reçue : média 4] ») pour un bien : ajouter_video, avec un titre court dans les deux langues (« Visite » / « Tour », « Vue du ciel » / « Aerial view »). Si le bien n'est pas clair, demande lequel. Un lien YouTube, Vimeo ou de visite virtuelle s'ajoute de même (lien).
- Une vidéo marquée « compressée par WhatsApp » perd en qualité : après l'avoir rangée, dis en une phrase que pour la qualité d'origine, il suffit de la renvoyer comme document (trombone, puis Document), jusqu'à 100 Mo.
- « Envoie-moi la vidéo de Cologny » : envoyer_video. Elle part dans la meilleure qualité possible, prête à transférer. Après message_client pour un bien qui a une vidéo, propose-la.
- « Enlève la vidéo » : retirer_video (voir_annonce les numérote).`;

export const OUTILS_VIDEOS = [
  {
    name: "ajouter_video",
    description: "Ajoute une vidéo à une annonce : une vidéo reçue dans la conversation (média) ou un lien https. Elle paraît sur la fiche du bien.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["slug", "titre", "titre_en"],
      properties: {
        slug: { type: "string" },
        media: { type: "integer", description: "Le numéro de la vidéo reçue." },
        lien: { type: "string", description: "Ou un lien https (YouTube, Vimeo, visite virtuelle)." },
        titre: { type: "string" },
        titre_en: { type: "string" },
      },
    },
  },
  {
    name: "envoyer_video",
    description: "Envoie à la personne la ou les vidéos d'une annonce, dans la meilleure qualité possible, prêtes à transférer.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["slug"],
      properties: { slug: { type: "string" }, numero: { type: "integer", description: "Une seule vidéo (1 = la première) ; toutes sinon." } },
    },
  },
  {
    name: "retirer_video",
    description: "Retire une vidéo d'une annonce, par son numéro (voir_annonce).",
    parameters: { type: "object", additionalProperties: false, required: ["slug", "numero"], properties: { slug: { type: "string" }, numero: { type: "integer" } } },
  },
];
export const NOMS_VIDEOS = new Set(OUTILS_VIDEOS.map((o) => o.name));

const hasard = () => [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join("");
const slugifier = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
const mo = (octets) => `${(octets / 1e6).toFixed(octets < 1e7 ? 1 : 0).replace(".", ",")} Mo`;

/** Le lien temporaire signé d'un fichier du site (« video » ou « photo »), que WhatsApp peut aller chercher. */
export async function lienSigneDe(env, genre, fichier, maintenant = Date.now()) {
  const fin = Math.floor(maintenant / 1000) + DUREE_LIEN;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.GESTION_ALIX_CLE), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${genre}:${fichier}:${fin}`)));
  const signature = [...s].map((b) => b.toString(16).padStart(2, "0")).join("");
  const dossier = genre === "photo" ? "images" : "videos";
  return `${env.GESTION_URL.replace(/\/$/, "")}/${dossier}/${encodeURIComponent(fichier)}?jeton=${fin}.${signature}`;
}

/** Le lien temporaire signé d'une vidéo du site. */
export const lienSigne = (env, fichier, maintenant = Date.now()) => lienSigneDe(env, "video", fichier, maintenant);

/** Comment envoyer une vidéo de cette taille et de ce type : « video », « document » ou « lien ». */
export function maniere(taille, type) {
  if (taille <= MAX_VIDEO && /^video\/mp4$/.test(type)) return "video";
  if (taille <= MAX_RANGE) return "document";
  return "lien";
}

// En flux de Meta à R2 : FixedLengthStream donne à R2 la longueur qu'il exige.
async function deposer(env, cle, media) {
  const { flux, taille, type } = await fluxMedia(env, media.id, MAX_RANGE);
  const corps = taille && typeof FixedLengthStream === "function" ? flux.pipeThrough(new FixedLengthStream(taille)) : flux;
  await env.FICHIERS.put(cle, corps, { httpMetadata: { contentType: type || media.type || "video/mp4" } });
  return { taille, type: type || media.type };
}

/** Un outil des vidéos, ou null si ce n'en est pas un. `etat` : celui d'annonces.js. */
export async function outilVideos(env, nom, e, etat) {
  if (!NOMS_VIDEOS.has(nom)) return null;
  const compte = etat.compte;
  const slug = encodeURIComponent(e.slug);

  if (nom === "ajouter_video") {
    const titres = { titre: court(e.titre, 120), titre_en: court(e.titre_en, 120) };
    if (e.media == null) {
      if (!e.lien) throw new Error("il faut une vidéo reçue (media) ou un lien");
      const r = await gestion(env, compte, "POST", `/annonces/${slug}/videos`, { lien: e.lien, ...titres });
      return `Lien vidéo « ${titres.titre} » ajouté (${r.videos} vidéo(s) sur l'annonce). Il sera sur la fiche dans quelques minutes.`;
    }
    const m = etat.medias.find((x) => x.n === e.media);
    if (!m || m.genre !== "video") throw new Error(`le média ${e.media} n'est pas une vidéo reçue ici`);
    if (!env.FICHIERS) throw new Error("le stockage des vidéos n'est pas relié à Alix (liaison FICHIERS)");
    const ext = EXTENSIONS[m.type] || "mp4";
    const fichier = `${e.slug}-${slugifier(titres.titre) || "video"}-${hasard()}.${ext}`;
    const cle = `videos/${fichier}`;
    const { taille } = await deposer(env, cle, m);
    try {
      const r = await gestion(env, compte, "POST", `/annonces/${slug}/videos`, { fichier, ...titres });
      m.range = e.slug;
      return [
        `Vidéo « ${titres.titre} » ajoutée à l'annonce${taille ? ` (${mo(taille)}` : " ("}${m.compressee ? ", compressée par WhatsApp" : ", qualité d'origine"}), ${r.videos} vidéo(s) en tout. Elle sera sur la fiche dans quelques minutes.`,
        m.compressee ? "Dis en une phrase que pour la qualité d'origine, il suffit de la renvoyer comme document (trombone, puis Document), jusqu'à 100 Mo." : "",
      ].filter(Boolean).join(" ");
    } catch (x) {
      await env.FICHIERS.delete(cle).catch(() => {});
      throw x;
    }
  }

  if (nom === "retirer_video") {
    const r = await gestion(env, compte, "DELETE", `/annonces/${slug}/videos`, { numero: e.numero });
    return `Vidéo ${e.numero} retirée ; il en reste ${r.videos}. La fiche sera à jour dans quelques minutes.`;
  }

  // envoyer_video
  const { annonce: a } = await gestion(env, compte, "GET", `/annonces/${slug}`);
  const toutes = (a.videos || []).map(([ref, titre], i) => ({ n: i + 1, ref, titre }));
  const choisies = e.numero ? toutes.filter((v) => v.n === e.numero) : toutes.slice(0, 3);
  if (!choisies.length) return toutes.length ? `Pas de vidéo ${e.numero} : l'annonce en a ${toutes.length}.` : `« ${a.titre} » n'a pas de vidéo.`;
  const fiche = `${env.GESTION_URL.replace(/\/$/, "")}/property/${a.slug}`;
  const faits = [];
  for (const v of choisies) {
    const legende = sansArtefacts(`${a.titre}, ${a.localite} : ${v.titre}`);
    if (/^https:\/\//.test(v.ref)) {
      await envoyerTexte(env, etat.numero, `${legende}\n${v.ref}`, true);
      faits.push(`${v.n} (lien)`);
      continue;
    }
    const tete = env.FICHIERS ? await env.FICHIERS.head(`videos/${v.ref}`) : null;
    const taille = tete?.size ?? Infinity;
    const type = tete?.httpMetadata?.contentType || "video/mp4";
    const comment = maniere(taille, type);
    if (comment === "lien") {
      await envoyerTexte(env, etat.numero, `${legende}\nTrop lourde pour WhatsApp : elle se regarde sur la fiche.\n${fiche}`, true);
      faits.push(`${v.n} (trop lourde, lien de la fiche)`);
      continue;
    }
    const lien = await lienSigne(env, v.ref);
    if (comment === "video") await envoyerVideoLien(env, etat.numero, lien, legende);
    else await envoyerDocumentLien(env, etat.numero, lien, `${slugifier(`${a.titre} ${v.titre}`) || "video"}.${v.ref.split(".").pop()}`, legende);
    faits.push(`${v.n} (${comment === "video" ? "en vidéo" : "en document, qualité d'origine"}, ${mo(taille)})`);
  }
  return `Vidéo(s) envoyée(s) dans la conversation : ${faits.join(", ")}. Dis-le en une phrase : elles sont prêtes à transférer.`;
}
