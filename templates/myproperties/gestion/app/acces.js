// Les accès aux sites (Greg, vocal du 06.12.2026) : un identifiant et un mot de passe par personne, pour Genève,
// Marbella et Dubaï ; permanent, 24 heures, 7 jours ou jusqu'à une date ; combien de fois et quand chacune entre ;
// relire ou changer son mot de passe, révoquer, supprimer. Le mot de passe commun de chaque site fermé reste un
// secours, que Greg coupe ici. Le serveur : gestion/personnes.mjs. Administrateur seulement.

const ACCES = { donnees: null, erreur: "", charge: false, ouvert: null, form: null, tri: "recent" };
const JOUR = 24 * 3600;
const ETAT_NOM = { expiree: "Expiré", revoquee: "Révoqué" };
const DUREES = [["permanent", "Permanent"], ["24h", "24 h"], ["7j", "7 jours"], ["date", "Date précise"]];

// Le générateur des accès, le même que celui du serveur (genererMotDePasseAcces) : 16 signes parmi 32, 80 bits.
const SIGNES_ACCES = "abcdefghijkmnpqrstuvwxyz23456789";
const genererMdpAcces = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (o) => SIGNES_ACCES[o % 32]).join("").replace(/(.{4})(?=.)/g, "$1-");

function chargerAcces(force = false) {
  if (ACCES.charge && !force) return;
  ACCES.charge = true;
  API.personnes().then((r) => {
    const premier = !ACCES.donnees; ACCES.donnees = r; ACCES.erreur = "";
    for (const [s, actif] of Object.entries(r.commun || {})) if (REGLAGES.sites[s]) REGLAGES.sites[s].commun = actif;
    if (S.vue === "acces") { if (premier) fondre("#vue .rech-item, #vue .vide"); rendreGarder(); } })
    .catch((e) => { ACCES.erreur = e.message; ACCES.donnees = ACCES.donnees || { personnes: [], commun: {} }; if (S.vue === "acces") rendreGarder(); });
}
// La liste se relit à chaque arrivée sur la page : une entrée sur un site, un accès créé par Alix.
const allerAvantAcces = A.aller;
A.aller = (v, el) => { if (v === "acces") ACCES.charge = false; allerAvantAcces(v, el); };

// Une date en secondes, en « 2026-12-13 » local, pour dateLongue et le champ date.
const isoLocal = (t) => { const d = new Date(t * 1000), z = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
// Le champ date : la fin de ce jour-là, à l'heure de l'appareil.
const finDuJour = (iso) => { const [a, m, j] = String(iso).split("-").map(Number); return a ? Math.floor(new Date(a, m - 1, j, 23, 59, 59).getTime() / 1000) : NaN; };
const sitesTexte = (sites) => SITES.filter(([s]) => sites.includes(s)).map(([, n]) => n).join(", ");
// L'heure de fin, sauf pour une fin de journée (une date précise ferme à 23 h 59) : « à 15 h 36 », comme ailleurs.
const heureDeFin = (t) => { const d = new Date(t * 1000), z = (n) => String(n).padStart(2, "0"); return d.getHours() === 23 && d.getMinutes() === 59 ? "" : ` à ${z(d.getHours())} h ${z(d.getMinutes())}`; };
const echeanceTexte = (p) => p.etat !== "active" ? ETAT_NOM[p.etat] : p.type === "permanent" ? "Permanent" : "Jusqu’au " + dateLongue(isoLocal(p.echeance)) + heureDeFin(p.echeance);
const nomDeSite = (s) => NOM_SITE[s] || s;

function vueAcces() {
  if (!REGLAGES.admin) return `<h1 class="titre-page"><em>Accès</em></h1><div class="vide">Réservé à l’administrateur de l’agence.</div>`;
  chargerAcces();
  const d = ACCES.donnees;
  const tete = `<div class="contacts-tete"><h1 class="titre-page"><em>Accès</em></h1><button type="button" class="btn contacts-nouveau" data-a="acces-form" aria-label="Nouvel accès"><span class="plus-signe">+</span><span class="plus-mot">Nouveau</span></button></div>`;
  if (!d) return tete;
  if (ACCES.erreur && !d.personnes.length) return tete + `<div class="vide">${esc(ACCES.erreur)}</div>`;
  // Sans ACCES_SECRET, les accès nominatifs n'ouvrent rien : la page le dit, au-dessus de la liste.
  const alerte = d.erreur ? `<div class="vide">${esc(d.erreur)}</div>` : "";
  const lignes = accesTries().map((p) => {
    const o = ACCES.ouvert === p.id, [premiere, ...suite] = p.recentes;
    const derniere = p.derniere ? "Dernière connexion le " + heure(p.derniere) + (premiere ? ", " + nomDeSite(premiere[1]) : "") : "Jamais connecté";
    return `<div class="rech-item"><button type="button" class="rech-tete" data-a="acces-deplier" data-v="${p.id}" aria-expanded="${o}"><span style="min-width:0"><span class="rech-nom">${esc(p.nom)}</span><span class="sous">${esc(p.identifiant)}, ${esc(sitesTexte(p.sites))}, ${esc(echeanceTexte(p))}</span><span class="sous">${esc(derniere)}</span>${p.biens ? `<span class="sous">${esc(ouvertsTexte(p))}</span>` : ""}</span>${p.connexions ? `<span class="puce">${pluriel(p.connexions, "connexion", "connexions")}</span>` : ""}</button>
      ${o ? `<div class="rech-corps">${p.sept !== p.connexions ? `<div class="sous">${pluriel(p.sept, "connexion", "connexions")} ces 7 derniers jours</div>` : ""}
        ${suite.map(([t, s]) => `<div class="sous">${heure(t)}, ${esc(nomDeSite(s))}</div>`).join("")}
        <div class="rech-actions acces-actions">${p.etat === "revoquee" ? `<button type="button" class="btn" data-a="acces-retablir" data-v="${p.id}">Rétablir</button>`
          : `<button type="button" class="btn" data-a="acces-voir" data-v="${p.id}">Mot de passe</button><button type="button" class="btn btn-blanc" data-a="acces-biens" data-v="${p.id}">Biens</button><button type="button" class="btn btn-blanc" data-a="acces-form" data-v="${p.id}">Modifier</button>${p.etat === "active" ? `<button type="button" class="btn btn-blanc" data-a="acces-fermer-sessions" data-v="${p.id}">Fermer les sessions</button>` : ""}<button type="button" class="btn btn-blanc" data-a="acces-revoquer" data-v="${p.id}">Révoquer</button>`}
          <button type="button" class="btn btn-blanc" data-a="acces-effacer" data-v="${p.id}">Supprimer</button></div></div>` : ""}</div>`;
  }).join("");
  // Le mot de passe commun ne sert qu'à un site fermé. Coupé sans accès actif, le site ne s'ouvre plus à personne : dit.
  const fermes = SITES.filter(([s]) => !REGLAGES.sites[s]?.ouvert);
  const actif = (s) => d.personnes.some((p) => p.etat === "active" && p.sites.includes(s));
  const commun = fermes.map(([s, nom]) => `<div class="site-reglage"><div class="site-nom"><b>${nom}</b>${d.commun[s] === false && !actif(s) ? `<span class="sous">Aucun accès actif</span>` : ""}</div>
    <div class="choix-groupe" role="group" aria-label="Mot de passe commun de ${nom}">${[["oui", "Actif"], ["non", "Coupé"]].map(([k, l]) => `<button type="button" data-a="acces-commun" data-k="${s}" data-v="${k}" aria-pressed="${(d.commun[s] !== false ? "oui" : "non") === k}">${l}</button>`).join("")}</div></div>`).join("");
  const tri = d.personnes.length > 1 ? `<div class="contacts-barre acces-barre"><button type="button" class="btn btn-blanc contacts-trier" data-a="acces-trier">Trier</button>
    <select id="acces-tri" class="contacts-tri" aria-label="Trier">${options(ACCES.tri, TRIS_ACCES)}</select></div>` : "";
  return `${tete}${alerte}${tri}${lignes || (alerte ? "" : `<div class="vide">Aucun accès.</div>`)}
    ${visitesAcces(d.visites)}
    ${commun ? `<div class="section">Mot de passe commun</div>${commun}` : ""}`;
}

// Les visites de chaque site (Julien, 21.12.2026) : les pages vues aujourd'hui, sur 7 et sur 30 jours, et une barre
// par jour sur 30 jours. Le serveur compte (gestion/compteurs.mjs, _worker.js) ; sans ses chiffres, rien ne s'affiche.
const JOURS_VISITES = 30;
// Les 30 jours, du plus ancien à aujourd'hui (« 2026-12-21 », le jour de Genève donné par le serveur).
const joursVisites = (aujourdhui) => {
  const [a, m, j] = String(aujourdhui).split("-").map(Number);
  return Array.from({ length: JOURS_VISITES }, (_, i) => new Date(Date.UTC(a, m - 1, j - (JOURS_VISITES - 1 - i))).toISOString().slice(0, 10));
};
const jourCourt = (iso) => iso.slice(8, 10) + "." + iso.slice(5, 7);
function visitesAcces(v) {
  if (!v || !v.jour || !v.sites) return "";
  const jours = joursVisites(v.jour);
  const cartes = SITES.map(([s, nom]) => {
    const vues = jours.map((j) => Number(v.sites[s]?.[j]) || 0);
    const somme = (n) => vues.slice(-n).reduce((a, b) => a + b, 0);
    const haut = Math.max(...vues, 1);
    const barres = jours.map((j, i) => `<span class="v-jour${i < 6 ? " v-debut" : i > JOURS_VISITES - 7 ? " v-fin" : ""}" data-info="${jourCourt(j)}, ${pluriel(vues[i], "vue", "vues")}"><i style="height:${vues[i] ? Math.max(4, Math.round((vues[i] / haut) * 100)) : 0}%"></i></span>`).join("");
    const lignes = jours.map((j, i) => `<tr><th scope="row">${jourCourt(j)}</th><td>${vues[i]}</td></tr>`).join("");
    return `<div class="visite"><b class="visite-site">${nom}</b>
      <div class="visite-chiffres">${[[1, "Aujourd’hui"], [7, "7 jours"], [JOURS_VISITES, "30 jours"]].map(([n, l]) => `<div><span class="visite-n num">${somme(n)}</span><span class="sous">${l}</span></div>`).join("")}</div>
      <div class="visite-barres" aria-hidden="true" ontouchstart="">${barres}</div>
      <div class="visite-axe sous num" aria-hidden="true"><span>${jourCourt(jours[0])}</span><span>${jourCourt(jours[JOURS_VISITES - 1])}</span></div>
      <table class="lecteur-seul"><caption>${nom}</caption><thead><tr><th scope="col">Jour</th><th scope="col">Vues</th></tr></thead><tbody>${lignes}</tbody></table></div>`;
  }).join("");
  return `<div class="section">Visites</div><div class="visites">${cartes}</div>`;
}

// Le tri des accès (Greg, vocal du 10.12.2026), comme celui des clients : le dernier accès créé d'abord, ou l'ordre
// alphabétique ; à côté de la liste, ou dans la feuille « Trier » sur téléphone. Les accès révoqués ou expirés restent
// en bas. Un accès créé avant que la date de création soit gardée passe après les autres. La dernière connexion, sur
// l'un des trois sites, d'abord (Greg, 14.12.2026) : qui ne s'est jamais connecté passe après.
const TRIS_ACCES = [...TRIS_CONTACTS.slice(0, 1), ["connexion", "Dernière connexion"], ...TRIS_CONTACTS.slice(1)];
function accesTries() {
  const actif = (p) => (p.etat === "active" ? 0 : 1), parNom = (a, b) => a.nom.localeCompare(b.nom, "fr");
  const ordre = { recent: (a, b) => (b.cree || 0) - (a.cree || 0), connexion: (a, b) => (b.derniere || 0) - (a.derniere || 0) }[ACCES.tri];
  return [...ACCES.donnees.personnes].sort((a, b) => actif(a) - actif(b) || (ordre ? ordre(a, b) : 0) || parNom(a, b));
}
const afficherAcces = () => `Afficher ${pluriel(ACCES.donnees?.personnes.length || 0, "accès", "accès")}`;
document.addEventListener("change", (ev) => {
  if (ev.target.id !== "acces-tri" && ev.target.id !== "at-tri") return;
  ACCES.tri = ev.target.value;
  if (S.vue === "acces") rendreGarder();
});

// La fenêtre d'un accès : créer (avec son mot de passe) ou modifier (prénom, nom, identifiant, sites, durée). Prénom,
// nom et identifiant à part, et l'identifiant se corrige (Greg, 09.12.2026).
function fenetreAccesForm(p) {
  const f = ACCES.form;
  const dates = f.duree === "date" ? `<div class="champ c2"><label for="p-echeance">Expire le</label><input class="saisie" type="date" id="p-echeance" value="${esc(f.echeance)}" min="${isoLocal(Date.now() / 1000 + JOUR)}"></div>` : "";
  // L'identifiant a son champ : plus de sous-titre qui le répète. Sur téléphone, Prénom et Nom côte à côte : la fenêtre
  // reste au-dessus de la barre du bas.
  fenetre({ titre: p ? "Modifier l’accès" : "Nouvel accès", cls: "fenetre-acces",
    corps: `${champP("p-prenom", "Prénom", f.prenom, "c2 duo")}${champP("p-nom", "Nom", f.nom, "c2 duo")}${champP("p-identifiant", "Identifiant", f.identifiant, "c4")}
      ${p ? "" : `<div class="champ c4"><label for="p-mdp">Mot de passe</label><div class="code code-acces"><input class="saisie" id="p-mdp" value="${esc(f.mdp)}" spellcheck="false" autocomplete="off"><button type="button" class="btn btn-blanc" data-a="acces-generer">Générer</button></div></div>`}
      <div class="champ c4"><span class="lab">Sites</span><div class="choix-groupe">${SITES.map(([s, n]) => `<button type="button" data-a="acces-site" data-v="${s}" aria-pressed="${f.sites.includes(s)}">${n}</button>`).join("")}</div></div>
      <div class="champ c4"><span class="lab">Durée</span><div class="choix-groupe">${DUREES.map(([k, l]) => `<button type="button" data-a="acces-duree" data-v="${k}" aria-pressed="${f.duree === k}">${l}</button>`).join("")}</div></div>${dates}`,
    pied: `<span class="manque au-dessus" id="manque" role="status"></span>${btnAnnuler}<button type="button" class="btn" data-a="acces-ok" data-v="${p ? p.id : ""}">${p ? "Enregistrer" : "Créer"}</button>` });
}
// Ce qu'on a saisi reste quand la fenêtre se redessine (un site, la durée).
function garderSaisie() {
  const f = ACCES.form, val = (id) => ($("#" + id) ? $("#" + id).value : null);
  for (const [k, id] of [["prenom", "p-prenom"], ["nom", "p-nom"], ["identifiant", "p-identifiant"], ["mdp", "p-mdp"], ["echeance", "p-echeance"]]) { const v = val(id); if (v != null) f[k] = v; }
}
// L'échéance choisie, en secondes : null pour un accès permanent, NaN si la date manque.
function echeanceChoisie(f) {
  const t = Math.floor(Date.now() / 1000);
  return { permanent: null, "24h": t + JOUR, "7j": t + 7 * JOUR, date: finDuJour(f.echeance) }[f.duree];
}
const accesDe = (id) => (ACCES.donnees?.personnes || []).find((p) => p.id === id);
// Le mot de passe d'un accès, à copier avec les adresses des sites et l'identifiant, en anglais comme la page d'entrée.
function fenetreTransmettre(p, mdp) {
  ACCES.transmettre = [...SITES.filter(([s]) => p.sites.includes(s)).map(([s]) => new URL(LIEN_SITE[s]).origin), "Username: " + p.identifiant, "Password: " + mdp].join("\n");
  fenetre({ titre: esc(p.nom), sous: p.identifiant,
    corps: `<div class="champ c4"><label for="p-montre">Mot de passe</label><div class="code code-acces"><input class="saisie" id="p-montre" value="${esc(mdp)}" readonly spellcheck="false"><button type="button" class="btn" data-a="acces-copier">Copier</button></div></div>`,
    pied: `<button type="button" class="btn btn-blanc" data-a="acces-mdp" data-v="${p.id}">Changer</button><button type="button" class="btn" data-a="fermer">Terminé</button>` });
}
function remplacerAcces(p) {
  const l = ACCES.donnees.personnes, i = l.findIndex((x) => x.id === p.id);
  if (i >= 0) l[i] = p; else l.unshift(p);
}

// Les biens qu'un accès ouvre (Greg, vocal du 09.12.2026, format dans acces/personnes.json, gestion/personnes.mjs) :
// `biens` null ouvre tout ; sinon chaque bien suit sa règle dans `liste`, ou `autres` (un bien neuf, avant qu'on
// réponde). Un bien bloqué : sa carte avec un cadenas ou masquée, la photo floutée ou non, le texte caché ou non, et le
// mot de passe du bien (celui du verrou, brûlé après usage) qui l'ouvre ou non pour cette personne. Une carte masquée
// n'a pas d'autre réglage : sa fiche ne s'ouvre pas pour la personne (gestion/personnes.mjs, ouvreParMotDePasse).
const BLOCAGE = { carte: "cadenas", flou: false, texte: true, mdp: true };
// Une règle lue : un bloc illisible reste bloqué, jamais rouvert par erreur.
const regleNette = (r) => r === "ouvert" ? "ouvert" : r && typeof r === "object"
  ? { carte: r.carte === "masquee" ? "masquee" : "cadenas", flou: r.flou === true, texte: r.texte !== false, mdp: r.mdp !== false } : { ...BLOCAGE };
const memeRegle = (a, b) => a === "ouvert" || b === "ouvert" ? a === b : ["carte", "flou", "texte", "mdp"].every((k) => a[k] === b[k]);
const regleDe = (biens, slug) => biens ? regleNette(biens.liste?.[slug] ?? biens.autres) : "ouvert";
// Les biens d'un accès : ceux de ses sites, sans les mandats hors marché (leur propre mot de passe) ni les archivés.
const ORDRE_SITE = Object.fromEntries(SITES.map(([s], i) => [s, i]));
const biensDeLAcces = (p) => BIENS.filter((b) => p.sites.includes(b.site) && b.statut !== "privee" && b.statut !== "archivee")
  .sort((a, b) => ORDRE_SITE[a.site] - ORDRE_SITE[b.site] || b.ordre - a.ordre);
function ouvertsTexte(p, biens = p.biens) {
  const l = biensDeLAcces(p), n = l.filter((b) => regleDe(biens, b.slug) === "ouvert").length;
  return (n ? pluriel(n, "bien ouvert", "biens ouverts") : "Aucun bien ouvert") + " sur " + l.length;
}

// Les vignettes floues des cartes (16 px de large, JPEG), calculées ici depuis la photo de la carte et rangées par le
// serveur dans acces/flous.json : les sites ne servent jamais la photo nette d'une carte floutée. Celles déjà envoyées
// depuis l'ouverture de la gestion ne repartent pas.
const FLOUS = new Set();
const NOM_IMAGE = /^[A-Za-z0-9._-]{1,200}$/, DATA_FLOU = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,4000}$/;
const nomImage = (src) => { try { return decodeURIComponent(String(src).replace(/^images\//, "")); } catch (e) { return ""; } };
const vignetteFloue = (src) => new Promise((ok) => {
  const i = new Image();
  i.onload = () => {
    try {
      const c = document.createElement("canvas");
      c.width = 16; c.height = Math.max(1, Math.min(32, Math.round(16 * i.naturalHeight / i.naturalWidth)));
      c.getContext("2d").drawImage(i, 0, 0, c.width, c.height);
      const d = c.toDataURL("image/jpeg", 0.7);
      ok(DATA_FLOU.test(d) ? d : "");
    } catch (e) { ok(""); }
  };
  i.onerror = () => ok("");
  i.src = src;
});
// Avant d'enregistrer : la vignette de chaque bien flouté qui n'en a pas encore. Un échec n'empêche pas l'envoi des
// règles ; sans vignette, le site montre la carte sans photo.
async function envoyerFlous(paires) {
  const noms = new Map();
  for (const [b, r] of paires) {
    const src = vignette(b), nom = nomImage(src);
    if (r !== "ouvert" && r.carte === "cadenas" && r.flou && src && NOM_IMAGE.test(nom) && !FLOUS.has(nom)) noms.set(nom, src);
  }
  const flous = {}, l = [...noms];
  for (let i = 0; i < l.length; i += 6) {
    const lot = await Promise.all(l.slice(i, i + 6).map(([, src]) => vignetteFloue(src)));
    lot.forEach((d, k) => { if (d) flous[l[i + k][0]] = d; });
  }
  if (!Object.keys(flous).length) return;
  try { await API.flous(flous); Object.keys(flous).forEach((n) => FLOUS.add(n)); } catch (e) {}
}

// La fenêtre Biens : en tête, combien sont ouverts, « Tout ouvrir », « Tout bloquer » et la recherche ; puis les biens,
// dans une liste qui défile seule. Un geste ne redessine que la liste, qui garde sa place.
const PRESSE = (v) => `aria-pressed="${!!v}"`;
function ligneBienAcces(b, r) {
  const bouton = (a, v, l, on) => `<button type="button" data-a="${a}" data-k="${esc(b.slug)}" data-v="${v}" ${PRESSE(on)}>${l}</button>`;
  return `<div class="bien-acces">
    <div class="bien-acces-tete"><span class="bien-acces-photo">${photo(vignette(b))}</span><span class="bien-acces-texte"><span class="bien-acces-titre">${esc(b.titre)}</span><span class="sous">${esc([lieu(b), b.ref && "Réf. " + b.ref].filter(Boolean).join(", "))}</span></span>
      <div class="choix-groupe petit" role="group" aria-label="${esc(b.titre)}">${bouton("biens-etat", "ouvert", "Ouvert", r === "ouvert")}${bouton("biens-etat", "bloque", "Bloqué", r !== "ouvert")}</div></div>
    ${r === "ouvert" ? "" : `<div class="bien-acces-reglages">
      <div class="choix-groupe petit" role="group" aria-label="Carte">${bouton("biens-carte", "cadenas", "Carte avec cadenas", r.carte === "cadenas")}${bouton("biens-carte", "masquee", "Carte masquée", r.carte === "masquee")}</div>
      ${r.carte === "cadenas" ? `<div class="choix-groupe petit" role="group" aria-label="Réglages">${bouton("biens-bascule", "flou", "Photo floutée", r.flou)}${bouton("biens-bascule", "texte", "Texte caché", !r.texte)}${bouton("biens-bascule", "mdp", "Mot de passe du bien", r.mdp)}</div>` : ""}</div>`}
  </div>`;
}
function listeBiensAcces() {
  const e = ACCES.biens, p = accesDe(e.id), q = plat(e.q).trim(), plusieurs = new Set(p.sites).size > 1;
  let site = "";
  const l = biensDeLAcces(p).filter((b) => !q || plat([b.titre, b.commune, b.quartier, b.ref].join(" ")).includes(q));
  if (!l.length) return `<div class="sous biens-rien">Aucun bien.</div>`;
  return l.map((b) => {
    const tete = plusieurs && b.site !== site ? `<div class="biens-site">${NOM_SITE[b.site]}</div>` : "";
    site = b.site;
    return tete + ligneBienAcces(b, regleDe(e, b.slug));
  }).join("");
}
function fenetreBiens() {
  const e = ACCES.biens, p = accesDe(e.id);
  fenetre({ titre: "Biens", sous: p.nom, cls: "fenetre-biens",
    corps: `<div class="biens-tete c4"><span class="sous" id="biens-compte" role="status">${esc(ouvertsTexte(p, e))}</span><span class="biens-tout"><button type="button" class="btn btn-blanc" data-a="biens-tout" data-v="ouvrir">Tout ouvrir</button><button type="button" class="btn btn-blanc" data-a="biens-tout" data-v="bloquer">Tout bloquer</button></span></div>
      <input class="saisie c4" id="biens-q" type="search" value="${esc(e.q)}" placeholder="Chercher" aria-label="Chercher un bien" autocomplete="off">
      <div class="biens-liste c4" id="biens-liste">${listeBiensAcces()}</div>`,
    pied: `${btnAnnuler}<button type="button" class="btn" data-a="biens-ok">Enregistrer</button>` });
  // Au doigt, le clavier ne s'ouvre pas tout seul sur la recherche.
  if (TACTILE) document.activeElement?.blur();
}
function redessinerBiens() {
  const l = $("#biens-liste");
  if (!l || !ACCES.biens) return;
  const y = l.scrollTop;
  l.innerHTML = listeBiensAcces(); l.scrollTop = y;
  marquerPhotos(l);
  $("#biens-compte").textContent = ouvertsTexte(accesDe(ACCES.biens.id), ACCES.biens);
}
// Un bien prend la règle choisie ; s'il retombe sur celle des autres, il quitte la liste.
function poserRegle(slug, r) {
  const e = ACCES.biens;
  if (memeRegle(r, e.autres)) delete e.liste[slug]; else e.liste[slug] = r;
  redessinerBiens();
}
document.addEventListener("input", (ev) => { if (ev.target.id === "biens-q" && ACCES.biens) { ACCES.biens.q = ev.target.value; redessinerBiens(); } });
// Après un enregistrement : les mots de passe des biens bloqués (le serveur en crée un pour ceux qui l'acceptent).
const relireCles = () => API.acces().then((a) => { if (a && lireAccesBiens(a) && $("#voile").hidden) rendreGarder(); }).catch(() => {});

// À la création d'un bien (actions.js, creer-confirme) : chaque accès actif qui a une liste et ouvre le site du bien dit
// s'il l'ouvre, préchoisi d'après ses « autres ». « Plus tard » ne change rien : le bien suit « autres ».
function questionNouveauBien(b) {
  if (!REGLAGES.admin || !b || b.statut === "privee" || b.statut === "archivee") return;
  API.personnes().then((r) => {
    ACCES.donnees = r;
    const qui = r.personnes.filter((p) => p.biens && p.etat === "active" && p.sites.includes(b.site));
    if (!qui.length || !$("#voile").hidden || !bienDe(b.slug)) return;
    ACCES.nouveau = { slug: b.slug, choix: Object.fromEntries(qui.map((p) => [p.id, regleDe(p.biens, b.slug) === "ouvert" ? "ouvert" : "bloque"])) };
    fenetre({ titre: "Accès à ce bien", sous: b.titre, cls: "fenetre-biens",
      corps: `<div class="biens-liste c4">${qui.map((p) => `<div class="bien-acces"><div class="bien-acces-tete"><span class="bien-acces-texte"><span class="bien-acces-titre">${esc(p.nom)}</span><span class="sous">${esc(p.identifiant)}</span></span>
        <div class="choix-groupe petit" role="group" aria-label="${esc(p.nom)}">${[["ouvert", "Ouvert"], ["bloque", "Bloqué"]].map(([k, l]) => `<button type="button" data-a="nouveau-choix" data-k="${p.id}" data-v="${k}" ${PRESSE(ACCES.nouveau.choix[p.id] === k)}>${l}</button>`).join("")}</div></div></div>`).join("")}</div>`,
      pied: `<button type="button" class="btn btn-blanc" data-a="annuler-fen">Plus tard</button><button type="button" class="btn" data-a="nouveau-ok">Enregistrer</button>` });
  }).catch(() => {});
}

Object.assign(A, {
  "acces-biens": (v) => {
    const p = accesDe(v);
    if (!p) return;
    ACCES.biens = { id: v, q: "", autres: p.biens ? regleNette(p.biens.autres) : "ouvert",
      liste: p.biens ? Object.fromEntries(Object.entries(p.biens.liste || {}).map(([k, r]) => [k, regleNette(r)])) : {} };
    fenetreBiens();
  },
  "biens-tout": (v) => { Object.assign(ACCES.biens, { autres: v === "ouvrir" ? "ouvert" : { ...BLOCAGE }, liste: {} }); redessinerBiens(); },
  "biens-etat": (v, el) => {
    const slug = el.dataset.k, e = ACCES.biens, r = regleDe(e, slug);
    if ((r === "ouvert") === (v === "ouvert")) return;
    poserRegle(slug, v === "ouvert" ? "ouvert" : e.autres !== "ouvert" ? { ...e.autres } : { ...BLOCAGE });
  },
  "biens-carte": (v, el) => { const slug = el.dataset.k; poserRegle(slug, { ...regleDe(ACCES.biens, slug), carte: v }); },
  "biens-bascule": (v, el) => { const slug = el.dataset.k, r = regleDe(ACCES.biens, slug); poserRegle(slug, { ...r, [v]: !r[v] }); },
  "biens-ok": () => {
    const e = ACCES.biens, p = accesDe(e.id);
    const liste = Object.fromEntries(Object.entries(e.liste).filter(([, r]) => !memeRegle(r, e.autres)));
    const biens = e.autres === "ouvert" && !Object.keys(liste).length ? null : { autres: e.autres, liste };
    agir(async () => {
      if (biens) await envoyerFlous(biensDeLAcces(p).map((b) => [b, regleDe(biens, b.slug)]));
      return API.biensPersonne(e.id, biens);
    }, (r) => { remplacerAcces(r.personne); ACCES.biens = null; fermer(); rendreGarder(); toast("Biens enregistrés."); relireCles(); });
  },
  "nouveau-choix": (v, el) => {
    ACCES.nouveau.choix[el.dataset.k] = v;
    el.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.v === v));
  },
  "nouveau-ok": () => {
    const n = ACCES.nouveau, b = bienDe(n.slug);
    agir(async () => {
      const regles = [];
      for (const [id, c] of Object.entries(n.choix)) {
        const p = accesDe(id), autres = p?.biens ? regleNette(p.biens.autres) : "ouvert";
        const regle = c === "ouvert" ? "ouvert" : autres !== "ouvert" ? autres : { ...BLOCAGE };
        if (b) regles.push([b, regle]);
        remplacerAcces((await API.regleBien(id, n.slug, regle)).personne);
      }
      if (regles.length) await envoyerFlous(regles);
    }, () => { ACCES.nouveau = null; fermer(); rendreGarder(); toast("Accès enregistrés."); relireCles(); });
  },
  "acces-trier": () => fenetre({ titre: "Trier", cls: "feuille", corps: `<div class="champ c4 filtres-feuille"><select class="saisie" id="at-tri" aria-label="Trier">${options(ACCES.tri, TRIS_ACCES)}</select></div>`,
    pied: `<button type="button" class="btn" data-a="fermer">${afficherAcces()}</button>` }),
  "acces-deplier": (v) => { ACCES.ouvert = ACCES.ouvert === v ? null : v; rendreGarder(); anim(".rech-corps > *", { opacity: [0, 1], y: [-10, 0] }, { ...DOUX, delay: echelonne(0.04) }); },
  "acces-form": (v) => {
    const p = v ? accesDe(v) : null;
    const septJours = isoLocal(Date.now() / 1000 + 7 * JOUR);
    // Un accès d'avant n'a que son nom entier : il reste dans Nom.
    ACCES.form = p ? { id: p.id, prenom: p.prenom || "", nom: p.famille ?? p.nom, identifiant: p.identifiant, sites: [...p.sites], duree: p.echeance ? "date" : "permanent", echeance: p.echeance ? isoLocal(p.echeance) : septJours }
      : { prenom: "", nom: "", identifiant: "", mdp: genererMdpAcces(), sites: SITES.map(([s]) => s), duree: "permanent", echeance: septJours };
    if (p) ACCES.form.depart = { duree: ACCES.form.duree, echeance: ACCES.form.echeance };
    fenetreAccesForm(p);
    if (!p) $("#p-prenom").focus();
  },
  "acces-generer": () => { $("#p-mdp").value = genererMdpAcces(); },
  "acces-site": (v, el) => {
    const l = ACCES.form.sites, i = l.indexOf(v);
    if (i >= 0) l.splice(i, 1); else l.push(v);
    el.setAttribute("aria-pressed", i < 0);
  },
  "acces-duree": (v) => { garderSaisie(); ACCES.form.duree = v; fenetreAccesForm(accesDe(ACCES.form.id)); },
  "acces-ok": (v) => {
    garderSaisie();
    const f = ACCES.form, echeance = echeanceChoisie(f);
    const manque = [!f.prenom.trim() && !f.nom.trim() && "le nom", !v && !String(f.identifiant || "").trim() && "l’identifiant", !f.sites.length && "un site", f.duree === "date" && !echeance && "la date"].filter(Boolean);
    if (manque.length) return ($("#manque").textContent = "Il manque " + manque.join(", ").replace(/, ([^,]*)$/, " et $1") + ".");
    if (!v && String(f.mdp).trim().length < 12) return ($("#manque").textContent = "Douze caractères au moins pour le mot de passe.");
    const corps = { prenom: f.prenom.trim(), nom: f.nom.trim(), sites: f.sites };
    // Une modification n'envoie l'échéance que si elle change : renommer un accès expiré reste possible.
    if (!v || f.duree !== f.depart.duree || (f.duree === "date" && f.echeance !== f.depart.echeance)) corps.echeance = echeance;
    if (!v) Object.assign(corps, { identifiant: f.identifiant.trim(), motDePasse: f.mdp });
    else if (f.identifiant.trim() && f.identifiant.trim() !== accesDe(v)?.identifiant) corps.identifiant = f.identifiant.trim();
    agir(() => v ? API.modifierPersonne(v, corps) : API.creerPersonne(corps), (r) => {
      remplacerAcces(r.personne); ACCES.ouvert = r.personne.id; rendreGarder();
      if (v) { fermer(); toast("Accès enregistré."); } else fenetreTransmettre(r.personne, f.mdp);
    });
  },
  // Le mot de passe se relit (coffre de la gestion) pour être redonné.
  "acces-voir": (v) => agir(() => API.motDePassePersonne(v), (r) => fenetreTransmettre(accesDe(v), r.motDePasse)),
  "acces-mdp": (v) => fenetre({ titre: "Changer le mot de passe", sous: accesDe(v).nom,
    corps: `<div class="champ c4"><label for="p-mdp">Mot de passe</label><div class="code code-acces"><input class="saisie" id="p-mdp" value="${esc(genererMdpAcces())}" spellcheck="false" autocomplete="off"><button type="button" class="btn btn-blanc" data-a="acces-generer">Générer</button></div></div>`,
    pied: `<span class="manque au-dessus" id="manque" role="status"></span>${btnAnnuler}<button type="button" class="btn" data-a="acces-mdp-ok" data-v="${v}">Changer</button>` }),
  "acces-mdp-ok": (v) => {
    const mdp = $("#p-mdp").value;
    if (mdp.trim().length < 12) return ($("#manque").textContent = "Douze caractères au moins pour le mot de passe.");
    agir(() => API.modifierPersonne(v, { motDePasse: mdp }), (r) => { remplacerAcces(r.personne); rendreGarder(); fenetreTransmettre(r.personne, mdp); });
  },
  "acces-copier": () => copier(ACCES.transmettre || "", "Copié."),
  "acces-revoquer": (v) => fenetre({ titre: "Révoquer cet accès ?", sous: accesDe(v).nom, pied: `${btnAnnuler}<button type="button" class="btn btn-rouge" data-a="acces-revoquer-ok" data-v="${v}">Révoquer</button>` }),
  // Un refus (le dernier accès permanent d'un site coupé) ferme d'abord la confirmation : il ne reste pas derrière.
  "acces-revoquer-ok": (v) => agir(() => API.modifierPersonne(v, { revoque: true }).catch((e) => { fermer(); throw e; }), (r) => { remplacerAcces(r.personne); fermer(); rendreGarder(); toast("Accès révoqué."); }),
  // Tous les cookies de l'accès coupés, sur tous les appareils : le mot de passe et l'identifiant restent (personnes.mjs).
  "acces-fermer-sessions": (v) => fenetre({ titre: "Fermer les sessions ?", sous: accesDe(v).nom, pied: `${btnAnnuler}<button type="button" class="btn btn-rouge" data-a="acces-fermer-sessions-ok" data-v="${v}">Fermer les sessions</button>` }),
  "acces-fermer-sessions-ok": (v) => agir(() => API.fermerSessionsPersonne(v).catch((e) => { fermer(); throw e; }), (r) => { remplacerAcces(r.personne); fermer(); rendreGarder(); toast("Sessions fermées."); }),
  "acces-retablir": (v) => agir(() => API.modifierPersonne(v, { revoque: false }), (r) => { remplacerAcces(r.personne); rendreGarder(); toast("Accès rétabli."); }),
  "acces-effacer": (v) => fenetre({ titre: "Supprimer cet accès ?", sous: accesDe(v).nom, pied: `${btnAnnuler}<button type="button" class="btn btn-rouge" data-a="acces-effacer-ok" data-v="${v}">Supprimer</button>` }),
  "acces-effacer-ok": (v) => agir(() => API.effacerPersonne(v).catch((e) => { fermer(); throw e; }), () => {
    ACCES.donnees.personnes = ACCES.donnees.personnes.filter((p) => p.id !== v); ACCES.ouvert = null; fermer(); fondre(".rech-item"); rendreGarder(); toast("Accès supprimé.");
  }),
  // Couper ferme l'entrée de tous ceux qui ont le mot de passe commun : confirmé d'abord, avec les mots de la page.
  "acces-commun": (v, el) => {
    const s = el.dataset.k, actif = v === "oui";
    if ((ACCES.donnees.commun[s] !== false) === actif) return;
    if (!actif) return fenetre({ titre: `Mot de passe commun de ${NOM_SITE[s]}`, pied: `${btnAnnuler}<button type="button" class="btn btn-rouge" data-a="acces-commun-ok" data-k="${s}" data-v="non">Coupé</button>` });
    A["acces-commun-ok"](v, el);
  },
  "acces-commun-ok": (v, el) => {
    const s = el.dataset.k, actif = v === "oui";
    if (!actif) fermer();
    agir(() => API.communSite(s, actif), () => {
      ACCES.donnees.commun[s] = actif; REGLAGES.sites[s].commun = actif; rendreGarder();
      toast(actif ? `Le mot de passe commun ouvre de nouveau ${NOM_SITE[s]}.` : `Le mot de passe commun n’ouvre plus ${NOM_SITE[s]}.`);
    });
  },
});
