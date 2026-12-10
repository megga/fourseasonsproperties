// Les fenêtres : messages, champs, nouvelle annonce en quatre étapes, panneau « Modifier », photos, accès, réglages.
/* Fenêtres */
let minuteur;
function toast(t) {
  const e = $("#toast"), etaitCache = e.hidden;
  e.textContent = t; e.hidden = false;
  anim(e, etaitCache ? { opacity: [0, 1], y: [24, 0], scale: [0.96, 1] } : { scale: [1.03, 1] }, RESSORT);
  clearTimeout(minuteur);
  minuteur = setTimeout(() => { const a = anim(e, { opacity: [1, 0], y: [0, 12] }, { duration: 0.22 }, true); setTimeout(() => (e.hidden = true), a ? 230 : 0); }, 3600);
}
function fenetre({ titre, sous = "", avant = "", corps = "", pied, large = false, cls = "" }) {
  const v = $("#voile"), nouvelle = v.hidden, ancienTitre = v.querySelector("#f-titre")?.textContent;
  v.innerHTML = `<div class="fenetre${large ? " large" : ""}${cls ? " " + cls : ""}" role="dialog" aria-modal="true" aria-labelledby="f-titre"><div class="f-entete-fen"><h2 id="f-titre">${titre}</h2>${sous ? `<p>${esc(sous)}</p>` : ""}</div>${avant}${corps ? `<div class="f-champs">${corps}</div>` : ""}<div class="pied">${pied}</div></div>`;
  v.hidden = false;
  // Une fenêtre s'ouvre en simple fondu et se ferme sans effet : rien qui scintille.
  if (nouvelle) anim(v, { opacity: [0, 1] }, { duration: 0.18, ease: "easeOut" });
  else if (ancienTitre !== titre.replace(/<[^>]+>/g, "")) anim(v.firstElementChild.children, { opacity: [0, 1] }, { duration: 0.22, ease: "easeOut" });
  fermerMenu();
  deroulants(v);
  marquerPhotos(v);
  v.querySelectorAll("textarea").forEach(ajuster);
  if (!v.querySelector("#form-ok")) rejouerFondu();
  const f = v.querySelector("input:not([type=file]),textarea,select");
  if (f && !large) f.focus();
}
// Le brouillon de la fenêtre (brouillons.js) garde sa dernière saisie avant qu'elle disparaisse.
const fermer = () => { BROUILLON.lacher(); const v = $("#voile"); v.hidden = true; v.innerHTML = ""; S.form = null; S.sale = false; };
const ajuster = (t) => { t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; };
const btnAnnuler = `<button type="button" class="btn btn-blanc" data-a="annuler-fen">Annuler</button>`;
function copier(texte, message) {
  try { navigator.clipboard.writeText(texte).then(() => toast(message), () => toast("Copie refusée ici : " + texte)); } catch (e) { toast("Copie refusée ici : " + texte); }
}
const champ = (k, label, val, cls = "c2", o = {}) => `<div class="champ ${cls}"><label for="ch-${k}">${label}</label>${o.area
  ? `<textarea class="saisie" id="ch-${k}" data-c="f.${k}" rows="${o.rows || 3}">${esc(val)}</textarea>`
  : `<input class="saisie${o.num ? " num" : ""}" id="ch-${k}" data-c="f.${k}" value="${esc(val)}"${o.num ? ' inputmode="numeric"' : ""}${o.ph ? ` placeholder="${esc(o.ph)}"` : ""}${o.liste ? ` list="${o.liste}"` : ""}>`}</div>`;
const champP = (id, label, val, cls, ph) => `<div class="champ ${cls}"><label for="${id}">${label}</label><input class="saisie" id="${id}" value="${esc(val)}"${ph ? ` placeholder="${esc(ph)}"` : ""}></div>`;
// Les listes déroulantes de la nouvelle annonce : même rôle que les boutons de groupe.
const liste = (k, label, val, opts, cls = "c2", vide = "") => `<div class="champ ${cls}"><label for="ch-${k}">${label}</label><select class="saisie" id="ch-${k}" data-c="f.${k}">${vide ? `<option value=""${val ? "" : " selected"} disabled>${vide}</option>` : ""}${opts.map(([v, l]) => `<option value="${esc(v)}"${val === v ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></div>`;
const groupeBoutons = (k, label, val, opts, cls = "c2") => `<div class="champ ${cls}"><span class="lab">${label}</span><div class="choix-groupe" role="group">${opts.map(([v, l]) => `<button type="button" data-a="f-choix" data-k="${k}" data-v="${v}" aria-pressed="${val === v}">${l}</button>`).join("")}</div></div>`;

/* Modifier ou créer une annonce : la même fenêtre */
function formDe(b) {
  if (b) return {
    titre: b.titre, blocs: b.description.map((x) => typeof x === "string" ? { t: "p", v: x } : x[0] === "titre" ? { t: "h", v: x[1] } : { t: "l", v: x[1].join("\n") }),
    transaction: b.transaction, modePrix: b.montant == null ? "demande" : "montant", montant: b.montant == null ? "" : espaces(b.montant), devise: b.devise, periode: b.periode || "mois",
    type: b.type, site: b.site, commune: b.site === "geneve" ? b.commune : b.quartier, lieuChoisi: b.site === "geneve" ? b.commune : b.quartier, lieuDepart: b.site === "geneve" ? b.commune : b.quartier, npa: (/(?:^|[\s,])(\d{4,5})\s/.exec(b.adresse) || [])[1] || "", localite: "", adresseAuto: false, adresse: b.adresse, ref: b.ref,
    surface: b.surface ?? "", terrain: b.terrain ?? "", pieces: b.pieces ?? "", chambres: b.chambres ?? "", sdb: b.sdb ?? "", parkings: b.parkings ?? "", visibilite: "enligne", photos: [],
  };
  const site = S.site === "tous" ? "geneve" : S.site;
  return { titre: "", blocs: [{ t: "p", v: "" }], transaction: "vente", modePrix: "montant", montant: "", devise: DEVISE_SITE[site], periode: "mois",
    type: "", site, commune: "", lieuChoisi: null, npa: "", localite: "", adresseAuto: true, etape: 0, max: 0, adresse: "", ref: "", surface: "", terrain: "", pieces: "", chambres: "", sdb: "", parkings: "", visibilite: "enligne", photos: [] };
}
const platLieu = (t) => plat(t).replace(/[^a-z0-9]+/g, " ").trim();
const lieuValide = (f) => { const q = String(f.commune).trim(); return !!q && (f.lieuChoisi === q || LIEUX[f.site].some((x) => platLieu(x[0]) === platLieu(q))); };
function manqueLieu(f) {
  const m = [], nom = f.site === "geneve" ? "la commune" : "le quartier";
  if (!String(f.commune).trim()) m.push(nom); else if (!lieuValide(f)) m.push(`Choisissez ${nom} dans la liste.`);
  else if (npasDe(f).length && !String(f.npa).trim() && (f.creation || f.lieuChoisi !== f.lieuDepart)) m.push("le code postal");
  if (!String(f.adresse).trim()) m.push("l’adresse");
  return m;
}
function manqueEtape(f, e) {
  if (e === 0) return manqueLieu(f);
  const m = [];
  if (e === 1) {
    if (!f.type) m.push("le type");
    if (f.modePrix === "montant" && !(+String(f.montant).replace(/\D/g, "") > 0)) m.push("le prix");
    if (CHIFFRES.some((k) => Number.isNaN(entierDe(f[k])))) m.push("des chiffres en nombres entiers (surface, pièces, chambres…)");
  }
  if (e === 2) { if (!f.titre.trim()) m.push("le titre"); if (!f.blocs.some((x) => x.v.trim())) m.push("la description"); }
  return m;
}
const manque = () => [0, 1, 2].flatMap((e) => manqueEtape(S.form, e));
// Ce qui manque ne s'affiche qu'au moment où l'on veut continuer, créer ou enregistrer sans l'avoir rempli.
const manqueActuel = (f) => f.creation && f.etape < 3 ? manqueEtape(f, f.etape) : manque();
function etatForm() {
  const f = S.form, m = manqueActuel(f);
  const conseil = m.find((x) => x.startsWith("Choisissez"));
  const montrer = f.creation ? f.essai === f.etape : !!f.essai;
  const e = $("#manque"), b = $("#form-ok");
  if (e) e.textContent = !montrer || !m.length ? "" : conseil || "Il manque " + m.join(", ").replace(/, ([^,]*)$/, " et $1") + ".";
  if (b) b.disabled = !f.creation && !S.sale;
}
function bloque() {
  const f = S.form;
  if (!manqueActuel(f).length) return false;
  f.essai = f.creation ? f.etape : true;
  etatForm();
  return true;
}
function grillePhotos(liste, creation) {
  return `<div class="depot c4" data-a="choisir-photos" role="button" tabindex="0">${TACTILE ? "Ajouter des photos" : "Glissez vos photos ici, ou cliquez"}</div>
    ${liste.length ? `<div class="photos-grille">${liste.map((p, k) => `<div class="photo-carte" draggable="true" data-glisser="${k}">
      <div class="photo-img">${photo(p.src)}${k === 0 ? '<span class="couv">Couverture</span>' : ""}<button type="button" class="retirer" data-a="photo-retirer" data-v="${k}" aria-label="Retirer la photo">×</button></div>
      ${creation ? "" : `<input class="saisie" id="leg-${k}" data-c="leg.${k}" value="${esc(p.legende)}" placeholder="Légende" aria-label="Légende de la photo ${k + 1}">`}
      ${k > 0 ? `<button type="button" class="mettre" data-a="photo-couverture" data-v="${k}">Mettre en couverture</button>` : ""}
    </div>`).join("")}</div>` : ""}`;
}
// Hors de Suisse : une commune de France voisine de la liste, ou un « Autre lieu » qui n'est pas dans la liste
// (choisi tel quel, il vaut la confirmation « hors de Suisse » que demande le serveur, gestion/communes.mjs).
const horsDeSuisse = (n) => { const e = entreeLieu("geneve", n); return !e || /France/.test(e[1]); };
const entreeLieu = (site, n) => { const p = platLieu(n); return p ? LIEUX[site].find((x) => platLieu(x[0]) === p) : null; };
const regionDe = (site, n) => (entreeLieu(site, n) || [])[1] || "";
const npasDe = (f) => f.site === "dubai" ? [] : ((entreeLieu(f.site, f.lieuChoisi) || [])[3] || []);
// La description s'écrit comme dans un document : du texte, des intertitres et des listes à puces, sans blocs à déplacer.
const htmlDescription = (blocs) => (blocs.filter((x) => x.v.trim()).map((x) => x.t === "h" ? `<h3>${esc(x.v)}</h3>` : x.t === "l" ? `<ul>${x.v.split("\n").filter((l) => l.trim()).map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : `<p>${esc(x.v)}</p>`).join("")) || "<p><br></p>";
function lireDescription(el) {
  const blocs = [];
  el.childNodes.forEach((n) => {
    const t = (n.textContent || "").replace(/\u00a0/g, " ").trim();
    if (n.nodeName === "UL" || n.nodeName === "OL") { const items = [...n.querySelectorAll("li")].map((li) => li.textContent.trim()).filter(Boolean); if (items.length) blocs.push({ t: "l", v: items.join("\n") }); }
    else if (/^H[1-6]$/.test(n.nodeName)) { if (t) blocs.push({ t: "h", v: t }); }
    else if (t) blocs.push({ t: "p", v: t });
  });
  return blocs.length ? blocs : [{ t: "p", v: "" }];
}
const NOM_ETAPES = ["Le lieu", "Le bien", "Les textes", "Les photos"];
function adresseDe(f) {
  const r = regionDe(f.site, f.lieuChoisi), npa = String(f.npa || "").trim(), avec = (npa ? npa + " " : "") + (f.localite || f.commune);
  return f.site === "dubai" ? `${f.commune}, Émirats arabes unis` : f.site === "marbella" ? `${avec}, Espagne` : /France/.test(r) ? `${avec}, France` : r ? `${avec}, ${r}` : avec;
}
const resumeCodes = (l) => { const c = [...new Set(l.map((x) => x[0]))]; return c.length > 3 ? `${c[0]} à ${c[c.length - 1]}` : c.join(", "); };
function champLieu(f, grand) {
  const nom = f.site === "geneve" ? "Commune" : "Quartier";
  return `<div class="champ c4${grand ? " lieu-grand" : ""}">${grand ? "" : `<label for="ch-commune">${nom}</label>`}
    <input class="saisie${grand ? " geante" : ""}" id="ch-commune" data-c="f.commune" value="${esc(f.commune)}" placeholder="${f.site === "geneve" ? "Commune ou code postal" : "Quartier"}" aria-label="${nom}" autocomplete="off" spellcheck="false" role="combobox" aria-controls="sugg" aria-autocomplete="list">
    <div class="suggestions" id="sugg" role="listbox" hidden></div></div>`;
}
function champNpa(f, cls) {
  if (f.site === "dubai") return "";
  const l = npasDe(f);
  if (l.length > 1 && f.creation) return `<div class="champ ${cls}"><label for="ch-npaChoix">Code postal</label><select class="saisie" id="ch-npaChoix" data-c="f.npaChoix">${f.npa ? "" : '<option value="" selected disabled>Choisir</option>'}${l.map(([n, loc]) => `<option value="${n}|${esc(loc)}"${f.npa === n && (f.localite || "") === loc ? " selected" : ""}>${n} ${esc(loc)}</option>`).join("")}</select></div>`;
  if (l.length > 1) return `<div class="champ c4"><span class="lab">Code postal</span><div class="choix-groupe">${l.map(([n, loc]) => `<button type="button" data-a="choisir-npa" data-v="${n}" data-l="${esc(loc)}" aria-pressed="${f.npa === n && (f.localite || "") === loc}">${n} ${esc(loc)}</button>`).join("")}</div></div>`;
  return champ("npa", "Code postal", f.npa, cls, { num: true });
}
function suggestionsLieu(site, q) {
  const p = platLieu(q);
  if (!p) return [];
  if (/^\d+$/.test(p)) return LIEUX[site].filter((l) => (l[3] || []).some((c) => c[0].startsWith(p)))
    .sort((a, b) => a[2] - b[2] || a[0].localeCompare(b[0], "fr")).slice(0, 8).map((l) => [l, l[3].find((c) => c[0].startsWith(p))]);
  const rang = (n) => { const x = platLieu(n); return x === p ? 0 : x.startsWith(p) ? 1 : x.split(" ").some((w) => w.startsWith(p)) ? 2 : x.includes(p) ? 3 : 9; };
  return LIEUX[site].map((l) => [l, rang(l[0])]).filter((x) => x[1] < 9)
    .sort((a, b) => a[1] - b[1] || a[0][2] - b[0][2] || a[0][0].localeCompare(b[0][0], "fr")).slice(0, 8).map((x) => [x[0], null]);
}
function rendreSuggestions() {
  const box = $("#sugg"), f = S.form;
  if (!box || !f) return;
  const q = String(f.commune).trim();
  if (!q || f.lieuChoisi === q) { box.hidden = true; box.innerHTML = ""; return; }
  const chiffres = /^\d+$/.test(q), exact = LIEUX[f.site].some((x) => platLieu(x[0]) === platLieu(q));
  box.innerHTML = suggestionsLieu(f.site, q).map(([[n, r, , codes = []], code], k) => {
    const droite = code ? `${code[0]} ${code[1]}, ${r}` : [resumeCodes(codes), r].filter(Boolean).join(", ");
    return `<button type="button" class="sugg${k === 0 ? " actif" : ""}" role="option" data-a="choisir-lieu" data-v="${esc(n)}"${code ? ` data-npa="${code[0]}" data-l="${esc(code[1])}"` : ""}><span>${esc(n)}</span><span>${esc(droite)}</span></button>`;
  }).join("") + (exact || chiffres ? "" : `<button type="button" class="sugg" role="option" data-a="choisir-lieu" data-v="${esc(q)}"><span>Autre lieu : « ${esc(q)} »</span><span>${f.site === "geneve" ? "hors de Suisse" : ""}</span></button>`);
  const etaitCache = box.hidden;
  box.hidden = !box.innerHTML;
  if (etaitCache && !box.hidden) anim(box, { opacity: [0, 1], y: [-8, 0] }, { duration: 0.2 });
}
function ouvrirForm(haut) {
  const f = S.form, creation = !!f.creation, loc = f.transaction === "location";

  const groupe = creation ? liste : groupeBoutons;
  const prix = `${groupe("transaction", "Transaction", f.transaction, [["vente", "À vendre"], ["location", "À louer"]])}
    ${groupe("modePrix", loc ? "Loyer" : "Prix", f.modePrix, [["montant", "Montant"], ["demande", "Sur demande"]], creation ? "c1" : "c2")}
    ${f.modePrix === "montant" ? champ("montant", "Montant", f.montant, creation ? "c1" : "c2", { num: true }) + groupe("devise", "Devise", f.devise, [["CHF", "CHF"], ["EUR", "EUR"], ["AED", "AED"]], creation ? "c1" : "c2") : ""}
    ${loc ? groupe("periode", "Période du loyer", f.periode, PERIODES.map((p) => [p, "par " + p]), creation ? "c1" : "c4") : ""}`;
  const chiffres = `${champ("surface", "Surface (m²)", f.surface, "c1", { num: true })}${champ("terrain", "Terrain (m²)", f.terrain, "c1", { num: true })}${champ("pieces", "Pièces", f.pieces, "c1", { num: true })}${champ("chambres", "Chambres", f.chambres, "c1", { num: true })}
    ${champ("sdb", "Salles de bains", f.sdb, "c1", { num: true })}${champ("parkings", "Places de parc", f.parkings, "c1", { num: true })}${champ("ref", "Référence", f.ref, "c2", { ph: "Donnée si vide" })}`;
  const textes = `${champ("titre", "Titre", f.titre, "c4")}
    <div class="champ c4"><span class="lab" id="lab-description">Description</span>
      <div class="editeur-outils" role="toolbar" aria-label="Mise en forme">${[["p", "Texte"], ["h3", "Intertitre"], ["ul", "Liste à puces"]].map(([v, l]) => `<button type="button" data-a="format" data-v="${v}">${l}</button>`).join("")}</div>
      <div class="saisie editeur" id="ch-description" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="lab-description">${htmlDescription(f.blocs)}</div></div>`;
  const adresse = (cls) => champ("adresse", "Adresse affichée", f.adresse, cls, { ph: f.site === "geneve" ? "1223 Cologny, Genève" : f.site === "dubai" ? "Dubai Marina, Émirats arabes unis" : "Nueva Andalucía, Espagne" });
  let corps, avant = "", pied;
  if (creation) {
    corps = [
      `<div class="champ c4"><div class="onglets sites" role="group" aria-label="Site">${SITES.map(([s, n]) => `<button type="button" data-a="f-site" data-v="${s}" aria-pressed="${f.site === s}">${n}</button>`).join("")}</div></div>${champLieu(f, true)}${f.lieuChoisi ? champNpa(f, "c1 grand-champ") + adresse((f.site === "dubai" ? "c4" : "c3") + " grand-champ") : ""}`,
      `${liste("type", "Type de bien", f.type, TYPES.map((t) => [t, t]), "c2", "Choisir le type")}${prix}${chiffres}${groupe("visibilite", "Visibilité", f.visibilite, [["enligne", "En ligne"], ["privee", "Privée"]])}`,
      textes,
      `<div class="champ c4">${grillePhotos(f.photos, true)}</div>`,
    ][f.etape];
    avant = `<div class="etapes" role="group" aria-label="Étapes">${NOM_ETAPES.map((n, k) => `<button type="button" data-a="etape" data-v="${k}"${k === f.etape ? ' aria-current="step"' : ""}${k > f.max ? " disabled" : ""}>${n}</button>`).join("")}</div>`;
    const der = f.etape === 3;
    pied = `<span class="manque" id="manque" role="status"></span>${f.etape ? `<button type="button" class="btn btn-blanc" data-a="retour-etape">Retour</button>` : btnAnnuler}<button type="button" class="btn" id="form-ok" data-a="${der ? "creer-ok" : "continuer"}" disabled>${der ? "Créer l’annonce" : "Continuer"}</button>`;
  } else {
    // Modifier une annonce : un panneau qui glisse à droite, la fiche reste visible (choix de Julien).
    const parties = {
      prix: ["Prix", prix],
      textes: ["Les textes", textes],
      bien: ["Le bien", `${champLieu(f)}${champNpa(f, "c1")}<div class="champ c1"><label for="ch-type">Type de bien</label><select class="saisie" id="ch-type" data-c="f.type">${TYPES.map((t) => `<option${t === f.type ? " selected" : ""}>${t}</option>`).join("")}</select></div>${adresse("c2")}${chiffres}<div class="champ c4 supprimer-bien"><button type="button" class="lien lien-rouge" data-a="supprimer">Effacer le bien</button></div>`],
    };
    const partie = f.partie || "prix";
    const onglets = `<div class="etapes" role="group" aria-label="Parties">${Object.entries(parties).map(([k, [l]]) => `<button type="button" data-a="partie-form" data-v="${k}"${k === partie ? ' aria-current="step"' : ""}>${l}</button>`).join("")}</div>`;
    const boutons = `<span class="manque" id="manque" role="status"></span>${btnAnnuler}<button type="button" class="btn" id="form-ok" data-a="enregistrer" disabled>Enregistrer</button>`;
    avant = onglets;
    corps = parties[partie][1];
    pied = `<button type="button" class="lien lien-rouge gauche" data-a="supprimer">Effacer le bien</button>${boutons}`;
  }
  const sens = f.sens || 0; f.sens = 0;
  const avantFen = $("#voile .fenetre"), y = avantFen && !haut ? avantFen.scrollTop : 0;
  fenetre({ titre: creation ? "Nouvelle annonce" : "Modifier l’annonce", sous: "", large: true, avant, corps, pied, cls: creation ? "creation" : "panneau-droite" });
  $("#voile .fenetre").scrollTop = y;
  if (sens) anim("#voile .f-champs", { opacity: [0, 1], x: [sens * 48, 0] }, RESSORT);
  rejouerFondu();
  rendreSuggestions();
  etatForm(!haut);
  if (creation && f.etape === 0 && haut && !f.commune) $("#ch-commune").focus();
}
function ouvrirPhotos() {
  const b = bienDe(S.bien);
  const avant = $("#voile .fenetre"), y = avant ? avant.scrollTop : 0;
  fenetre({ titre: "Photos", sous: b.titre + ", " + lieu(b), large: true, corps: grillePhotos(b.photos, false), pied: `<button type="button" class="btn" data-a="fermer">Terminé</button>` });
  $("#voile .fenetre").scrollTop = y;
}
// Ce que le serveur reçoit : la description en blocs (paragraphe, ["titre", …], ["liste", […]]), le prix en montant et devise.
const blocsServeur = (blocs) => blocs.filter((x) => x.v.trim()).map((x) => x.t === "p" ? x.v.trim() : x.t === "h" ? ["titre", x.v.trim()] : ["liste", x.v.split("\n").map((s) => s.trim()).filter(Boolean)]);
const prixServeur = (f) => f.modePrix === "demande" ? { surDemande: true } : { montant: +String(f.montant).replace(/\D/g, ""), devise: f.devise, periode: f.periode };
// Un chiffre du bien : un nombre entier (zéro compris), vide pour aucun, NaN pour une saisie qui n'en est pas un
// (« 5,5 » ne devient pas 55).
const CHIFFRES = ["surface", "terrain", "pieces", "chambres", "sdb", "parkings"];
const entierDe = (v) => { const t = String(v ?? "").replace(/[\s\u00a0’']/g, ""); return t === "" ? null : /^\d+$/.test(t) ? +t : NaN; };
// Modifier : seulement ce qui a changé. L'anglais se traduit côté serveur (traduction.mjs).
function champsModifies(b, f) {
  const c = {};
  if (f.titre.trim() !== b.titre) c.titre = f.titre.trim();
  const d = blocsServeur(f.blocs);
  if (JSON.stringify(d) !== JSON.stringify(b.description)) c.description = d;
  // L'accroche du site suit la description : une ancienne, écrite à la main, est remplacée au premier enregistrement
  // (relecture du 22.11.2026 : elle pouvait nommer ce que Greg a retiré du titre, sans champ pour l'effacer).
  const a = accrocheDe(f);
  if (a && a !== b.accroche) c.accroche = a;
  const p = prixServeur(f), loc = f.transaction === "location";
  if ((f.modePrix === "demande") !== (b.montant == null) || (p.montant && (p.montant !== b.montant || p.devise !== b.devise))
    || f.transaction !== b.transaction || (loc && f.periode !== (b.periode || "mois"))) c.prix = p;
  if (f.transaction !== b.transaction) c.transaction = f.transaction;
  // Le bien : chiffres (vide pour retirer), type, adresse, commune ou quartier, référence (bien.mjs côté serveur).
  for (const k of CHIFFRES) { const n = entierDe(f[k]); if (n !== (b[k] ?? null)) c[k] = n; }
  if (f.type !== b.type) c.categorie = f.type;
  if (f.adresse.trim() !== b.adresse) c.adresse = f.adresse.trim();
  const l = String(f.commune).trim();
  if (b.site === "geneve" && l !== b.commune) { c.localite = String(f.lieuChoisi || l).trim(); if (horsDeSuisse(c.localite)) c.hors_suisse = true; }
  if (b.site !== "geneve" && l !== b.quartier) c.quartier = l;
  if (f.ref.trim() && f.ref.trim() !== b.ref) c.reference = f.ref.trim();
  return c;
}
// Plus de champ « Accroche » (Greg, 22.11.2026 : « ça sert à rien ») : le site en garde une, la première phrase de la
// description (sinon le titre), pour le chapeau de la fiche et l'aperçu des liens. Une phrase finit par un point suivi
// d'une majuscule, ou par la fin du texte : « env. 300 m² » ou « St. » ne la coupent pas.
function accrocheDe(f) {
  const t = (f.blocs.find((x) => x.t === "p" && x.v.trim()) || f.blocs.find((x) => x.v.trim()) || { v: f.titre }).v.replace(/\s+/g, " ").trim();
  return (/^.{20,}?[.!?…](?=\s+[«"A-ZÀ-ÖØ-Þ]|$)/.exec(t) || [t])[0];
}
// Créer : le lieu tel que le serveur le connaît (gestion/communes.mjs). Une commune de France voisine choisie dans
// la liste passe sans autre confirmation ; Dubaï et Marbella portent leur quartier.
function champsCreation(f) {
  const c = {
    localite: f.site === "geneve" ? String(f.lieuChoisi || f.commune).trim() : NOM_SITE[f.site], adresse: f.adresse.trim(),
    categorie: f.type, transaction: f.transaction, prix: prixServeur(f), titre: f.titre.trim(), accroche: accrocheDe(f), description: blocsServeur(f.blocs),
  };
  if (f.site !== "geneve") c.quartier = f.commune.trim();
  if (f.site === "geneve" && horsDeSuisse(c.localite)) c.hors_suisse = true;
  for (const k of CHIFFRES) { const n = entierDe(f[k]); if (n != null) c[k] = n; }
  if (f.ref.trim()) c.reference = f.ref.trim();
  if (f.visibilite === "privee") { c.prive = true; c.motDePasse = genererMdp(); }
  return c;
}
function fenetrePrivee(b) {
  const deja = b.statut === "privee";
  fenetre({ titre: deja ? "Changer le mot de passe" : "Rendre l’annonce privée", sous: deja ? "" : "Seuls ceux qui ont le lien et le mot de passe la verront.",
    corps: `<div class="champ c4"><label for="ch-mdp">Mot de passe</label><div class="code"><input class="saisie" id="ch-mdp" value="${esc(genererMdp())}" spellcheck="false" autocomplete="off"><button type="button" class="btn btn-blanc" data-a="regenerer">Générer</button></div></div>`,
    pied: `${btnAnnuler}<button type="button" class="btn" data-a="privee-ok">${deja ? "Changer" : "Rendre privée"}</button>` });
}
const DOMAINES = { geneve: "fourseasonsproperties.ch", dubai: "fspdubai.com", marbella: "fspmarbella.com" };
function fenetreReglages() {
  const code = (id, valeur, quoi, v) => `<div class="code"><input class="saisie" id="${id}" data-c="mdp.${v}" value="${esc(valeur)}" aria-label="${quoi}" spellcheck="false"><button type="button" class="btn btn-blanc" data-a="generer" data-v="${v}">Générer</button><button type="button" class="btn" data-a="copier-mdp" data-v="${v}">Copier</button></div>`;
  const site = ([s, nom]) => { const r = REGLAGES.sites[s]; return `<div class="site-reglage">
      <div class="site-nom"><b>${nom}</b><span class="sous">${DOMAINES[s]}</span></div>
      <div class="choix-groupe" role="group" aria-label="Qui peut voir le site de ${nom}">${[["ouvert", "Tout le monde"], ["ferme", "Avec mot de passe"]].map(([k, l]) => `<button type="button" data-a="porte" data-k="${s}" data-v="${k}" aria-pressed="${(r.ouvert ? "ouvert" : "ferme") === k}">${l}</button>`).join("")}</div>
      <div class="choix-groupe" role="group" aria-label="Les fiches des biens de ${nom}">${[["libres", "Fiches libres"], ["verrouillees", "Fiches verrouillées"]].map(([k, l]) => `<button type="button" data-a="verrou" data-k="${s}" data-v="${k}" aria-pressed="${(REGLAGES.verrous[s] ? "verrouillees" : "libres") === k}">${l}</button>`).join("")}</div>
      ${r.ouvert ? "" : r.commun === false ? `<div class="champ site-mdp"><span class="lab">Mot de passe commun</span><div class="code"><span class="sous">Coupé</span><button type="button" class="btn btn-blanc" data-a="generer" data-v="${s}">Générer</button></div></div>`
        : `<div class="champ site-mdp"><label for="mdp-${s}">Mot de passe à donner aux visiteurs</label>${code("mdp-" + s, r.mdp, "Mot de passe du site " + nom, s)}</div>`}
    </div>`; };
  fenetre({ titre: "Réglages", large: true,
    corps: `<div class="section" style="padding-top:0">Qui peut voir les sites</div>${SITES.map(site).join("")}
      <div class="section">Cadenas des annonces</div>
      <div class="champ c4"><label for="mdp-cadenas">Mot de passe pour cacher ou remontrer une annonce depuis le cadenas de sa carte</label>${code("mdp-cadenas", REGLAGES.cadenas, "Mot de passe du cadenas", "cadenas")}</div>`,
    pied: `<button type="button" class="btn" data-a="fermer">Fermer</button>` });
}
function fenetreAbandon() {
  const garde = S.form;
  fenetre({ titre: "Abandonner les modifications ?", pied: `<button type="button" class="btn btn-blanc" data-a="reprendre">Continuer la saisie</button><button type="button" class="btn" data-a="abandonner">Abandonner</button>` });
  S.form = garde;
}


/* Un document de la fiche (Greg, 10.12.2026) : fenêtre sur ordinateur, feuille sur téléphone. L'aperçu quand le
   navigateur sait le montrer ; le titre se change sur place ; « Mettre sur le site » pour toute pièce interne sauf
   une vidéo, « Retirer du site » pour un document public. */
let DOC_OUVERT = null;
const ecranEtroit = () => matchMedia("(max-width:1099px)").matches;
function apercuDocument(d, etroit) {
  const heic = /hei[cf]/i.test(d.type) || /\.hei[cf]$/i.test(d.fichier);
  if (d.genre === "PDF") return etroit ? "" : `<iframe class="apercu" src="${d.url}" title="${esc(d.titre)}"></iframe>`;
  if (d.genre === "Photo" && !heic) return `<img class="apercu-image" src="${d.url}" alt="">`;
  if (d.genre === "Vidéo") return `<video class="apercu-video" src="${d.url}" controls playsinline preload="metadata"></video>`;
  return "";
}
function fenetreDocument(origine, cle) {
  const b = bienDe(S.bien), d = b && documentDe(b, origine, cle);
  if (!d) return;
  DOC_OUVERT = d;
  const etroit = ecranEtroit(), apercu = apercuDocument(d, etroit);
  const site = d.origine === "site" ? `<button type="button" class="btn btn-blanc" data-a="doc-depublier">Retirer du site</button>`
    : d.genre !== "Vidéo" ? `<button type="button" class="btn btn-blanc" data-a="doc-publier">Mettre sur le site</button>` : "";
  fenetre({
    titre: `<input id="doc-titre" class="doc-titre" value="${esc(d.titre)}" aria-label="Titre" autocomplete="off" enterkeyhint="done">`,
    sous: sousDocument(d), large: !etroit && !!apercu, cls: etroit ? "feuille doc-fenetre" : "doc-fenetre",
    avant: apercu ? `<div class="doc-apercu">${apercu}</div>` : "",
    pied: etroit
      ? `<a class="btn" href="${d.url}" target="_blank" rel="noopener">Ouvrir</a>${site}<button type="button" class="btn btn-blanc" data-a="doc-renommer">Renommer</button><button type="button" class="btn btn-blanc doc-rouge" data-a="doc-retirer">Retirer</button>`
      : `<button type="button" class="lien lien-rouge gauche" data-a="doc-retirer">Retirer</button>${site}<a class="btn" href="${d.telecharger}" download>Télécharger</a>`,
  });
  // Le titre ne prend pas le focus à l'ouverture : au doigt, le clavier ne s'ouvre qu'avec « Renommer ».
  if (document.activeElement?.id === "doc-titre") document.activeElement.blur();
}
// Le titre changé sur place : enregistré en quittant le champ (ou par Entrée) ; vide ou inchangé, il revient.
function enregistrerTitreDocument(champ) {
  const d = DOC_OUVERT, slug = S.bien, titre = champ.value.trim();
  if (!d) return;
  if (!titre || titre === d.titre) { champ.value = d.titre; return; }
  const avant = d.titre;
  d.titre = titre;
  agir(async () => {
    try { return await (d.origine === "site" ? API.renommerDocument(slug, +d.cle + 1, titre) : API.renommerPiece(slug, d.fichier, titre)); }
    catch (e) { d.titre = avant; const c = $("#doc-titre"); if (c) c.value = avant; throw e; }
  }, (r) => { documentsApres(slug, r); fondre(".cote"); rendreGarder(); toast("Enregistré."); });
}
