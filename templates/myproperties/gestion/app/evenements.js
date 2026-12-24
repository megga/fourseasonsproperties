// Les gestes du clavier, de la souris et des fichiers ; puis le départ.
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-a]");
  if (!el || el.disabled) return;
  // Au clavier, une case cochée pendant un envoi passe malgré .occupe : elle s'afficherait sans partir.
  if (enCours && el.matches(".case")) return e.preventDefault();
  if (A[el.dataset.a]) A[el.dataset.a](el.dataset.v, el, e);
});
// Garder la sélection dans la description quand on clique sur Texte, Intertitre ou Liste.
document.addEventListener("mousedown", (e) => { if (e.target.closest('[data-a="format"]')) e.preventDefault(); });
// Un texte collé arrive sans mise en forme étrangère.
document.addEventListener("paste", (e) => { if (!e.target.closest("#ch-description")) return; e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); });
document.addEventListener("keydown", (e) => {
  if (toucheProposee(e)) return;
  if (e.target.id === "ch-commune" && ["ArrowDown", "ArrowUp", "Enter"].includes(e.key)) {
    const l = [...document.querySelectorAll("#sugg .sugg")];
    if (!l.length) return;
    e.preventDefault();
    let i = l.findIndex((x) => x.classList.contains("actif"));
    if (e.key === "Enter") return (l[i] || l[0]).click();
    i = Math.max(0, Math.min(l.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)));
    l.forEach((x, k) => x.classList.toggle("actif", k === i));
    return;
  }
  // Renommer dans l'aperçu : Entrée enregistre.
  if (e.key === "Enter" && /^ap-titre-(fr|en)$/.test(e.target.id)) { e.preventDefault(); A["ap-renommer-ok"](); return; }
  // L'aperçu : ← et → passent au document voisin (hors d'un champ).
  if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && APERCU && $("#voile .apercu-plein") && !e.target.closest("input, textarea, video")) { e.preventDefault(); A["ap-pas"](e.key === "ArrowLeft" ? "-1" : "1"); return; }
  // L'aperçu est modal : Tab tourne entre ses commandes, sans passer derrière le fond.
  if (e.key === "Tab" && APERCU && $("#voile .apercu-plein")) {
    const l = [...$("#voile .apercu-plein").querySelectorAll('button, a[href], input, textarea, iframe, video[controls], [tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent);
    const i = l.indexOf(document.activeElement);
    if (l.length && (i < 0 || (e.shiftKey && i === 0) || (!e.shiftKey && i === l.length - 1))) { e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0].focus(); return; }
  }
  if (e.key === "Escape" && !$("#voile").hidden) A["annuler-fen"]();
  if ((e.key === "Enter" || e.key === " ") && e.target.matches(".depot")) { e.preventDefault(); A["choisir-photos"](); }
});
$("#voile").addEventListener("click", (e) => { if (e.target.id === "voile") A["annuler-fen"](); });
// Les montants s'écrivent avec des espaces entre les milliers pendant la saisie (8 900 000).
const espaces = (n) => String(n).replace(/\D/g, "").replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
function formaterMontant(t) {
  const pos = t.selectionStart ?? t.value.length, avant = t.value.slice(0, pos).replace(/\D/g, "").length;
  t.value = espaces(t.value);
  let i = 0, vus = 0;
  while (i < t.value.length && vus < avant) { if (/\d/.test(t.value[i])) vus++; i++; }
  try { t.setSelectionRange(i, i); } catch (e) {}
}
document.addEventListener("input", (e) => {
  const t = e.target, c = t.dataset.c;
  if (["ch-montant", "r-min", "r-max", "r-ideal", "r-hors", "r-travaux"].includes(t.id)) formaterMontant(t);
  if (t.id === "q") { clearTimeout(attenteQ); attenteQ = setTimeout(() => anim("#vue .cartes, #vue .liste-ligne, #vue .vide", { opacity: [0.35, 1] }, { duration: 0.24, ease: "easeOut" }), 160); chercherBiens(t.value); if (S.vue !== "portefeuille") { S.vue = "portefeuille"; S.bien = null; } rendre(); return; }
  // La recherche des contacts : seule la liste se redessine, le champ garde le curseur.
  if (t.id === "contacts-q") { S.contacts.q = t.value; S.contacts.n = 30; $("#contacts-liste").innerHTML = listeContacts(); $(".contacts-filtres").hidden = !!t.value; return; }
  if (t.id === "partenaires-q") { S.partenaires.q = t.value; S.partenaires.n = 30; $("#partenaires-liste").innerHTML = listePartenaires(); return; }
  if (t.tagName === "TEXTAREA") ajuster(t);
  if (t.id === "ch-description" && S.form) { S.form.blocs = lireDescription(t); S.sale = true; etatForm(); return; }
  if (!c) return;
  if (c.startsWith("f.")) {
    S.form[c.slice(2)] = t.value; S.sale = true;
    if (c === "f.commune") { S.form.lieuChoisi = null; rendreSuggestions(); }
    if (c === "f.adresse") S.form.adresseAuto = false;
    if (c === "f.npa" && S.form.adresseAuto) { S.form.adresse = adresseDe(S.form); const a = $("#ch-adresse"); if (a) a.value = S.form.adresse; }
    etatForm(true);
  }
  else if (c.startsWith("bloc.")) { S.form.blocs[+c.slice(5)].v = t.value; S.sale = true; etatForm(true); }
});
document.addEventListener("change", (e) => {
  const c = e.target.dataset.c;
  // Choisir « Les plus récents » remet le prix et la surface à « Trier par… » : la liste revient à l'ordre des dates.
  if (["lieu", "trans", "statut", "tri", "prix", "surface"].includes(c)) { S[c] = e.target.value; if (c === "tri") Object.assign(S, { prix: "", surface: "" }); rendre();
    // La feuille des filtres sur téléphone n'est pas redessinée par rendre() : ses menus de prix et de surface suivent à la main.
    if (c === "tri") for (const k of ["prix", "surface"]) { const s = $(`#ff-${k}`); if (!s) continue; s.value = ""; const d = $(`#ff-${k} + .deroulant`); if (d) d.textContent = libelleSelect(s); } }
  if (e.target.id === "contacts-tri" || e.target.id === "ct-tri") {
    S.contacts.tri = e.target.value; S.contacts.n = 30;
    if ($("#contacts-liste")) $("#contacts-liste").innerHTML = listeContacts();
    if ($("#contacts-tri")) { $("#contacts-tri").value = S.contacts.tri; const b = $("#contacts-tri + .deroulant"); if (b) b.textContent = libelleSelect($("#contacts-tri")); }
    if ($("#ct-ok")) $("#ct-ok").textContent = afficherContacts();
  }
  // Le tri des partenaires, comme celui des clients : à côté de la liste, ou dans la feuille « Trier » sur téléphone.
  if (e.target.id === "partenaires-tri" || e.target.id === "pt-tri") {
    S.partenaires.tri = e.target.value; S.partenaires.n = 30;
    if ($("#partenaires-liste")) $("#partenaires-liste").innerHTML = listePartenaires();
    if ($("#partenaires-tri")) { $("#partenaires-tri").value = S.partenaires.tri; const b = $("#partenaires-tri + .deroulant"); if (b) b.textContent = libelleSelect($("#partenaires-tri")); }
    if ($("#pt-tri-ok")) $("#pt-tri-ok").textContent = afficherPartenaires();
  }
  if (c && c.startsWith("part.")) { LISTES.partenaires[+c.slice(5)].acces = e.target.value; toast(PAS_ENCORE); }
  if (c && c.startsWith("p.")) enregistrerParametre(c.slice(2), e.target.value);
  // Une légende de photo : enregistrée en quittant le champ, traduite côté serveur.
  if (c && c.startsWith("leg.")) {
    const b = bienDe(S.bien), p = b.photos[+c.slice(4)], texte = e.target.value.trim();
    // Rien n'est redessiné : la fenêtre a pu être fermée, ou Greg écrit déjà la légende suivante.
    if (p && texte !== p.legende) agir(() => API.legendes(b.slug, { [p.id]: texte }), (r) => { apres(r); toast("Légende enregistrée."); });
  }
  // Une légende anglaise : gardée telle quelle (plus retraduite).
  if (c && c.startsWith("legEn.")) {
    const b = bienDe(S.bien), p = b.photos[+c.slice(6)], texte = e.target.value.trim();
    if (p && texte !== p.legendeEn) agir(() => API.legendes(b.slug, null, { [p.id]: texte }), (r) => { apres(r); toast("Légende enregistrée."); });
  }
  // Un mot de passe de site ou du cadenas saisi à la main : enregistré en quittant le champ.
  if (c && c.startsWith("mdp.")) enregistrerMdp(c.slice(4), e.target.value.trim());
  if (e.target.tagName === "SELECT" && c && c.startsWith("f.")) {
    const f = S.form, k = c.slice(2), v = e.target.value;
    S.sale = true;
    if (k === "npaChoix") { const [n, loc] = v.split("|"); Object.assign(f, { npa: n, localite: loc }); if (f.adresseAuto) f.adresse = adresseDe(f); return ouvrirForm(); }
    f[k] = v;
    if (["transaction", "modePrix"].includes(k)) return ouvrirForm();
    etatForm();
  }
});

/* Fichiers : les photos, les PDF et les vidéos partent au serveur, puis dans R2. */
function ajouterPhotos(fichiers) {
  const f = [...fichiers].filter((x) => x.type.startsWith("image/"));
  if (!f.length) return;
  fondre(`#voile .photo-carte:nth-last-child(-n+${f.length})`);
  if (S.form) {
    S.form.photos.push(...f.map((x) => ({ id: x.name + Date.now(), src: URL.createObjectURL(x), vignette: null, legende: "", fichier: x })));
    S.sale = true; ouvrirForm(); return toast(pluriel(f.length, "photo ajoutée.", "photos ajoutées."));
  }
  const b = bienDe(S.bien), premiere = b.statut === "acompleter";
  agir(() => API.ajouterPhotos(b.slug, f, (n, t) => t > 10 && toast(`Envoi des photos, ${n} sur ${t}.`)), (r) => {
    apres(r); photosAjoutees(b.slug); ouvrirPhotos(); rendreGarder();
    toast(premiere ? "Première photo ajoutée : l’annonce passe en ligne dans quelques minutes." : pluriel(f.length, "photo ajoutée.", "photos ajoutées."));
  });
}
const sansExtension = (nom) => nom.replace(/\.[a-z0-9]+$/i, "");
$("#fichier-photos").addEventListener("change", (e) => { const f = [...e.target.files]; e.target.value = ""; ajouterPhotos(f); });
// Documents (Greg, 10.12.2026) : chaque fichier part seul, l'un après l'autre, dans « Interne ». Sa ligne paraît tout de
// suite avec « Envoi… » et une jauge ; un refus garde la ligne avec la raison du serveur, sans arrêter les suivants.
// Ces envois ne passent pas par agir() : un long envoi ne bloque pas les autres boutons de la fiche.
// Les vidéos partent de même, en parties, avec leur ligne dans Vidéos (Greg, 16.12.2026 : un .mov de 219 Mo).
// Une file par panneau : un document n'attend pas la fin d'une vidéo de 2 Go.
const filesEnvois = {};
let numeroEnvoi = 0;
function envoyerEnFile(fichiers, { liste, panneau, envoi, recu, message }) {
  const slug = S.bien, b = bienDe(slug);
  if (!b || !fichiers.length) return;
  const envois = fichiers.map((fichier) => ({ id: "e" + ++numeroEnvoi, titre: sansExtension(fichier.name || "Document"), progres: 0, erreur: "", fichier }));
  b[liste] = [...(b[liste] || []), ...envois];
  S.ouverts.add(panneau);
  if (S.vue === "fiche" && S.bien === slug) rendreGarder();
  const ici = () => S.vue === "fiche" && S.bien === slug;
  const actuel = () => bienDe(slug);
  let reussis = 0;
  filesEnvois[liste] = (filesEnvois[liste] || Promise.resolve()).then(async () => {
    for (const e of envois) {
      try {
        const r = await envoi(slug, e.fichier, e.titre, (p) => {
          e.progres = p;
          const j = document.querySelector(`[data-envoi="${e.id}"] .jauge span`);
          if (j) j.style.width = Math.round(p * 100) + "%";
        });
        recu(r);
        const x = actuel();
        if (x) x[liste] = (x[liste] || []).filter((y) => y.id !== e.id);
        reussis++;
      } catch (err) { e.erreur = err.message; delete e.fichier; }
      if (ici()) rendreGarder();
    }
    if (reussis) toast(message(reussis));
  });
}
function envoyerDocuments(fichiers) {
  const slug = S.bien;
  envoyerEnFile(fichiers, { liste: "envois", panneau: "Documents", envoi: (s, f, t, p) => API.envoyerPiece(s, f, p),
    recu: (r) => { const x = bienDe(slug); if (x && Array.isArray(r.pieces)) x.internes = r.pieces; },
    message: (n) => n === 1 ? "Document ajouté." : n + " documents ajoutés." });
}
$("#fichier-pdf").addEventListener("change", (e) => { const f = [...e.target.files]; e.target.value = ""; envoyerDocuments(f); });
// Sur ordinateur, des fichiers glissés sur le panneau Documents partent de même.
const panneauDocuments = (t) => { const p = t.closest && t.closest(".panneau"); return p && p.querySelector('[data-a="ajouter-document"]') ? p : null; };
const fichiersGlisses = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
document.addEventListener("dragover", (e) => { const p = panneauDocuments(e.target); if (p && fichiersGlisses(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; p.classList.add("survol"); } });
document.addEventListener("dragleave", (e) => { const p = panneauDocuments(e.target); if (p && !p.contains(e.relatedTarget)) p.classList.remove("survol"); });
document.addEventListener("drop", (e) => {
  const p = panneauDocuments(e.target);
  if (!p || !e.dataTransfer.files.length) return;
  e.preventDefault(); e.stopImmediatePropagation(); p.classList.remove("survol");
  envoyerDocuments([...e.dataTransfer.files]);
}, true);
$("#fichier-video").addEventListener("change", (e) => {
  const f = [...e.target.files]; e.target.value = "";
  envoyerEnFile(f, { liste: "envoisVideos", panneau: "Vidéos", envoi: API.ajouterVideo, recu: (r) => { apres(r); fondre(".cote"); }, message: (n) => n === 1 ? "Vidéo ajoutée." : "Vidéos ajoutées." });
});

// La durée d'une vidéo s'écrit sur sa vignette dès que le navigateur la connaît (« 1:24 »).
document.addEventListener("loadedmetadata", (e) => {
  const v = e.target;
  if (!v.classList || !v.classList.contains("tuile-film") || !isFinite(v.duration)) return;
  const s = Math.round(v.duration), d = v.closest(".tuile")?.querySelector(".tuile-duree");
  if (d) d.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}, true);
// Une photo arrivée se montre en fondu ; une photo introuvable laisse le fond de sa carte.
document.addEventListener("load", (e) => { if (e.target.classList && e.target.classList.contains("photo")) e.target.classList.add("chargee"); }, true);
document.addEventListener("error", (e) => { if (e.target.classList && e.target.classList.contains("photo")) e.target.remove(); }, true);

/* Glisser : déposer des photos, ou ranger celles qui sont là */
let glisse = null;
document.addEventListener("dragstart", (e) => { const p = e.target.closest("[data-glisser]"); if (!p) return; glisse = +p.dataset.glisser; p.classList.add("glisse"); e.dataTransfer.effectAllowed = "move"; });
document.addEventListener("dragover", (e) => { if (e.target.closest("[data-glisser]") || e.target.closest(".depot")) { e.preventDefault(); const d = e.target.closest(".depot"); if (d) d.classList.add("survol"); } });
document.addEventListener("dragleave", (e) => { const d = e.target.closest(".depot"); if (d) d.classList.remove("survol"); });
document.addEventListener("drop", (e) => {
  if (e.target.closest(".depot") && e.dataTransfer.files.length) { e.preventDefault(); return ajouterPhotos(e.dataTransfer.files); }
  const p = e.target.closest("[data-glisser]"); if (glisse == null || !p) return;
  e.preventDefault();
  const j = +p.dataset.glisser, de = glisse; glisse = null;
  deplacerPhoto(de, j);
});
// Une photo déplacée de la place `de` à la place `j` : à la souris (ci-dessus) ou au doigt (mobile.js).
function deplacerPhoto(de, j) {
  if (de === j) return;
  if (S.form) { const [x] = S.form.photos.splice(de, 1); S.form.photos.splice(j, 0, x); return ouvrirForm(); }
  const b = bienDe(S.bien), l = fichiersPhotos(b), [x] = l.splice(de, 1); l.splice(j, 0, x);
  rangerPhotos(b, l, j === 0 ? "Nouvelle couverture. Elle devient aussi la vignette." : "Photos remises en ordre.");
}
document.addEventListener("dragend", () => { glisse = null; document.querySelectorAll(".glisse").forEach((x) => x.classList.remove("glisse")); });

// Le départ : l'écran de Genève tout de suite, rempli dès que les annonces arrivent.
rendre();
charger().catch((e) => toast(e.message));
