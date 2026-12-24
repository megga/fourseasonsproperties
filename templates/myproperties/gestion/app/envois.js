// Les envois (lot 5, Greg, 21.12.2026 : « un onglet des messages envoyés au client pour que je puisse avoir un suivi de
// ce que j'ai envoyé à qui »). Module envois (gestion/modules.mjs) : sans lui, ce script n'est pas servi.
//
// Une ligne par bien envoyé, le plus récent d'abord : le client, le bien, le jour et qui l'a envoyé, son état. « À
// relancer » : sans retour, le jour de relance venu (choisi à la main, sinon quatre jours après l'envoi). La relance
// elle-même part sur WhatsApp par Alix (gestion/envois.mjs) ; l'écran ne fait que la montrer et la déplacer.

const JOURS_RELANCE = 4;
const plusJours = (jour, n) => { const [a, m, j] = jour.split("-").map(Number); return new Date(Date.UTC(a, m - 1, j + n)).toISOString().slice(0, 10); };
const jourRelance = (e) => e.rappel || plusJours(e.envoye, JOURS_RELANCE);
const repondu = (e) => !!e.repondu || !!String(e.retour || "").trim();
const NOM_PLAT = (n) => plat(String(n || "").replace(/\s+/g, " ").trim());
// Par bien et par client, l'envoi le plus récent seul suit le bien (gestion/envois.mjs, une relance par bien).
const cleBien = (e) => (e.slug ? "s:" + e.slug : "r:" + NOM_PLAT(e.reference));
const plusRecent = (a, b) => a.envoye > b.envoye || (a.envoye === b.envoye && a.id > b.id);
// L'état d'un envoi : répondu ; suivi (un renvoi plus récent du même bien le remplace) ; arrêté (client conclu ou
// suspendu : aucune relance) ; à relancer (le jour venu) ; en attente.
function etatEnvoi(e) {
  if (repondu(e)) return "repondu";
  if ((e.r.envois || []).some((x) => x !== e && cleBien(x) === cleBien(e) && plusRecent(x, e))) return "suivi";
  if (["conclue", "suspendue"].includes(e.r.statut)) return "arrete";
  return jourRelance(e) <= jourGeneve() ? "relancer" : "attente";
}
const DANS_FILTRE = { relancer: ["relancer"], attente: ["attente", "arrete"], repondu: ["repondu"] };
const tousLesEnvois = () => RECHERCHES.flatMap((r) => (r.envois || []).map((e) => ({ ...e, r })))
  .sort((a, b) => (b.envoye || "").localeCompare(a.envoye || "") || b.id - a.id);
const nbARelancer = () => tousLesEnvois().filter((e) => etatEnvoi(e) === "relancer").length;
const FILTRES_ENVOIS = [["relancer", "À relancer"], ["attente", "En attente"], ["repondu", "Répondus"], ["tous", "Tous"]];
S.envois = { filtre: "", q: "", n: 30 };
const filtreEnvois = () => S.envois.filtre || (nbARelancer() ? "relancer" : "tous");
// Jamais un code ni un slug : le titre du bien, sinon ce que les Envois ont noté (vues.js, titreEnvoye).
const titreBienEnvoi = (e) => titreEnvoye(e);
const PAR = { alix: "par Alix", match: "depuis Match" };
const dansEnvois = (e, f) => f === "tous" || (DANS_FILTRE[f] || []).includes(etatEnvoi(e));

function envoisVus() {
  const f = filtreEnvois(), q = plat(S.envois.q.trim());
  return tousLesEnvois().filter((e) => (q ? plat(`${e.r.nom} ${titreBienEnvoi(e)} ${e.reference || ""} ${bienDe(e.slug)?.ref || ""}`).includes(q) : dansEnvois(e, f)));
}

const IC_RETIRER = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4h6v3"/></svg>';
function ligneDesEnvois(e) {
  const etat = etatEnvoi(e), b = bienDe(e.slug), titre = titreBienEnvoi(e);
  const bien = b ? `<button type="button" class="env-bien" data-a="ouvrir" data-v="${esc(e.slug)}">${esc(titre)}</button>` : `<span class="env-bien">${esc(titre)}</span>`;
  const quand = [dateEnvoi(e.envoye), PAR[e.origine]].filter(Boolean).join(" ");
  const cle = `data-r="${e.r.id}" data-v="${e.id}"`;
  const date = dateEnvoi(jourRelance(e));
  const puce = etat === "repondu" ? `<button type="button" class="puce env-puce" data-a="e-retour" ${cle} aria-label="Répondu, modifier le retour">Répondu</button>`
    : etat === "arrete" ? `<span class="puce puce-${e.r.statut} env-puce">${STATUT_NOM[e.r.statut]}</span>`
    : etat === "suivi" ? ""
    : `<button type="button" class="puce puce-date env-puce${etat === "relancer" ? " puce-relance" : ""}" data-a="e-rappel" ${cle} aria-label="${etat === "relancer" ? "À relancer, déplacer le rappel" : `Rappel le ${date}, déplacer`}">${icClient("cloche", 14)}${etat === "relancer" ? "À relancer" : date}</button>`;
  const bouton = ["relancer", "attente", "arrete"].includes(etat) ? `<button type="button" class="btn btn-blanc env-repondu" data-a="e-retour" ${cle}>Répondu</button>` : "";
  const retour = etat === "repondu" && String(e.retour || "").trim() ? `<span class="env-retour">${esc(e.retour)}</span>` : "";
  return `<div class="env-ligne" data-r="${e.r.id}" data-v="${e.id}"><div class="env-texte"><button type="button" class="rech-nom env-client" data-a="e-client-ouvrir" data-v="${e.r.id}">${esc(e.r.nom)}</button>${bien}<span class="sous">${esc(quand)}</span>${retour}</div>
    <div class="env-droite">${puce}${bouton}<button type="button" class="env-retirer" data-a="e-retirer" ${cle} aria-label="Retirer l’envoi" title="Retirer l’envoi">${IC_RETIRER}</button></div></div>`;
}

function listeEnvois() {
  const l = envoisVus(), vus = l.slice(0, S.envois.n), reste = l.length - vus.length;
  if (!l.length) return `<div class="vide">${S.envois.q ? "Aucun envoi ne correspond." : "Aucun envoi."}</div>`;
  return vus.map(ligneDesEnvois).join("") + (reste ? `<button type="button" class="contacts-suite" data-a="e-plus">Voir les ${Math.min(reste, 30)} suivants</button>` : "");
}

function vueEnvois() {
  const tous = tousLesEnvois(), f = filtreEnvois(), nb = (k) => tous.filter((e) => dansEnvois(e, k)).length;
  return `<div class="contacts-tete"><h1 class="titre-page"><em>Envois</em></h1><button type="button" class="btn contacts-nouveau" data-a="e-nouveau" aria-label="Nouvel envoi"><span class="plus-signe">+</span><span class="plus-mot">Nouveau</span></button></div>
  ${tous.length ? `<input class="saisie contacts-q" id="envois-q" type="search" value="${esc(S.envois.q)}" placeholder="Chercher" aria-label="Chercher un envoi">
  <div class="choix-groupe contacts-filtres env-filtres"${S.envois.q ? " hidden" : ""}>${FILTRES_ENVOIS.filter(([k]) => k === f || nb(k)).map(([k, l]) => `<button type="button" data-a="e-filtre" data-v="${k}" aria-pressed="${f === k}">${l} <span class="num">${nb(k)}</span></button>`).join("")}</div>
  <div id="envois-liste" class="env-liste">${listeEnvois()}</div>` : '<div class="vide">Aucun envoi.</div>'}`;
}

// Le filtre choisi reste visible quand les filtres défilent de côté (téléphone), après chaque rendu.
new MutationObserver(() => {
  const actif = document.querySelector('.env-filtres [aria-pressed="true"]');
  if (actif && actif.dataset.vu !== "1") { actif.dataset.vu = "1"; actif.scrollIntoView({ block: "nearest", inline: "nearest" }); }
}).observe(document.body, { childList: true, subtree: true });

document.addEventListener("input", (ev) => {
  // Retaper le client ou le bien oublie le choix fait dans la liste (fenetres.js : data-k).
  if ((ev.target.id === "e-client" || ev.target.id === "e-bien") && ev.isTrusted) { delete ev.target.dataset.k; ev.target.removeAttribute("aria-invalid"); }
  if (ev.target.id !== "envois-q") return;
  S.envois.q = ev.target.value; S.envois.n = 30;
  const l = $("#envois-liste"), f = $(".env-filtres");
  if (l) l.innerHTML = listeEnvois();
  if (f) f.hidden = !!S.envois.q.trim();
});

// Une fenêtre des Envois fermée rend le focus au bouton qui l'a ouverte, sinon à la ligne suivante, sinon à la recherche.
let RETOUR_ENVOI = null;
const retenirFocus = (el) => {
  const ligne = el.closest(".env-ligne");
  RETOUR_ENVOI = { a: el.dataset.a, r: el.dataset.r, v: el.dataset.v, suivante: ligne?.nextElementSibling?.matches(".env-ligne") ? [ligne.nextElementSibling.dataset.r, ligne.nextElementSibling.dataset.v] : null };
};
function rendreFocusEnvoi() {
  const f = RETOUR_ENVOI; RETOUR_ENVOI = null;
  if (!f || S.vue !== "envois") return;
  const sel = (a, r, v) => document.querySelector(`#envois-liste [data-a="${a}"][data-r="${r}"][data-v="${v}"]`);
  const ligne = (r, v) => document.querySelector(`#envois-liste .env-ligne[data-r="${r}"][data-v="${v}"]`);
  const cible = (f.a && !f.r && document.querySelector(`[data-a="${f.a}"]`)) || (f.a && sel(f.a, f.r, f.v)) || ligne(f.r, f.v)?.querySelector("button")
    || (f.suivante && ligne(...f.suivante)?.querySelector("button")) || $("#envois-q");
  cible?.focus({ preventScroll: false });
}
new MutationObserver(() => { if ($("#voile")?.hidden && RETOUR_ENVOI) requestAnimationFrame(rendreFocusEnvoi); })
  .observe(document.getElementById("voile") || document.body, { attributes: true, attributeFilter: ["hidden"] });

// La saisie à la main : le client (connu, ou un nouveau nom), le bien (une fiche, ou la référence telle quelle). Deux
// noms pareils se distinguent par le téléphone, sinon la recherche ; deux titres pareils, par la commune et le prix.
const telEnvoi = (r) => String(r.brut?.client?.telephone || "").trim();
PROPOSE["e-client"] = { memes: true, source: (q) => {
  const l = RECHERCHES.filter((r) => !q || NOM_PLAT(r.nom).includes(NOM_PLAT(q))).map((r) => [r.nom, telEnvoi(r) || phraseContact(r), r.id]);
  // Un homonyme : « Nouveau client » sous le même nom.
  return q && l.some(([n]) => NOM_PLAT(n) === NOM_PLAT(q)) ? [...l.slice(0, 7), [q.replace(/\s+/g, " ").trim(), "Nouveau client", "nouveau"]] : l;
} };
PROPOSE["e-bien"] = { memes: true, source: (q) => BIENS.filter((b) => !q || NOM_PLAT(`${b.titre} ${b.ref}`).includes(NOM_PLAT(q)))
  .map((b) => [b.titre || "Sans titre", [b.commune, prixTexte(b)].filter(Boolean).join(", "), b.slug]) };
const dateChamp = (id, label, val, o = "") => `<div class="champ c2"><label for="${id}">${label}</label><input class="saisie" type="date" id="${id}" value="${esc(val || "")}"${o}></div>`;
const rangerRecherche = (brut) => { const r = rechercheDepuis(brut), i = RECHERCHES.findIndex((x) => x.id === r.id); if (i >= 0) RECHERCHES[i] = r; else RECHERCHES.unshift(r); };
const envoiDeLaLigne = (rid, id) => (RECHERCHES.find((r) => r.id === rid)?.envois || []).find((e) => String(e.id) === String(id));
// Un champ en erreur : le message, et le focus dans le champ.
const erreurChamp = (id, t) => { toast(t); const e = document.getElementById(id); if (e) { e.focus(); e.setAttribute("aria-invalid", "true"); } };
const MAX_REFERENCE = 160;

Object.assign(A, {
  "e-filtre": (v) => { S.envois.filtre = v; S.envois.n = 30; rendreGarder(); },
  "e-plus": () => { S.envois.n += 30; $("#envois-liste").innerHTML = listeEnvois(); },
  "e-client-ouvrir": (v) => { S.ouverte = v; S.contacts.depuisMatch = null; S.contacts.depuisEnvois = v; A.aller("recherches"); },
  "e-nouveau": (v, el) => {
    RETOUR_ENVOI = { a: "e-nouveau" };
    fenetre({
      titre: "Nouvel envoi", cls: "fenetre-envoi",
      corps: `${champPropose("e-client", "Client", "", "c4")}${champPropose("e-bien", "Bien", "", "c4")}
        ${dateChamp("e-date", "Envoyé le", jourGeneve(), ` max="${jourGeneve()}"`)}${dateChamp("e-rappel", "Rappel le", "", ` min="${jourGeneve(1)}"`)}`,
      pied: `${btnAnnuler}<button type="button" class="btn" data-a="e-nouveau-ok">Enregistrer</button>`,
    });
    $("#e-bien")?.setAttribute("maxlength", String(MAX_REFERENCE));
  },
  "e-nouveau-ok": () => {
    const ec = $("#e-client"), eb = $("#e-bien");
    const nom = ec.value.replace(/\s+/g, " ").trim(), bienTape = eb.value.replace(/\s+/g, " ").trim();
    if (!nom) return erreurChamp("e-client", "Il faut le client.");
    if (!bienTape) return erreurChamp("e-bien", "Il faut le bien envoyé.");
    // Le client : celui choisi dans la liste ; sinon le seul de ce nom ; sinon un nouveau client.
    const memes = RECHERCHES.filter((r) => NOM_PLAT(r.nom) === NOM_PLAT(nom));
    const k = ec.dataset.k, r = k === "nouveau" ? null : k ? RECHERCHES.find((x) => x.id === k) : memes.length === 1 ? memes[0] : null;
    if (!k && memes.length > 1) return erreurChamp("e-client", "Choisissez le client dans la liste.");
    const titres = BIENS.filter((b) => NOM_PLAT(b.titre) === NOM_PLAT(bienTape) || (b.ref && NOM_PLAT(b.ref) === NOM_PLAT(bienTape)));
    const b = eb.dataset.k ? bienDe(eb.dataset.k) : titres.length === 1 ? titres[0] : null;
    if (!eb.dataset.k && titres.length > 1) return erreurChamp("e-bien", "Choisissez le bien dans la liste.");
    const mots = nom.split(" "), client = mots.length > 1 ? { prenom: mots[0], nom: mots.slice(1).join(" ") } : { prenom: "", nom };
    const corps = { ...(r ? { recherche: r.id } : { client }), ...(b ? { slug: b.slug, reference: (b.titre || "").slice(0, MAX_REFERENCE) } : { reference: bienTape.slice(0, MAX_REFERENCE) }),
      date: $("#e-date").value || jourGeneve(), rappel: $("#e-rappel").value || null };
    agir(() => API.saisirEnvoi(corps), (rep) => {
      rangerRecherche(rep.recherche); S.envois.filtre = "tous"; S.envois.q = ""; S.envois.n = 30;
      RETOUR_ENVOI = { a: "", r: rep.recherche.id, v: String(rep.envoi) };
      fermer(); rendreGarder(); toast("Envoi enregistré");
    });
  },
  "e-retour": (v, el) => {
    const rid = el.dataset.r, e = envoiDeLaLigne(rid, v), r = RECHERCHES.find((x) => x.id === rid);
    if (!e || !r) return;
    retenirFocus(el);
    fenetre({
      titre: esc(r.nom), sous: titreEnvoye(e), cls: "fenetre-envoi",
      corps: `<div class="champ c4"><label for="e-texte">Retour</label><textarea class="saisie" id="e-texte" rows="3" maxlength="1000">${esc(e.retour || "")}</textarea></div>`,
      pied: `${repondu(e) ? `<button type="button" class="lien env-effacer" data-a="e-retour-ok" data-r="${rid}" data-v="${v}" data-effacer="1">Sans réponse</button>` : ""}${btnAnnuler}<button type="button" class="btn" data-a="e-retour-ok" data-r="${rid}" data-v="${v}">Répondu</button>`,
    });
  },
  "e-retour-ok": (v, el) => {
    const rid = el.dataset.r, e = envoiDeLaLigne(rid, v);
    if (!e) return;
    const avant = { retour: e.retour || "", repondu: !!e.repondu };
    const efface = !!el.dataset.effacer, champs = efface ? { retour: "", repondu: false } : { retour: $("#e-texte").value.trim(), repondu: true };
    agir(() => API.changerEnvoi(rid, v, champs), (rep) => {
      rangerRecherche(rep.recherche); fermer(); rendreGarder();
      toast(efface ? "Sans réponse" : "Répondu", { libelle: "Annuler", faire: () => agir(() => API.changerEnvoi(rid, v, avant), (x) => { rangerRecherche(x.recherche); rendreGarder(); }) });
    });
  },
  "e-rappel": (v, el) => {
    const rid = el.dataset.r, e = envoiDeLaLigne(rid, v), r = RECHERCHES.find((x) => x.id === rid);
    if (!e || !r) return;
    retenirFocus(el);
    fenetre({
      titre: esc(r.nom), sous: titreEnvoye(e), cls: "fenetre-envoi",
      corps: dateChamp("e-quand", "Rappel le", jourRelance(e) > jourGeneve() ? jourRelance(e) : "", ` min="${jourGeneve(1)}"`).replace("c2", "c4"),
      pied: `${e.rappel ? `<button type="button" class="lien env-effacer" data-a="e-rappel-ok" data-r="${rid}" data-v="${v}" data-effacer="1">${esc("Quatre jours après l’envoi")}</button>` : ""}${btnAnnuler}<button type="button" class="btn" data-a="e-rappel-ok" data-r="${rid}" data-v="${v}">Enregistrer</button>`,
    });
  },
  "e-rappel-ok": (v, el) => {
    const rid = el.dataset.r, e = envoiDeLaLigne(rid, v), quand = el.dataset.effacer ? null : $("#e-quand").value;
    if (quand === "") return erreurChamp("e-quand", "Il faut le jour du rappel.");
    // Rien de changé : la fenêtre se ferme, sans message.
    if (!e || (quand || null) === (e.rappel || null) || (!e.rappel && quand === jourRelance(e))) return fermer();
    agir(() => API.changerEnvoi(rid, v, { rappel: quand }), (rep) => { rangerRecherche(rep.recherche); fermer(); rendreGarder(); if (quand) toast("Rappel enregistré"); });
  },
  // Une erreur de saisie : l'envoi retiré de la vue, « Annuler » le remet tel quel.
  "e-retirer": (v, el) => {
    const rid = el.dataset.r, e = envoiDeLaLigne(rid, v);
    if (!e) return;
    retenirFocus(el); RETOUR_ENVOI.a = "";
    agir(() => API.retirerEnvoi(rid, v), (rep) => {
      rangerRecherche(rep.recherche); rendreGarder(); requestAnimationFrame(rendreFocusEnvoi);
      const remis = { reference: e.reference || "", slug: e.slug || "", date: e.envoye, retour: e.retour || "", repondu: e.repondu || false,
        rappel: e.rappel && e.rappel > jourGeneve() ? e.rappel : null, origine: e.origine || "gestion" };
      toast("Envoi retiré", { libelle: "Annuler", faire: () => agir(() => API.remettreEnvoi(rid, remis), (x) => { rangerRecherche(x.recherche); rendreGarder(); }) });
    });
  },
});
