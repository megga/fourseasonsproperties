// Un tour de conversation avec DeepSeek (API compatible OpenAI) : appels
// successifs tant que le modèle demande un outil. L'historique est seulement
// allongé, jamais réécrit. Repris de la boucle d'Alix (megga-erp,
// cloudflare/whatsapp/src/agent.js).
//
// Consignes et outils sont toujours donnés par l'appelant, sans valeur par
// défaut : la conversation d'un partenaire de Greg (partenaires/) n'a que
// les siens, et ce fichier n'en connaît aucun.

const ADRESSE = "https://api.deepseek.com/chat/completions";

// Les arguments arrivent en texte JSON ; un texte illisible devient une erreur rendue au modèle.
function lireArguments(texte) {
  const v = JSON.parse(texte || "{}");
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("arguments invalides");
  return v;
}

export async function repondre({ cle, modele, historique, executer, envoi = fetch, consignes, outils, tours = 10 }) {
  if (!consignes || !Array.isArray(outils)) throw new Error("consignes et outils manquants");
  let texte = "";
  for (let i = 0; i < tours; i++) {
    const r = await envoi(ADRESSE, {
      method: "POST",
      headers: { authorization: `Bearer ${cle}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: modele,
        max_tokens: 4000,
        messages: [{ role: "system", content: consignes }, ...historique],
        tools: outils.map((f) => ({ type: "function", function: f })),
      }),
    });
    if (!r.ok) throw new Error(`DeepSeek ${r.status} ${(await r.text()).slice(0, 300)}`);
    const choix = (await r.json()).choices?.[0] ?? {};
    const m = choix.message ?? {};
    const appels = m.tool_calls ?? [];
    historique.push({ role: "assistant", content: m.content ?? "", ...(appels.length ? { tool_calls: appels } : {}) });
    if (m.content?.trim()) texte = m.content.trim();
    if (!appels.length) return { texte, arret: choix.finish_reason };
    for (const a of appels) {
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
  return { texte, arret: "limite" };
}
