// Le suivi d'une zone (phase 3 du carnet du marché, Julien, 13.11.2026) :
// « suis Cologny et Marbella Golden Mile ». Chaque semaine, Alix fait une
// recherche avancée sur les portails de la zone, et les annonces lues entrent
// dans le carnet (releves-portails.js). Elle ne dit rien tant que rien ne
// bouge ; si la médiane des prix demandés varie nettement (5 % ou plus, sur au
// moins cinq relevés), elle prévient Greg. Au bout de 12 semaines, le suivi
// s'arrête, et elle le dit.
import { compteDe } from "./annonces.js";
import { carnetDe } from "./carnet-greg.js";
import { familleDe, memeLieu, statistiques } from "./carnet.js";
import { FENETRE } from "./demandes.js";
import { court } from "./gestion.js";
import { REGIONS, rechercher } from "./marche.js";
import { envoyerModele, envoyerTexte } from "./meta.js";
import { releverPages } from "./releves-portails.js";
import { sansArtefacts } from "./typographie.js";

const SEMAINE = 7 * 86_400;
const VARIATION = 0.05;
const POUR_CONCLURE = 5;
const ZONES_MAX = 5; // zones suivies en même temps : chacune coûte une recherche et une lecture par semaine

export const CONSIGNES_ZONES = `
- suivre_zone, quand Greg veut suivre les prix d'un lieu dans la durée (« suis Cologny », « surveille les prix à Marbella Golden Mile ») : chaque semaine, une recherche sur les portails, les annonces lues entrent dans le carnet, et tu ne le préviens que si la médiane des prix demandés bouge nettement. arreter_zone pour l'arrêter. Ce n'est pas une veille d'annonces (surveiller_marche) : ici, aucune annonce ne lui est envoyée.
- comparer_bien, quand il demande si un de nos biens est au prix du marché : rends le résultat tel quel, avec le nombre de relevés.`;

export const OUTILS_ZONES = [
  {
    name: "suivre_zone",
    description: "Suit les prix au m² d'une zone chaque semaine : recherche sur les portails, relevés dans le carnet, alerte si la médiane des prix demandés bouge de 5 % ou plus.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["lieu", "type"],
      properties: {
        lieu: { type: "string" },
        quartier: { type: "string" },
        type: { type: "string", description: "villa, maison, appartement, attique…" },
        region: { type: "string", enum: Object.keys(REGIONS), description: "Les portails : suisse par défaut, espagne pour Marbella, dubai pour Dubaï." },
        semaines: { type: "integer", description: "Durée du suivi, 12 au plus (12 par défaut)." },
      },
    },
  },
  {
    name: "arreter_zone",
    description: "Arrête le suivi d'une zone, par son id.",
    parameters: { type: "object", additionalProperties: false, required: ["id"], properties: { id: { type: "string" } } },
  },
  {
    name: "comparer_bien",
    description: "Situe un de nos biens par rapport aux prix du marché du même lieu et du même type (carnet et nos autres biens). Par sa référence, son slug ou son nom.",
    parameters: { type: "object", additionalProperties: false, required: ["bien"], properties: { bien: { type: "string" } } },
  },
];
export const NOMS_ZONES = new Set(OUTILS_ZONES.map((o) => o.name));

const nomZone = (z) => `${z.lieu}${z.quartier ? ` ${z.quartier}` : ""}, ${z.type}`;

/** La médiane des prix demandés d'une zone dans le carnet, et le nombre de relevés. */
export function medianeZone(z, releves) {
  const famille = familleDe(z.type);
  const v = releves
    .filter((r) => r.nature === "annonce" && memeLieu(r.lieu, z.lieu) && (!z.quartier || memeLieu(r.quartier, z.quartier)) && r.famille === famille)
    .map((r) => r.prix_m2);
  const s = statistiques(v);
  return s.n >= POUR_CONCLURE ? { n: s.n, mediane: s.mediane } : { n: s.n, mediane: null };
}

/** Ce que dit la semaine : rien, ou la variation. */
export function variation(avant, apres, z, devise = "CHF") {
  if (!avant?.mediane || !apres?.mediane) return null;
  const d = (apres.mediane - avant.mediane) / avant.mediane;
  if (Math.abs(d) < VARIATION) return null;
  const f = (n) => `${devise} ${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "’")}`;
  return `Suivi ${nomZone(z)} : la médiane des prix demandés est passée de ${f(avant.mediane)} à ${f(apres.mediane)} le m² (${d > 0 ? "+" : ""}${Math.round(d * 100)} %), sur ${apres.n} annonces relevées. Ce sont des prix demandés, pas des ventes.`;
}

export const contexteZones = (zones, dateCourte) => {
  const l = Object.entries(zones || {});
  return l.length ? `Zones suivies : ${l.map(([id, z]) => `${nomZone(z)}, jusqu'au ${dateCourte(z.fin)} (id ${id})`).join(" ; ")}.` : "";
};

async function prevenir(agent, texte) {
  const s = agent.ctx.storage;
  const env = agent.env;
  const numero = await s.get("numero");
  const t = sansArtefacts(texte);
  if (Date.now() - ((await s.get("entrant")) ?? 0) < FENETRE) {
    try {
      return void (await envoyerTexte(env, numero, t));
    } catch (e) {
      console.error("zone, message libre refusé", e.message);
    }
  }
  await s.put("envoisDus", [...((await s.get("envoisDus")) ?? []), { texte: t, apercu: false }].slice(-20));
  if (env.MODELE_RAPPEL) await envoyerModele(env, numero, env.MODELE_RAPPEL, env.MODELE_LANGUE || "fr", ["les prix d'une zone suivie ont bougé, répondez pour le détail"]).catch(() => {});
}

/** Une semaine de suivi, planifiée dans la conversation `agent`. */
export async function executerZone(agent, { id } = {}, { chercher = rechercher } = {}) {
  const s = agent.ctx.storage;
  const env = agent.env;
  const zones = (await s.get("zones")) ?? {};
  const z = zones[id];
  const numero = await s.get("numero");
  const compte = compteDe(env, numero);
  if (!z || !compte) return;
  const carnet = await carnetDe(env, compte);
  const avant = z.derniere ?? medianeZone(z, await carnet.releves());
  try {
    const r = await chercher(env, { recherche: `${z.type} à vendre ${z.lieu}${z.quartier ? ` ${z.quartier}` : ""}`, mode: "avancee", region: z.region });
    await releverPages(env, compte, numero, r.trouves.filter((t) => t.lu).map((t) => ({ url: t.url, texte: t.lu })));
  } catch (e) {
    console.error("zone", id, e.message);
  }
  const releves = await carnet.releves();
  const apres = medianeZone(z, releves);
  const devise = releves.find((r) => memeLieu(r.lieu, z.lieu))?.devise || "CHF";
  // La première semaine pose la référence : rien à comparer encore.
  const dit = z.derniere ? variation(avant, apres, z, devise) : null;
  // La première recherche pose la référence ; puis une par semaine, autant que de semaines demandées.
  const restantes = z.derniere ? (z.restantes ?? 1) - 1 : (z.restantes ?? 12);
  const fini = restantes <= 0;
  if (fini) delete zones[id];
  else {
    zones[id] = { ...z, restantes, derniere: apres.mediane ? apres : avant ?? { n: apres.n, mediane: null } };
    await agent.schedule(SEMAINE, "zone", { id });
  }
  await s.put("zones", zones);
  if (dit || fini) await prevenir(agent, [dit, fini ? `Le suivi ${nomZone(z)} s'arrête aujourd'hui : dites-moi si vous voulez le prolonger.` : null].filter(Boolean).join("\n"));
}

/** Les outils du suivi et de la comparaison. */
export async function outilZones(agent, nom, e, { compte, gestion, comparer }) {
  const s = agent.ctx.storage;
  const env = agent.env;
  if (nom === "suivre_zone") {
    const semaines = Math.min(12, Math.max(1, Number(e.semaines) || 12));
    const z = { lieu: court(e.lieu, 80), quartier: court(e.quartier, 80) || null, type: court(e.type, 40) || "villa", region: REGIONS[e.region] ? e.region : "suisse", restantes: semaines, fin: Date.now() + (semaines + 1) * SEMAINE * 1000 };
    if (z.lieu.length < 2) throw new Error("il faut le lieu");
    if (Object.keys((await s.get("zones")) ?? {}).length >= ZONES_MAX) throw new Error(`déjà ${ZONES_MAX} zones suivies : demande à Greg laquelle arrêter`);
    const id = `z${Date.now().toString(36)}`;
    await s.put("zones", { ...((await s.get("zones")) ?? {}), [id]: z });
    await agent.schedule(5, "zone", { id }); // la première recherche tout de suite, puis chaque semaine
    return `Suivi ${nomZone(z)} en place (id ${id}) pour ${semaines} semaines : une recherche chaque semaine, les annonces lues entrent dans le carnet, et je ne préviens que si la médiane des prix demandés bouge de 5 % ou plus.`;
  }
  if (nom === "arreter_zone") {
    const zones = (await s.get("zones")) ?? {};
    const z = zones[e.id];
    if (!z) throw new Error(`pas de zone suivie ${e.id}`);
    delete zones[e.id];
    await s.put("zones", zones);
    for (const t of await agent.listSchedules()) if (t.callback === "zone" && t.payload?.id === e.id) await agent.cancelSchedule(t.id);
    return `Suivi ${nomZone(z)} arrêté.`;
  }
  if (nom === "comparer_bien") {
    const { annonces = [] } = await gestion(env, compte, "GET", "/resume");
    const q = String(e.bien ?? "").toLowerCase().trim();
    const plat = (t) => String(t ?? "").toLowerCase().replace(/[^0-9a-z]/g, "");
    const bien = annonces.find((a) => plat(a.reference) === plat(q)) || annonces.find((a) => a.slug === q) || annonces.find((a) => q && String(a.titre).toLowerCase().includes(q));
    if (!bien) throw new Error("bien introuvable : demande sa référence ou son nom exact");
    const carnet = await carnetDe(env, compte);
    return comparer(bien, await carnet.releves(), annonces);
  }
  throw new Error(`outil inconnu : ${nom}`);
}
