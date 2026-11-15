// Le premier message d'Alix à un visiteur, et son prénom.
//
// L'accueil est celui de Greg (15.11.2026), mot pour mot, en trois paragraphes ;
// seule retouche permise, le prénom de la personne (« Hello Marc, I'm Alix… »).
// Il finit par sa question : rien ne le complète (Greg, 15.11.2026, après un
// « Good morning! I can also put you in touch with Greg… » ajouté derrière).
//
// Le prénom : celui que la personne donne prime ; sinon celui du nom de son
// profil WhatsApp (meta.js, contacts[].profile.name), seulement s'il ressemble
// à un vrai prénom : ni surnom, ni émoji, ni nom d'entreprise.

export const ACCUEIL_EN = `Hello, I'm Alix, Greg's assistant. We offer a personalised approach to buying, renting and selling exceptional properties in Geneva, Dubai, Marbella, Swiss and French Alps.

I'd be delighted to help you explore our property collection or connect you directly with Greg for a personal consultation.

Are you looking to buy, rent or sell?`;

export const ACCUEIL_FR = `Bonjour, je suis Alix, l'assistante de Greg. Nous vous accompagnons dans vos projets d'achat, de location et de vente de biens de prestige à Genève, Dubaï, Marbella ainsi que dans les Alpes suisses et françaises.

Je serais ravie de vous présenter une sélection de propriétés correspondant à vos attentes ou de vous mettre directement en relation avec Greg pour un échange personnalisé.

Souhaitez-vous acheter, louer ou vendre un bien ?`;

/** L'accueil, avec le prénom s'il y en a un : la seule retouche permise. */
export function accueil(langue, prenom) {
  const t = langue === "en" ? ACCUEIL_EN : ACCUEIL_FR;
  if (!prenom) return t;
  return langue === "en" ? t.replace(/^Hello,/, `Hello ${prenom},`) : t.replace(/^Bonjour,/, `Bonjour ${prenom},`);
}

// Ce qui n'est pas un prénom : une entreprise, un titre, un mot du quotidien.
const ENTREPRISE = /\b(immo\w*|real\s*estate|propert\w*|realty|homes?|invest\w*|group|groupe|agency|agence|consult\w*|capital|holding|s\.?a\.?r?\.?l?|s[aà]rl|ltd|llc|gmbh|inc|ag|official|shop|store|services?|studio|team|office|bureau|hotel|restaurant|travel|luxury|estates?|international|management|partners?|associ\w*|company|compagnie|foundation|fondation)\b/i;
const PAS_UN_PRENOM = new Set(["mr", "mrs", "ms", "mme", "mlle", "m", "dr", "monsieur", "madame", "sir", "papa", "maman", "mom", "mum", "dad", "boss", "chef", "love", "amour", "bebe", "bébé", "baby", "moi", "me", "admin", "contact", "info", "client", "whatsapp", "user", "test", "ok", "hello", "bonjour", "hi", "the", "le", "la", "les", "mister", "miss"]);

const capitale = (mot) => mot.split("-").map((p) => p.charAt(0).toLocaleUpperCase("fr") + p.slice(1).toLocaleLowerCase("fr")).join("-");

/**
 * Le prénom tiré du nom d'un profil WhatsApp, ou null : des lettres seulement (ni
 * émoji, ni chiffre, ni signe), quatre mots au plus, pas une entreprise, pas un
 * titre ni un surnom courant, pas une initiale. « marc dupont » donne Marc.
 */
export function prenomDuProfil(nom) {
  const t = String(nom ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
  if (!t || t.length > 60) return null;
  if (!/^\p{L}[\p{L}\p{M}'’ .-]*$/u.test(t) || ENTREPRISE.test(t)) return null;
  const mots = t.split(" ");
  if (mots.length > 4) return null;
  const premier = mots[0];
  if (/\./.test(premier) || premier.replace(/-/g, "").length < 2 || premier.length > 20) return null;
  if (PAS_UN_PRENOM.has(premier.toLocaleLowerCase("fr"))) return null;
  return capitale(premier);
}

/** Ce que le Contexte dit du profil WhatsApp de la personne. */
export function ligneProfil(profil) {
  if (!profil) return "";
  const prenom = prenomDuProfil(profil);
  if (prenom) return `Le nom de son profil WhatsApp donne le prénom ${prenom} : appelle-la ainsi (« Hello ${prenom}, I'm Alix… », « Bonjour ${prenom}, je suis Alix… »), sauf s'il te semble un surnom ; si elle donne elle-même son prénom, c'est le sien.`;
  return "Son profil WhatsApp ne donne pas de prénom (un surnom, une entreprise ou des signes) : aucun nom tant qu'elle ne s'est pas présentée.";
}

// La question qui clôt l'accueil, dans les deux langues.
const FIN_ACCUEIL = /Are you looking to buy, rent or sell\?|Souhaitez-vous acheter, louer ou vendre un bien \?/;
const SALUT = /^[\s\p{P}\p{S}]*(hi|hello|hey|hola|bonjour|bonsoir|salut|coucou|good (morning|afternoon|evening)|buenos d[ií]as|buenas( tardes| noches)?)\b[\s\p{P}\p{S}]*(greg|alix)?[\s\p{P}\p{S}]*$/iu;
// Un paragraphe qui redit l'accueil : une salutation, la mise en relation, la question.
const REDIT = /^\W*(good (morning|afternoon|evening)|hello|hi|bonjour|bonsoir)\b|put you in touch|connect you (directly )?with greg|mettre (directement )?en relation|buy, rent or sell|acheter, louer ou vendre/i;

/**
 * Rien ne complète l'accueil en doublon : après sa question, ni salutation, ni
 * seconde mise en relation, ni seconde question. À une simple salutation, l'accueil
 * seul ; à une vraie demande, l'accueil puis la réponse.
 */
export function sansDoublonAccueil(reponse, recu) {
  const t = String(reponse ?? "");
  const m = FIN_ACCUEIL.exec(t);
  if (!m) return t;
  const fin = m.index + m[0].length;
  const suite = SALUT.test(String(recu ?? "").trim()) ? [] : t.slice(fin).split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p && !REDIT.test(p));
  return [t.slice(0, fin), ...suite].join("\n\n");
}
