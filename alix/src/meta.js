// WhatsApp par l'API Cloud de Meta : la signature des webhooks, la lecture
// des messages reçus, l'envoi d'un texte ou d'un document, les médias.
// Repris d'Alix (megga-erp, cloudflare/whatsapp/src/meta.js), réduit à ce
// dont Alix Four Seasons a besoin.

import { sansNomDeFamilleProfond } from "./typographie.js";

const IGNORES = new Set(["system", "request_welcome", "reaction"]);
const GENRES = { video: "une vidéo", sticker: "un autocollant", location: "une position", contacts: "une fiche contact" };

// Après un blocage levé, Meta remet d'un coup les messages reçus entre-temps :
// un message plus vieux que ce délai n'appelle pas de réponse automatique.
export const FRAICHEUR = 15 * 60_000;
export const frais = (m, maintenant = Date.now()) => !m.envoye || maintenant - m.envoye <= FRAICHEUR;

export const chiffres = (n) => String(n ?? "").replace(/\D/g, "");
const encoder = (t) => new TextEncoder().encode(t);

// Meta signe le corps brut en HMAC-SHA256 avec la clé secrète de l'application :
// « X-Hub-Signature-256: sha256=<hex> ».
export async function signatureValide(corps, entete, secret) {
  const [algo, h] = String(entete ?? "").split("=");
  if (algo !== "sha256" || !/^[0-9a-f]{64}$/i.test(h ?? "") || !secret) return false;
  const k = await crypto.subtle.importKey("raw", encoder(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", k, Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16)), encoder(corps));
}

/** Les messages reçus au numéro d'Alix. */
export function lireEntrants(evenement, numeroId) {
  const messages = [];
  if (evenement?.object !== "whatsapp_business_account") return messages;
  for (const e of evenement.entry ?? []) {
    for (const c of e.changes ?? []) {
      const v = c.value ?? {};
      if (c.field !== "messages" || v.metadata?.phone_number_id !== numeroId) continue;
      // Le nom du profil WhatsApp de l'expéditeur (contacts[].profile.name), tel qu'il l'a choisi.
      const profils = new Map((v.contacts ?? []).map((x) => [chiffres(x?.wa_id), String(x?.profile?.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80)]));
      for (const m of v.messages ?? []) {
        const lu = lire(m);
        const profil = profils.get(chiffres(m?.from));
        if (lu && profil) lu.profil = profil;
        if (lu) messages.push(lu);
      }
    }
  }
  return messages;
}

function lire(m) {
  if (!m?.from || IGNORES.has(m.type)) return null;
  const texte = [m.text?.body, m.button?.text, m.interactive?.button_reply?.title, m.interactive?.list_reply?.title, m.image?.caption, m.video?.caption, m.document?.caption]
    .find((v) => typeof v === "string" && v.trim());
  const x = m.type === "image" ? m.image : m.type === "document" ? m.document : m.type === "video" ? m.video : null;
  // Une vidéo envoyée comme vidéo est compressée par WhatsApp ; envoyée comme
  // document, elle garde sa qualité d'origine (jusqu'à 100 Mo).
  const video = m.type === "video" || (m.type === "document" && /^video\//.test(String(x?.mime_type ?? "")));
  return {
    id: String(m.id ?? ""),
    de: `+${chiffres(m.from)}`,
    texte: (texte ?? "").trim().slice(0, 4000),
    joint: GENRES[m.type] ?? "",
    envoye: Number(m.timestamp ?? 0) * 1000,
    // Le bouton d'un modèle (« Voir la réponse » d'une demande d'information) : sa charge.
    ...(m.type === "button" && m.button?.payload ? { bouton: String(m.button.payload).slice(0, 200) } : {}),
    // Une ligne choisie dans une liste, ou un bouton d'un message interactif : son identifiant.
    ...(m.type === "interactive" && (m.interactive?.list_reply?.id || m.interactive?.button_reply?.id)
      ? { choix: String(m.interactive.list_reply?.id || m.interactive.button_reply.id).slice(0, 200) } : {}),
    ...(m.type === "audio" && m.audio?.id ? { vocal: String(m.audio.id) } : {}),
    // Un formulaire rempli (WhatsApp Flow) : ses champs, en texte JSON.
    ...(m.type === "interactive" && m.interactive?.type === "nfm_reply" && m.interactive.nfm_reply?.response_json
      ? { formulaire: String(m.interactive.nfm_reply.response_json).slice(0, 8000) } : {}),
    // Une photo ou un document : son identifiant chez Meta, pour le télécharger plus tard.
    ...(x?.id ? { media: { id: String(x.id), genre: video ? "video" : m.type, type: String(x.mime_type ?? "").slice(0, 80), ...(x.filename ? { nom: String(x.filename).slice(0, 120) } : {}), ...(m.type === "video" ? { compressee: true } : {}) } } : {}),
  };
}

// Tout ce qu'Alix envoie passe ici : jamais le nom de famille de Greg, ni dans un texte, ni dans une
// variable de modèle, une légende ou une liste (Julien, 14.11.2026, après deux fois « Lyonnet »).
async function envoyer(env, message) {
  const r = await fetch(`https://graph.facebook.com/${env.GRAPH}/${env.META_NUMERO_ID}/messages`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.META_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify(sansNomDeFamilleProfond({ messaging_product: "whatsapp", ...message })),
  });
  if (!r.ok) throw new Error(`Meta ${r.status} ${(await r.text()).slice(0, 300)}`);
  return r.json().catch(() => ({}));
}

// Bloquer un numéro chez Meta (Julien, 14.11.2026) : plus aucun message de lui
// n'arrive, et lui ne peut plus écrire. Meta ne le permet que pour un numéro qui a écrit
// dans les dernières 24 heures ; sinon la liste d'Alix (bloques) suffit. Rend {ok, raison}.
export async function bloquerChezMeta(env, numero, bloquer = true) {
  try {
    const r = await fetch(`https://graph.facebook.com/${env.GRAPH}/${env.META_NUMERO_ID}/block_users`, {
      method: bloquer ? "POST" : "DELETE",
      headers: { authorization: `Bearer ${env.META_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", block_users: [{ user: chiffres(numero) }] }),
    });
    if (r.ok) return { ok: true };
    return { ok: false, raison: `Meta ${r.status} ${(await r.text()).slice(0, 160)}` };
  } catch (e) {
    return { ok: false, raison: String(e?.message || e).slice(0, 160) };
  }
}

// WhatsApp limite un texte à 4096 caractères.
// `apercu` : WhatsApp montre l'aperçu (photo, titre) du premier lien du texte.
export const envoyerTexte = (env, vers, texte, apercu = false) =>
  envoyer(env, { recipient_type: "individual", to: chiffres(vers), type: "text", text: { preview_url: apercu, body: String(texte).slice(0, 4096) } });

// Un modèle approuvé par Meta, seul permis hors des 24 heures qui suivent le
// dernier message de la personne. Variables du corps dans l'ordre ; la charge
// revient avec le bouton de réponse rapide quand la personne le touche.
export const envoyerModele = (env, vers, nom, langue, variables, charge) =>
  envoyer(env, {
    recipient_type: "individual",
    to: chiffres(vers),
    type: "template",
    template: {
      name: nom,
      language: { code: langue },
      components: [
        { type: "body", parameters: variables.map((text) => ({ type: "text", text })) },
        ...(charge ? [{ type: "button", sub_type: "quick_reply", index: "0", parameters: [{ type: "payload", payload: charge }] }] : []),
      ],
    },
  });

// Une liste à choix (« Choisir » ouvre ses lignes) : un message interactif
// libre n'a que trois boutons, une liste jusqu'à dix lignes. Limites de Meta :
// corps 1024 caractères, bouton 20, titre de ligne 24, description 72.
export const envoyerListe = (env, vers, { corps, bouton, section, lignes }) =>
  envoyer(env, {
    recipient_type: "individual",
    to: chiffres(vers),
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: String(corps).slice(0, 1024) },
      action: {
        button: String(bouton).slice(0, 20),
        sections: [{ title: String(section).slice(0, 24), rows: lignes.slice(0, 10).map((l) => ({ id: l.id, title: l.titre.slice(0, 24), ...(l.description ? { description: l.description.slice(0, 72) } : {}) })) }],
      },
    },
  });

// Un document déposé chez Meta (un PDF), avec son nom de fichier et une légende.
export const envoyerDocument = (env, vers, id, nom, legende) =>
  envoyer(env, { recipient_type: "individual", to: chiffres(vers), type: "document", document: { id, filename: nom, ...(legende ? { caption: legende.slice(0, 1024) } : {}) } });

// « voice » affiche un message vocal (Ogg/Opus seulement) plutôt qu'un fichier audio.
export const envoyerAudio = (env, vers, id, vocal) =>
  envoyer(env, { recipient_type: "individual", to: chiffres(vers), type: "audio", audio: vocal ? { id, voice: true } : { id } });

// Une réaction sur un message reçu ; un émoji vide la retire, une nouvelle la remplace.
export const envoyerReaction = (env, vers, messageId, emoji) =>
  envoyer(env, { recipient_type: "individual", to: chiffres(vers), type: "reaction", reaction: { message_id: messageId, emoji } });

// Un carrousel (2 à 10 cartes), libre dans les 24 heures : chaque carte a sa
// photo (par lien), un texte de 160 caractères au plus et un bouton vers une adresse.
export const envoyerCarrousel = (env, vers, corps, cartes) =>
  envoyer(env, {
    recipient_type: "individual",
    to: chiffres(vers),
    type: "interactive",
    interactive: {
      type: "carousel",
      body: { text: String(corps).slice(0, 1024) },
      action: {
        cards: cartes.slice(0, 10).map((c, i) => ({
          card_index: i,
          type: "cta_url",
          header: { type: "image", image: { link: c.image } },
          body: { text: String(c.texte).slice(0, 160) },
          action: { name: "cta_url", parameters: { display_text: String(c.bouton).slice(0, 20), url: c.url } },
        })),
      },
    },
  });

// Un formulaire (WhatsApp Flow publié), libre dans les 24 heures : un bouton l'ouvre.
export const envoyerFlow = (env, vers, { flowId, corps, bouton, jeton, ecran }) =>
  envoyer(env, {
    recipient_type: "individual",
    to: chiffres(vers),
    type: "interactive",
    interactive: {
      type: "flow",
      body: { text: String(corps).slice(0, 1024) },
      action: {
        name: "flow",
        parameters: { flow_message_version: "3", flow_id: String(flowId), flow_cta: String(bouton).slice(0, 30), flow_token: jeton, flow_action: "navigate", flow_action_payload: { screen: ecran } },
      },
    },
  });

// Les coches bleues, avec « en train d'écrire » jusqu'à la réponse (25 s au plus).
export const marquerLu = (env, id) => envoyer(env, { status: "read", message_id: id, typing_indicator: { type: "text" } });

// Un média reçu : Meta donne d'abord une adresse temporaire, qui demande elle aussi le jeton.
export async function telechargerMedia(env, id, max = 16_000_000) {
  const auth = { authorization: `Bearer ${env.META_TOKEN}` };
  const r = await fetch(`https://graph.facebook.com/${env.GRAPH}/${id}`, { headers: auth });
  if (!r.ok) throw new Error(`Meta média ${r.status} ${(await r.text()).slice(0, 200)}`);
  const { url, file_size } = await r.json();
  if (!url || file_size > max) throw new Error(`média absent ou trop lourd (${file_size})`);
  const f = await fetch(url, { headers: auth });
  if (!f.ok) throw new Error(`Meta fichier ${f.status}`);
  return new Uint8Array(await f.arrayBuffer());
}

/** Un média reçu, en flux, sans le lire en mémoire : { flux, taille, type }. */
export async function fluxMedia(env, id, max) {
  const auth = { authorization: `Bearer ${env.META_TOKEN}` };
  const r = await fetch(`https://graph.facebook.com/${env.GRAPH}/${id}`, { headers: auth });
  if (!r.ok) throw new Error(`Meta média ${r.status} ${(await r.text()).slice(0, 200)}`);
  const { url, file_size, mime_type } = await r.json();
  if (!url) throw new Error("média absent");
  if (file_size > max) throw new Error(`média trop lourd (${Math.round(file_size / 1e6)} Mo)`);
  const f = await fetch(url, { headers: auth });
  if (!f.ok || !f.body) throw new Error(`Meta fichier ${f.status}`);
  return { flux: f.body, taille: Number(file_size) || Number(f.headers.get("content-length")) || null, type: String(mime_type || f.headers.get("content-type") || "") };
}

// Une vidéo ou un document par lien : Meta va le chercher lui-même (ici, le
// lien temporaire signé du site), sans passer par la mémoire du Worker.
export const envoyerVideoLien = (env, vers, link, legende) =>
  envoyer(env, { recipient_type: "individual", to: chiffres(vers), type: "video", video: { link, ...(legende ? { caption: legende.slice(0, 1024) } : {}) } });
export const envoyerDocumentLien = (env, vers, link, nom, legende) =>
  envoyer(env, { recipient_type: "individual", to: chiffres(vers), type: "document", document: { link, filename: nom, ...(legende ? { caption: legende.slice(0, 1024) } : {}) } });

// Un fichier déposé chez Meta, à envoyer ensuite par son identifiant.
export async function televerserMedia(env, octets, type, nom) {
  const f = new FormData();
  f.append("messaging_product", "whatsapp");
  f.append("type", type);
  f.append("file", new Blob([octets], { type }), nom);
  const r = await fetch(`https://graph.facebook.com/${env.GRAPH}/${env.META_NUMERO_ID}/media`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.META_TOKEN}` },
    body: f,
  });
  if (!r.ok) throw new Error(`Meta dépôt ${r.status} ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).id;
}
