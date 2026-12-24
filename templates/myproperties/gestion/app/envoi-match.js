// Envoyer un bien au client par WhatsApp depuis Match (module envoi-match, maquette validée par Julien le 24.12.2026 ;
// parcours : docs/superpowers/specs/2026-12-24-envoyer-depuis-match-parcours.md). La ligne d'un client porte « Déjà
// envoyé » et « Envoyer », puis l'état du message à la place des critères. La feuille montre qui le reçoit, son numéro et
// le message exact, celui du serveur (gestion/envoi-match.mjs) : l'écran ne le compose jamais. Rien ne part sans elle.

/* ─── Les états ─── */
// Le dernier message de chaque paire, « recherche slug » : { cle, etat, motif, reponse, quand } (quand : le dernier état).
const ENVOIS_MATCH = new Map();
const clePaire = (p) => p.recherche + " " + p.slug;
const envoiMatch = (p) => ENVOIS_MATCH.get(clePaire(p)) || null;
const messageParti = (p) => ["en_route", "incertain", "envoye", "remis"].includes(envoiMatch(p)?.etat);
const jourDuMatch = (quand) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date(quand));
const ECHECS_MATCH = { numero: "Numéro non valide", plafond: "Plafond du jour atteint", bloque: "Numéro bloqué" };

/** Ce que dit la deuxième ligne d'un client : [icône, texte, ton], ou null (ses critères). Un seul état, le dernier. */
function etatMatch(p) {
  const e = envoiMatch(p), note = envoiDe(p.r, p.slug);
  if (note && !messageParti(p)) return ["check", "Envoyé le\u00a0" + dateEnvoi(note.envoye), ""];
  if (!e) return null;
  if (e.etat === "remis") return e.reponse === "fiche" ? ["file-lines", "Fiche envoyée", ""] : e.reponse === "non" ? ["comment", "Pas pour moi", "neutre"]
    : ["circle-check", "Remis le\u00a0" + dateEnvoi(jourDuMatch(e.quand)), ""];
  return { en_route: ["paper-plane", "En route", ""], envoye: ["check", "Envoyé", ""], incertain: ["hourglass-half", "Sans réponse", "neutre"],
    refuse: ["ban", "Refusé par WhatsApp", "echec"], echec: ["ban", ECHECS_MATCH[e.motif] || "Pas parti", "echec"] }[e.etat] || null;
}
/** Les gestes d'un client. Sans réponse, « Envoyer » seul : il reprend le même message et n'en fait pas deux. Un client
 *  venu par un partenaire, ou un bien qui ne peut plus partir : « Déjà envoyé » seul. */
function gestesMatch(p) {
  const e = envoiMatch(p);
  if (messageParti(p)) return { deja: false, envoyer: e.etat === "incertain" };
  if (valideeMatch(p)) return { deja: false, envoyer: false };
  return { deja: true, envoyer: p.r.brut?.client?.direct !== false && !(e?.etat === "echec" && e.motif === "bien") };
}

/* ─── La ligne d'un client ─── */
function ligneEnvoiMatch(p) {
  const r = p.r, v = clePaire(p), nom = esc(r.nom), etat = etatMatch(p), g = gestesMatch(p);
  const bouton = (a, cls, texte, dit) => `<button type="button" class="btn${cls}" data-a="${a}" data-v="${v}" aria-label="${dit}">${texte}</button>`;
  // Un critère entier (« CHF 5 à 8 millions ») tient sur la ligne ou n'y est pas (app/envoi-match.css).
  const crit = () => `<span class="sous em-crit">${criteres(r).split(", ").map((c, i) => `<span${i === 1 && r.lieux.length ? ' class="em-lieux"' : ""}>${i ? ",\u00a0" : ""}${esc(c).replace(/ /g, "\u00a0")}</span>`).join("")}</span>`;
  return `<div class="m-client" data-p="${v}"><span class="m-initiales" aria-hidden="true">${esc(initiales(r.nom))}</span>
    <span class="m-client-texte"><span class="m-nom-ligne"><button type="button" class="m-nom" data-a="voir-recherche" data-v="${r.id}">${nom}</button>${nouvelle(p) ? '<span class="m-neuf" aria-label="nouveau"></span>' : ""}</span>
    ${etat ? `<span class="em-etat${etat[2] ? " em-" + etat[2] : ""}">${fa(etat[0], 14)}<span>${etat[1]}</span></span>` : crit()}</span>
    ${g.deja || g.envoyer ? `<span class="em-gestes${g.deja && g.envoyer ? "" : g.envoyer ? " em-seul" : " em-deja"}">${g.deja ? bouton("m-valider", " btn-blanc", "Déjà envoyé", "Déjà envoyé : " + nom) : ""}${g.envoyer ? bouton("em-envoyer", "", "Envoyer", "Envoyer à " + nom) : ""}</span>` : ""}
    ${g.deja ? `<button type="button" class="m-ecarter" data-a="m-ecarter" data-v="${v}" aria-label="Écarter ${nom}" title="Écarter">${fa("xmark", 18)}</button>` : ""}</div>`;
}

// L'ordre des clients se fixe à l'ouverture du bien : un client traité garde sa place tant que le bien reste ouvert.
let ordreMatch = { slug: null, rangs: [] };
function garderOrdreMatch(slug, clients) {
  if (ordreMatch.slug !== slug) ordreMatch = { slug, rangs: [] };
  for (const p of clients) if (!ordreMatch.rangs.includes(p.recherche)) ordreMatch.rangs.push(p.recherche);
  clients.sort((a, b) => ordreMatch.rangs.indexOf(a.recherche) - ordreMatch.rangs.indexOf(b.recherche));
}

const ligneDeMatch = (cle) => document.querySelector(`#vue .m-client[data-p="${CSS.escape(cle)}"]`);
/** Redessine dans Match ce qui a changé, et rien d'autre : la page ne bouge pas, le focus reste où il est. */
function majMatch() {
  if (S.vue !== "match") return rendreNav();
  const t = document.createElement("template"), ici = $("#vue");
  t.innerHTML = vueMatch();
  const neuf = t.content, montre = (x) => (x.querySelector(".match")?.className || "") + (x.querySelector(".m-photo")?.dataset.v || "");
  if (!ici.querySelector(".m-clients") || !neuf.querySelector(".m-clients") || montre(ici) !== montre(neuf)) return rendreGarder();
  rendreNav();
  const tenu = document.activeElement, cible = (x) => `[data-a="${x.dataset.a}"][data-v="${CSS.escape(x.dataset.v || "")}"]`;
  const biens = (x) => [...x.querySelectorAll(".m-liste button")].map((b) => [b.dataset.v, b.className, b.textContent, !!b.querySelector(".allume")].join("|")).join();
  if (biens(ici) !== biens(neuf)) {
    const avant = ici.querySelector(".m-liste"), apres = neuf.querySelector(".m-liste"), rendu = avant.contains(tenu) && tenu.dataset.a;
    avant.replaceWith(apres); marquerPhotos(apres);
    if (rendu) apres.querySelector(cible(tenu))?.focus({ preventScroll: true });
  }
  const boite = ici.querySelector(".m-clients"), plan = $("#plan"), y = plan.scrollTop, haut = boite.offsetHeight, la = new Map([...boite.children].map((l) => [l.dataset.p, l]));
  let precedente = null;
  for (const l of [...neuf.querySelector(".m-clients").children]) {
    const avant = la.get(l.dataset.p);
    la.delete(l.dataset.p);
    let ligne = l;
    if (avant && avant.innerHTML === l.innerHTML) ligne = avant;
    else if (avant) {
      const rendu = avant.contains(tenu);
      l.classList.add("em-change");
      avant.replaceWith(l);
      if (rendu) (l.querySelector(cible(tenu)) || l.querySelector(".m-nom")).focus({ preventScroll: true });
    }
    if (precedente ? precedente.nextElementSibling !== ligne : boite.firstElementChild !== ligne) { if (precedente) precedente.after(ligne); else boite.prepend(ligne); }
    precedente = ligne;
  }
  la.forEach((l) => l.remove());
  // Une ligne sans ses boutons est moins haute : au bas de la page, la liste garde sa hauteur, sinon tout descendrait.
  if (plan.scrollTop !== y) { boite.style.minHeight = haut + "px"; plan.scrollTop = y; }
}

// L'état qui vient de changer, dit aux lecteurs d'écran : hors de #vue, qui se redessine.
const annonceMatch = document.createElement("div");
annonceMatch.className = "em-annonce"; annonceMatch.setAttribute("role", "status");
document.body.append(annonceMatch);
const direMatch = (paires) => { annonceMatch.textContent = paires.map((p) => p.r.nom + ", " + (etatMatch(p)?.[1] || "").replace(/\u00a0/g, " ")).join(". "); };

/* ─── La relecture des états ─── tant que Match est à l'écran et qu'un message est en route, envoyé, ou remis sans que le
   client ait répondu : toutes les trois secondes pendant deux minutes, puis au retour dans la gestion. */
const RELIRE_MS = 3000, SUIVRE_MS = 120000;
let lectureMatch = 0, nonLus = false, suivreJusqua = 0, minuteurMatch = 0, retourMatch = 0;
const matchVu = () => S.vue === "match" && !document.hidden;
const enAttente = (...etats) => [...ENVOIS_MATCH.values()].some((e) => etats.includes(e.etat) || (e.etat === "remis" && !e.reponse));
/** Lit les états ; rejette sans réponse. Une lecture partie avant un envoi ne l'efface pas. */
async function lireEtatsMatch() {
  const n = ++lectureMatch, { envois } = await API.etatsWhatsapp();
  if (n !== lectureMatch || !Array.isArray(envois)) return;
  nonLus = false;
  ENVOIS_MATCH.clear();
  for (const e of envois) {
    ENVOIS_MATCH.set(e.recherche + " " + e.slug, e);
    if (["en_route", "envoye"].includes(e.etat)) suivreJusqua = Math.max(suivreJusqua, Math.min(Date.now(), Date.parse(e.quand)) + SUIVRE_MS);
  }
  suivreMatch();
}
// Une lecture manquée se refait, sinon un message déjà parti garderait ses boutons.
const lireEnvoisMatch = () => lireEtatsMatch().catch(() => {
  if (!nonLus) suivreJusqua = Math.max(suivreJusqua, Date.now() + SUIVRE_MS);
  nonLus = true;
  suivreMatch();
});
function suivreMatch() {
  clearTimeout(minuteurMatch);
  if (!matchVu() || !(nonLus || enAttente("en_route", "envoye")) || Date.now() > suivreJusqua) return;
  minuteurMatch = setTimeout(() => { if (matchVu()) relireMatch().finally(suivreMatch); }, RELIRE_MS);
}
async function relireMatch() {
  const texte = (p) => (p.r ? etatMatch(p)?.[1] || "" : ""), avant = new Map(MATCH.map((p) => [p, texte(p)]));
  // Le bien montré d'office le reste, même si son dernier client vient d'être traité.
  if (detailMontre()) S.match.bien ||= $("#vue .m-photo")?.dataset.v || null;
  await lireEnvoisMatch();
  const changes = MATCH.filter((p) => p.r && avant.has(p) && avant.get(p) !== texte(p));
  if (!changes.length) return;
  suivreJusqua = Date.now() + SUIVRE_MS;
  majMatch(); direMatch(changes);
  // Un message remis s'inscrit dans les envois du client : sa fiche et les Envois le relisent.
  const remis = changes.filter((p) => envoiMatch(p)?.etat === "remis").map((p) => p.recherche);
  if (remis.length) API.clients().then((c) => { (c.recherches || []).filter((r) => remis.includes(r.id)).forEach(remplacerRecherche); rendreNav(); }).catch(() => {});
}
function retourDansMatch() {
  if (!S.pret || !matchVu() || !(nonLus || enAttente("en_route", "envoye", "incertain")) || Date.now() - retourMatch < 1000) return;
  retourMatch = Date.now();
  relireMatch();
}
window.addEventListener("focus", retourDansMatch);
document.addEventListener("visibilitychange", retourDansMatch);

/* ─── Le numéro ─── le même lecteur que le serveur (lireNumero, gestion/envoi-match.mjs), qui garde le dernier mot :
   { tel, chiffres } prêt à partir, ou { manque } et le texte reste tel quel. */
const SANS_ZERO = "971|41|33|44|49|43|32|31", LONGUEURS = { 41: /^[2-9]\d{8}$/, 33: /^[1-9]\d{8}$/, 34: /^[5-9]\d{8}$/, 971: /^[2-9]\d{7,8}$/ };
function lireNumeroMatch(brut) {
  const NON = { manque: "Numéro non valide" };
  const t = String(brut ?? "").replace(/\p{Cf}/gu, "").replace(/\p{Pd}/gu, "-").replace(/\s+/g, " ").trim();
  if (!t) return { manque: "Numéro manquant" };
  if (!/^\+?[\d\s().\/-]+$/.test(t)) return NON;
  let n = (/^(?:\+|00)39/.test(t.replace(/\s/g, "")) ? t : t.replace(/\(0\)/g, "")).replace(/[^\d+]/g, "").replace(/^00/, "+");
  if (!n.startsWith("+")) {
    if (!/^0[1-9]\d+$/.test(n)) return n.length >= 9 && n.length <= 11 ? { manque: "Indicatif manquant" } : NON;
    if (/^07[5-9]/.test(n)) {
      if (n.length !== 10) return NON;
      if (/^\d{2}([\s.\/-]\d{2}){4}$/.test(t)) return { manque: "Indicatif manquant" };
      n = "+41" + n.slice(1);
    } else return n.length >= 9 && n.length <= 11 ? { manque: "Indicatif manquant" } : NON;
  }
  const c = n.slice(1).replace(new RegExp(`^(${SANS_ZERO})0`), "$1"), pays = Object.keys(LONGUEURS).find((i) => c.startsWith(i));
  if (!(pays ? LONGUEURS[pays].test(c.slice(pays.length)) : /^[1-9]\d{7,14}$/.test(c))) return NON;
  return { tel: telephone("+" + c), chiffres: c };
}

/* ─── La feuille ─── */
// feuilleMatch : la feuille ouverte { p, cle, envoi, fixe, texte, secours, accord, touche, part, ouverteA }.
// Pour cette page seulement, jamais dans le navigateur : le numéro tapé puis « Annuler », et le dernier numéro essayé.
let feuilleMatch = null;
const saisiesMatch = new Map(), essaisMatch = new Map();
const dansFeuille = (s) => document.querySelector("#voile .em-fen " + s);
const feuilleOuverte = () => !!feuilleMatch && !!document.querySelector("#voile:not([hidden]) .em-fen");
const numeroEnCause = (e) => (e && (["refuse", "echec"].includes(e.etat) && e.motif === "numero" || e.etat === "echec" && e.motif === "bloque") ? (e.etat === "refuse" ? "Refusé par WhatsApp" : ECHECS_MATCH[e.motif]) : "");
// Le WhatsApp du courtier : après un refus ou un échec dont le numéro lui-même n'est pas la raison certaine.
const repliPossible = (e) => !!e && (e.etat === "refuse" || (e.etat === "echec" && !["numero", "bloque", "bien"].includes(e.motif)));

function direFeuille(quoi, texte) {
  const e = dansFeuille("#em-err-" + quoi), x = dansFeuille("#em-" + quoi);
  if (!e || !x) return;
  e.textContent = texte;
  if (texte) x.setAttribute("aria-invalid", "true"); else x.removeAttribute("aria-invalid");
}
/** Un numéro que le serveur refuse (celui d'un autre contact) : son erreur revient tant qu'il n'a pas changé. */
function signalerNumero(tel, erreur) {
  feuilleMatch.signale = { chiffres: lireNumeroMatch(tel).chiffres, erreur };
  direFeuille("tel", erreur);
}
const viserFeuille = (s) => dansFeuille(s)?.focus({ preventScroll: true });
const caseAccord = () => `<div class="champ c4 em-accord"><div class="cases"><label><input type="checkbox" class="case" id="em-accord" aria-describedby="em-err-accord"><span>Accepte les messages WhatsApp</span></label></div><span class="em-erreur" id="em-err-accord" role="alert"></span></div>`;
function montrerAccord(manque) {
  feuilleMatch.accord = !manque;
  const la = dansFeuille(".em-accord");
  if (manque && !la) dansFeuille(".em-numero").insertAdjacentHTML("afterend", caseAccord());
  else if (!manque && la) la.remove();
}
/** La bulle : le message, ou sa place gardée pendant qu'il arrive (attend), ou ce qui l'empêche (rate). */
function dessinerBulle(quoi) {
  const f = feuilleMatch, b = bienDe(f.p.slug), choix = '<span class="em-choix">Recevoir la fiche</span><span class="em-choix">Pas pour moi</span>';
  // La longueur probable du message, en mots invisibles choisis pour se couper comme lui (à une ligne près) : la feuille ne
  // bouge pas quand il arrive.
  const long = 141 + [f.p.r.brut?.client?.prenom, b?.titre, lieu(b), prixTexte(b)].join("").length;
  const place = "la de pour message claire ".repeat(Math.ceil(long / 26)).slice(0, long);
  dansFeuille(".em-fond").setAttribute("aria-busy", quoi === "attend");
  // Une ligne ne commence pas par « : » : l'espace qui le précède devient insécable à l'écran, le texte envoyé reste celui du serveur.
  dansFeuille(".em-bulle").innerHTML = quoi === "texte" ? `<p>${esc(f.texte.replace(/ (?=[:;?!»])/g, "\u00a0"))}</p>${choix}`
    : `<p class="em-place" aria-hidden="true">${place}</p>${choix}` + (quoi === "attend" ? '<span class="squelettes em-attend" aria-hidden="true"><i></i><i></i><i></i></span>'
      : `<span class="em-rate" role="alert">${f.rate}${quoi === "rate" ? '<button type="button" class="btn btn-blanc" data-a="em-recharger">Réessayer</button>' : ""}</span>`);
}
function activerEnvoi(oui) {
  const b = dansFeuille("#em-ok");
  if (oui) b.removeAttribute("aria-disabled"); else b.setAttribute("aria-disabled", "true");
}
function majRepli() {
  const a = dansFeuille(".em-wa"), f = feuilleMatch;
  if (!a) return;
  if (!f.secours) return a.removeAttribute("href");
  a.href = "https://wa.me/" + (lireNumeroMatch(dansFeuille("#em-tel").value).chiffres || "") + "?text=" + encodeURIComponent(f.secours);
}
function mettreEnFormeMatch() {
  const t = dansFeuille("#em-tel"), lu = t && !t.readOnly && lireNumeroMatch(t.value);
  if (lu && lu.tel && lu.tel !== t.value) { t.value = lu.tel; majRepli(); }
}

async function chargerApercuMatch() {
  const f = feuilleMatch, t = () => dansFeuille("#em-tel");
  dessinerBulle("attend"); activerEnvoi(false);
  let a = null;
  try { a = await API.apercuWhatsapp(f.p.recherche, f.p.slug); } catch (e) {}
  if (feuilleMatch !== f || !feuilleOuverte()) return;
  if (!a) { f.rate = "Message non chargé"; return dessinerBulle("rate"); }
  Object.assign(f, { texte: a.texte, secours: a.secours });
  if (!a.accord === !!f.accord) montrerAccord(!a.accord);
  // Le numéro du serveur, tant que le courtier n'a rien écrit.
  if (!f.touche) {
    if (a.telephone && a.telephone !== t().value) t().value = a.telephone;
    if (!f.fixe && a.erreur && a.probleme !== "direct" && !dansFeuille("#em-err-tel").textContent) {
      signalerNumero(a.telephone, a.erreur);
      if (document.activeElement?.id === "f-titre") viserFeuille("#em-tel");
    }
  }
  majRepli();
  // Un bien qui ne peut plus partir : aucun texte ne sort, ni d'ici ni vers le WhatsApp du courtier.
  if (!f.texte) { f.rate = "Pas parti"; dansFeuille(".em-wa")?.remove(); return dessinerBulle("vide"); }
  dessinerBulle("texte");
  // Le plafond de WhatsApp vaut pour la journée.
  activerEnvoi(!(f.envoi?.etat === "echec" && f.envoi.motif === "plafond" && jourDuMatch(f.envoi.quand) === jourGeneve()));
}

function ouvrirFeuilleMatch(p) {
  const cle = clePaire(p), e = envoiMatch(p), c = p.r.brut?.client || {}, fixe = e?.etat === "incertain";
  const saisie = saisiesMatch.get(p.recherche), essai = essaisMatch.get(cle), reprise = !fixe && saisie && saisie.fiche === (c.telephone || "") ? saisie.tel : null;
  const valeur = fixe ? essai || "" : reprise ?? (c.telephone || essai || ""), lu = lireNumeroMatch(valeur);
  S.match.bien = p.slug;
  feuilleMatch = { p, cle, envoi: e, fixe, texte: null, secours: null, accord: fixe || !!c.accordWhatsapp, touche: reprise != null, part: false, ouverteA: performance.now() };
  fenetre({ titre: esc(p.r.nom), cls: "feuille em-fen", auFocus: false,
    corps: `<div class="champ c4 em-numero"><div class="em-lab"><label for="em-tel">Téléphone</label><span class="em-erreur" id="em-err-tel" role="alert"></span></div><input class="saisie num${fixe ? " em-fixe" : ""}" id="em-tel" type="tel" autocomplete="tel" enterkeyhint="done" value="${esc(lu.tel || valeur)}" aria-describedby="em-err-tel"${fixe ? " readonly" : ""}></div>
      ${feuilleMatch.accord ? "" : caseAccord()}
      <div class="c4 em-fond" role="group" aria-label="Message"><div class="em-bulle"></div></div>
      ${repliPossible(e) ? '<a class="btn btn-blanc c4 em-wa" data-a="em-wa" target="_blank" rel="noopener">Ouvrir WhatsApp</a>' : ""}`,
    pied: `${btnAnnuler}<button type="button" class="btn" id="em-ok" data-a="em-partir">Envoyer</button>` });
  dansFeuille("#f-titre").tabIndex = -1;
  // La raison au bout du libellé dès l'ouverture : le numéro déjà refusé, ou celui de la fiche qui ne peut pas partir.
  const cause = numeroEnCause(e), essaye = lireNumeroMatch(essai || c.telephone).chiffres;
  const erreur = fixe ? "" : cause && (!lu.chiffres || lu.chiffres === essaye) ? cause : valeur && lu.manque ? lu.manque : "";
  if (erreur) direFeuille("tel", erreur);
  // Le clavier s'ouvre seulement si le numéro manque ou est en cause ; sinon le titre, et Entrée n'envoie rien.
  viserFeuille(!fixe && (erreur || !valeur) ? "#em-tel" : "#f-titre");
  chargerApercuMatch();
}

/** Ferme la feuille. partie : le message est parti, son bouton n'est plus là, le focus va au nom du client. */
function fermerFeuilleMatch(partie) {
  const f = feuilleMatch, t = dansFeuille("#em-tel");
  // Un message en train de partir ne s'annule plus.
  if (f.part && !partie) return;
  if (!partie && !f.fixe && f.touche) saisiesMatch.set(f.p.recherche, { tel: t.value, fiche: f.p.r.brut?.client?.telephone || "" });
  feuilleMatch = null;
  fermer();
  const l = ligneDeMatch(f.cle);
  ((!partie && l?.querySelector('[data-a="em-envoyer"]')) || l?.querySelector(".m-nom"))?.focus({ preventScroll: true });
}

/** Le numéro d'abord, puis l'accord : une erreur à la fois, le focus sur ce qui manque. */
function partirMatch() {
  const f = feuilleMatch, t = dansFeuille("#em-tel"), b = dansFeuille("#em-ok"), a = dansFeuille("#em-accord"), lu = lireNumeroMatch(t.value);
  if (f.part || !f.texte || b.getAttribute("aria-disabled") === "true") return;
  // WhatsApp a déjà refusé ce numéro pour ce bien : le même ne repart pas.
  const refuse = f.envoi?.motif === "numero" && lu.chiffres && lu.chiffres === lireNumeroMatch(essaisMatch.get(f.cle)).chiffres;
  const pb = lu.manque || (refuse ? numeroEnCause(f.envoi) : f.signale?.chiffres && f.signale.chiffres === lu.chiffres ? f.signale.erreur : "");
  direFeuille("tel", pb); direFeuille("accord", "");
  if (pb) return viserFeuille("#em-tel");
  if (!f.accord && !a?.checked) { direFeuille("accord", "Accord manquant"); return viserFeuille("#em-accord"); }
  t.value = lu.tel;
  attendreMatch(true);
  API.envoyerWhatsapp({ recherche: f.p.recherche, slug: f.p.slug, telephone: lu.tel, accord: !!a?.checked, texte: f.texte })
    .then((r) => finirMatch(f, r.envoi, r.recherche, lu.tel), (e) => refuserMatch(f, e, lu.tel));
}
function attendreMatch(oui) {
  const b = dansFeuille("#em-ok");
  feuilleMatch.part = oui;
  b.classList.toggle("em-part", oui);
  if (oui) b.setAttribute("aria-busy", "true"); else b.removeAttribute("aria-busy");
  activerEnvoi(!oui);
  // Le message part : le numéro ne change plus, et rien ne s'annule.
  dansFeuille("#em-tel").readOnly = oui || feuilleMatch.fixe;
  const non = dansFeuille('[data-a="annuler-fen"]');
  if (oui) non.setAttribute("aria-disabled", "true"); else non.removeAttribute("aria-disabled");
}
function finirMatch(f, envoi, recherche, tel) {
  if (tel) essaisMatch.set(f.cle, tel); else essaisMatch.delete(f.cle);
  saisiesMatch.delete(f.p.recherche);
  if (envoi) { lectureMatch++; ENVOIS_MATCH.set(f.cle, envoi); }
  if (recherche) { remplacerRecherche(recherche); f.p.r = RECHERCHES.find((r) => r.id === f.p.recherche) || f.p.r; }
  if (feuilleMatch === f) { majMatch(); fermerFeuilleMatch(true); } else majMatch();
  direMatch([f.p]);
  suivreJusqua = Date.now() + SUIVRE_MS;
  suivreMatch();
}
async function refuserMatch(f, e, tel) {
  if (feuilleMatch !== f || e.statut === 401) return;
  const r = e.reponse || {};
  // Déjà parti, d'ici ou d'un autre appareil : l'état reçu fait foi.
  if (r.probleme === "etat" && r.envoi) return finirMatch(f, r.envoi);
  // Noté envoyé, ou recherche suspendue ou conclue, depuis un autre appareil : la ligne se met à jour.
  if (r.recherche) { finirMatch(f, null, r.recherche); return toast(r.erreur); }
  if (!r.erreur) return coupureMatch(f, tel);
  attendreMatch(false);
  if (r.probleme === "texte" && r.texte) {
    Object.assign(f, { texte: r.texte, secours: r.secours });
    dessinerBulle("texte"); majRepli();
    return toast(r.erreur);
  }
  if (r.champ === "accord") montrerAccord(true);
  const quoi = { telephone: "tel", accord: "accord" }[r.champ];
  if (!quoi) return toast(r.erreur);
  if (quoi === "tel") signalerNumero(tel, r.erreur); else direFeuille(quoi, r.erreur);
  viserFeuille("#em-" + quoi);
}
/** Le réseau est tombé pendant l'envoi : le message est peut-être parti. L'état se relit avant d'écrire quoi que ce soit. */
async function coupureMatch(f, tel) {
  const avant = f.envoi?.cle + "|" + f.envoi?.etat;
  let lu = false;
  for (const ms of [800, 1500, 3000]) {
    await new Promise((ok) => setTimeout(ok, ms));
    try { await lireEtatsMatch(); lu = true; break; } catch (e) {}
  }
  if (feuilleMatch !== f) return;
  const e = envoiMatch(f.p);
  if (lu && e && e.cle + "|" + e.etat !== avant) return finirMatch(f, e, null, tel);
  attendreMatch(false);
  // Un envoi sans réponse qu'on reprenait : le premier message est peut-être arrivé.
  toast(lu && e?.etat !== "incertain" ? "Pas parti" : "Sans réponse");
}

/* ─── Les gestes ─── */
const annulerFenAvantMatch = A["annuler-fen"], oublierOrdre = (a) => { const avant = A[a]; A[a] = (...x) => { ordreMatch.slug = null; return avant(...x); }; };
["aller", "m-bien", "m-fermer"].forEach(oublierOrdre);
Object.assign(A, {
  "em-envoyer": (v) => {
    const p = paireDe(v), r = p && RECHERCHES.find((x) => x.id === p.recherche);
    if (!r || !$("#voile").hidden) return;
    p.r = r;
    if (gestesMatch(p).envoyer) ouvrirFeuilleMatch(p);
  },
  "em-partir": () => { if (feuilleOuverte()) partirMatch(); },
  "em-recharger": () => { if (feuilleOuverte()) { chargerApercuMatch(); viserFeuille("#f-titre"); } },
  // Le WhatsApp du courtier, au numéro du champ. Au retour, la gestion ne sait pas si le message est parti : la ligne ne
  // change pas, et « Déjà envoyé » le note.
  "em-wa": (v, el, e) => {
    const lu = feuilleOuverte() ? lireNumeroMatch(dansFeuille("#em-tel").value) : {};
    if (feuilleMatch?.part || !el.href) return e.preventDefault();
    if (lu.manque) { e.preventDefault(); direFeuille("tel", lu.manque); return viserFeuille("#em-tel"); }
    setTimeout(() => { if (feuilleOuverte()) fermerFeuilleMatch(); }, 0);
  },
  "annuler-fen": (v, el, e) => (feuilleOuverte() ? fermerFeuilleMatch() : annulerFenAvantMatch(v, el, e)),
});
// La première demi-seconde de la feuille ignore tout appui, sans changer d'aspect : son « Envoyer » peut tomber sous le
// doigt qui vient de toucher celui de la ligne.
document.addEventListener("click", (e) => {
  if (feuilleOuverte() && e.target.closest("#voile") && performance.now() - feuilleMatch.ouverteA < 500) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
document.addEventListener("input", (e) => {
  if (!feuilleOuverte()) return;
  if (e.target.id === "em-tel") { feuilleMatch.touche = true; direFeuille("tel", ""); majRepli(); }
  if (e.target.id === "em-accord") direFeuille("accord", "");
});
// Le champ quitté, « 079 000 11 11 » devient « +41 79 000 11 11 ».
document.addEventListener("focusout", (e) => { if (e.target.id === "em-tel") mettreEnFormeMatch(); });
document.addEventListener("keydown", (e) => {
  if (!feuilleOuverte()) return;
  // « OK » du clavier met le numéro en forme et ferme le clavier ; il n'envoie rien.
  if (e.key === "Enter" && e.target.id === "em-tel") { e.preventDefault(); e.target.blur(); }
  // Tab tourne entre les commandes de la feuille.
  if (e.key === "Tab") {
    const l = [...$("#voile .em-fen").querySelectorAll("button, a[href], input")].filter((x) => x.offsetParent), i = l.indexOf(document.activeElement);
    if (i < 0 ? e.shiftKey || !document.activeElement?.closest(".em-fen") : i === (e.shiftKey ? 0 : l.length - 1)) { e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0].focus(); }
  }
});
