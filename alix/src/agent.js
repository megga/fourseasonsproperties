// Un tour de conversation : appels successifs tant que le modèle demande un
// outil. L'historique est seulement allongé, jamais réécrit. Repris de la
// boucle d'Alix (megga-erp, cloudflare/whatsapp/src/agent.js).
//
// Deux modèles, dans cet ordre (Julien, 12.11.2026 : « Sonnet 5.5, mais ne
// supprime pas DeepSeek derrière, en cas où ») :
//   Claude    MODELE_CONVERSATION (claude-sonnet-5-5) et le secret
//             ANTHROPIC_API_KEY ; sans l'un ou l'autre, DeepSeek seul.
//   DeepSeek  MODELE (deepseek-v4-pro), le secours : si Claude échoue
//             (panne, délai, refus), DeepSeek reprend la boucle là où elle
//             en est, avec le même historique.
// Retour à DeepSeek seul : MODELE_CONVERSATION vide.
//
// L'historique garde la forme de DeepSeek (API compatible OpenAI) ; il est
// traduit pour Claude à chaque appel (versClaude). Ce que Claude rend
// (réflexion comprise) est gardé tel quel dans le champ `claude` du message,
// et lui est renvoyé sans retouche, comme il l'exige ; DeepSeek ne le voit pas.
//
// Consignes et outils sont toujours donnés par l'appelant, sans valeur par
// défaut : la conversation d'un partenaire de Greg (partenaires/) n'a que
// les siens, et ce fichier n'en connaît aucun.
import Anthropic from "@anthropic-ai/sdk";

const ADRESSE = "https://api.deepseek.com/chat/completions";
const DELAI = 90_000; // par appel au modèle, en millisecondes
// Si l'historique a changé derrière un bloc de réflexion (souvenirs, consignes
// ou outils modifiés), Claude laisse tomber le bloc au lieu de refuser la requête.
const LIAISON = "thinking-binding-controls-2026-08-01";

/** Claude pour la conversation, si la variable et le secret sont là ; sinon null. */
export const claudeDe = (env) =>
  env?.ANTHROPIC_API_KEY && env?.MODELE_CONVERSATION
    ? { cle: env.ANTHROPIC_API_KEY, modele: env.MODELE_CONVERSATION, effort: env.CLAUDE_EFFORT || "medium" }
    : null;

// Les arguments arrivent en texte JSON ; un texte illisible devient une erreur rendue au modèle.
function lireArguments(texte) {
  const v = JSON.parse(texte || "{}");
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("arguments invalides");
  return v;
}

function argumentsOuVide(texte) {
  try {
    return lireArguments(texte);
  } catch {
    return {};
  }
}

/**
 * L'historique (forme de DeepSeek) dans la forme de Claude : les messages
 * « Contexte » restent des messages système, les résultats d'outils se
 * regroupent dans un message de la personne, et une réponse de Claude
 * reprend ses blocs d'origine.
 */
export function versClaude(historique) {
  const messages = [];
  for (const m of historique) {
    if (m.role === "user") messages.push({ role: "user", content: String(m.content ?? "") });
    else if (m.role === "system") messages.push({ role: "system", content: String(m.content ?? "") });
    else if (m.role === "assistant") {
      if (Array.isArray(m.claude) && m.claude.length) {
        messages.push({ role: "assistant", content: m.claude });
        continue;
      }
      const blocs = [];
      if (String(m.content ?? "").trim()) blocs.push({ type: "text", text: m.content });
      for (const a of m.tool_calls ?? []) blocs.push({ type: "tool_use", id: a.id, name: a.function?.name, input: argumentsOuVide(a.function?.arguments) });
      messages.push({ role: "assistant", content: blocs.length ? blocs : [{ type: "text", text: "…" }] });
    } else if (m.role === "tool") {
      const contenu = String(m.content ?? "");
      const bloc = { type: "tool_result", tool_use_id: m.tool_call_id, content: contenu, ...(contenu.startsWith("Échec") ? { is_error: true } : {}) };
      const prec = messages.at(-1);
      if (prec?.role === "user" && Array.isArray(prec.content) && prec.content.every((b) => b.type === "tool_result")) prec.content.push(bloc);
      else messages.push({ role: "user", content: [bloc] });
    }
  }
  return messages;
}

/** Un appel à Claude ; rend le message à ajouter à l'historique et la raison de l'arrêt. */
async function appelClaude(client, conf, { historique, consignes, rappel, outils }) {
  const r = await client.beta.messages.create({
    model: conf.modele,
    max_tokens: 16000,
    betas: [LIAISON],
    system: [{ type: "text", text: consignes, cache_control: { type: "ephemeral" } }, ...(rappel ? [{ type: "text", text: rappel }] : [])],
    messages: versClaude(historique),
    ...(outils.length ? { tools: outils.map((f) => ({ name: f.name, description: f.description, input_schema: f.parameters })) } : {}),
    thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } },
    output_config: { effort: conf.effort },
    cache_control: { type: "ephemeral" },
  });
  if (r.stop_reason === "refusal") throw new Error(`Claude refuse (${r.stop_details?.category ?? "sans catégorie"})`);
  const texte = r.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
  const appels = r.content.filter((b) => b.type === "tool_use");
  return {
    message: {
      role: "assistant",
      content: texte,
      ...(appels.length ? { tool_calls: appels.map((a) => ({ id: a.id, type: "function", function: { name: a.name, arguments: JSON.stringify(a.input ?? {}) } })) } : {}),
      claude: r.content,
    },
    arret: r.stop_reason,
  };
}

/** Un appel à DeepSeek, sans réflexion (avec des outils, elle exigerait qu'on lui renvoie son raisonnement). */
async function appelDeepSeek(envoi, { cle, modele, historique, consignes, rappel, outils }) {
  const r = await envoi(ADRESSE, {
    method: "POST",
    headers: { authorization: `Bearer ${cle}`, "content-type": "application/json" },
    signal: AbortSignal.timeout(DELAI),
    body: JSON.stringify({
      model: modele,
      max_tokens: 4000,
      thinking: { type: "disabled" },
      messages: [{ role: "system", content: [consignes, rappel].filter(Boolean).join("\n\n") }, ...historique.map(({ claude, ...m }) => m)],
      ...(outils.length ? { tools: outils.map((f) => ({ type: "function", function: f })) } : {}),
    }),
  });
  if (!r.ok) throw new Error(`DeepSeek ${r.status} ${(await r.text()).slice(0, 300)}`);
  const choix = (await r.json()).choices?.[0] ?? {};
  const m = choix.message ?? {};
  const appels = m.tool_calls ?? [];
  return { message: { role: "assistant", content: m.content ?? "", ...(appels.length ? { tool_calls: appels } : {}) }, arret: choix.finish_reason };
}

// Une réponse doit finir ses phrases (Julien, 14.11.2026 : « Oui je transmets votre », puis
// plus rien). Deux causes : le texte qui accompagne un appel d'outil n'est qu'une amorce,
// souvent coupée, et le modèle peut ne rien ajouter après l'outil ; ou il s'arrête net.
const MOTS_DE_LIAISON = /\b(le|la|les|l'|un|une|des|du|de|d'|votre|vos|ton|ta|tes|son|sa|ses|mon|ma|mes|notre|nos|leur|et|ou|mais|pour|par|avec|dans|sur|à|au|aux|en|que|qui|je|tu|il|elle|nous|vous|the|a|an|your|our|and|or|to|of|for|with|el|la|los|las|su|sus|y|o|para|con|de)$/i;
/** Vrai si un texte s'arrête au milieu d'une phrase. */
export function inacheve(texte) {
  const t = String(texte ?? "").trim();
  if (!t) return true;
  if (/https?:\/\/\S+$|www\.\S+$/.test(t)) return false;
  if (/[.!?…»")\]*_~]$|\p{Extended_Pictographic}️?$/u.test(t)) return false;
  return MOTS_DE_LIAISON.test(t) || /[,;:\-]$/.test(t) || /\p{L}$/u.test(t);
}
export const FINIR = "Consigne : réponds maintenant à la personne, en un message complet, sans outil. Chaque phrase va jusqu'au bout et se termine par un point, un point d'interrogation ou d'exclamation.";
export const REPRENDRE = "Consigne : ta dernière réponse s'arrête au milieu d'une phrase. Réécris-la en entier, dans la même langue, avec les mêmes faits, en phrases complètes et bien construites, sans outil.";

/**
 * Un tour : rend {texte, arret, modele}. `claude` : claudeDe(env), ou null
 * pour DeepSeek seul ; `rappel` : ce qui s'ajoute aux consignes pour ce tour
 * (les souvenirs), et peut changer d'un tour à l'autre.
 */
export async function repondre({ cle, modele, historique, executer, envoi = fetch, consignes, rappel = "", outils, tours = 10, claude = null, essais = 2 }) {
  if (!consignes || !Array.isArray(outils)) throw new Error("consignes et outils manquants");
  let client = claude ? new Anthropic({ apiKey: claude.cle, fetch: (u, o) => envoi(u, o), maxRetries: essais, timeout: DELAI }) : null;
  const demande = { historique, consignes, rappel, outils };
  let texte = "";
  let qui = client ? claude.modele : modele;
  // Un dernier appel, sans outil, quand il manque une réponse ou qu'elle est coupée.
  const conclure = async (consigne) => {
    // Un message « user » : Claude refuse un message système juste après une réponse (400,
    // « role 'system' must follow a 'user' message ») et passait alors la main à DeepSeek.
    historique.push({ role: "user", content: `[${consigne}]` });
    let r = null;
    if (client) r = await appelClaude(client, claude, { ...demande, outils: [] }).catch((e) => (console.error("Claude", String(e.message).slice(0, 200)), null));
    if (!r) r = await appelDeepSeek(envoi, { cle, modele, ...demande, outils: [] }).catch((e) => (console.error("DeepSeek", String(e.message).slice(0, 200)), null));
    historique.pop();
    const dit = r?.message?.content?.trim() || "";
    if (dit) historique.push({ role: "assistant", content: dit });
    return dit;
  };
  const finir = async (arret) => {
    if (!texte) texte = await conclure(FINIR);
    if (inacheve(texte)) {
      const repris = await conclure(REPRENDRE);
      if (repris && !inacheve(repris)) texte = repris;
    }
    return { texte, arret, modele: qui };
  };
  for (let i = 0; i < tours; i++) {
    let reponse = null;
    if (client) {
      try {
        reponse = await appelClaude(client, claude, demande);
      } catch (e) {
        console.error("Claude en échec, DeepSeek prend le relais :", String(e.message).slice(0, 300));
        client = null;
        qui = modele;
      }
    }
    if (!reponse) reponse = await appelDeepSeek(envoi, { cle, modele, ...demande });
    const m = reponse.message;
    historique.push(m);
    // Le texte qui accompagne un appel d'outil n'est qu'une amorce : seule la réponse finale compte.
    if (!m.tool_calls?.length) {
      texte = m.content?.trim() || "";
      return finir(reponse.arret);
    }
    for (const a of m.tool_calls) {
      let contenu;
      try {
        contenu = await executer(a.function?.name, lireArguments(a.function?.arguments));
      } catch (e) {
        console.error("outil", a.function?.name, e.message);
        contenu = `Échec : ${e.message.slice(0, 200)}`;
      }
      historique.push({ role: "tool", tool_call_id: a.id, content: String(contenu) });
    }
  }
  texte = "";
  return finir("limite");
}
