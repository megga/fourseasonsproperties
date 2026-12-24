// Les fenêtres : messages, champs, nouvelle annonce en quatre étapes, panneau « Modifier », photos, accès, réglages.
/* Fenêtres */
let minuteur, sortieToast = null;
// Un geste qui se défait (Match) : le message porte son bouton, « Annuler », et reste six secondes.
function toast(t, action) {
  const e = $("#toast"), etaitCache = e.hidden || !!sortieToast;
  // Le précédent s'efface encore : sa sortie s'arrête, sinon elle emporterait ce message avec elle (24.12.2026).
  clearTimeout(minuteur); sortieToast?.stop(); sortieToast = null;
  e.textContent = t; e.hidden = false;
  if (action) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "toast-action"; b.textContent = action.libelle;
    b.addEventListener("click", () => { clearTimeout(minuteur); e.hidden = true; action.faire(); });
    e.append(b);
  }
  anim(e, etaitCache ? { opacity: [0, 1], y: [24, 0], scale: [0.96, 1] } : { scale: [1.03, 1] }, RESSORT);
  minuteur = setTimeout(() => {
    sortieToast = anim(e, { opacity: [1, 0], y: [0, 12] }, { duration: 0.22 }, true);
    minuteur = setTimeout(() => { e.hidden = true; sortieToast = null; }, sortieToast ? 230 : 0);
  }, action ? 6000 : 3600);
}
// auFocus : faux si la fenêtre pose le focus elle-même (la feuille d'envoi, app/envoi-match.js).
function fenetre({ titre, sous = "", avant = "", corps = "", pied, large = false, cls = "", auFocus = true }) {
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
  if (f && !large && auFocus) f.focus();
}
// Le brouillon de la fenêtre (brouillons.js) garde sa dernière saisie avant qu'elle disparaisse.
const fermer = () => {
  BROUILLON.lacher(); const v = $("#voile"); v.hidden = true; v.innerHTML = ""; S.form = null; S.sale = false;
  // L'aperçu fermé rend le focus à la vignette qui l'a ouvert (si elle est encore là).
  if (APERCU) { const r = APERCU.retour; APERCU = null; DOC_OUVERT = null; if (r && r.isConnected) r.focus(); }
};
const ajuster = (t) => { t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; };
const btnAnnuler = `<button type="button" class="btn btn-blanc" data-a="annuler-fen">Annuler</button>`;
// Un mot de passe d'accès (secret) ne s'écrit pas dans le message d'une copie refusée.
function copier(texte, message, secret) {
  const refus = () => toast(secret ? "Copie refusée ici." : "Copie refusée ici : " + texte);
  try { navigator.clipboard.writeText(texte).then(() => toast(message), refus); } catch (e) { refus(); }
}
const champ = (k, label, val, cls = "c2", o = {}) => `<div class="champ ${cls}"><label for="ch-${k}">${label}</label>${o.area
  ? `<textarea class="saisie" id="ch-${k}" data-c="f.${k}" rows="${o.rows || 3}">${esc(val)}</textarea>`
  : `<input class="saisie${o.num ? " num" : ""}" id="ch-${k}" data-c="f.${k}" value="${esc(val)}"${o.num ? ' inputmode="numeric"' : ""}${o.max ? ` maxlength="${o.max}"` : ""}${o.ph ? ` placeholder="${esc(o.ph)}"` : ""}${o.liste ? ` list="${o.liste}"` : ""}>`}</div>`;
const champP = (id, label, val, cls, ph) => `<div class="champ ${cls}"><label for="${id}">${label}</label><input class="saisie" id="${id}" value="${esc(val)}"${ph ? ` placeholder="${esc(ph)}"` : ""}></div>`;
// Les listes déroulantes de la nouvelle annonce : même rôle que les boutons de groupe.
const liste = (k, label, val, opts, cls = "c2", vide = "") => `<div class="champ ${cls}"><label for="ch-${k}">${label}</label><select class="saisie" id="ch-${k}" data-c="f.${k}">${vide ? `<option value=""${val ? "" : " selected"} disabled>${vide}</option>` : ""}${opts.map(([v, l]) => `<option value="${esc(v)}"${val === v ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></div>`;
const groupeBoutons = (k, label, val, opts, cls = "c2") => `<div class="champ ${cls}"><span class="lab">${label}</span><div class="choix-groupe" role="group">${opts.map(([v, l]) => `<button type="button" data-a="f-choix" data-k="${k}" data-v="${v}" aria-pressed="${val === v}">${l}</button>`).join("")}</div></div>`;

/* Modifier ou créer une annonce : la même fenêtre */
function formDe(b, anglais) {
  if (b && anglais) {
    // En anglais : la description anglaise telle qu'elle est, avec son propre découpage (Greg, 13.12.2026).
    const f = formDe(b), en = b.en.description || [];
    f.blocs = en.length ? en.map((y) => typeof y === "string" ? { t: "p", v: y } : y[0] === "titre" ? { t: "h", v: String(y[1] ?? "") } : { t: "l", v: [].concat(y[1] ?? []).join("\n") }) : [{ t: "p", v: "" }];
    return Object.assign(f, { titre: b.en.titre, anglais: true });
  }
  if (b) return {
    titre: b.titre, blocs: b.description.map((x) => typeof x === "string" ? { t: "p", v: x } : x[0] === "titre" ? { t: "h", v: x[1] } : { t: "l", v: x[1].join("\n") }),
    transaction: b.transaction, modePrix: b.montant == null ? "demande" : "montant", montant: b.montant == null ? "" : espaces(b.montant), devise: b.devise, periode: b.periode || "mois",
    type: b.type, site: b.site, commune: b.site === "geneve" ? b.commune : b.quartier, lieuChoisi: b.site === "geneve" ? b.commune : b.quartier, lieuDepart: b.site === "geneve" ? b.commune : b.quartier, npa: (/(?:^|[\s,])(\d{4,5})\s/.exec(b.adresse) || [])[1] || "", localite: "", adresseAuto: false, adresse: b.adresse, ref: b.ref,
    surface: b.surface ?? "", terrain: b.terrain ?? "", pieces: b.pieces ?? "", chambres: b.chambres ?? "", sdb: b.sdb ?? "", parkings: b.parkings ?? "", etage: b.etage || "", visibilite: "enligne", photos: [],
    ...batimentDe(b),
  };
  const site = S.site === "tous" ? "geneve" : S.site;
  return { titre: "", langueOrigine: "fr", blocs: [{ t: "p", v: "" }], transaction: "vente", modePrix: "montant", montant: "", devise: DEVISE_SITE[site], periode: "mois",
    type: "", site, commune: "", lieuChoisi: null, npa: "", localite: "", adresseAuto: true, etape: 0, max: 0, adresse: "", ref: "", surface: "", terrain: "", pieces: "", chambres: "", sdb: "", parkings: "", etage: "", visibilite: "enligne", photos: [], ...batimentDe(null) };
}
// Le bâtiment dans le formulaire, en textes (comme les champs) : années, chauffage, énergie, surfaces, oui ou non.
function batimentDe(b) {
  const t = (v) => (v == null ? "" : String(v)), o = (x) => x || { v: "", m2: null };
  return { annee: t(b?.annee), renovation: t(b?.renovation), chauffage: t(b?.chauffage), energie: t(b?.energie), utile: t(b?.utile), terrasse: t(b?.terrasse),
    ascenseur: o(b?.ascenseur).v, appartement: o(b?.appartement).v, appartementM2: t(o(b?.appartement).m2), dependance: o(b?.dependance).v, dependanceM2: t(o(b?.dependance).m2) };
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
    // Les surfaces du bâtiment : un nombre entier positif, ou vide ; celle d'un « oui » ne compte que si « Oui » est choisi.
    const surfaces = ["utile", "terrasse", ...["appartement", "dependance"].filter((k) => f[k] === "oui").map((k) => k + "M2")];
    if (surfaces.some((k) => { const n = entierDe(f[k]); return Number.isNaN(n) || n === 0; })) m.push("des surfaces en nombres entiers positifs");
    if (["annee", "renovation"].some((k) => String(f[k] ?? "").trim() && !/^\d{4}$/.test(String(f[k]).trim()))) m.push("des années en 4 chiffres");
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
      ${creation ? "" : `<div class="legendes"><input class="saisie" id="leg-${k}" data-c="leg.${k}" value="${esc(p.legende)}" placeholder="Légende" aria-label="Légende de la photo ${k + 1}"><input class="saisie" id="leg-en-${k}" data-c="legEn.${k}" lang="en" value="${esc(p.legendeEn || "")}" placeholder="Légende, anglais" aria-label="Légende anglaise de la photo ${k + 1}"></div>`}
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
// Un texte collé arrive en lignes brutes : les lignes qui commencent par un tiret ou une puce (- – • *) deviennent une liste.
const PUCE = /^\s*[-–—•*·]\s+/;
function lireDescription(el) {
  const blocs = [];
  const ligne = (t) => {
    t = t.replace(/\u00a0/g, " ").trim();
    if (!t) return;
    const der = blocs[blocs.length - 1];
    if (PUCE.test(t)) { const v = t.replace(PUCE, "").trim(); if (der && der.t === "l" && der.puces) der.v += "\n" + v; else blocs.push({ t: "l", v, puces: true }); }
    else blocs.push({ t: "p", v: t });
  };
  el.childNodes.forEach((n) => {
    const t = (n.textContent || "").replace(/\u00a0/g, " ").trim();
    if (n.nodeName === "UL" || n.nodeName === "OL") { const items = [...n.querySelectorAll("li")].map((li) => li.textContent.trim()).filter(Boolean); if (items.length) blocs.push({ t: "l", v: items.join("\n") }); }
    else if (/^H[1-6]$/.test(n.nodeName)) { if (t) blocs.push({ t: "h", v: t }); }
    else if (n.nodeType === 1) (n.innerText ?? n.textContent).split("\n").forEach(ligne);
    else (n.textContent || "").split("\n").forEach(ligne);
  });
  blocs.forEach((b) => delete b.puces);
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
// Le bâtiment (Greg, 21.12.2026), en quatre groupes : les années ; le chauffage et l'énergie ; les surfaces ; les
// équipements, oui ou non, la surface d'un « oui » à côté. Un second appui sur le choix pressé le retire.
/* Une saisie qui propose : le chauffage et l'énergie d'un bien, les communes et les quartiers d'une recherche
   (Greg, 21.12.2026). La liste suit la frappe ; flèches, Entrée et Échap ; un texte hors liste reste possible. Une
   saisie à plusieurs valeurs (multi : la clé de S.rech) les montre en puces, qu'on retire une à une. */
const CHAUFFAGES = ["Au sol", "Radiateurs", "Au sol et radiateurs", "Électrique au sol", "Plafond rayonnant", "Convecteurs"];
const ENERGIES = ["Pompe à chaleur", "Gaz", "Mazout", "Électrique", "Bois", "Chauffage à distance", "Solaire"];
const parmi = (liste, q) => { const p = platLieu(q); return liste.filter((x) => !p || platLieu(x).split(" ").some((w) => w.startsWith(p))).map((x) => [x, ""]); };
// Le lieu de la liste officielle qu'un lieu fréquent désigne : le même nom, ou ce nom suivi de son canton
// (« Corsier » est « Corsier (GE) », pas « Corsier-sur-Vevey »).
const entreeFrequente = (site, n) => { const p = platLieu(n), l = LIEUX[site] || [];
  return l.find((x) => platLieu(x[0]) === p) || l.filter((x) => platLieu(x[0].replace(/\s*\([^)]*\)$/, "")) === p).sort((a, b) => a[2] - b[2])[0] || null; };
// Sa région ; une localité (« Conches ») prend celle de sa commune.
const regionFrequente = (site, n, x) => (x || (LIEUX[site] || []).find((y) => (y[3] || []).some((c) => platLieu(c[1]) === platLieu(n))) || [])[1] || "";
// Les lieux les plus demandés d'abord, écrits comme sur le site (« Vandœuvres », « Corsier ») ; puis la liste officielle,
// sans redire un lieu fréquent sous son nom officiel.
function lieuxDe(sites, q) {
  const p = platLieu(q), vus = new Set(), sortie = [];
  for (const site of sites) {
    const freq = ((LIEUX.frequents || {})[site] || []).map((n) => [n, entreeFrequente(site, n)]), ecrit = new Map(freq.filter(([, x]) => x).map(([n, x]) => [x, n]));
    const ok = (n) => !p || platLieu(n).split(" ").some((w) => w.startsWith(p)) || platLieu(n).startsWith(p);
    const l = [...freq.filter(([n]) => ok(n)).map(([n, x]) => [n, regionFrequente(site, n, x)]),
      ...(p ? suggestionsLieu(site, q).map(([x, code]) => [ecrit.get(x) || x[0], code ? `${code[0]} ${code[1]}` : x[1]]) : [])];
    for (const [n, d] of l) if (!vus.has(platLieu(n))) { vus.add(platLieu(n)); sortie.push([n, d]); }
  }
  return sortie;
}
// Le site d'une recherche suit sa devise : le franc, Genève ; le dirham, Dubaï ; l'euro, Marbella puis la France voisine
// de Genève (Chamonix). Les quartiers : ceux de Dubaï et de Marbella ; Genève n'en a pas, le champ reste libre.
const SITES_DEVISE = { CHF: ["geneve"], AED: ["dubai"], EUR: ["marbella", "geneve"] };
const sitesRecherche = () => SITES_DEVISE[S.rech?.devise] || ["geneve"];
const PROPOSE = {
  "ch-chauffage": { source: (q) => parmi(CHAUFFAGES, q) },
  "ch-energie": { source: (q) => parmi(ENERGIES, q) },
  "r-communes": { multi: "communes", source: (q) => lieuxDe(sitesRecherche(), q) },
  "r-quartiers": { multi: "quartiers", source: (q) => lieuxDe(sitesRecherche().filter((s) => s !== "geneve"), q) },
};
const X_PUCE = fa("xmark", 12);
const puces = (id, l) => l.map((n) => `<span class="puce-choix"><span>${esc(n)}</span><button type="button" class="puce-retirer" data-a="propose-retirer" data-v="${id}" data-n="${esc(n)}" aria-label="Retirer ${esc(n)}">${X_PUCE}</button></span>`).join("");
function champPropose(id, label, valeur, cls, o = {}) {
  const entree = `<input class="${o.multi ? "propose-entree" : "saisie"}" id="${id}"${o.c ? ` data-c="${o.c}"` : ""} value="${esc(valeur)}" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="${id}-liste" aria-autocomplete="list"${o.ph && !(o.multi || []).length ? ` placeholder="${esc(o.ph)}"` : ""}>`;
  return `<div class="champ ${cls} propose${o.multi ? " propose-multi" : ""}"><label for="${id}">${label}</label>${o.multi ? `<div class="saisie propose-puces" data-a="propose-focus" data-v="${id}">${puces(id, o.multi)}${entree}</div>` : entree}<div class="suggestions propose-liste" id="${id}-liste" role="listbox" aria-label="${label}" hidden></div></div>`;
}
function cacherPropose(id) {
  const box = document.getElementById(id + "-liste"), e = document.getElementById(id);
  if (box) { box.hidden = true; box.innerHTML = ""; }
  if (e) { e.setAttribute("aria-expanded", "false"); e.removeAttribute("aria-activedescendant"); }
}
// filtrer : la liste suit ce qui est tapé (le premier choix prêt pour Entrée) ; sinon, au focus, toute la liste.
function proposer(id, filtrer) {
  const conf = PROPOSE[id], e = document.getElementById(id), box = document.getElementById(id + "-liste");
  if (!conf || !e || !box) return;
  const pris = conf.multi ? S.rech[conf.multi].map(platLieu) : [], q = filtrer ? e.value.trim() : "";
  const l = conf.source(q).filter(([n]) => !pris.includes(platLieu(n)) && !(!conf.multi && !conf.memes && platLieu(n) === platLieu(e.value) && filtrer)).slice(0, 8);
  if (!l.length) return cacherPropose(id);
  const etaitCache = box.hidden;
  // memes : la liste garde les choix du nom tapé (deux clients homonymes, deux biens au même titre).
  // Un troisième élément, la clé du choix (un client, un bien), reste sur la saisie (data-k) tant qu'on n'y retape pas.
  box.innerHTML = l.map(([n, d, k3], k) => `<button type="button" class="sugg${filtrer && q && k === 0 ? " actif" : ""}" role="option" id="${id}-o${k}" tabindex="-1" data-a="propose-choisir" data-v="${id}" data-n="${esc(n)}"${k3 != null ? ` data-k="${esc(k3)}"` : ""}><span>${esc(n)}</span><span>${esc(d || "")}</span></button>`).join("");
  box.hidden = false;
  e.setAttribute("aria-expanded", "true");
  // La liste entière d'un champ déjà rempli : sa valeur y est marquée.
  const courant = !conf.multi && !filtrer ? l.findIndex(([n]) => platLieu(n) === platLieu(e.value)) : -1;
  activerPropose(id, filtrer && q ? 0 : courant);
  if (etaitCache) { placerPropose(box); anim(box, { opacity: [0, 1], y: box.classList.contains("en-haut") ? [6, 0] : [-6, 0] }, { duration: 0.16 }); }
}
// La liste se voit en entière : la fenêtre défile pour la montrer au-dessus du pied ; sans assez de place pour défiler,
// elle s'ouvre vers le haut si la place y est.
function placerPropose(box) {
  box.classList.remove("en-haut");
  const fen = box.closest(".fenetre");
  if (!fen) return;
  const r = box.getBoundingClientRect(), f = fen.getBoundingClientRect(), pied = fen.querySelector(".pied");
  const besoin = r.bottom + 8 - (pied ? pied.getBoundingClientRect().top : f.bottom);
  if (besoin <= 0) return;
  const reste = fen.scrollHeight - fen.clientHeight - fen.scrollTop;
  const doux = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  if (reste >= besoin) return fen.scrollBy({ top: besoin, behavior: doux });
  const champ = box.parentElement.querySelector(".saisie").getBoundingClientRect();
  if (champ.top - f.top - 8 >= r.height + 6) return box.classList.add("en-haut");
  fen.scrollBy({ top: reste, behavior: doux });
}
function activerPropose(id, i) {
  const l = [...document.querySelectorAll(`#${CSS.escape(id)}-liste .sugg`)], e = document.getElementById(id);
  l.forEach((x, k) => { x.classList.toggle("actif", k === i); x.setAttribute("aria-selected", k === i); });
  if (l[i]) { e.setAttribute("aria-activedescendant", l[i].id); l[i].scrollIntoView({ block: "nearest" }); } else e.removeAttribute("aria-activedescendant");
}
function dessinerPuces(id) {
  const conf = PROPOSE[id], e = document.getElementById(id);
  if (!conf?.multi || !e) return;
  const zone = e.parentElement;
  zone.querySelectorAll(".puce-choix").forEach((x) => x.remove());
  e.insertAdjacentHTML("beforebegin", puces(id, S.rech[conf.multi]));
  if (S.rech[conf.multi].length) e.removeAttribute("placeholder");
}
function ajouterPropose(id, n, cle) {
  const conf = PROPOSE[id], e = document.getElementById(id), v = String(n || "").replace(/\s+/g, " ").trim();
  if (!conf || !e) return;
  if (conf.multi) {
    const l = S.rech[conf.multi];
    if (v && !l.some((x) => platLieu(x) === platLieu(v))) l.push(v);
    e.value = "";
    dessinerPuces(id);
    anim(e.parentElement.querySelector(".puce-choix:last-of-type"), { opacity: [0, 1], scale: [0.9, 1] }, { duration: 0.18 });
    BROUILLON.marquer();
  } else {
    e.value = v;
    e.dispatchEvent(new Event("input", { bubbles: true }));
    if (cle != null) e.dataset.k = cle; else delete e.dataset.k;
  }
  cacherPropose(id);
  e.focus();
}
// Les touches d'une saisie qui propose ; vrai si la touche est prise (Échap ferme la liste, pas la fenêtre).
function toucheProposee(e) {
  const id = e.target.id, conf = PROPOSE[id], box = document.getElementById(id + "-liste");
  if (!conf || !box) return false;
  const l = [...box.querySelectorAll(".sugg")], i = l.findIndex((x) => x.classList.contains("actif")), ouverte = !box.hidden;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    if (!ouverte) { proposer(id, !!conf.multi && !!e.target.value.trim()); return true; }
    activerPropose(id, Math.max(0, Math.min(l.length - 1, i + (e.key === "ArrowDown" ? 1 : -1))));
    return true;
  }
  if (e.key === "Enter") {
    if (ouverte && l[i]) { e.preventDefault(); ajouterPropose(id, l[i].dataset.n, l[i].dataset.k); return true; }
    if (conf.multi && e.target.value.trim()) { e.preventDefault(); ajouterPropose(id, e.target.value); return true; }
    if (ouverte) { e.preventDefault(); cacherPropose(id); return true; }
    return false;
  }
  if (e.key === "Escape" && ouverte) { e.preventDefault(); e.stopPropagation(); cacherPropose(id); return true; }
  if (conf.multi && e.key === "," ) { e.preventDefault(); if (e.target.value.trim()) ajouterPropose(id, e.target.value); return true; }
  if (conf.multi && e.key === "Backspace" && !e.target.value && S.rech[conf.multi].length) {
    e.preventDefault(); S.rech[conf.multi].pop(); dessinerPuces(id); BROUILLON.marquer(); return true;
  }
  return false;
}
document.addEventListener("input", (e) => { if (PROPOSE[e.target.id]) proposer(e.target.id, true); });
document.addEventListener("focusin", (e) => { if (PROPOSE[e.target.id]) proposer(e.target.id, !!PROPOSE[e.target.id].multi && !!e.target.value.trim()); });
document.addEventListener("focusout", (e) => {
  const id = e.target.id;
  if (PROPOSE[id]) setTimeout(() => { const z = document.getElementById(id)?.closest(".propose"); if (!z || !z.contains(document.activeElement)) cacherPropose(id); }, 150);
});
document.addEventListener("mousedown", (e) => { if (e.target.closest(".propose-liste")) e.preventDefault(); });

function batiment(f) {
  // « aligne-bas » : deux champs d'une ligne gardent leurs saisies alignées quand un libellé passe sur deux lignes (iPhone).
  const g = " groupe-debut aligne-bas";
  const ouiNon = (k, label, m2, cls) => `<div class="champ c4${cls}"><span class="lab" id="lab-${k}">${label}</span><div class="oui-non">
    <div class="choix-groupe" role="group" aria-labelledby="lab-${k}">${[["oui", "Oui"], ["non", "Non"]].map(([v, l]) => `<button type="button" data-a="f-oui" data-k="${k}" data-v="${v}" aria-pressed="${f[k] === v}">${l}</button>`).join("")}</div>
    ${m2 && f[k] === "oui" ? `<span class="m2-ligne"><input class="saisie num" id="ch-${k}M2" data-c="f.${k}M2" value="${esc(f[k + "M2"])}" inputmode="numeric" aria-label="${label}, surface en m²"><span aria-hidden="true">m²</span></span>` : ""}</div></div>`;
  return `${champ("annee", "Année de construction", f.annee, "c1" + g, { num: true, max: 4 })}${champ("renovation", "Année de rénovation", f.renovation, "c1" + g, { num: true, max: 4 })}
    ${champPropose("ch-chauffage", "Chauffage", f.chauffage, "c1 bati-mots" + g, { c: "f.chauffage" })}${champPropose("ch-energie", "Énergie", f.energie, "c1 bati-mots" + g, { c: "f.energie" })}
    ${champ("utile", "Surface utile (m²)", f.utile, "c1" + g, { num: true })}${champ("terrasse", "Terrasse (m²)", f.terrasse, "c1" + g, { num: true })}
    ${ouiNon("ascenseur", "Ascenseur", false, g)}${ouiNon("appartement", "Appartement indépendant", true, "")}${ouiNon("dependance", "Dépendance", true, "")}`;
}
function ouvrirForm(haut) {
  const f = S.form, creation = !!f.creation, loc = f.transaction === "location";

  const groupe = creation ? liste : groupeBoutons;
  const prix = `${groupe("transaction", "Transaction", f.transaction, [["vente", "À vendre"], ["location", "À louer"]])}
    ${groupe("modePrix", loc ? "Loyer" : "Prix", f.modePrix, [["montant", "Montant"], ["demande", "Sur demande"]], creation ? "c1" : "c2")}
    ${f.modePrix === "montant" ? champ("montant", "Montant", f.montant, creation ? "c1" : "c2", { num: true }) + groupe("devise", "Devise", f.devise, [["CHF", "CHF"], ["EUR", "EUR"], ["AED", "AED"]], creation ? "c1" : "c2") : ""}
    ${loc ? groupe("periode", "Période du loyer", f.periode, PERIODES.map((p) => [p, "par " + p]), creation ? "c1" : "c4") : ""}`;
  const chiffres = `${champ("surface", "Surface (m²)", f.surface, "c1", { num: true })}${champ("terrain", "Terrain (m²)", f.terrain, "c1", { num: true })}${champ("pieces", "Pièces", f.pieces, "c1", { num: true })}${champ("chambres", "Chambres", f.chambres, "c1", { num: true })}
    ${champ("sdb", "Salles de bains", f.sdb, "c1", { num: true })}${champ("parkings", "Places de parc", f.parkings, "c1", { num: true })}${champ("etage", "Étage", f.etage, "c1")}${champ("ref", "Référence", f.ref, "c1", { ph: "Donnée si vide" })}`;
  const textes = `${champ("titre", "Titre", f.titre, "c4")}
    <div class="champ c4"><span class="lab" id="lab-description">Description</span>
      <div class="editeur-outils" role="toolbar" aria-label="Mise en forme">${[["p", "Texte"], ["h3", "Intertitre"], ["ul", "Liste à puces"]].map(([v, l]) => `<button type="button" data-a="format" data-v="${v}">${l}</button>`).join("")}</div>
      <div class="saisie editeur" id="ch-description" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="lab-description">${htmlDescription(f.blocs)}</div></div>`;
  // En anglais : le même éditeur d'un seul cadre, découpage libre.
  const textesEn = textes.replace('id="ch-description" contenteditable', 'id="ch-description" lang="en" contenteditable');
  const adresse = (cls) => champ("adresse", "Adresse affichée", f.adresse, cls, { ph: f.site === "geneve" ? "1223 Cologny, Genève" : f.site === "dubai" ? "Dubai Marina, Émirats arabes unis" : "Nueva Andalucía, Espagne" });
  let corps, avant = "", pied;
  if (creation) {
    corps = [
      `<div class="champ c4"><div class="onglets sites" role="group" aria-label="Site">${SITES.map(([s, n]) => `<button type="button" data-a="f-site" data-v="${s}" aria-pressed="${f.site === s}">${n}</button>`).join("")}</div></div>${champLieu(f, true)}${f.lieuChoisi ? champNpa(f, "c1 grand-champ") + adresse((f.site === "dubai" ? "c4" : "c3") + " grand-champ") : ""}`,
      `${liste("type", "Type de bien", f.type, TYPES.map((t) => [t, t]), "c2", "Choisir le type")}${prix}${chiffres}${allume("sites") ? groupe("visibilite", "Visibilité", f.visibilite, [["enligne", "En ligne"], ["privee", "Privée"]]) : ""}`,
      groupe("langueOrigine", "Langue d’origine", f.langueOrigine || "fr", [["fr", "Français"], ["en", "Anglais"]], "c4") + textes,
      `<div class="champ c4">${grillePhotos(f.photos, true)}</div>`,
    ][f.etape];
    avant = `<div class="etapes" role="group" aria-label="Étapes">${NOM_ETAPES.map((n, k) => `<button type="button" data-a="etape" data-v="${k}"${k === f.etape ? ' aria-current="step"' : ""}${k > f.max ? " disabled" : ""}>${n}</button>`).join("")}</div>`;
    const der = f.etape === 3;
    pied = `<span class="manque" id="manque" role="status"></span>${f.etape ? `<button type="button" class="btn btn-blanc" data-a="retour-etape">Retour</button>` : btnAnnuler}<button type="button" class="btn" id="form-ok" data-a="${der ? "creer-ok" : "continuer"}" disabled>${der ? "Créer l’annonce" : "Continuer"}</button>`;
  } else {
    // Modifier une annonce : un panneau qui glisse à droite, la fiche reste visible (choix de Julien). En anglais, le
    // même panneau : seuls les textes passent en anglais, le prix et le bien sont les mêmes dans les deux langues
    // (Greg, 18.12.2026 : sur « Anglais », il ne trouvait pas où donner les chambres).
    const parties = {
      prix: ["Prix", prix],
      textes: ["Les textes", f.anglais ? textesEn : textes],
      bien: ["Le bien", `${champLieu(f)}${champNpa(f, "c1")}<div class="champ c1"><label for="ch-type">Type de bien</label><select class="saisie" id="ch-type" data-c="f.type">${TYPES.map((t) => `<option${t === f.type ? " selected" : ""}>${t}</option>`).join("")}</select></div>${adresse("c2")}${chiffres}${batiment(f)}<div class="champ c4 supprimer-bien"><button type="button" class="lien lien-rouge" data-a="supprimer">Effacer le bien</button></div>`],
    };
    const partie = f.partie || (f.anglais ? "textes" : "prix");
    const onglets = `<div class="etapes" role="group" aria-label="Parties">${Object.entries(parties).map(([k, [l]]) => `<button type="button" data-a="partie-form" data-v="${k}"${k === partie ? ' aria-current="step"' : ""}>${l}</button>`).join("")}</div>`;
    const boutons = `<span class="manque" id="manque" role="status"></span>${btnAnnuler}<button type="button" class="btn" id="form-ok" data-a="enregistrer" disabled>Enregistrer</button>`;
    avant = onglets;
    corps = parties[partie][1];
    pied = `<button type="button" class="lien lien-rouge gauche" data-a="supprimer">Effacer le bien</button>${boutons}`;
  }
  const sens = f.sens || 0; f.sens = 0;
  const avantFen = $("#voile .fenetre"), y = avantFen && !haut ? avantFen.scrollTop : 0;
  fenetre({ titre: creation ? "Nouvelle annonce" : f.anglais ? "Modifier l’annonce, anglais" : "Modifier l’annonce", sous: "", large: true, avant, corps, pied, cls: creation ? "creation" : "panneau-droite" });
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
  return Object.assign(c, champsPrixBien(b, f));
}
// Le prix et le bien : les mêmes en français et en anglais, enregistrés depuis l'un ou l'autre panneau.
function champsPrixBien(b, f) {
  const c = {};
  const p = prixServeur(f), loc = f.transaction === "location";
  if ((f.modePrix === "demande") !== (b.montant == null) || (p.montant && (p.montant !== b.montant || p.devise !== b.devise))
    || f.transaction !== b.transaction || (loc && f.periode !== (b.periode || "mois"))) c.prix = p;
  if (f.transaction !== b.transaction) c.transaction = f.transaction;
  // Le bien : chiffres (vide pour retirer), type, adresse, commune ou quartier, référence (bien.mjs côté serveur).
  for (const k of CHIFFRES) { const n = entierDe(f[k]); if (n !== (b[k] ?? null)) c[k] = n; }
  // L'étage est du texte : « 4 et 5 » ou « 4ᵉ et 5ᵉ » pour un duplex (Greg, 14.12.2026).
  const etage = String(f.etage || "").replace(/\s+/g, " ").trim();
  if (etage !== (b.etage || "")) c.etage = etage;
  if (f.type !== b.type) c.categorie = f.type;
  if (f.adresse.trim() !== b.adresse) c.adresse = f.adresse.trim();
  const l = String(f.commune).trim();
  if (b.site === "geneve" && l !== b.commune) { c.localite = String(f.lieuChoisi || l).trim(); if (horsDeSuisse(c.localite)) c.hors_suisse = true; }
  if (b.site !== "geneve" && l !== b.quartier) c.quartier = l;
  if (f.ref.trim() && f.ref.trim() !== b.ref) c.reference = f.ref.trim();
  // Le bâtiment (bien.mjs) : null retire la ligne ; un « oui » porte sa surface s'il en a une.
  for (const k of ["annee", "renovation", "utile", "terrasse"]) { const n = entierDe(f[k]); if (n !== (b[k] ?? null)) c[k] = n; }
  for (const k of ["chauffage", "energie"]) { const t = String(f[k] || "").replace(/\s+/g, " ").trim(); if (t !== (b[k] || "")) c[k] = t || null; }
  const ouiNon = (v, m2) => (v === "oui" ? (m2 != null && !Number.isNaN(m2) && m2 > 0 ? m2 : "oui") : v === "non" ? "non" : null);
  for (const k of ["ascenseur", "appartement", "dependance"]) {
    const avant = b[k] || { v: "", m2: null }, apres = ouiNon(f[k], k === "ascenseur" ? null : entierDe(f[k + "M2"]));
    if (apres !== ouiNon(avant.v, avant.m2)) c[k] = apres;
  }
  return c;
}
// Modifier en anglais : `en` avec ce qui a changé (titre, description, les blocs à leur place, vides compris) ;
// le prix et le bien changés s’y ajoutent, rien si rien n’a changé. Le serveur passe en « main » chaque passage envoyé.
function champsModifiesEn(b, f) {
  const description = f.blocs.map((x) => x.t === "p" ? x.v.trim() : x.t === "h" ? ["titre", x.v.trim()] : ["liste", x.v.split("\n").map((l) => l.trim()).filter(Boolean)]);
  const en = {};
  if (f.titre.trim() !== (b.en.titre || "")) en.titre = f.titre.trim();
  if (JSON.stringify(description) !== JSON.stringify(b.en.description || [])) {
    en.description = description;
    // L'accroche suit la première phrase de la description : envoyée seulement si celle-ci a changé.
    const blocsAvant = (b.en.description || []).map((x) => typeof x === "string" ? { t: "p", v: x } : x[0] === "titre" ? { t: "h", v: x[1] } : { t: "l", v: [].concat(x[1]).join("\n") });
    const premiere = (blocs) => accrocheDe({ blocs, titre: "" });
    if (premiere(f.blocs) !== premiere(blocsAvant)) en.accroche = accrocheDe(f);
  }
  return Object.assign(Object.keys(en).length ? { en } : {}, champsPrixBien(b, f));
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
  if (String(f.etage || "").trim()) c.etage = String(f.etage).replace(/\s+/g, " ").trim();
  if (f.ref.trim()) c.reference = f.ref.trim();
  // Écrite en anglais : les textes reçus sont de l'anglais, le français se traduit côté serveur.
  if (f.langueOrigine === "en") c.langueOrigine = "en";
  if (f.visibilite === "privee") { c.prive = true; c.motDePasse = genererMdp(); }
  return c;
}
function fenetrePrivee(b) {
  const deja = b.statut === "privee";
  fenetre({ titre: deja ? "Changer le mot de passe" : "Rendre l’annonce privée", sous: deja ? "" : "Seuls ceux qui ont le lien et le mot de passe la verront.",
    corps: `<div class="champ c4"><label for="ch-mdp">Mot de passe</label><div class="code"><input class="saisie" id="ch-mdp" value="${esc(genererMdp())}" spellcheck="false" autocomplete="off"><button type="button" class="btn btn-blanc" data-a="regenerer">Générer</button></div></div>`,
    pied: `${btnAnnuler}<button type="button" class="btn" data-a="privee-ok">${deja ? "Changer" : "Rendre privée"}</button>` });
}
// Le domaine que Réglages montre sous le nom de chaque site : rempli par charger() (socle.js), depuis /donnees.
const DOMAINES = {};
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


/* L'aperçu plein écran d'un document ou d'une vidéo (V2.5.0) : fond nuit, le titre et la position (« 2 / 4 »),
   « Télécharger ↓ », « Retirer », fermer ; flèches et clavier (← →, Échap) sur ordinateur, glisser au téléphone
   (mobile.js). Renommer (français et anglais), mettre sur le site ou le retirer du site restent ici. Word, Excel,
   PowerPoint n'ont pas d'aperçu : le clic télécharge (actions.js). */
let DOC_OUVERT = null, APERCU = null;
const ecranEtroit = () => matchMedia("(max-width:1099px)").matches;
function apercuDocument(d) {
  if (d.genre === "PDF") return `<iframe class="ap-pdf" src="${d.url}" title="${esc(d.titre)}"></iframe>`;
  if (d.genre === "Photo") return `<img class="ap-image" src="${d.url}" alt="${esc(d.titre)}">`;
  if (d.genre === "Vidéo") return `<video class="ap-video" src="${d.url}" controls playsinline preload="metadata"></video>`;
  return "";
}
// Ce que l'aperçu montre : les documents de la fiche qui en ont un (dans l'ordre des vignettes), ou ses vidéos.
function elementsApercu(b, type) {
  if (type === "video") return b.videos.map((v, k) => ({ v, k })).filter((x) => !lienVideo(x.v)).map((x) => String(x.k));
  return [...b.pdf.map((x, k) => documentDe(b, "site", k)), ...(b.internes || []).map((p) => documentDe(b, "interne", p.fichier))]
    .filter((d) => d && !sansApercu(d)).map((d) => d.origine + ":" + d.cle);
}
function ouvrirApercu(type, cle, retour) {
  const b = bienDe(S.bien);
  if (!b) return;
  const cles = elementsApercu(b, type), i = cles.indexOf(cle);
  if (i < 0) return;
  APERCU = { type, cles, i, renommer: false, retour: retour || APERCU?.retour || document.activeElement };
  rendreApercu(true);
}
function rendreApercu(nouveau) {
  const b = bienDe(S.bien), A_ = APERCU;
  if (!b || !A_) return;
  const cle = A_.cles[A_.i], n = A_.cles.length;
  let titre, titreEn = null, media, telecharger, actions = "", retirer;
  if (A_.type === "video") {
    const v = b.videos[+cle];
    if (!v) return fermer();
    DOC_OUVERT = null;
    titre = v.titre; titreEn = v.titreEn || "";
    media = `<video class="ap-video" src="${urlVideo(v)}" controls playsinline preload="metadata"></video>`;
    telecharger = urlVideo(v);
    retirer = `data-a="retirer-video" data-v="${cle}"`;
  } else {
    const j = cle.indexOf(":"), d = documentDe(b, cle.slice(0, j), cle.slice(j + 1));
    if (!d) return fermer();
    DOC_OUVERT = d;
    titre = d.titre;
    if (d.origine === "site") titreEn = b.pdf[+d.cle]?.titreEn || "";
    media = apercuDocument(d);
    telecharger = d.telecharger;
    actions = d.origine === "site" ? `<button type="button" class="ap-lien" data-a="doc-depublier">Retirer du site</button>`
      : d.genre !== "Vidéo" ? `<button type="button" class="ap-lien" data-a="doc-publier">Mettre sur le site</button>` : "";
    retirer = `data-a="doc-retirer"`;
  }
  const renommer = A_.renommer ? `<div class="ap-renommer"><label class="ap-champ"><span>Français</span><input class="saisie" id="ap-titre-fr" value="${esc(titre)}" autocomplete="off" enterkeyhint="done"></label>${titreEn != null
    ? `<label class="ap-champ"><span>Anglais</span><input class="saisie" id="ap-titre-en" lang="en" value="${esc(titreEn)}" autocomplete="off" enterkeyhint="done"></label>` : ""}<button type="button" class="btn" data-a="ap-renommer-ok">Enregistrer</button></div>` : "";
  const fleches = n > 1 ? `<button type="button" class="ap-fleche gauche" data-a="ap-pas" data-v="-1" aria-label="Précédent">←</button><button type="button" class="ap-fleche droite" data-a="ap-pas" data-v="1" aria-label="Suivant">→</button>` : "";
  const v = $("#voile");
  v.innerHTML = `<div class="apercu-plein" role="dialog" aria-modal="true" aria-labelledby="ap-titre">
    <div class="ap-tete"><div class="ap-nom"><h2 id="ap-titre">${esc(titre)}</h2>${n > 1 ? `<span class="ap-pos num">${A_.i + 1} / ${n}</span>` : ""}</div>
      <div class="ap-actions"><button type="button" class="ap-lien" data-a="ap-renommer" aria-expanded="${A_.renommer}">Renommer</button>${actions}<button type="button" class="ap-lien ap-rouge" ${retirer}>Retirer</button><a class="btn ap-telecharger" href="${telecharger}" download>${allume("apparence") ? "Télécharger" : "Télécharger ↓"}</a></div><button type="button" class="ap-fermer" data-a="fermer" aria-label="Fermer">×</button></div>
    ${renommer}<div class="ap-corps">${media}${fleches}</div></div>`;
  v.hidden = false;
  if (nouveau) anim(v, { opacity: [0, 1] }, { duration: 0.18, ease: "easeOut" });
  else anim("#voile .ap-corps > :first-child", { opacity: [0.4, 1] }, { duration: 0.2, ease: "easeOut" });
  fermerMenu();
  (A_.renommer ? $("#ap-titre-fr") : $("#voile .ap-fermer")).focus();
}
// Renommer depuis l'aperçu : le français, et l'anglais à côté pour un document du site ou une vidéo (gardé tel quel).
function enregistrerRenommer() {
  const b = bienDe(S.bien), A_ = APERCU, slug = S.bien;
  if (!b || !A_) return;
  const fr = $("#ap-titre-fr")?.value.trim() || "", champEn = $("#ap-titre-en"), en = champEn ? champEn.value.trim() : null;
  const cle = A_.cles[A_.i];
  const finir = (r) => { documentsApres(slug, r); if (APERCU) { APERCU.renommer = false; rendreApercu(); } fondre(".cote"); rendreGarder(); toast("Enregistré."); };
  if (A_.type === "video") {
    const v = b.videos[+cle];
    if (!fr || (fr === v.titre && (en == null || en === (v.titreEn || "")))) { A_.renommer = false; return rendreApercu(); }
    return agir(() => API.renommerVideo(slug, +cle + 1, fr, en != null && en !== (v.titreEn || "") ? en : undefined), finir);
  }
  const d = DOC_OUVERT;
  if (!d) return;
  const enAvant = d.origine === "site" ? b.pdf[+d.cle]?.titreEn || "" : null;
  if (!fr || (fr === d.titre && (en == null || en === enAvant))) { A_.renommer = false; return rendreApercu(); }
  agir(() => d.origine === "site" ? API.renommerDocument(slug, +d.cle + 1, fr, en != null && en !== enAvant ? en : undefined) : API.renommerPiece(slug, d.fichier, fr), finir);
}

/* « PDF ↓ » en tête de fiche : les quatre fiches, en français et en anglais, avec coordonnées ou anonymes. Un menu
   sous le bouton sur ordinateur, une feuille sur téléphone. Chaque tuile montre une page miniature : la photo de
   couverture, et le bandeau du logo pour la version avec coordonnées. */
function contenuPdf(b) {
  const p = b.photos[0], couv = p ? (p.vignette || p.src) : "";
  const tuile = (langue, version) => `<a class="pdf-tuile" href="${lienPdf(b, version, langue)}" download data-a="pdf-prepare"><span class="pdf-page" aria-hidden="true">${version === "marque"
    ? `<span class="pdf-bandeau"><img src="${esc(document.querySelector(".rail .logo, img.logo")?.getAttribute("src") || "")}" alt=""></span>` : ""}<span class="pdf-couv"${couv ? ` style="background-image:url('${couv}')"` : ""}></span><i></i><i></i><i></i></span><span class="pdf-lib">${version === "marque" ? "Avec coordonnées" : "Anonyme"}</span></a>`;
  const bloc = (langue, code, nom) => `<div class="pdf-bloc" lang="${langue}"><div class="pdf-langue"><span class="pdf-code">${code}</span><span lang="fr">${nom}</span></div><div class="pdf-tuiles">${tuile(langue, "marque")}${tuile(langue, "anonyme")}</div></div>`;
  return bloc("fr", "FR", "Français") + bloc("en", "EN", "Anglais");
}
let MENU_PDF = null;
function fermerMenuPdf(rendreFocus) {
  if (!MENU_PDF) return;
  const { m, bouton } = MENU_PDF;
  MENU_PDF = null; m.remove();
  bouton.setAttribute("aria-expanded", "false");
  if (rendreFocus && bouton.isConnected) bouton.focus();
}
function menuPdf(bouton) {
  const b = bienDe(S.bien);
  if (!b) return;
  if (MENU_PDF) return fermerMenuPdf(true);
  if (ecranEtroit()) return fenetre({ titre: "Fiche PDF", sous: b.titre, cls: "feuille fenetre-pdf", corps: `<div class="c4 pdf-blocs">${contenuPdf(b)}</div>`,
    pied: `<button type="button" class="btn btn-blanc" data-a="fermer">Fermer</button>` });
  const m = document.createElement("div");
  m.className = "menu-pdf"; m.setAttribute("role", "dialog"); m.setAttribute("aria-labelledby", "menu-pdf-titre");
  m.innerHTML = `<div class="menu-pdf-tete"><b id="menu-pdf-titre">Fiche PDF</b><span class="sous">${esc(b.titre)}</span></div><div class="pdf-blocs">${contenuPdf(b)}</div>`;
  document.body.append(m);
  MENU_PDF = { m, bouton };
  placerMenuPdf();
  bouton.setAttribute("aria-expanded", "true");
  anim(m, { opacity: [0, 1], scale: [0.97, 1], y: [-6, 0] }, { duration: 0.2, ease: [0.22, 0.61, 0.36, 1] });
  m.querySelector("a").focus();
}
document.addEventListener("click", (e) => { if (MENU_PDF && !MENU_PDF.m.contains(e.target) && !e.target.closest("#pdf-bouton")) fermerMenuPdf(); }, true);
document.addEventListener("keydown", (e) => {
  if (!MENU_PDF) return;
  if (e.key === "Escape") { e.stopImmediatePropagation(); fermerMenuPdf(true); return; }
  // Tab au-delà du premier ou du dernier lien ferme le menu et rend le focus au bouton.
  if (e.key === "Tab") { const l = [...MENU_PDF.m.querySelectorAll("a")], i = l.indexOf(document.activeElement);
    if ((e.shiftKey && i === 0) || (!e.shiftKey && i === l.length - 1)) { e.preventDefault(); fermerMenuPdf(true); } }
}, true);
addEventListener("resize", () => fermerMenuPdf());
// Un défilement déplace le menu avec le bouton ; il se ferme quand le bouton sort de l'écran. Le fermer au premier
// défilement le refermait aussitôt ouvert quand le clic venait de faire défiler la page jusqu'au bouton.
function placerMenuPdf() {
  if (!MENU_PDF) return;
  const { m, bouton } = MENU_PDF, r = bouton.getBoundingClientRect();
  if (!bouton.isConnected || r.bottom < 0 || r.top > innerHeight) return fermerMenuPdf();
  m.style.top = r.bottom + 8 + "px";
  // Aligné sur le bord droit du bouton : le menu ne dépasse pas de la page.
  m.style.left = Math.max(8, Math.min(r.right - m.offsetWidth, innerWidth - m.offsetWidth - 8)) + "px";
}
document.addEventListener("scroll", placerMenuPdf, true);
