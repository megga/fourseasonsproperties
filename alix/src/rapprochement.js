// Le rapprochement (Julien, 13.11.2026 : « quand un bien arrive, qu'elle le
// rapproche des acheteurs qu'elle a en mémoire, très très important ») : un
// bien entre en ligne (le site le signale, entree.js → /bien), Alix cherche
// dans sa mémoire les clients dont les critères y répondent, et prévient Greg
// d'elle-même, avec la proposition de leur préparer un message.
//
// La mémoire propose des candidats par le sens et les mots ; le modèle ne garde
// que ceux dont les critères connus collent vraiment (type, lieu, budget,
// chambres, vente ou location). Sans modèle, ou sans client qui colle, rien ne
// part : mieux vaut se taire que déranger. Un bien n'est rapproché qu'une fois.

const CANDIDATS = 10;
const GARDES = 200; // références déjà rapprochées
export const VIE_INITIATIVE = 3 * 24 * 3600_000; // ce qu'elle a signalé reste dans son contexte trois jours

const val = (a, cle) => (a.details ?? []).find(([k]) => k === cle)?.[1];

/** Le bien en une phrase, pour chercher et pour juger. */
export function decrire(a) {
  const morceaux = [
    `${a.categorie || "Bien"} ${a.transaction === "location" ? "à louer" : "à vendre"} à ${a.localite}`,
    val(a, "Quartier") && `quartier ${val(a, "Quartier")}`,
    val(a, "Chambres") && `${val(a, "Chambres")} chambres`,
    val(a, "Surface habitable") && `${val(a, "Surface habitable")} habitables`,
    val(a, "Surface du terrain") && `terrain ${val(a, "Surface du terrain")}`,
    a.prix && `prix ${a.prix}`,
  ].filter(Boolean);
  return `${a.titre} : ${morceaux.join(", ")}.`;
}

const CONSIGNE_TRI = `Un bien vient d'entrer en ligne dans une agence immobilière. On te donne le bien et des souvenirs de clients acheteurs ou locataires. Garde seulement les clients dont les critères connus collent vraiment au bien :
- le type (maison, villa, appartement, attique…), le lieu (même commune, même région ou commune voisine qu'il a citée), vente ou location ;
- le budget : le prix ne dépasse pas son budget de plus de 10 % ; « prix sur demande » : garde-le seulement si tout le reste colle, et dis que le prix est à vérifier ;
- les chambres : au moins ce qu'il demande, s'il l'a dit.
Un critère inconnu ne disqualifie pas ; un critère connu qui ne colle pas, si. Dans le doute, ne le garde pas.
Réponds seulement par un tableau JSON, vide si personne ne colle : [{"id": numéro du souvenir, "pourquoi": "le nom du client tel que le souvenir le donne, deux-points, puis ses critères en quelques mots (ex. « Les Martin : villa à Cologny, 5 chambres, budget CHF 9 M »)"}]`;

/** Les clients qui collent au bien, jugés par le modèle (Claude, effort bas). Sans modèle : aucun. */
export async function trier(env, bien, candidats, envoi = fetch) {
  if (!candidats.length || !env.ANTHROPIC_API_KEY || !env.MODELE_CONVERSATION) return [];
  const contenu = `Le bien : ${bien}\n\nLes clients en mémoire :\n${candidats.map((s) => `${s.id}. ${s.texte}`).join("\n")}`;
  const r = await envoi("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: env.MODELE_CONVERSATION, max_tokens: 1500, system: CONSIGNE_TRI, output_config: { effort: "low" }, messages: [{ role: "user", content: contenu }] }),
  });
  if (!r.ok) throw new Error(`Claude ${r.status}`);
  const texte = ((await r.json()).content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("");
  const debut = texte.indexOf("[");
  const v = debut < 0 ? [] : JSON.parse(texte.slice(debut, texte.lastIndexOf("]") + 1));
  const parId = new Map(candidats.map((s) => [s.id, s]));
  return (Array.isArray(v) ? v : [])
    .filter((x) => parId.has(Number(x?.id)))
    .map((x) => ({ souvenir: parId.get(Number(x.id)), pourquoi: String(x.pourquoi ?? "").replace(/[\u2014\u2013]/g, ",").replace(/\u00b7/g, ",").slice(0, 200) }));
}

/** Le message à Greg. */
export function message(a, choisis) {
  const lignes = choisis.map((c) => `- ${c.pourquoi || c.souvenir.texte}`);
  return `Nouveau bien en ligne : ${a.titre}, ${a.localite}${a.prix ? `, ${a.prix}` : ""} (réf. ${a.reference}).\n${choisis.length > 1 ? "Il pourrait intéresser ces clients" : "Il pourrait intéresser ce client"} :\n${lignes.join("\n")}\nJe ${choisis.length > 1 ? "leur" : "lui"} prépare un message ?`;
}

/** Ce qu'Alix a signalé d'elle-même ces trois derniers jours, pour le contexte du tour. */
export function contexteInitiatives(liste, maintenant) {
  const recents = (liste ?? []).filter((x) => maintenant - x.date < VIE_INITIATIVE);
  if (!recents.length) return "";
  return `Ce que tu as signalé à la personne de toi-même ces trois derniers jours (si elle répond « oui » ou en parle, c'est de cela) :\n${recents.map((x) => `- ${x.texte.replace(/\n/g, " ")}`).join("\n")}`;
}

/**
 * Le rapprochement d'un bien, dans la conversation `agent` (un numéro de
 * Greg ou de Julien). Rend le message envoyé, ou null.
 */
export async function rapprocher(agent, reference, { memoire, gestion, compte, envoyer, envoi = fetch }) {
  const s = agent.ctx.storage;
  const env = agent.env;
  const deja = (await s.get("rapproches")) ?? [];
  if (deja.includes(reference)) return null;
  const { annonces = [] } = await gestion(env, compte, "GET", "/resume");
  const resume = annonces.find((x) => x.reference === reference);
  if (!resume || resume.offMarket) return null; // pas un bien de ce compte, ou confidentiel : Greg décide seul
  const { annonce: a } = await gestion(env, compte, "GET", `/annonces/${encodeURIComponent(resume.slug)}`);
  if (!a || a.prive) return null;
  const bien = decrire(a);
  // Peu de clients : tous sont jugés ; beaucoup : les plus proches, par le sens et les mots.
  const clients = memoire.tous().filter((x) => x.sujet === "client");
  const candidats = clients.length <= 30 ? clients : await memoire.chercher(bien, { sujet: "client", n: CANDIDATS });
  const choisis = await trier(env, bien, candidats, envoi);
  await s.put("rapproches", [...deja, reference].slice(-GARDES));
  if (!choisis.length) return null;
  const texte = message(a, choisis);
  await envoyer(texte);
  await s.put("initiatives", [...((await s.get("initiatives")) ?? []).filter((x) => Date.now() - x.date < VIE_INITIATIVE), { texte, date: Date.now() }].slice(-20));
  return texte;
}
