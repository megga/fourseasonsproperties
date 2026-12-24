// Les paramètres d’Alix, rangés par parties avec un menu à gauche (maquette validée le 19.11.2026).
/* Les paramètres d'Alix : tout ce que MEGGA règle aujourd'hui, à portée de Greg. */
const ACTION = [["seule", "Seule"], ["oui", "Après mon oui"], ["jamais", "Jamais"]];
const PARAMETRES = [
  ["Ses réponses", [
    ["vocal", "Répondre en vocal à un vocal", "bascule"],
    ["ecrit", "Envoyer aussi le texte après un vocal", [["liens", "S’il contient un lien ou un numéro"], ["toujours", "Toujours"], ["jamais", "Jamais"]]],
    ["langue", "Langue avec Greg", [["auto", "Celle du message reçu"], ["fr", "Français"], ["en", "Anglais"]]],
    ["longueur", "Longueur des réponses écrites", [["courte", "Courte"], ["normale", "Normale"], ["detaillee", "Détaillée"]]],
    ["humeur", "S’accorder à l’humeur de Greg dans ses vocaux", "bascule"],
    ["reactions", "Réagir aux messages avec un émoji", "bascule"],
    ["attente", "Montrer qu’elle travaille quand une réponse prend du temps", "bascule"],
  ]],
  ["Sa voix", [
    ["voix", "Voix", [["eleven_v4", "ElevenLabs v4, avec intonations"], ["eleven_multilingual_v2", "ElevenLabs Multilingual v2"]]],
    ["vitesse", "Vitesse", [["0.8", "Lente"], ["0.9", "Posée"], ["1", "Normale"], ["1.1", "Rapide"]]],
    ["ton", "Ton", [["0.3", "Très expressif"], ["0.5", "Naturel"], ["0.7", "Posé"], ["1", "Très régulier"]]],
  ]],
  ["Les visiteurs des sites", [
    ["visiteurs", "Répondre aux visiteurs de Genève, Dubaï et Marbella", "bascule"],
    ["accueil", "Message d’accueil", "texte"],
  ]],
  ["Qui lui parle", [
    ["gestionnaires", "Gèrent les annonces par WhatsApp", "liste"],
    ["bloques", "Numéros bloqués", "liste"],
  ]],
  ["Son intelligence", [
    ["modele", "Modèle principal", [["claude-sonnet-5-5", "Claude Sonnet 5.5"], ["claude-opus-5-5", "Claude Opus 5.5"], ["claude-haiku-5-5", "Claude Haiku 5.5"]]],
    ["secours", "Modèle de secours", [["deepseek-v4-pro", "DeepSeek"], ["claude-haiku-5-5", "Claude Haiku 5.5"], ["aucun", "Aucun"]]],
    ["redaction", "Rédaction des annonces", [["gemini", "Gemini"], ["claude", "Claude"]]],
  ]],
  ["Ce qu’elle fait seule", [
    ["creer", "Créer une annonce", ACTION], ["modifier", "Modifier un texte ou un prix", ACTION], ["photos", "Ranger les photos", ACTION],
    ["masquer", "Masquer ou remettre une annonce", ACTION], ["retirer", "Supprimer une annonce", ACTION], ["prive", "Envoyer le mot de passe d’un bien privé", ACTION],
    ["fiche", "Faire la fiche PDF d’un bien", ACTION],
    ["formulaire", "Proposer le formulaire WhatsApp pour une nouvelle annonce", "bascule"],
    ["cartes", "Montrer les biens en cartes", [["10", "Jusqu’à 10 cartes"], ["5", "Jusqu’à 5 cartes"], ["0", "Jamais"]]],
  ]],
  ["Les partenaires", [
    ["partenaires", "Répondre aux partenaires de Greg", "bascule"],
    ["horsMarche", "Leur parler des biens hors marché", [["accord", "Avec l’accord de Greg"], ["oui", "Oui"], ["non", "Non"]]],
    ["dossier", "Avant d’envoyer un dossier", [["toujours", "Demander l’accord de Greg"], ["horsmarche", "Seulement hors marché"], ["jamais", "Envoyer directement"]]],
    ["budgetBas", "Budget accepté, au plus bas", [["70", "70 %"], ["80", "80 %"], ["90", "90 %"]]],
    ["budgetHaut", "Budget accepté, au plus haut", [["105", "105 %"], ["110", "110 %"], ["120", "120 %"]]],
    ["chambres", "Chambres en moins acceptées", [["0", "Aucune"], ["1", "Une"], ["2", "Deux"]]],
    ["surface", "Surface acceptée, au moins", [["75", "75 %"], ["85", "85 %"], ["95", "95 %"]]],
    ["partenairesListe", "Accès de chaque partenaire", "partenaires"],
  ]],
  ["Le suivi", [
    ["recherche", "Prévenir Greg quand un bien sert une recherche", [["direct", "Tout de suite"], ["jour", "Une fois par jour"], ["jamais", "Jamais"]]],
    ["demandes", "Transmettre les demandes du site", [["direct", "Tout de suite"], ["jour", "Une fois par jour"]]],
    ["bonjour", "Mot du matin", [["non", "Non"], ["07:30", "À 7 h 30"], ["08:00", "À 8 h"], ["09:00", "À 9 h"]]],
    ["veille", "Veille du marché", [["non", "Non"], ["jour", "Chaque jour"], ["semaine", "Chaque semaine"]]],
    ["calme", "Heures calmes, sans message à Greg", [["non", "Non"], ["22-7", "De 22 h à 7 h"], ["21-8", "De 21 h à 8 h"], ["20-9", "De 20 h à 9 h"]]],
  ]],
  ["Sa mémoire", [
    ["memoire", "Retenir ce que Greg lui demande de retenir", "bascule"],
    ["souvenirs", "Ce qu’elle a retenu", "liste"],
    ["rappels", "Rappels programmés", "liste"],
  ]],
];
// Les listes d'Alix : vides tant qu'elles ne sont pas lues chez Alix (lot 8), Greg seul gère les annonces aujourd'hui.
const LISTES = { gestionnaires: [{ nom: "Greg", tel: "" }], bloques: [], souvenirs: [], rappels: [], partenaires: [] };
const LISTE_INFO = { gestionnaires: ["Retirer", "Ajouter une personne", "Numéro de téléphone", "Personne d’autre que Greg."], bloques: ["Débloquer", "Bloquer un numéro", "Numéro à bloquer", "Aucun numéro bloqué."],
  souvenirs: ["Effacer", "Ajouter un souvenir", "Ce qu’Alix doit retenir", "Rien de retenu pour l’instant."], rappels: ["Annuler", "", "", "Aucun rappel programmé."],
  partenaires: ["Retirer", "Ajouter un partenaire", "Nom du partenaire", "Aucun partenaire."] };
const PARAM = { vocal: "oui", ecrit: "liens", langue: "auto", longueur: "normale", humeur: "oui", reactions: "oui", attente: "oui", voix: "eleven_v4", vitesse: "1", ton: "1",
  modele: "claude-sonnet-5-5", secours: "deepseek-v4-pro", redaction: "gemini", creer: "oui", modifier: "seule", photos: "seule", masquer: "seule", retirer: "oui", prive: "oui", fiche: "seule",
  formulaire: "oui", cartes: "10", partenaires: "oui", horsMarche: "accord", dossier: "toujours", budgetBas: "70", budgetHaut: "110", chambres: "1", surface: "85",
  recherche: "direct", demandes: "direct", bonjour: "08:00", veille: "non", memoire: "oui", visiteurs: "oui", calme: "non",
  accueil: "Bonjour, je suis Alix, l'assistante de Greg. Nous vous accompagnons dans vos projets d'achat, de location et de vente de biens de prestige à Genève, Dubaï, Marbella ainsi que dans les Alpes suisses et françaises.\n\nJe serais ravie de vous présenter une sélection de propriétés correspondant à vos attentes ou de vous mettre directement en relation avec Greg pour un échange personnalisé.\n\nSouhaitez-vous acheter, louer ou vendre un bien ?" };
// Les paramètres reliés à Alix (gestion/alix-reglages.mjs, lus par Alix avant chaque réponse) : la clé du serveur, la
// valeur envoyée, la valeur affichée. Les autres attendent leur code chez Alix : la page ne les montre pas (revue du
// 23.12.2026), un réglage ajouté ici y paraît.
const RELIES = {
  humeur: ["humeur", (v) => (v === "oui" ? "complice" : "aucune"), (x) => (x === "aucune" ? "non" : "oui")],
  reactions: ["reactions", (v) => v === "oui", (x) => (x ? "oui" : "non")],
  voix: ["voix_modele", (v) => v, (x) => x],
  vitesse: ["voix_vitesse", Number, String],
  ton: ["voix_stabilite", Number, String],
  modele: ["modele", (v) => v, (x) => x],
  secours: ["secours", (v) => (v === "aucun" ? null : v), (x) => (x == null ? "aucun" : x)],
  bonjour: ["bonjour", (v) => (v === "non" ? null : v), (x) => (x == null ? "non" : x)],
  accueil: ["accueil", (v) => v, (x) => x.fr],
};
function partiesReliees() { return PARAMETRES.map(([t, l]) => [t, l.filter(([k]) => RELIES[k])]).filter(([, l]) => l.length); }
// Les réglages déjà posés par Greg remplacent les valeurs de la version en service.
function lireParametres(reglages) {
  for (const [k, [cle, , depuis]] of Object.entries(RELIES)) if (reglages && cle in reglages) PARAM[k] = depuis(reglages[cle]);
}
function enregistrerParametre(k, v, el) {
  const avant = PARAM[k];
  PARAM[k] = v;
  if (!RELIES[k]) return toast(PAS_ENCORE);
  const [cle, vers] = RELIES[k];
  agir(() => caseSuit(el, API.reglerAlix({ [cle]: vers(v) })).catch((e) => { if (el) PARAM[k] = avant; throw e; }), (r) => { lireParametres(r.reglages); toast("Enregistré. Alix l’applique dès son prochain message."); });
}
// Un numéro des listes, lisible pour les comptes du panneau d'Alix (lot 6, décision 4) ; tel qu'il est rangé pour les autres.
const telVu = (t) => (allume("alix-panneau") ? telephone(t) || t : t);
function vueParametres() {
  if (!REGLAGES.admin) return `<h1 class="titre-page"><em>Paramètres</em></h1><div class="vide">Réservé à l’administrateur de l’agence.</div>`;
  const ajout = (k) => LISTE_INFO[k][1] ? `<button type="button" class="btn btn-blanc ajout-liste" data-a="liste-ajouter" data-k="${k}">${LISTE_INFO[k][1]}</button>` : "";
  const ligne = ([k, label, choix]) => choix === "texte"
    ? `<div class="param param-large"><label for="p-${k}">${label}</label><textarea class="saisie" id="p-${k}" data-c="p.${k}" rows="6">${esc(PARAM[k])}</textarea></div>`
    : choix === "liste"
    ? `<div class="param param-large"><span class="lab-param">${label}</span><div class="liste-param">${LISTES[k].length ? LISTES[k].map((x, i) => `<div class="element"><span>${typeof x === "string" ? esc(x) : `${esc(x.nom)}${x.tel ? `<span class="sous" style="display:inline;margin-left:var(--e2)">${esc(telVu(x.tel))}</span>` : ""}`}</span><button type="button" class="lien lien-rouge" data-a="liste-retirer" data-k="${k}" data-v="${i}">${LISTE_INFO[k][0]}</button></div>`).join("") : `<span class="non">${LISTE_INFO[k][3]}</span>`}${ajout(k)}</div></div>`
    : choix === "partenaires"
    ? `<div class="param param-large"><span class="lab-param">${label}</span><div class="liste-param">${LISTES.partenaires.map((x, i) => `<div class="element"><span>${esc(x.nom)}${x.agence ? `, ${esc(x.agence)}` : ""}${x.tel ? `<span class="sous">${esc(telVu(x.tel))}</span>` : ""}</span><select class="saisie" id="part-${i}" data-c="part.${i}" aria-label="Accès de ${esc(x.nom)}">${options(x.acces, [["tous", "Tous les biens"], ["sans", "Sans les biens hors marché"], ["bloque", "Bloqué"]])}</select><button type="button" class="lien lien-rouge" data-a="liste-retirer" data-k="partenaires" data-v="${i}">Retirer</button></div>`).join("")}${ajout("partenaires")}</div></div>`
    : `<div class="param"><label for="${choix === "bascule" ? "" : "p-" + k}">${label}</label>${choix === "bascule"
    ? `<div class="choix-groupe petit" role="group" aria-label="${label}">${[["oui", "Oui"], ["non", "Non"]].map(([v, l]) => `<button type="button" data-a="param" data-k="${k}" data-v="${v}" aria-pressed="${PARAM[k] === v}">${l}</button>`).join("")}</div>`
    : `<select class="saisie" id="p-${k}" data-c="p.${k}">${options(PARAM[k], choix)}</select>`}</div>`;
  const parties = partiesReliees(), i = parties[S.partie] ? S.partie : 0, [titre, l] = parties[i];
  return `<h1 class="titre-page"><em>Paramètres</em></h1>
  <div class="parametres">
    <nav class="menu-parametres" aria-label="Parties des paramètres">${parties.map(([t], k) => `<button type="button" data-a="partie" data-v="${k}"${k === i ? ' aria-current="page"' : ""}>${t}</button>`).join("")}</nav>
    <section><h2 class="grand">${titre}</h2>${l.map(ligne).join("")}</section>
  </div>`;
}
