// Bloquer un numéro, sur WhatsApp (Julien, 14.11.2026) : « bloque ce numéro »,
// « débloque-le ». Alix ne lit plus ni ne répond à un numéro bloqué, partenaire
// ou visiteur, et le bloque aussi chez Meta quand Meta le permet (un numéro qui a
// écrit dans les dernières 24 heures). Greg et Julien ne se bloquent pas.
import { compteDe } from "./annonces.js";
import { numeroInternational } from "./demandes.js";
import { court } from "./gestion.js";
import { registreDe } from "./joindre.js";
import { bloquerChezMeta } from "./meta.js";

export const CONSIGNES_BLOQUES = `

# Numéros bloqués
- « Bloque ce numéro », « je ne veux plus qu'il t'utilise » : bloquer_numero, avec le numéro en entier (+41…) ; si c'est un partenaire, son nom suffit. Alix ne lit plus ses messages et ne lui répond plus ; un partenaire est retiré en même temps. Ne le fais qu'à la demande claire de la personne, et redis le numéro bloqué.
- « Débloque-le » : debloquer_numero. « Qui est bloqué ? » : lister_bloques.`;

export const OUTILS_BLOQUES = [
  {
    name: "bloquer_numero",
    description: "Bloque un numéro : Alix ne lit plus ses messages et ne lui répond plus ; s'il était partenaire, il est retiré. Le bloque aussi chez Meta quand c'est possible. Jamais Greg ni Julien.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["qui"],
      properties: {
        qui: { type: "string", description: "Le numéro en entier (+41…), ou le nom d'un partenaire du registre." },
        nom: { type: "string", description: "Comment Greg l'appelle, pour s'en souvenir (facultatif)." },
      },
    },
  },
  {
    name: "debloquer_numero",
    description: "Débloque un numéro : Alix lui répond de nouveau (il n'est pas remis partenaire).",
    parameters: { type: "object", additionalProperties: false, required: ["qui"], properties: { qui: { type: "string", description: "Le numéro (+41…) ou son nom." } } },
  },
  {
    name: "lister_bloques",
    description: "Les numéros bloqués, du plus récent au plus ancien.",
    parameters: { type: "object", additionalProperties: false, properties: {} },
  },
];
export const NOMS_BLOQUES = new Set(OUTILS_BLOQUES.map((o) => o.name));

const plat = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const ligne = (b) => `${b.nom ? `${b.nom}, ` : ""}${b.numero}`;

/** Le numéro désigné : un numéro entier, ou le nom d'un partenaire ou d'un bloqué. {numero, nom} ou {texte}. */
async function designer(registre, designation) {
  const chiffres = numeroInternational(designation);
  if (chiffres) return { numero: `+${chiffres}` };
  const mot = plat(court(designation, 80));
  if (!mot) return { texte: "Il me faut le numéro en entier (+41…) ou le nom d'un partenaire." };
  const connus = [...(await registre.lister()), ...(await registre.listerBloques())];
  const trouves = connus.filter((p) => plat(p.nom).includes(mot));
  if (!trouves.length) return { texte: `Aucun partenaire ni numéro bloqué ne s'appelle « ${court(designation, 80)} » : demande le numéro en entier (+41…).` };
  const uniques = [...new Map(trouves.map((p) => [p.numero, p])).values()];
  if (uniques.length > 1) return { texte: `Plusieurs correspondent : ${uniques.map(ligne).join(" ; ")}. Demande lequel.` };
  return { numero: uniques[0].numero, nom: uniques[0].nom };
}

/** Un outil des numéros bloqués. `qui` : {numero} de la personne qui écrit. */
export async function outilBloques(env, nom, e, { numero }) {
  if (!env.PARTENAIRES) throw new Error("le registre n'est pas configuré");
  const registre = await registreDe(env);

  if (nom === "lister_bloques") {
    const liste = await registre.listerBloques();
    return liste.length ? `${liste.length} numéro(s) bloqué(s) : ${liste.map(ligne).join(" ; ")}.` : "Aucun numéro n'est bloqué.";
  }

  const d = await designer(registre, e.qui);
  if (!d.numero) return d.texte;

  if (nom === "debloquer_numero") {
    const b = await registre.debloquer(d.numero);
    if (!b) return `${d.numero} n'était pas bloqué.`;
    const meta = await bloquerChezMeta(env, d.numero, false);
    return `${ligne(b)} est débloqué : je lui réponds de nouveau.${meta.ok ? "" : " Chez Meta, rien à débloquer."}`;
  }

  // bloquer_numero
  if (compteDe(env, d.numero)) throw new Error("ce numéro est celui de Greg ou de Julien : il ne se bloque pas");
  const r = await registre.bloquer({ numero: d.numero, nom: court(e.nom || d.nom, 60), par: numero });
  const meta = await bloquerChezMeta(env, d.numero, true);
  const chez = meta.ok ? " Il est aussi bloqué chez Meta." : " Chez Meta, le blocage n'a pas pu se faire (il faut que le numéro ait écrit dans les dernières 24 heures) : ma liste suffit, je ne lui réponds plus.";
  return `${r.deja ? "Déjà bloqué" : "Bloqué"} : ${ligne({ nom: r.nom, numero: d.numero })}.${r.etaitPartenaire ? " Il était partenaire : il est retiré." : ""} Je ne lis plus ses messages et je ne lui réponds plus.${chez}`;
}
