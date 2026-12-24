// Les accès aux sites (Greg, vocal du 06.12.2026) : un identifiant et un mot de passe par personne, pour Genève,
// Marbella et Dubaï ; permanent, 24 heures, 7 jours ou jusqu'à une date ; combien de fois et quand chacune entre ;
// relire ou changer son mot de passe, révoquer, supprimer. Le mot de passe commun de chaque site fermé reste un
// secours, que Greg coupe ici. Le serveur : gestion/personnes.mjs. Administrateur seulement.

// ouvert : la personne dont la page est ouverte ; menu : le menu « … » ouvert, avec sa carte et son bouton.
const ACCES = { donnees: null, erreur: "", charge: false, ouvert: null, form: null, tri: "connexion", filtre: "tous", q: "", pli: false, menu: null };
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
    if (S.vue !== "acces") return;
    // Une recherche en cours garde son champ : seule la liste se redessine.
    if (document.activeElement?.id === "acces-q") return redessinerListeAc();
    if (premier) fondre("#vue .ac-carte, #vue .vide"); rendreGarder(); })
    .catch((e) => { ACCES.erreur = e.message; ACCES.donnees = ACCES.donnees || { personnes: [], commun: {} }; if (S.vue === "acces") rendreGarder(); });
}
// La liste se relit à chaque arrivée sur la page : une entrée sur un site, un accès créé par Alix.
const allerAvantAcces = A.aller;
// Le lien Accès du menu ramène toujours à la liste.
A.aller = (v, el) => { if (v === "acces") Object.assign(ACCES, { charge: false, ouvert: null, defile: 0 }); fermerMenuAc(); allerAvantAcces(v, el); };

// Une date en secondes, en « 2026-12-13 » local, pour dateLongue et le champ date.
const isoLocal = (t) => { const d = new Date(t * 1000), z = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
// Le champ date : la fin de ce jour-là, à l'heure de l'appareil.
const finDuJour = (iso) => { const [a, m, j] = String(iso).split("-").map(Number); return a ? Math.floor(new Date(a, m - 1, j, 23, 59, 59).getTime() / 1000) : NaN; };
const sitesTexte = (sites) => SITES.filter(([s]) => sites.includes(s)).map(([, n]) => n).join(", ");
// L'heure de fin, sauf pour une fin de journée (une date précise ferme à 23 h 59) : « à 15 h 36 », comme ailleurs.
const heureDeFin = (t) => { const d = new Date(t * 1000), z = (n) => String(n).padStart(2, "0"); return d.getHours() === 23 && d.getMinutes() === 59 ? "" : ` à ${z(d.getHours())} h ${z(d.getMinutes())}`; };
const echeanceTexte = (p) => p.etat !== "active" ? ETAT_NOM[p.etat] : p.type === "permanent" ? "Permanent" : "Jusqu’au " + dateLongue(isoLocal(p.echeance)) + heureDeFin(p.echeance);
const nomDeSite = (s) => NOM_SITE[s] || s;

// La page Accès repensée (maquette validée par Julien le 19.12.2026) : une carte légère par personne, qu'on retrouve d'un
// coup d'œil même parmi cent. L'avatar en initiales, le nom, les sites en petites pastilles et un seul repère : la
// dernière connexion, ou la puce d'un accès qui ne s'ouvre plus (la fin proche reste sur la page de la personne). Les actifs d'abord ; les expirés et
// les révoqués repliés en bas. Toute la carte ouvre la personne ; le « … » donne les gestes sans l'ouvrir (une feuille
// en bas sur iPhone). L'identifiant ne s'affiche qu'au moment de transmettre le mot de passe.
const TELEPHONE_AC = matchMedia("(max-width:767px)");
// Les icônes de la page, prises dans app/icones.js ; les deux chevrons restent en trait, comme ailleurs.
const IC_AC = { entree: "right-to-bracket", sortie: "right-from-bracket", cle: "key", cadenas: "lock", sablier: "hourglass-half", maison: "house", lieu: "location-dot", delai: "calendar", oui: "check", non: "ban", crayon: "pen", poubelle: "trash", retablir: "rotate-left", copier: "copy" };
const faAc = (k, t = 18) => fa(IC_AC[k], t);
const chevronAc = (bas) => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${bas ? "m6 9 6 6 6-6" : "m9 6 6 6-6 6"}"/></svg>`;
const POINTS_AC = fa("ellipsis", 18);
const icAc = (k, t) => `<span class="ac-i" aria-hidden="true">${faAc(k, t)}</span>`;

// L'avatar : deux initiales, et une teinte des groupes de Notes (n-t0 à n-t3) qui suit la personne, pas sa place.
const initialesAc = (n) => String(n || "").split(/[\s-]+/).filter((m) => m && m[0] === m[0].toLocaleUpperCase("fr") && /\p{L}/u.test(m[0])).map((m) => m[0]).join("").slice(0, 2) || String(n || "?").slice(0, 1).toUpperCase();
const teinteAc = (id) => [...String(id)].reduce((s, c) => s + c.charCodeAt(0), 0) % 4;
const avatarAc = (p) => `<span class="ac-av n-t${teinteAc(p.id)}" aria-hidden="true">${esc(initialesAc(p.nom))}</span>`;
const sitesAc = (p) => `<span class="ac-sites">${SITES.filter(([s]) => p.sites.includes(s)).map(([, n]) => `<span class="ac-site">${n}</span>`).join("")}</span>`;
// Un accès « finit bientôt » quand son échéance tombe avant la fin du jour suivant.
function bientotAc(p) {
  if (p.etat !== "active" || !p.echeance) return "";
  const d = new Date(); d.setHours(23, 59, 59, 999);
  const ce = d.getTime() / 1000;
  return p.echeance <= ce ? "Expire aujourd’hui" : p.echeance <= ce + JOUR ? "Expire demain" : "";
}
const puceFinieAc = (p) => `<span class="ac-etat ac-termine">${p.etat === "revoquee" ? faAc("non", 14) + "Révoqué" : faAc("delai", 14) + "Expiré"}</span>`;
// Le seul repère d'une carte.
function repereAc(p) {
  if (p.etat !== "active") return puceFinieAc(p);
  return `<span class="ac-mini">${faAc("entree", 14)}${p.derniere ? `<span class="num">${heure(p.derniere)}</span>` : "Jamais connecté"}</span>`;
}
const carteAc = (p) => `<div class="ac-carte${p.etat === "active" ? "" : " ac-fini"}" data-id="${p.id}">
  <button type="button" class="ac-ouvrir" data-a="acces-ouvrir" data-v="${p.id}">${avatarAc(p)}<span class="ac-corps"><span class="ac-nom">${esc(p.nom)}</span>${sitesAc(p)}${repereAc(p)}</span></button>
  <button type="button" class="ac-plus" data-a="acces-menu" data-v="${p.id}" aria-label="Gestes : ${esc(p.nom)}" aria-haspopup="${TELEPHONE_AC.matches ? "dialog" : "menu"}" aria-expanded="false">${POINTS_AC}</button></div>`;

// La recherche porte sur le nom, l'identifiant et les sites ; les filtres sur les sites.
function accesVisibles() {
  const q = plat(ACCES.q).trim();
  return accesTries().filter((p) => (ACCES.filtre === "tous" || p.sites.includes(ACCES.filtre))
    && (!q || plat([p.nom, p.identifiant, sitesTexte(p.sites)].join(" ")).includes(q)));
}
function listeAc() {
  const l = accesVisibles(), actifs = l.filter((p) => p.etat === "active"), finis = l.filter((p) => p.etat !== "active");
  if (!l.length) return `<div class="vide">Aucun accès.</div>`;
  // Une recherche montre aussi les expirés et révoqués qui répondent, sans toucher au pli.
  const ouvert = ACCES.pli || !!ACCES.q.trim();
  return `${actifs.length ? `<div class="ac-cartes">${actifs.map(carteAc).join("")}</div>` : ""}
    ${finis.length ? `<button type="button" class="ac-pli" data-a="acces-plier" aria-expanded="${ouvert}"${ACCES.q.trim() ? " disabled" : ""}>Expirés et révoqués<sup class="num">${finis.length}</sup>${chevronAc(ouvert)}</button>
      ${ouvert ? `<div class="ac-cartes">${finis.map(carteAc).join("")}</div>` : ""}` : ""}`;
}
function redessinerListeAc() {
  const l = $("#ac-personnes");
  if (!l) return rendreGarder();
  fermerMenuAc();
  l.innerHTML = listeAc();
}

function vueAcces() {
  if (!REGLAGES.admin) return `<h1 class="titre-page"><em>Accès</em></h1><div class="vide">Réservé à l’administrateur de l’agence.</div>`;
  chargerAcces();
  fermerMenuAc();
  // La liste défile dans son cadre (ordinateur) : un redessin la remet où elle était.
  requestAnimationFrame(() => { const l = $("#ac-liste"); if (l && ACCES.defile) l.scrollTop = ACCES.defile; });
  const d = ACCES.donnees;
  if (d && ACCES.ouvert && accesDe(ACCES.ouvert)) return vuePersonneAc(accesDe(ACCES.ouvert));
  // Avant la réponse du serveur, la personne ouverte reste notée : la page rechargée y revient.
  if (d) ACCES.ouvert = null;
  const tete = `<div class="contacts-tete ac-tete"><h1 class="titre-page"><em>Accès</em></h1><button type="button" class="btn contacts-nouveau ac-nouveau" data-a="acces-form" aria-label="Nouvel accès"><span class="plus-signe">+</span><span class="plus-mot">Nouveau</span></button></div>`;
  if (!d) return `<div class="ac">${tete}</div>`;
  if (ACCES.erreur && !d.personnes.length) return `<div class="ac">${tete}<div class="vide">${esc(ACCES.erreur)}</div></div>`;
  // Sans ACCES_SECRET, les accès nominatifs n'ouvrent rien : la page le dit, au-dessus de la liste.
  const alerte = d.erreur ? `<div class="vide">${esc(d.erreur)}</div>` : "";
  const outils = d.personnes.length ? `<input class="saisie contacts-q ac-q" id="acces-q" type="search" value="${esc(ACCES.q)}" placeholder="Chercher" aria-label="Chercher un accès" autocomplete="off">
    <div class="contacts-barre acces-barre"><div class="choix-groupe ac-filtres" role="group" aria-label="Sites">${[["tous", "Tous"], ...SITES].map(([k, l]) => `<button type="button" data-a="acces-filtre" data-v="${k}" aria-pressed="${ACCES.filtre === k}">${l}</button>`).join("")}</div>
    <select id="acces-tri" class="contacts-tri" aria-label="Trier">${options(ACCES.tri, TRIS_ACCES)}</select></div>` : "";
  return `<div class="ac">${tete}${alerte}${outils}<div id="ac-liste"><div id="ac-personnes">${d.personnes.length ? listeAc() : alerte ? "" : `<div class="vide">Aucun accès.</div>`}</div>${visitesAcces(d.visites)}</div>${communsAc(d)}</div>`;
}
// Le mot de passe commun ne sert qu'à un site fermé : une petite carte par site, en bas. Coupé sans accès actif, le site
// ne s'ouvre plus à personne : dit.
function communsAc(d) {
  const fermes = SITES.filter(([s]) => !REGLAGES.sites[s]?.ouvert);
  const actif = (s) => d.personnes.some((p) => p.etat === "active" && p.sites.includes(s));
  if (!fermes.length) return "";
  return `<div class="ac-communs">${fermes.map(([s, nom], i) => `<div class="ac-commun">${icAc("cadenas")}<span class="ac-commun-t">${i ? "" : `<span class="lab">Mot de passe commun</span>`}${nom}${d.commun[s] === false && !actif(s) ? `<span class="sous">Aucun accès actif</span>` : ""}</span>
    <div class="choix-groupe petit" role="group" aria-label="Mot de passe commun de ${nom}">${[["oui", "Actif"], ["non", "Coupé"]].map(([k, l]) => `<button type="button" data-a="acces-commun" data-k="${s}" data-v="${k}" aria-pressed="${(d.commun[s] !== false ? "oui" : "non") === k}">${l}</button>`).join("")}</div></div>`).join("")}</div>`;
}

// La personne ouverte : les sites et la validité, les gestes en haut, ses connexions et ses biens ; Fermer les sessions (accès actif), Révoquer et Supprimer
// à l'écart, en bas. Sur iPhone, Modifier passe en haut à droite et Mot de passe et Biens deviennent deux grands boutons.
function validiteAc(p) {
  if (p.etat !== "active") return puceFinieAc(p);
  if (bientotAc(p)) return `<span class="ac-etat ac-bientot">${faAc("sablier", 14)}${bientotAc(p)}${heureDeFin(p.echeance)}</span>`;
  return p.type === "permanent" ? `<span>${icAc("delai")}Permanent</span>` : `<span>${icAc("delai")}${echeanceTexte(p)}</span>`;
}
function connexionsAc(p) {
  if (!p.connexions) return `<section class="ac-bloc"><h2>Connexions</h2><p class="ac-resume">Jamais connecté</p></section>`;
  const z = (n) => String(n).padStart(2, "0"), jour = (t) => { const d = new Date(t * 1000); return `${z(d.getDate())}.${z(d.getMonth() + 1)}`; };
  const h = (t) => { const d = new Date(t * 1000); return `${z(d.getHours())} h ${z(d.getMinutes())}`; };
  return `<section class="ac-bloc"><h2>Connexions <span class="num">${p.connexions}</span></h2>
    ${p.sept !== p.connexions ? `<p class="ac-resume">${pluriel(p.sept, "connexion", "connexions")} ces 7 derniers jours</p>` : ""}
    <div class="ac-hist">${p.recentes.map(([t, s]) => `<div class="ac-h">${icAc("entree", 16)}<span class="num">${jour(t)}</span><span class="h num">${h(t)}</span><span>${esc(nomDeSite(s))}</span></div>`).join("")}</div></section>`;
}
const REGLE_AC = { ouvert: ["oui", "Ouvert"], cadenas: ["cadenas", "Carte avec cadenas"], masquee: ["non", "Carte masquée"] };
function biensAc(p) {
  if (!p.biens) return "";
  const l = biensDeLAcces(p);
  return `<section class="ac-bloc"><h2>Biens</h2><p class="ac-resume">${esc(ouvertsTexte(p))}</p><div class="ac-biens">${l.map((b) => {
    const r = regleDe(p.biens, b.slug), k = r === "ouvert" ? "ouvert" : r.carte;
    return `<div class="ac-bien${k === "ouvert" ? "" : " ac-bloque"}"><span class="ac-bien-photo">${photo(vignette(b))}</span><span class="ac-bien-texte"><span class="ac-bien-t">${esc(b.titre)}</span><span class="ac-regle">${faAc(REGLE_AC[k][0], 16)}${REGLE_AC[k][1]}</span></span></div>`;
  }).join("")}</div></section>`;
}
function vuePersonneAc(p) {
  const revoque = p.etat === "revoquee", tel = TELEPHONE_AC.matches;
  const bas = `<div class="ac-gestes">${p.etat === "active" ? `<button type="button" class="ac-geste-bas" data-a="acces-fermer-sessions" data-v="${p.id}">Fermer les sessions</button>` : ""}${revoque ? "" : `<button type="button" class="ac-geste-bas" data-a="acces-revoquer" data-v="${p.id}">Révoquer</button>`}<button type="button" class="ac-geste-bas ac-supprimer" data-a="acces-effacer" data-v="${p.id}">Supprimer</button></div>`;
  const infos = `<div class="ac-infos"><span>${icAc("lieu")}${esc(sitesTexte(p.sites))}</span>${validiteAc(p)}</div>`;
  if (tel) return `<div class="ac-p ac-p-tel"><div class="ac-haut"><button type="button" class="ac-haut-l" data-a="acces-retour">← Accès</button>${revoque ? "" : `<button type="button" class="ac-haut-l" data-a="acces-form" data-v="${p.id}">Modifier</button>`}</div>
    <h1 class="ac-p-nom">${esc(p.nom)}</h1>
    <div class="ac-ronds${revoque ? " un" : ""}">${revoque ? `<button type="button" data-a="acces-retablir" data-v="${p.id}">${icAc("retablir", 22)}Rétablir</button>`
      : `<button type="button" data-a="acces-voir" data-v="${p.id}">${icAc("cle", 22)}Mot de passe</button><button type="button" data-a="acces-biens" data-v="${p.id}">${icAc("maison", 22)}Biens</button>`}</div>
    ${infos}${connexionsAc(p)}${biensAc(p)}${bas}</div>`;
  return `<div class="ac-p"><button type="button" class="retour" data-a="acces-retour">← Accès</button>
    <div class="ac-p-tete"><h1 class="ac-p-nom">${esc(p.nom)}</h1><div class="ac-actions">${revoque ? `<button type="button" class="btn" data-a="acces-retablir" data-v="${p.id}">Rétablir</button>`
      : `<button type="button" class="btn btn-blanc" data-a="acces-biens" data-v="${p.id}">${icAc("maison")}Biens</button><button type="button" class="btn btn-blanc" data-a="acces-form" data-v="${p.id}">Modifier</button><button type="button" class="btn" data-a="acces-voir" data-v="${p.id}">${icAc("cle")}Mot de passe</button>`}</div></div>
    ${infos}<div class="ac-cols"><div>${connexionsAc(p)}${bas}</div>${biensAc(p)}</div></div>`;
}
// L'iPhone tourné ou la fenêtre élargie : la personne ouverte se redessine à sa forme.
TELEPHONE_AC.addEventListener?.("change", () => { if (S.vue === "acces" && ACCES.ouvert) rendreGarder(); });

// Le menu « … » : Mot de passe, Biens, Modifier, puis Fermer les sessions (accès actif), Révoquer et Supprimer ; Rétablir et Supprimer pour un accès
// révoqué. Un expiré a les gestes d'un actif. Échap et un clic dehors le ferment. Sur iPhone, une feuille en bas.
const gestesAc = (p) => p.etat === "revoquee" ? [[["acces-retablir", "retablir", "Rétablir"]], [["acces-effacer", "poubelle", "Supprimer", true]]]
  : [[["acces-voir", "cle", "Mot de passe"], ["acces-biens", "maison", "Biens"], ["acces-form", "crayon", "Modifier"]], [...(p.etat === "active" ? [["acces-fermer-sessions", "sortie", "Fermer les sessions"]] : []), ["acces-revoquer", "non", "Révoquer"], ["acces-effacer", "poubelle", "Supprimer", true]]];
const gestesHtmlAc = (p, cls) => gestesAc(p).map((g) => `<div class="${cls}-groupe"${cls === "ac-menu" ? ' role="group"' : ""}>${g.map(([a, i, l, rouge]) => `<button type="button"${cls === "ac-menu" ? ' role="menuitem" tabindex="-1"' : ""} class="${cls}-l${rouge ? " rouge" : ""}" data-a="acces-geste" data-k="${a}" data-v="${p.id}">${faAc(i)}${l}</button>`).join("")}</div>`).join("");
function fermerMenuAc(rendreFocus) {
  const m = ACCES.menu;
  if (!m) return;
  ACCES.menu = null;
  m.menu.remove(); m.carte.classList.remove("menu-ouvert"); m.bouton.setAttribute("aria-expanded", "false");
  if (rendreFocus && m.bouton.isConnected) m.bouton.focus();
}
function ouvrirMenuAc(bouton, clavier) {
  const carte = bouton.closest(".ac-carte"), p = accesDe(bouton.dataset.v);
  if (!p) return;
  if (TELEPHONE_AC.matches) {
    fenetre({ titre: `${avatarAc(p)}<span class="ac-f-nom">${esc(p.nom)}</span>`, cls: "feuille ac-feuille", corps: gestesHtmlAc(p, "ac-f"),
      pied: `<button type="button" class="ac-f-annuler" data-a="annuler-fen">Annuler</button>` });
    return;
  }
  const menu = document.createElement("div");
  menu.className = "ac-menu"; menu.setAttribute("role", "menu"); menu.setAttribute("aria-label", p.nom);
  menu.innerHTML = gestesHtmlAc(p, "ac-menu");
  // Posé dans la page, hors du cadre de la liste qui le couperait ; un redessin l'emporte. Sous le bouton, au-dessus quand la
  // place manque en bas, et toujours en entier dans la page.
  $("#vue").append(menu); carte.classList.add("menu-ouvert"); bouton.setAttribute("aria-expanded", "true");
  const r = bouton.getBoundingClientRect(), plan = $("#plan").getBoundingClientRect(), barre = $("#bas")?.getBoundingClientRect();
  const haut = Math.max(plan.top, 0) + 8, bas = Math.min(plan.bottom, innerHeight, barre?.height ? barre.top : innerHeight) - 8, h = menu.offsetHeight;
  const dessous = r.bottom + 4 + h <= bas, dessus = r.top - 4 - h >= haut;
  menu.classList.toggle("haut", !dessous && dessus);
  menu.style.top = (dessous ? r.bottom + 4 : dessus ? r.top - 4 - h : Math.max(haut, bas - h)) + "px";
  menu.style.left = Math.max(plan.left + 8, r.right - menu.offsetWidth) + "px";
  ACCES.menu = { menu, carte, bouton, y: r.top };
  if (clavier) menu.querySelector("[role=menuitem]").focus();
}
document.addEventListener("click", (e) => { if (ACCES.menu && !e.target.closest(".ac-menu") && e.target.closest(".ac-plus") !== ACCES.menu.bouton) fermerMenuAc(); });
document.addEventListener("keydown", (e) => {
  const m = ACCES.menu;
  if (!m) return;
  if (!m.menu.isConnected) { ACCES.menu = null; return; }
  if (e.key === "Escape") { e.preventDefault(); fermerMenuAc(true); return; }
  if (e.key === "Tab") { fermerMenuAc(); return; }
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
  const l = [...m.menu.querySelectorAll("[role=menuitem]")], i = l.indexOf(document.activeElement);
  e.preventDefault();
  const j = e.key === "Home" ? 0 : e.key === "End" ? l.length - 1 : (i + (e.key === "ArrowDown" ? 1 : -1) + l.length) % l.length;
  l[i < 0 && e.key === "ArrowUp" ? l.length - 1 : j].focus();
});
document.addEventListener("scroll", (e) => {
  if (e.target.id === "ac-liste") ACCES.defile = e.target.scrollTop;
  // Le menu ne suit pas sa carte : il se ferme dès qu'elle bouge.
  if (ACCES.menu && Math.abs(ACCES.menu.bouton.getBoundingClientRect().top - ACCES.menu.y) > 4) fermerMenuAc();
}, true);
window.addEventListener("resize", () => fermerMenuAc());
// Chercher, filtrer ou trier repart du haut de la liste : le résultat se voit.
function relireListeAc() { ACCES.defile = 0; const l = $("#ac-liste"); if (l) l.scrollTop = 0; redessinerListeAc(); }
document.addEventListener("input", (ev) => { if (ev.target.id === "acces-q") { ACCES.q = ev.target.value; relireListeAc(); } });

// Le tri des accès (Greg, vocal du 10.12.2026), comme celui des clients : la dernière connexion d'abord (maquette du
// 19.12.2026), le dernier accès créé ou l'ordre alphabétique. Les accès révoqués ou expirés restent en bas. Un accès créé
// avant que la date de création soit gardée passe après les autres. La dernière connexion, sur l'un des trois sites
// (Greg, 14.12.2026) : qui ne s'est jamais connecté passe après.
const TRIS_ACCES = [["connexion", "Dernière connexion"], ...TRIS_CONTACTS];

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
      <div class="lecteur-seul"><table><caption>${nom}</caption><thead><tr><th scope="col">Jour</th><th scope="col">Vues</th></tr></thead><tbody>${lignes}</tbody></table></div></div>`;
  }).join("");
  return `<div class="section">Visites</div><div class="visites">${cartes}</div>`;
}
function accesTries() {
  const actif = (p) => (p.etat === "active" ? 0 : 1), parNom = (a, b) => a.nom.localeCompare(b.nom, "fr");
  const ordre = { recent: (a, b) => (b.cree || 0) - (a.cree || 0), connexion: (a, b) => (b.derniere || 0) - (a.derniere || 0) }[ACCES.tri];
  return [...ACCES.donnees.personnes].sort((a, b) => actif(a) - actif(b) || (ordre ? ordre(a, b) : 0) || parNom(a, b));
}
document.addEventListener("change", (ev) => {
  if (ev.target.id !== "acces-tri") return;
  ACCES.tri = ev.target.value;
  if (S.vue === "acces") relireListeAc();
});

// La fenêtre d'un accès : créer (avec son mot de passe) ou modifier (prénom, nom, identifiant, sites, durée). Prénom,
// nom et identifiant à part, et l'identifiant se corrige (Greg, 09.12.2026).
function fenetreAccesForm(p) {
  const f = ACCES.form;
  // 24 h et 7 jours : la fin calculée s'écrit sous la durée.
  const t = ["24h", "7j"].includes(f.duree) ? echeanceChoisie(f) : null;
  const fin = t ? `<span class="ac-fin" role="status">${faAc("delai", 16)}Jusqu’au ${dateLongue(isoLocal(t))}${heureDeFin(t)}</span>` : "";
  const dates = f.duree === "date" ? `<div class="champ c2"><label for="p-echeance">Expire le</label><input class="saisie" type="date" id="p-echeance" value="${esc(f.echeance)}" min="${isoLocal(Date.now() / 1000 + JOUR)}"></div>` : "";
  // L'identifiant a son champ : plus de sous-titre qui le répète. Sur téléphone, Prénom et Nom côte à côte : la fenêtre
  // reste au-dessus de la barre du bas.
  fenetre({ titre: p ? "Modifier l’accès" : "Nouvel accès", cls: "fenetre-acces",
    corps: `${champP("p-prenom", "Prénom", f.prenom, "c2 duo")}${champP("p-nom", "Nom", f.nom, "c2 duo")}${champP("p-identifiant", "Identifiant", f.identifiant, "c4")}
      ${p ? "" : `<div class="champ c4"><label for="p-mdp">Mot de passe</label>${champMdpAc(f.mdp)}</div>`}
      <div class="champ c4"><span class="lab">Sites</span><div class="choix-groupe ac-coches">${SITES.map(([s, n]) => `<button type="button" data-a="acces-site" data-v="${s}" aria-pressed="${f.sites.includes(s)}">${faAc("oui", 16)}${n}</button>`).join("")}</div></div>
      <div class="champ c4"><span class="lab">Durée</span><div class="choix-groupe">${DUREES.map(([k, l]) => `<button type="button" data-a="acces-duree" data-v="${k}" aria-pressed="${f.duree === k}">${l}</button>`).join("")}</div>${fin}</div>${dates}`,
    pied: `<span class="manque au-dessus" id="manque" role="status"></span>${btnAnnuler}<button type="button" class="btn" data-a="acces-ok" data-v="${p ? p.id : ""}">${p ? "Enregistrer" : "Créer"}</button>` });
}
// Le mot de passe d'un accès, avec « Générer » dans le champ.
const champMdpAc = (v) => `<div class="ac-mdp"><input class="saisie" id="p-mdp" value="${esc(v)}" spellcheck="false" autocomplete="off"><button type="button" class="ac-copier-mdp" data-a="acces-copier-mdp" aria-label="Copier le mot de passe">${faAc("copier", 16)}</button><button type="button" class="ac-generer" data-a="acces-generer">Générer</button></div>`;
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

const PRESSE = (v) => `aria-pressed="${!!v}"`;
// La fenêtre Biens (Julien, 24.12.2026) : une case par bien, cochée quand il est ouvert. Trois vues, Tous, Ouverts et
// Bloqués ; les réglages d'un bien bloqué sont dans « Bloqués », communs en tête, ou propres à un bien sous son chevron.
// L'état (ACCES.biens) : `commun`, le blocage que prend un bien décoché ; `propres`, les réglages à part des biens rouverts
// ici, repris s'ils sont rebloqués ; `fixe`, les biens de la vue à son ouverture, pour qu'une ligne cochée ne saute pas ;
// `garde`, les choix d'avant « Tout ouvrir » ; `ailleurs`, les biens changés sur un autre appareil.
const REGLAGES_BIEN = [["masquee", "Carte masquée"], ["flou", "Photo floutée"], ["texte", "Texte caché"], ["mdp", "Mot de passe du bien"]];
const reglageMis = (r, k) => k === "masquee" ? r.carte === "masquee" : k === "texte" ? !r.texte : r[k];
const avecReglage = (r, k, v) => k === "masquee" ? { ...r, carte: v ? "masquee" : "cadenas" } : { ...r, [k]: k === "texte" ? !v : v };
const reglagesDits = (r) => (r.carte === "masquee" ? ["Carte masquée"] : REGLAGES_BIEN.slice(1).filter(([k]) => reglageMis(r, k)).map(([, l], i) => i ? l.toLowerCase() : l)).join(", ") || "Carte avec cadenas";
// Les réglages communs : ceux des « autres » s'ils sont bloqués, sinon ceux du plus grand nombre de biens bloqués.
function communDe(biens, montres) {
  if (biens.autres !== "ouvert") return biens.autres;
  const n = new Map([[JSON.stringify(BLOCAGE), 0]]);
  for (const slug of montres) { const r = regleDe(biens, slug); if (r !== "ouvert") n.set(JSON.stringify(r), (n.get(JSON.stringify(r)) || 0) + 1); }
  return JSON.parse([...n].sort((a, b) => b[1] - a[1])[0][0]);
}
// Un bien prend une règle ; s'il retombe sur celle des autres, il quitte la liste.
function poserRegle(e, slug, r) {
  const avant = regleDe(e, slug);
  if (r === "ouvert" && avant !== "ouvert") { if (memeRegle(avant, e.commun)) delete e.propres[slug]; else e.propres[slug] = avant; }
  if (memeRegle(r, e.autres)) delete e.liste[slug]; else e.liste[slug] = r;
}
const bloquerBien = (e, slug) => poserRegle(e, slug, e.propres[slug] || { ...e.commun });
// Tous les biens montrés, et ceux qui viendront. Un bien que la fenêtre ne montre pas (archivé, hors marché) garde le blocage écrit
// dans la liste. Un bien archivé garde aussi celui qu'il tenait des autres (24.12.2026) : remis en ligne, il s'ouvrirait. Un
// mandat hors marché suit les autres : bloqué ici, rien dans la gestion ne le rouvrirait.
function reglerTout(e, ouvre, montres, archives = []) {
  if (ouvre) for (const slug of montres) poserRegle(e, slug, "ouvert");
  const suivaient = ouvre ? archives.filter((slug) => regleDe(e.avant, slug) !== "ouvert") : [];
  const caches = [...new Set([...Object.keys(e.liste), ...suivaient])].filter((slug) => !montres.includes(slug)).map((slug) => [slug, regleDe(e, slug)]).filter(([, r]) => r !== "ouvert");
  Object.assign(e, { autres: ouvre ? "ouvert" : { ...e.commun }, liste: {}, tout: true });
  for (const [slug, r] of caches) poserRegle(e, slug, r);
  if (!ouvre) for (const slug of montres) bloquerBien(e, slug);
}
const biensMontres = () => biensDeLAcces(accesDe(ACCES.biens.id));
const estOuvert = (b) => regleDe(ACCES.biens, b.slug) === "ouvert";
// La recherche : chaque mot, dans n'importe quel ordre, dans le titre, le lieu, la référence ou le site.
function biensTrouves() {
  const mots = plat(ACCES.biens.q).split(/\s+/).filter(Boolean);
  return biensMontres().filter((b) => { const t = plat([b.titre, b.commune, b.quartier, b.ref, NOM_SITE[b.site]].join(" ")); return mots.every((m) => t.includes(m)); });
}
const biensDeLaVue = () => biensTrouves().filter((b) => ACCES.biens.fixe.has(b.slug));
function ouvrirVue(vue) {
  const e = ACCES.biens;
  Object.assign(e, { vue, plie: null, fixe: new Set(biensMontres().filter((b) => vue === "tous" || estOuvert(b) === (vue === "ouverts")).map((b) => b.slug)) });
}

const caseA = (a, v, k, mis, id = "") => `<input type="checkbox" class="case"${id && ` id="${id}"`} data-a="${a}" data-v="${v}" data-k="${esc(k)}"${mis ? " checked" : ""}>`;
const casesReglages = (r, slug, nom) => `<div class="biens-reglages" role="group" aria-label="${esc(nom)}">${REGLAGES_BIEN.filter(([k]) => r.carte !== "masquee" || k === "masquee").map(([k, l]) => `<label>${caseA("biens-regle", k, slug, reglageMis(r, k))}<span>${l}</span></label>`).join("")}</div>`;
const photoFloue = (r) => r !== "ouvert" && r.flou && r.carte !== "masquee";
function ligneBienAcces(b) {
  const e = ACCES.biens, r = regleDe(e, b.slug), ouvert = r === "ouvert", reglable = e.vue === "bloques" && !ouvert, deplie = reglable && e.plie === b.slug;
  const sous = reglable && !deplie && !memeRegle(r, e.commun) ? `<span class="sous">${reglagesDits(r)}</span>`
    : `<span class="sous bien-lieu"><span>${esc(lieu(b))}</span>${b.ref ? `<span class="bien-ref">${lieu(b) ? ", " : ""}Réf. ${esc(b.ref)}</span>` : ""}</span>`;
  return `<div class="bien-l${ouvert ? "" : " bloque"}" data-bien="${esc(b.slug)}"><div class="bien-rang"><label>${caseA("biens-etat", "", b.slug, ouvert)}<span class="bien-photo${photoFloue(r) ? " flou" : ""}">${photo(vignette(b))}</span><span class="bien-texte"><span class="bien-titre">${esc(b.titre)}</span>${sous}</span></label>
    ${reglable ? `<button type="button" class="bien-plier" data-a="biens-plier" data-v="${esc(b.slug)}" aria-expanded="${deplie}" aria-label="Réglages de ${esc(b.titre)}">${chevronAc(true)}</button>` : ""}</div>${deplie ? casesReglages(r, b.slug, b.titre) : ""}</div>`;
}
function listeBiensAcces() {
  const e = ACCES.biens, l = biensDeLaVue(), cherche = !!e.q.trim(), plusieurs = new Set(accesDe(e.id).sites).size > 1;
  if (!l.length) return `<div class="biens-rien">Aucun bien.</div>`;
  const ailleurs = e.vue === "tous" && !cherche && e.ailleurs.length < l.length ? l.filter((b) => e.ailleurs.includes(b.slug)) : [];
  let site = "";
  return (e.vue === "tous" && l.length > 1 ? `<label class="biens-tout">${caseA("biens-tout", "", "", false, "biens-tout")}<span>${cherche ? `Ouvrir ces ${l.length} biens` : "Tout ouvrir"}</span></label>` : "")
    + (e.vue === "bloques" && !cherche ? `<div class="biens-communs">${casesReglages(e.commun, "", "Biens bloqués")}</div>` : "")
    + (ailleurs.length ? `<div class="biens-site">Changés ailleurs</div>${ailleurs.map(ligneBienAcces).join("")}` : "")
    + l.filter((b) => !ailleurs.includes(b)).map((b) => {
      const tete = (plusieurs || ailleurs.length) && b.site !== site ? `<div class="biens-site">${NOM_SITE[b.site]}</div>` : "";
      site = b.site;
      return tete + ligneBienAcces(b);
    }).join("");
}
function fenetreBiens() {
  fenetre({ titre: "Biens", sous: accesDe(ACCES.biens.id).nom, cls: "fenetre-biens",
    corps: `<input class="saisie" id="biens-q" type="search" value="${esc(ACCES.biens.q)}" placeholder="Chercher" aria-label="Chercher un bien" autocomplete="off">
      <div class="choix-groupe petit" id="biens-vues" role="group" aria-label="Vue">${[["tous", "Tous"], ["ouverts", "Ouverts"], ["bloques", "Bloqués"]].map(([k, l]) => `<button type="button" data-a="biens-vue" data-v="${k}">${l}${k === "tous" ? "" : ` <span class="num"></span>`}</button>`).join("")}</div>
      <div class="biens-liste" id="biens-liste" role="group" aria-label="Biens ouverts"></div>`,
    pied: `<span class="manque au-dessus" id="manque" role="alert"></span>${btnAnnuler}<button type="button" class="btn" data-a="biens-ok">Enregistrer</button>` });
  redessinerBiens(true);
  // Au doigt, le clavier ne s'ouvre pas tout seul sur la recherche.
  if (TACTILE) document.activeElement?.blur();
}
// Les comptes des vues et la case du haut suivent chaque geste.
function compterBiens() {
  const e = ACCES.biens, t = biensTrouves(), o = t.filter(estOuvert).length, n = { ouverts: o, bloques: t.length - o };
  document.querySelectorAll("#biens-vues button").forEach((x) => {
    const v = x.dataset.v;
    x.setAttribute("aria-pressed", e.vue === v);
    if (v === "tous") return;
    x.querySelector(".num").textContent = n[v]; x.disabled = !n[v] && e.vue !== v;
  });
  const c = $("#biens-tout"), l = biensDeLaVue(), m = l.filter(estOuvert).length;
  if (c) { c.checked = m === l.length; c.indeterminate = m > 0 && m < l.length; }
}
// La liste se redessine en gardant sa place et le focus ; `haut` la ramène en haut (une vue, une recherche).
function redessinerBiens(haut) {
  const l = $("#biens-liste");
  if (!l || !ACCES.biens) return;
  const y = l.scrollTop, f = document.activeElement, d = l.contains(f) && f.dataset;
  l.innerHTML = listeBiensAcces(); l.scrollTop = haut ? 0 : y;
  marquerPhotos(l); compterBiens();
  if (d) [...l.querySelectorAll(`[data-a="${d.a}"]`)].find((x) => x.dataset.v === d.v && x.dataset.k === d.k)?.focus({ preventScroll: true });
}
// Les biens ont changé ailleurs depuis l'ouverture de la fenêtre (409) : ce qui a été choisi ici se repose sur les biens
// relus, et tout le reste les suit. Réglé des deux côtés, un bien reste bloqué : le blocage posé ailleurs l'emporte, et s'il
// y a été ouvert, celui choisi ici reste. « Tout ouvrir » et « Tout bloquer » (e.tout) règlent tous les biens.
function reposerBiens(e, relus) {
  const autresDe = (biens) => biens ? regleNette(biens.autres) : "ouvert", dite = (biens, slug) => JSON.stringify(biens?.liste?.[slug]);
  const trancher = (vue, ici, relue, ailleurs) => (!e.tout && memeRegle(ici, vue)) || (ailleurs && relue !== "ouvert") ? relue : ici;
  const autres = trancher(autresDe(e.avant), e.autres, autresDe(relus), !memeRegle(autresDe(e.avant), autresDe(relus))), liste = {};
  for (const slug of new Set([e.avant, e, relus].flatMap((biens) => Object.keys(biens?.liste || {})))) {
    const r = trancher(regleDe(e.avant, slug), regleDe(e, slug), regleDe(relus, slug), dite(e.avant, slug) !== dite(relus, slug));
    if (!memeRegle(r, autres)) liste[slug] = r;
  }
  Object.assign(e, { avant: relus, autres, liste });
}
// La fenêtre le dit au-dessus d'« Enregistrer » et revient à « Tous », les biens changés ailleurs en tête.
function biensChanges(e, relus, message) {
  const l = biensMontres(), ailleurs = l.map((b) => b.slug).filter((slug) => !memeRegle(regleDe(e.avant, slug), regleDe(relus, slug)));
  reposerBiens(e, relus);
  Object.assign(e, { q: "", ailleurs, garde: null, tout: false, commun: communDe(e, l.map((b) => b.slug)) });
  ouvrirVue("tous");
  if ($("#biens-q")) $("#biens-q").value = "";
  if ($("#manque")) $("#manque").textContent = message.replace(/\. /g, ".\n");
  $("#toast").hidden = true; // « Biens enregistrés. » d'un envoi d'avant ne couvre pas ce refus
  redessinerBiens(true);
}
document.addEventListener("input", (ev) => { if (ev.target.id === "biens-q" && ACCES.biens) { Object.assign(ACCES.biens, { q: ev.target.value, garde: null }); redessinerBiens(true); } });
// Après un enregistrement : les mots de passe des biens bloqués (le serveur en crée un pour ceux qui l'acceptent).
const relireCles = () => API.acces().then((a) => { if (a && lireAccesBiens(a) && $("#voile").hidden) rendreGarder(); }).catch(() => {});

// À la création d'un bien (actions.js, creer-confirme) : chaque accès actif qui a une liste et ouvre le site du bien dit
// s'il l'ouvre, préchoisi d'après ses « autres ». « Plus tard » ne change rien : le bien suit « autres ». Enregistrer
// relit les accès, puis n'envoie que les choix changés, avec la règle lue (lues) : un blocage posé ailleurs entre-temps
// reste (24.12.2026). Si un choix affiché n'est plus vrai, la question le corrige et reste ouverte.
const choixDe = (regle) => regle === "ouvert" ? "ouvert" : "bloque";
const montrerChoix = (id) => document.querySelectorAll(`#voile [data-a="nouveau-choix"][data-k="${id}"]`).forEach((x) => x.setAttribute("aria-pressed", x.dataset.v === ACCES.nouveau.choix[id]));
function questionNouveauBien(b) {
  if (!REGLAGES.admin || !b || b.statut === "privee" || b.statut === "archivee") return;
  API.personnes().then((r) => {
    ACCES.donnees = r;
    const qui = r.personnes.filter((p) => p.biens && p.etat === "active" && p.sites.includes(b.site));
    if (!qui.length || !$("#voile").hidden || !bienDe(b.slug)) return;
    const lues = Object.fromEntries(qui.map((p) => [p.id, regleDe(p.biens, b.slug)]));
    ACCES.nouveau = { slug: b.slug, lues, choix: Object.fromEntries(qui.map((p) => [p.id, choixDe(lues[p.id])])) };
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
    const e = ACCES.biens = { id: v, q: "", avant: p.biens, autres: p.biens ? regleNette(p.biens.autres) : "ouvert",
      liste: p.biens ? Object.fromEntries(Object.entries(p.biens.liste || {}).map(([k, r]) => [k, regleNette(r)])) : {},
      propres: {}, ailleurs: [], garde: null, tout: false };
    e.commun = communDe(e, biensMontres().map((b) => b.slug));
    ouvrirVue("tous");
    fenetreBiens();
  },
  "biens-vue": (v) => { ouvrirVue(v); redessinerBiens(true); },
  // Partielle, la case du haut ouvre tout ; cochée, elle bloque tout ; décochée ensuite, elle rend les choix d'avant.
  "biens-tout": () => {
    const e = ACCES.biens, l = biensDeLaVue(), n = l.filter(estOuvert).length;
    if (!n && e.garde) { Object.assign(e, e.garde, { garde: null }); return redessinerBiens(); }
    if (n && n < l.length) e.garde = { autres: e.autres, liste: { ...e.liste }, propres: { ...e.propres }, tout: e.tout };
    const ouvre = n < l.length;
    if (!e.q.trim()) reglerTout(e, ouvre, l.map((b) => b.slug), BIENS.filter((b) => b.statut === "archivee" && accesDe(e.id).sites.includes(b.site)).map((b) => b.slug));
    else for (const b of l) if (ouvre) poserRegle(e, b.slug, "ouvert"); else bloquerBien(e, b.slug);
    redessinerBiens();
  },
  // Une case de la liste : la ligne suit sur place, sauf dans « Bloqués » où ses réglages viennent ou s'en vont.
  "biens-etat": (v, el) => {
    const e = ACCES.biens, slug = el.dataset.k;
    e.garde = null;
    if (el.checked) poserRegle(e, slug, "ouvert"); else bloquerBien(e, slug);
    if (e.vue === "bloques") return redessinerBiens();
    const l = el.closest(".bien-l");
    l.classList.toggle("bloque", !el.checked);
    l.querySelector(".bien-photo").classList.toggle("flou", !!photoFloue(regleDe(e, slug)));
    compterBiens();
  },
  "biens-plier": (v) => {
    const e = ACCES.biens;
    e.plie = e.plie === v ? null : v;
    redessinerBiens();
    document.querySelector("#biens-liste .bien-l .biens-reglages")?.scrollIntoView({ block: "nearest", behavior: apReduit() ? "auto" : "smooth" });
  },
  // Un réglage commun suit pour chaque bien bloqué qui n'est pas réglé à part.
  "biens-regle": (v, el) => {
    const e = ACCES.biens, slug = el.dataset.k;
    e.garde = null;
    if (slug) poserRegle(e, slug, avecReglage(regleDe(e, slug), v, el.checked));
    else {
      const suivent = biensMontres().filter((b) => memeRegle(regleDe(e, b.slug), e.commun));
      e.commun = avecReglage(e.commun, v, el.checked);
      if (e.autres !== "ouvert") e.autres = e.commun;
      for (const b of suivent) poserRegle(e, b.slug, e.commun);
    }
    redessinerBiens();
  },
  "biens-ok": () => {
    // Au clavier, un second Entrée passe malgré .occupe : il renverrait l'ancienne liste avec les biens relus.
    if (enCours) return;
    const e = ACCES.biens, p = accesDe(e.id);
    const liste = Object.fromEntries(Object.entries(e.liste).filter(([, r]) => !memeRegle(r, e.autres)));
    const biens = e.autres === "ouvert" && !Object.keys(liste).length ? null : { autres: e.autres, liste };
    $("#manque").textContent = "";
    agir(async () => {
      if (biens) await envoyerFlous(biensDeLAcces(p).map((b) => [b, regleDe(biens, b.slug)]));
      return API.biensPersonne(e.id, e.avant, biens).catch((err) => {
        const relue = err.statut === 409 && err.reponse?.personne;
        if (!relue) throw err;
        remplacerAcces(relue); rendreGarder(); biensChanges(e, relue.biens, err.message);
      });
    }, (r) => { if (!r) return; remplacerAcces(r.personne); ACCES.biens = null; fermer(); rendreGarder(); toast("Biens enregistrés."); relireCles(); });
  },
  // Au clavier, un choix fait pendant l'envoi passe malgré .occupe : il s'afficherait sans partir.
  "nouveau-choix": (v, el) => { if (enCours) return; ACCES.nouveau.choix[el.dataset.k] = v; montrerChoix(el.dataset.k); },
  "nouveau-ok": () => {
    // Au clavier, un second Entrée pendant l'envoi passe malgré .occupe : il fermerait la question sur un refus pas encore lu.
    if (enCours) return;
    const n = ACCES.nouveau, b = bienDe(n.slug);
    agir(async () => {
      // La personne rendue par le serveur : sa règle devient la règle lue, et son choix la suit.
      const relire = (p) => { remplacerAcces(p); n.lues[p.id] = regleDe(p.biens, n.slug); n.choix[p.id] = choixDe(n.lues[p.id]); montrerChoix(p.id); };
      const changees = (await API.personnes()).personnes.filter((p) => n.lues[p.id] && !memeRegle(regleDe(p.biens, n.slug), n.lues[p.id]));
      const faux = changees.some((p) => n.choix[p.id] !== choixDe(regleDe(p.biens, n.slug)));
      changees.forEach(relire);
      if (faux) { rendreGarder(); throw new Error("Les biens ont changé entre-temps. Vérifiez, puis enregistrez."); }
      const regles = Object.entries(n.choix).filter(([id, c]) => c !== choixDe(n.lues[id])).map(([id, c]) => {
        const p = accesDe(id), autres = p?.biens ? regleNette(p.biens.autres) : "ouvert";
        return [id, c === "ouvert" ? "ouvert" : autres !== "ouvert" ? autres : { ...BLOCAGE }];
      });
      // Les blocages laissés tels quels comptent aussi : sans vignette floue, la carte n'a plus d'image sur le site.
      if (b) await envoyerFlous(Object.values({ ...n.lues, ...Object.fromEntries(regles) }).map((regle) => [b, regle]));
      for (const [id, regle] of regles) {
        await API.regleBien(id, n.slug, n.lues[id], regle).then((r) => relire(r.personne), (err) => {
          if (err.statut === 409 && err.reponse?.personne) { relire(err.reponse.personne); rendreGarder(); }
          throw err;
        });
      }
    }, () => { ACCES.nouveau = null; fermer(); rendreGarder(); toast("Accès enregistrés."); relireCles(); });
  },
  // La liste : une carte ouvre sa personne ; « … » ouvre ses gestes ; un geste du menu le ferme d'abord.
  "acces-ouvrir": (v) => { fermerMenuAc(); ACCES.ouvert = v; rendre(); remonter(); },
  "acces-retour": () => { const v = ACCES.ouvert; ACCES.ouvert = null; rendre(); remonter(); const c = $(`.ac-carte[data-id="${v}"] .ac-ouvrir`); if (c) { c.scrollIntoView({ block: "center" }); c.focus({ preventScroll: true }); } },
  "acces-menu": (v, el, e) => { const ouvert = ACCES.menu?.bouton === el; fermerMenuAc(); if (!ouvert) ouvrirMenuAc(el, e && e.detail === 0); },
  "acces-geste": (v, el) => { fermerMenuAc(true); if (el.closest("#voile")) fermer(); A[el.dataset.k](v); },
  "acces-filtre": (v, el) => { ACCES.filtre = v; el.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === el)); relireListeAc(); },
  "acces-plier": () => { ACCES.pli = !ACCES.pli; redessinerListeAc(); const b = $(".ac-pli"); b?.focus({ preventScroll: true }); if (ACCES.pli) b?.nextElementSibling?.scrollIntoView({ block: "nearest", behavior: "smooth" }); },
  "acces-form": (v) => {
    const p = v ? accesDe(v) : null;
    const septJours = isoLocal(Date.now() / 1000 + 7 * JOUR);
    // Un accès d'avant n'a que son nom entier : il reste dans Nom.
    ACCES.form = p ? { id: p.id, prenom: p.prenom || "", nom: p.famille ?? p.nom, identifiant: p.identifiant, sites: [...p.sites], duree: p.echeance ? "date" : "permanent", echeance: p.echeance ? isoLocal(p.echeance) : septJours }
      : { prenom: "", nom: "", identifiant: "", mdp: genererMdpAcces(), sites: SITES.map(([s]) => s), duree: "permanent", echeance: septJours };
    if (p) ACCES.form.depart = { duree: ACCES.form.duree, echeance: ACCES.form.echeance, sites: [...p.sites].sort().join() };
    fenetreAccesForm(p);
    if (!p) $("#p-prenom").focus();
  },
  // Julien, 19.12.2026 : l'icône à côté du mot de passe le copie, tel qu'il est dans le champ.
  "acces-copier-mdp": () => copier($("#p-mdp").value, "Copié.", true),
  "acces-generer": () => { $("#p-mdp").value = genererMdpAcces(); },
  "acces-site": (v, el) => {
    const l = ACCES.form.sites, i = l.indexOf(v);
    if (i >= 0) l.splice(i, 1); else l.push(v);
    el.setAttribute("aria-pressed", i < 0);
  },
  "acces-duree": (v) => {
    garderSaisie(); ACCES.form.duree = v;
    // La fenêtre redessinée reste où elle était, sur la durée choisie ; une date précise se montre.
    const y = $("#voile .fenetre").scrollTop;
    fenetreAccesForm(accesDe(ACCES.form.id));
    $("#voile .fenetre").scrollTop = y;
    $(`#voile [data-a="acces-duree"][data-v="${v}"]`).focus({ preventScroll: true });
    if (v === "date") $("#p-echeance").scrollIntoView({ block: "center" });
  },
  "acces-ok": (v) => {
    garderSaisie();
    const f = ACCES.form, echeance = echeanceChoisie(f);
    const manque = [!f.prenom.trim() && !f.nom.trim() && "le nom", !v && !String(f.identifiant || "").trim() && "l’identifiant", !f.sites.length && "un site", f.duree === "date" && !echeance && "la date"].filter(Boolean);
    if (manque.length) return ($("#manque").textContent = "Il manque " + manque.join(", ").replace(/, ([^,]*)$/, " et $1") + ".");
    if (!v && String(f.mdp).trim().length < 12) return ($("#manque").textContent = "Douze caractères au moins pour le mot de passe.");
    const corps = { prenom: f.prenom.trim(), nom: f.nom.trim() };
    // Une modification n'envoie les sites et l'échéance que s'ils changent : renommer ne rend pas un site retiré entre-temps
    // sur un autre appareil, et un accès expiré se renomme.
    if (!v || [...f.sites].sort().join() !== f.depart.sites) corps.sites = f.sites;
    if (!v || f.duree !== f.depart.duree || (f.duree === "date" && f.echeance !== f.depart.echeance)) corps.echeance = echeance;
    if (!v) Object.assign(corps, { identifiant: f.identifiant.trim(), motDePasse: f.mdp });
    else if (f.identifiant.trim() && f.identifiant.trim() !== accesDe(v)?.identifiant) corps.identifiant = f.identifiant.trim();
    agir(() => v ? API.modifierPersonne(v, corps) : API.creerPersonne(corps), (r) => {
      // Un accès créé se voit toujours : ni filtre ni recherche ne le cachent.
      if (!v) Object.assign(ACCES, { filtre: "tous", q: "", defile: 0 });
      remplacerAcces(r.personne); rendreGarder();
      if (v) { fermer(); toast("Accès enregistré."); } else fenetreTransmettre(r.personne, f.mdp);
    });
  },
  // Le mot de passe se relit (coffre de la gestion) pour être redonné.
  "acces-voir": (v) => agir(() => API.motDePassePersonne(v), (r) => fenetreTransmettre(accesDe(v), r.motDePasse)),
  "acces-mdp": (v) => fenetre({ titre: "Changer le mot de passe", sous: accesDe(v).nom,
    corps: `<div class="champ c4"><label for="p-mdp">Mot de passe</label>${champMdpAc(genererMdpAcces())}</div>`,
    pied: `<span class="manque au-dessus" id="manque" role="status"></span>${btnAnnuler}<button type="button" class="btn" data-a="acces-mdp-ok" data-v="${v}">Changer</button>` }),
  "acces-mdp-ok": (v) => {
    const mdp = $("#p-mdp").value;
    if (mdp.trim().length < 12) return ($("#manque").textContent = "Douze caractères au moins pour le mot de passe.");
    agir(() => API.modifierPersonne(v, { motDePasse: mdp }), (r) => { remplacerAcces(r.personne); rendreGarder(); fenetreTransmettre(r.personne, mdp); });
  },
  "acces-copier": () => copier(ACCES.transmettre || "", "Copié.", true),
  "acces-revoquer": (v) => fenetre({ titre: "Révoquer cet accès ?", sous: accesDe(v).nom, pied: `${btnAnnuler}<button type="button" class="btn btn-rouge" data-a="acces-revoquer-ok" data-v="${v}">Révoquer</button>` }),
  // Un refus (le dernier accès permanent d'un site coupé) ferme d'abord la confirmation : il ne reste pas derrière.
  "acces-revoquer-ok": (v) => agir(() => API.modifierPersonne(v, { revoque: true }).catch((e) => { fermer(); throw e; }), (r) => { remplacerAcces(r.personne); fermer(); rendreGarder(); toast("Accès révoqué."); }),
  // Tous les cookies de l'accès coupés, sur tous les appareils : le mot de passe et l'identifiant restent (personnes.mjs).
  "acces-fermer-sessions": (v) => fenetre({ titre: "Fermer les sessions ?", sous: accesDe(v).nom, pied: `${btnAnnuler}<button type="button" class="btn btn-rouge" data-a="acces-fermer-sessions-ok" data-v="${v}">Fermer les sessions</button>` }),
  "acces-fermer-sessions-ok": (v) => agir(() => API.fermerSessionsPersonne(v).catch((e) => { fermer(); throw e; }), (r) => { remplacerAcces(r.personne); fermer(); rendreGarder(); toast("Sessions fermées."); }),
  "acces-retablir": (v) => agir(() => API.modifierPersonne(v, { revoque: false }), (r) => { remplacerAcces(r.personne); rendreGarder(); toast("Accès rétabli."); }),
  "acces-effacer": (v) => fenetre({ titre: "Supprimer cet accès ?", sous: accesDe(v).nom, pied: `${btnAnnuler}<button type="button" class="btn btn-rouge" data-a="acces-effacer-ok" data-v="${v}">Supprimer</button>` }),
  "acces-effacer-ok": (v) => agir(() => API.effacerPersonne(v).catch((e) => { fermer(); throw e; }), () => {
    ACCES.donnees.personnes = ACCES.donnees.personnes.filter((p) => p.id !== v); ACCES.ouvert = null; fermer(); fondre("#vue .ac-carte"); rendreGarder(); toast("Accès supprimé.");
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
