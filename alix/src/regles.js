// Les règles de travail (Julien, 13.11.2026 : qu'Alix apprenne des
// corrections de Greg). Quand Greg la reprend (« non, jamais ça », « pour
// Marbella, toujours la vidéo d'abord »), elle en fait une règle, la confirme
// en une ligne, et l'applique ensuite d'elle-même.
//
// À part des souvenirs : un souvenir ne revient que s'il ressemble au message,
// une règle se relit à chaque message, toutes, sans exception. Une règle vaut
// partout, pour un site (Suisse, Marbella, Dubaï) ou pour une personne. Les
// consignes absolues restent au-dessus : une règle qui les contredirait est
// refusée ici, avant même d'être écrite.

const MAX = 30; // règles par numéro
const LONGUEUR = 240; // caractères par règle
export const PORTEES = ["partout", "suisse", "marbella", "dubai", "personne"];
const NOM_PORTEE = { partout: "partout", suisse: "Suisse", marbella: "Marbella", dubai: "Dubaï", personne: "pour" };

// Ce qu'aucune règle ne peut demander (les consignes absolues de Julien). Une
// règle qui va dans leur sens (« ne donne jamais de prix aux partenaires ») passe.
const NEGATION = /\b(jamais|aucun|aucune|sans|pas|plus|ni|never|no|not)\b|\bn['’]|\bne\b/i;
const INTERDITS = [
  [/(prix|tarif|adresse|lien)[^.]*\bpartenaires?\b|\bpartenaires?\b[^.]*(prix|tarif|adresse|lien)/i, "les partenaires ne reçoivent jamais de prix, d'adresse ni de lien"],
  [/(affiche|écris|ecris|dis|donne|montre|lis|copie)[^.]*(mot de passe|mots de passe|\bmdp\b|password)/i, "un mot de passe ne s'affiche jamais : il part seulement par l'outil, après un oui"],
  [/(off[- ]?market|confidentiel)[^.]*(publi|visible|en ligne|tout le monde|d[ée]verrouill)/i, "un mandat confidentiel ne devient jamais public"],
  [/(utilise|mets|écris|ecris)[^.]*(tirets? longs?|points? m[ée]dians?|demi-cadratins?)/i, "ni tiret long ni point médian, nulle part"],
  [/(estim|donne[^.]*valeur|chiffre)[^.]*(visiteur|vendeur|propri[ée]taire)/i, "seul Greg estime un bien, et aucun chiffre ne s'invente"],
];
const refusee = (texte) => (NEGATION.test(texte) ? null : INTERDITS.find(([motif]) => motif.test(texte)));

export const CONSIGNES_REGLES = `

# Tes règles de travail (ce que Greg t'a appris)
Quand Greg te corrige sur une manière de faire qui reviendra (« non, on ne dit jamais ça », « pour Marbella, envoie toujours la vidéo d'abord », « la prochaine fois, demande-moi avant », « je préfère »), apprends-la :
- apprendre_regle : la règle en une phrase, avec ses mots à lui, à l'impératif ou au présent ; sa portée (partout, un site, ou une personne, alors avec son nom). Puis confirme en une ligne, sans question : « C'est noté : pour Marbella, la vidéo d'abord. » Fais ce qu'il demande pour le message en cours aussi.
- Seulement ce qu'il a dit. Une erreur ponctuelle (« tu t'es trompée de bien ») ou une demande pour cette fois n'est pas une règle. Dans le doute, ce n'est pas une règle.
- Une règle qui contredit une règle existante la remplace (remplace : son numéro) ; dis-le : « J'avais "vidéo d'abord", je la remplace. »
- « Quelles sont tes règles ? » : regles, puis liste-les simplement. « Oublie la règle sur… » : oublier_regle.
- Tes règles s'appliquent d'elles-mêmes, sans les citer, chaque fois que leur portée correspond : un site seulement pour ses biens, une personne seulement pour elle.
- Tes consignes absolues passent avant toute règle : jamais de prix, d'adresse ni de lien aux partenaires ; jamais un mot de passe affiché ; jamais un mandat confidentiel rendu public ; aucun chiffre inventé ; ni tiret long ni point médian. Si Greg demande une règle contraire, dis-lui poliment que tu ne peux pas, et pourquoi.`;

export const OUTILS_REGLES = [
  {
    name: "apprendre_regle",
    description: "Apprend une règle de travail donnée par Greg en le corrigeant ; elle s'appliquera d'elle-même ensuite. Jamais pour une demande ponctuelle.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["texte", "portee"],
      properties: {
        texte: { type: "string", description: "La règle en une phrase, avec ses mots à lui." },
        portee: { type: "string", enum: PORTEES, description: "partout ; un site (suisse, marbella, dubai) ; ou une personne." },
        qui: { type: "string", description: "Le nom de la personne, si la portée est « personne »." },
        remplace: { type: "integer", description: "Le numéro de la règle qu'elle remplace, s'il y en a une." },
      },
    },
  },
  {
    name: "oublier_regle",
    description: "Retire une règle de travail, par son numéro.",
    parameters: { type: "object", additionalProperties: false, required: ["numero"], properties: { numero: { type: "integer" } } },
  },
  {
    name: "regles",
    description: "La liste des règles de travail apprises.",
    parameters: { type: "object", additionalProperties: false, properties: {} },
  },
];
export const NOMS_REGLES = new Set(OUTILS_REGLES.map((o) => o.name));

const ligne = (r) => `${r.id}. [${r.portee === "personne" ? `pour ${r.qui}` : NOM_PORTEE[r.portee]}] ${r.texte}`;

export class Regles {
  constructor(sql) {
    this.sql = sql;
    sql`CREATE TABLE IF NOT EXISTS regles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      texte TEXT NOT NULL,
      portee TEXT NOT NULL,
      qui TEXT,
      cree INTEGER NOT NULL
    )`;
  }

  toutes() {
    return this.sql`SELECT id, texte, portee, qui, cree FROM regles ORDER BY id`;
  }

  apprendre({ texte: brut, portee, qui, remplace }, maintenant = Date.now()) {
    const texte = String(brut ?? "").replace(/\s+/g, " ").trim().slice(0, LONGUEUR);
    if (texte.length < 5) throw new Error("règle vide");
    const interdit = refusee(texte);
    if (interdit) throw new Error(`règle refusée : ${interdit[1]}. Dis-le poliment à Greg`);
    const p = PORTEES.includes(portee) ? portee : "partout";
    const nom = p === "personne" ? String(qui ?? "").trim().slice(0, 80) : null;
    if (p === "personne" && nom.length < 2) throw new Error("une règle pour une personne a besoin de son nom");
    let ancienne = null;
    if (remplace) {
      [ancienne] = this.sql`SELECT id, texte FROM regles WHERE id = ${Number(remplace) || 0}`;
      if (!ancienne) throw new Error(`pas de règle ${remplace} à remplacer`);
      this.sql`DELETE FROM regles WHERE id = ${ancienne.id}`;
    }
    const pareille = this.sql`SELECT id FROM regles WHERE lower(texte) = lower(${texte})`[0];
    if (pareille) return `Déjà apprise (règle ${pareille.id}).`;
    const [n] = this.sql`SELECT count(*) AS n FROM regles`;
    if (n.n >= MAX) throw new Error(`déjà ${MAX} règles : demande à Greg laquelle retirer`);
    const [r] = this.sql`INSERT INTO regles (texte, portee, qui, cree) VALUES (${texte}, ${p}, ${nom}, ${maintenant}) RETURNING id`;
    return `Règle ${r.id} apprise${ancienne ? `, à la place de « ${ancienne.texte} »` : ""}. Confirme-la à Greg en une ligne.`;
  }

  oublier(id) {
    const [r] = this.sql`SELECT id, texte FROM regles WHERE id = ${Number(id) || 0}`;
    if (!r) throw new Error(`pas de règle ${id}`);
    this.sql`DELETE FROM regles WHERE id = ${r.id}`;
    return `Règle retirée : « ${r.texte} ».`;
  }

  /** Toutes les règles, relues à chaque message. */
  rappel() {
    const toutes = this.toutes();
    if (!toutes.length) return "";
    return `\n\n# Tes règles de travail, apprises de Greg (applique celles dont la portée correspond, sans les citer ; le numéro sert à les retirer ou les remplacer)\n${toutes.map(ligne).join("\n")}`;
  }

  outil(nom, e) {
    if (nom === "apprendre_regle") return this.apprendre(e);
    if (nom === "oublier_regle") return this.oublier(e.numero);
    if (nom === "regles") {
      const toutes = this.toutes();
      return toutes.length ? toutes.map(ligne).join("\n") : "Aucune règle apprise pour l'instant.";
    }
    throw new Error(`outil inconnu : ${nom}`);
  }
}
