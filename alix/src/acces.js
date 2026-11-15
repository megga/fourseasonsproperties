// Les mots de passe, sur WhatsApp (Julien, 12.11.2026) : verrouiller un bien
// sous mot de passe (jamais le rendre public), en changer le mot de passe, changer
// celui du site, et envoyer un mot de passe à la personne pour qu'elle le
// transmette. Et fermer ou rouvrir fspmarbella.com (Greg, 14.11.2026), puis fspdubai.com (15.11.2026). Tout passe par la gestion (/api/gestion/…/acces), avec les
// droits du compte du numéro : celui du site reste à un administrateur.
//
// Verrouiller et changer se confirment au message suivant
// (confirmer_action, comme masquer et supprimer). Le mot de passe est créé
// ici, au moment du oui, et part directement dans la conversation : DeepSeek
// ne le voit jamais, sauf s'il a été dicté par la personne elle-même.
import { court, gestion } from "./gestion.js";
import { envoyerTexte } from "./meta.js";
import { sansArtefacts } from "./typographie.js";

export const CONSIGNES_ACCES = `

# Mots de passe
- Verrouiller un bien (« mets la villa de Cologny sous mot de passe », « verrouille-la ») : acces_annonce, action verrouiller. Un bien verrouillé est un mandat hors marché : il ne redevient jamais public depuis WhatsApp (l'outil refuse « déverrouiller ») ; si Greg y tient, il le fait lui-même dans la gestion. Un nouveau mot de passe pour un bien déjà verrouillé : action changer. Le mot de passe du site : mot_de_passe_site. Chaque fois, l'outil te le demande : redis le bien (ou le site) et ce qui va se passer, attends un oui explicite, puis confirmer_action au message suivant.
- Tu ne vois jamais un mot de passe : il est créé au moment du oui et envoyé seul dans la conversation, prêt à être copié. Ne le redis pas, ne l'invente pas. Si la personne en dicte un, passe-le tel quel (mot_de_passe) ; sinon, n'en propose pas.
- « Le client veut voir la villa de Cologny, elle est sous mot de passe » : message_client lui prépare le message avec le lien et le mot de passe. Pour seulement recevoir le mot de passe d'un bien verrouillé : envoyer_mot_de_passe. Celui du site ne se relit pas : il se change.
- Les sites fspdubai.com et fspmarbella.com, publics d'ordinaire, peuvent chacun être fermés sous mot de passe (« mets un mot de passe sur le site de Dubaï ») puis rouverts : porte_dubai ou porte_marbella, action fermer, ouvrir ou changer. Fermer reprend le dernier mot de passe du site s'il y en a un, sinon en crée un ; il part seul dans la conversation. Même confirmation : redis ce qui va se passer, attends un oui explicite, puis confirmer_action (slug « dubai » ou « marbella ») au message suivant.`;

export const OUTILS_ACCES = [
  {
    name: "acces_annonce",
    description: "Prépare un changement d'accès d'une annonce, que la personne confirme au message suivant : verrouiller (sous mot de passe), changer (nouveau mot de passe d'un bien verrouillé). deverrouiller est toujours refusé : un mandat hors marché ne devient jamais public depuis WhatsApp. Le mot de passe part directement à la personne.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["slug", "action"],
      properties: {
        slug: { type: "string" },
        action: { type: "string", enum: ["verrouiller", "deverrouiller", "changer"] },
        mot_de_passe: { type: "string", description: "Seulement si la personne l'a dicté ; sinon, omettre : il est créé au moment du oui." },
      },
    },
  },
  {
    name: "mot_de_passe_site",
    description: "Prépare le changement du mot de passe d'entrée du site (administrateur seulement), que la personne confirme au message suivant (confirmer_action, slug « site »). Le nouveau part directement à la personne.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: { mot_de_passe: { type: "string", description: "Seulement si la personne l'a dicté." } },
    },
  },
  {
    name: "porte_dubai",
    description: "Prépare la fermeture sous mot de passe (fermer), la réouverture (ouvrir) ou un nouveau mot de passe (changer) du site fspdubai.com, administrateur seulement, que la personne confirme au message suivant (confirmer_action, slug « dubai »). Le mot de passe part directement à la personne.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["action"],
      properties: {
        action: { type: "string", enum: ["fermer", "ouvrir", "changer"] },
        mot_de_passe: { type: "string", description: "Seulement si la personne l'a dicté." },
      },
    },
  },
  {
    name: "porte_marbella",
    description: "Prépare la fermeture sous mot de passe (fermer), la réouverture (ouvrir) ou un nouveau mot de passe (changer) du site fspmarbella.com, administrateur seulement, que la personne confirme au message suivant (confirmer_action, slug « marbella »). Le mot de passe part directement à la personne.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["action"],
      properties: {
        action: { type: "string", enum: ["fermer", "ouvrir", "changer"] },
        mot_de_passe: { type: "string", description: "Seulement si la personne l'a dicté." },
      },
    },
  },
  {
    name: "envoyer_mot_de_passe",
    description: "Envoie à la personne, dans la conversation, le mot de passe d'un bien verrouillé, prêt à transmettre.",
    parameters: { type: "object", additionalProperties: false, required: ["slug"], properties: { slug: { type: "string" } } },
  },
];
export const NOMS_ACCES = new Set(OUTILS_ACCES.map((o) => o.name));

// Simples, faciles à dicter et à recopier (Julien, 14.11.2026) : un mot sans accent et quatre chiffres.
const MOTS = ["Leman", "Cedre", "Rive", "Jura", "Saleve", "Bise", "Voile", "Phare", "Iris", "Ambre", "Opale", "Saphir", "Topaze", "Azur", "Nacre", "Perle",
  "Chene", "Erable", "Tilleul", "Olivier", "Lavande", "Glycine", "Riviera", "Lavaux", "Coteau", "Verger", "Jardin", "Terrasse", "Horizon", "Aurore", "Zenith", "Boreal"];

/** Un mot de passe neuf, comme « Saphir-4821 ». */
export function nouveauMotDePasse() {
  const v = crypto.getRandomValues(new Uint32Array(2));
  return `${MOTS[v[0] % MOTS.length]}-${String(v[1] % 10000).padStart(4, "0")}`;
}

// Les mêmes règles que la gestion (gestion/acces.mjs) : 6 à 64 caractères, sans espace au bord.
function dicte(m) {
  if (m == null || m === "") return null;
  const t = String(m);
  if (t !== t.trim() || t.length < 6 || t.length > 64) throw new Error("un mot de passe fait 6 à 64 caractères, sans espace au début ni à la fin");
  return t;
}

const EFFETS = {
  verrouiller: "elle ne s'ouvre plus qu'avec un mot de passe (la carte du portefeuille se verrouille), que je t'enverrai ici",
  changer: "l'ancien mot de passe n'ouvrira plus la fiche ; le nouveau t'arrive ici",
};

// Les sites publics qu'un administrateur ferme ou ouvre, par outil.
const PORTES = {
  porte_dubai: { site: "dubai", nom: "Dubaï", domaine: "fspdubai.com" },
  porte_marbella: { site: "marbella", nom: "Marbella", domaine: "fspmarbella.com" },
};
const PORTE_DU_SITE = Object.fromEntries(Object.values(PORTES).map((p) => [p.site, p]));

// Un bien verrouillé est un mandat hors marché : jamais rendu public par Alix
// (Julien, 15.11.2026). L'outil refuse, et la gestion aussi (gestion/actions.mjs).
const HORS_MARCHE = "un mandat hors marché (bien verrouillé) ne devient jamais public depuis WhatsApp : Greg le fait lui-même dans la gestion s'il y tient";

const EFFETS_PORTE = {
  fermer: "ne s'ouvrira plus qu'avec un mot de passe (le dernier enregistré, sinon un nouveau), que je t'enverrai ici",
  ouvrir: "redevient visible de tous, sans mot de passe",
  changer: "garde sa porte fermée, avec un nouveau mot de passe que je t'enverrai ici ; l'ancien n'ouvre plus le site",
};

/** Envoie le mot de passe en deux messages : ce qu'il ouvre, puis lui seul, à copier. */
async function envoyer(env, numero, intitule, motDePasse) {
  await envoyerTexte(env, numero, sansArtefacts(intitule));
  await envoyerTexte(env, numero, motDePasse);
}

/** Un outil des mots de passe, ou null si ce n'en est pas un. `etat` : celui d'annonces.js. */
export async function outilAcces(env, nom, e, etat) {
  if (!NOMS_ACCES.has(nom)) return null;
  const compte = etat.compte;

  if (nom === "mot_de_passe_site") {
    if (etat.moi && etat.moi.role !== "admin") throw new Error("seul un administrateur change le mot de passe du site");
    etat.aConfirmer = { action: "mot de passe du site", slug: "site", tour: etat.tour, acces: { cible: "site", motDePasse: dicte(e.mot_de_passe) } };
    return "À confirmer (mot de passe du site) : l'ancien n'ouvrira plus le site, pour personne ; le nouveau lui arrive ici. Demande un oui explicite ; n'appelle confirmer_action (slug « site ») qu'au message suivant, après ce oui.";
  }

  // La porte de fspdubai.com ou de fspmarbella.com (Greg, 14.11.2026) : le fermer sous mot de passe, le rouvrir.
  const porte = PORTES[nom];
  if (porte) {
    if (etat.moi && etat.moi.role !== "admin") throw new Error(`seul un administrateur ferme ou ouvre le site ${porte.nom}`);
    const effet = EFFETS_PORTE[e.action];
    if (!effet) throw new Error("action inconnue : fermer, ouvrir ou changer");
    etat.aConfirmer = { action: { fermer: `fermer le site ${porte.nom}`, ouvrir: `ouvrir le site ${porte.nom}`, changer: `changer le mot de passe du site ${porte.nom}` }[e.action],
      slug: porte.site, tour: etat.tour, acces: { cible: "porte", site: porte.site, action: e.action, motDePasse: e.action === "ouvrir" ? null : dicte(e.mot_de_passe) } };
    return `À confirmer (${etat.aConfirmer.action}) : ${porte.domaine} ${effet}. Demande un oui explicite ; n'appelle confirmer_action (slug « ${porte.site} ») qu'au message suivant, après ce oui.`;
  }

  const slug = encodeURIComponent(e.slug);
  const [{ annonce: a }, acces] = await Promise.all([gestion(env, compte, "GET", `/annonces/${slug}`), gestion(env, compte, "GET", `/annonces/${slug}/acces`)]);

  if (nom === "envoyer_mot_de_passe") {
    if (!acces.prive) return `« ${a.titre} » n'est pas verrouillée : pas de mot de passe. Propose acces_annonce (verrouiller) si la personne le veut.`;
    if (!acces.motDePasse) return `« ${a.titre} » est verrouillée mais sans mot de passe enregistré : propose acces_annonce (changer).`;
    await envoyer(env, etat.numero, `Mot de passe de « ${a.titre} », ${a.localite} :`, acces.motDePasse);
    return "Mot de passe envoyé dans la conversation, seul, prêt à copier. Dis-le en une phrase, sans le répéter.";
  }

  // acces_annonce
  const action = e.action;
  if (action === "deverrouiller") {
    if (!acces.prive) return `« ${a.titre} » n'est pas verrouillée : elle est visible de tous.`;
    throw new Error(HORS_MARCHE);
  }
  if (!EFFETS[action]) throw new Error("action inconnue : verrouiller ou changer");
  if (action === "verrouiller" && acces.prive && acces.motDePasse) return `« ${a.titre} » est déjà verrouillée. envoyer_mot_de_passe pour recevoir son mot de passe, message_client pour l'envoyer à un client, ou action changer pour un nouveau.`;
  if (action === "changer" && !acces.prive) return `« ${a.titre} » n'est pas verrouillée : propose plutôt de la verrouiller.`;
  etat.aConfirmer = { action: { verrouiller: "verrouiller", changer: "changer le mot de passe" }[action], slug: a.slug, tour: etat.tour, acces: { cible: "annonce", action, motDePasse: dicte(e.mot_de_passe) } };
  return `À confirmer (${etat.aConfirmer.action}) : « ${a.titre} », ${a.localite} ; ${EFFETS[action]}. Demande un oui explicite ; n'appelle confirmer_action qu'au message suivant, après ce oui.`;
}

/** Le geste confirmé (confirmer_action, dans annonces.js). */
export async function executerAcces(env, attente, etat) {
  const { cible, action, motDePasse: dit } = attente.acces;
  const motDePasse = dit || nouveauMotDePasse();
  if (cible === "porte") {
    const { site, domaine } = PORTE_DU_SITE[attente.acces.site || "marbella"];
    if (action === "ouvrir") {
      await gestion(env, etat.compte, "PUT", `/acces/porte/${site}`, { actif: false });
      return `${domaine} est de nouveau ouvert à tous, sans mot de passe, d'ici quelques secondes.`;
    }
    const corps = action === "changer" ? { actif: true, motDePasse } : { actif: true, motDePasse: dit || "", motDePasseSiAbsent: motDePasse };
    const r = await gestion(env, etat.compte, "PUT", `/acces/porte/${site}`, corps);
    await envoyer(env, etat.numero, `Mot de passe de ${domaine} :`, r.motDePasse || motDePasse);
    return `${domaine} ${action === "changer" ? "a un nouveau mot de passe : l'ancien n'ouvre plus le site" : "est fermé sous mot de passe"}, d'ici quelques secondes. Le mot de passe est envoyé dans la conversation, seul : dis-le en une phrase, sans le répéter.`;
  }
  if (cible === "site") {
    await gestion(env, etat.compte, "PUT", "/acces/site", { motDePasse });
    await envoyer(env, etat.numero, "Nouveau mot de passe du site :", motDePasse);
    return "Mot de passe du site changé : l'ancien n'ouvre plus le site d'ici quelques secondes. Le nouveau est envoyé dans la conversation, seul : dis-le en une phrase, sans le répéter.";
  }
  if (action !== "verrouiller" && action !== "changer") throw new Error(HORS_MARCHE);
  const slug = encodeURIComponent(attente.slug);
  const corps = { prive: true, motDePasse };
  const r = await gestion(env, etat.compte, "PUT", `/annonces/${slug}/acces`, corps);
  const titre = court(r.annonce?.titre || attente.slug, 120);
  const delai = r.redeploiement ? " Le site sera à jour dans quelques minutes." : "";
  await envoyer(env, etat.numero, `${action === "changer" ? "Nouveau mot de passe" : "Mot de passe"} de « ${titre} », ${court(r.annonce?.localite, 80)} :`, motDePasse);
  return `${action === "changer" ? `Mot de passe de « ${titre} » changé : l'ancien n'ouvre plus la fiche.` : `« ${titre} » est verrouillée.`}${delai} Le mot de passe est envoyé dans la conversation, seul : dis-le en une phrase, sans le répéter, et propose message_client pour l'envoyer à un client.`;
}
