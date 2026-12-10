/* Navigation */
// Les deux carnets sous Contacts (Greg, vocal du 09.12.2026) : les clients (les recherches) et les partenaires.
const CARNETS = [["recherches", "Clients", RECHERCHES], ["partenaires", "Partenaires", PARTENAIRES]];
// Sans le menu de gauche (téléphone, tablette), le choix du carnet en tête de la vue, comme les sites du portefeuille.
const choixCarnet = () => `<div class="choix-groupe carnets" role="group" aria-label="Contacts">${CARNETS.map(([k, nom, l]) => `<button type="button" data-a="aller" data-v="${k}" aria-pressed="${S.vue === k}">${nom}<sup class="num">${l.length}</sup></button>`).join("")}</div>`;
// Le grand titre : « Contacts » avec les pastilles (téléphone, tablette), le nom du carnet sans elles (ordinateur). L'un
// des deux mots est caché (display:none, app.css) : les lecteurs d'écran n'en lisent qu'un.
const titreCarnet = (nom) => `<span class="titre-carnets">Contacts</span><span class="titre-carnet">${nom}</span>`;
const ICONES = { portefeuille: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>', recherches: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>', alix: '<path d="M4 5h16v11H9l-5 4z"/>', reglages: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>', plus: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>' };
function rendreNav() {
  $("#version").textContent = VERSIONS[0].numero;
  const v = S.vue === "fiche" ? "portefeuille" : S.vue;
  const cur = (ok) => ok ? ' aria-current="page"' : "";
  const n = (s) => BIENS.filter((b) => b.statut !== "archivee" && (s === "tous" || b.site === s)).length, onglet = v === "portefeuille" && estOngletStatut();
  $("#nav").innerHTML = `<div class="nav-tete">Biens</div>
    <button type="button" data-a="aller-site" data-v="tous"${cur(v === "portefeuille" && S.site === "tous" && !onglet)}><span class="barre-active"></span>Portefeuille<sup class="num">${n("tous")}</sup></button>
    ${SITES.map(([s, nom]) => `<button type="button" class="sous" data-a="aller-site" data-v="${s}"${cur(v === "portefeuille" && S.site === s && !onglet)}><span class="barre-active"></span>${nom}<sup class="num">${n(s)}</sup></button>`).join("")}
    ${ONGLETS_STATUT.map(([k, nom]) => `<button type="button" data-a="aller-statut" data-v="${k}"${cur(onglet && S.statut === k)}><span class="barre-active"></span>${nom}<sup class="num">${BIENS.filter((b) => b.statut === k).length}</sup></button>`).join("")}
    <button type="button" class="nav-groupe" data-a="aller" data-v="recherches"><span class="barre-active"></span>Contacts</button>
    ${CARNETS.map(([k, nom, l]) => `<button type="button" class="sous" data-a="aller" data-v="${k}"${cur(v === k)}><span class="barre-active"></span>${nom}<sup class="num">${l.length}</sup></button>`).join("")}
    <div class="nav-tete">Alix</div>
    <button type="button" data-a="aller" data-v="alix"${cur(v === "alix")}><span class="barre-active"></span>Activité</button>
    <button type="button" data-a="aller" data-v="parametres"${cur(v === "parametres")}><span class="barre-active"></span>Paramètres</button>
    ${REGLAGES.admin ? `<div class="nav-tete">Sites</div>
    <button type="button" data-a="aller" data-v="acces"${cur(v === "acces")}><span class="barre-active"></span>Accès</button>` : ""}`;
  $("#bas").innerHTML = [["portefeuille", "Portefeuille", "aller", "portefeuille"], ["recherches", "Contacts", "aller", "recherches"], ["alix", "Activité", "aller", "alix"], ["plus", "Plus", "plus", ""]].map(([k, l, a, val]) => `<button type="button" data-a="${a}" data-v="${val}"${cur(v === k || (k === "recherches" && v === "partenaires") || (k === "plus" && ["parametres", "versions", "acces"].includes(v)))}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[k]}</svg>${l}</button>`).join("");
}

/* Portefeuille */
// Les filtres du portefeuille : dans la page sur ordinateur, dans une feuille sur téléphone (mobile.js). `id` : leur préfixe.
const filtresActifs = () => [S.lieu, S.trans, S.statut, S.prix, S.surface].filter(Boolean).length + (S.tri !== "recent" ? 1 : 0);
function selectsFiltres(id, avecLieu = true) {
  const lieux = [...new Set(portee().map(lieuFiltre))].sort((a, b) => a.localeCompare(b, "fr"));
  const nSt = (s) => BIENS.filter((b) => b.statut === s).length;
  const cls = id === "f" ? "" : ' class="saisie"';
  return `${avecLieu ? `<select id="${id}-lieu" data-c="lieu"${cls} aria-label="Commune">${options(S.lieu, [["", S.site === "dubai" || S.site === "marbella" ? "Tous les quartiers" : "Toutes les communes"], ...lieux.map((x) => [x, x])])}</select>` : ""}
    <select id="${id}-trans" data-c="trans"${cls} aria-label="Transaction">${options(S.trans, [["", "Vente et location"], ["vente", "À vendre"], ["location", "À louer"]])}</select>
    <select id="${id}-statut" data-c="statut"${cls} aria-label="Visibilité">${options(S.statut, [["", "Toutes les visibilités"], ["enligne", "En ligne (" + nSt("enligne") + ")"], ["privee", "Privées (" + nSt("privee") + ")"], ["masquee", "Masquées (" + nSt("masquee") + ")"], ["archivee", "Archivées (" + nSt("archivee") + ")"], ["acompleter", "Sans photo (" + nSt("acompleter") + ")"]])}</select>
    <select id="${id}-tri" data-c="tri"${cls} aria-label="Trier">${options(S.tri, [["recent", "Les plus récents"]])}</select>
    <select id="${id}-prix" data-c="prix"${cls} aria-label="Trier par prix">${options(S.prix, [["", "Trier par prix"], ["croissant", "Prix croissant"], ["decroissant", "Prix décroissant"]])}</select>
    <select id="${id}-surface" data-c="surface"${cls} aria-label="Trier par surface">${options(S.surface, [["", "Trier par surface"], ["decroissante", "Surface décroissante"]])}</select>`;
}
// Les archivés (vendus, retirés) ne se montrent que dans leur onglet.
const portee = () => BIENS.filter((b) => (S.site === "tous" || b.site === S.site) && (b.statut !== "archivee" || S.statut === "archivee"));
function filtrer() {
  const q = plat(S.q.trim());
  let l = (q ? BIENS : portee()).filter((b) => (q || S.groupe === "Tous" || GROUPES[b.type] === S.groupe)
    && (q || !S.lieu || lieuFiltre(b) === S.lieu) && (!S.trans || b.transaction === S.trans) && (!S.statut || b.statut === S.statut)
    && (!q || plat([b.titre, b.ref, b.commune, b.quartier, b.adresse, b.type].join(" ")).includes(q)));
  const chf = (b) => b.montant == null ? null : b.montant * TAUX[b.devise];
  // Les plus récents : les derniers biens enregistrés en premier (avant, l'ordre de la donnée restait tel quel).
  if (S.tri === "recent") l = [...l].sort((a, b) => b.ajoutee.localeCompare(a.ajoutee) || b.ordre - a.ordre);
  // Le prix et la surface ont chacun leur menu sous « Les plus récents » (Greg, vocal du 10.12.2026 ; Julien : chaque menu
  // garde son choix). Les tris s'empilent : le prix d'abord, puis la surface pour les prix égaux, puis la date.
  if (S.surface) l = [...l].sort((a, b) => (b.surface || 0) - (a.surface || 0));
  // Prix croissant ou décroissant (Greg, vocal du 06.12.2026). « Prix sur demande » reste à la fin.
  if (S.prix) {
    const sens = S.prix === "decroissant" ? -1 : 1;
    l = [...l].sort((a, b) => { const x = chf(a), y = chf(b); if (x == null) return y == null ? 0 : 1; if (y == null) return -1; return sens * (x - y); });
  }
  return l;
}
function vuePortefeuille() {
  if (!S.pret) return `<h1 class="titre-page"><em>${S.site === "tous" ? "Portefeuille" : NOM_SITE[S.site]}</em></h1>`;
  const p = portee(), q = S.q.trim();
  const groupes = ["Tous", ...[...new Set(p.filter((b) => !estOngletStatut() || b.statut === S.statut).map((b) => GROUPES[b.type]))].filter(Boolean)];
  if (!groupes.includes(S.groupe)) S.groupe = "Tous";
  const l = filtrer();
  const titre = q ? "Recherche" : estOngletStatut() ? ONGLETS_STATUT.find(([k]) => k === S.statut)[1] : S.site === "tous" ? "Portefeuille" : NOM_SITE[S.site];
  // Le mot de passe d'un bien sous le verrou de son site (ou d'un bien privé) et son lien, sous le prix : sans ouvrir le
  // bien (Greg, 22.11.2026, vocal de 22:05).
  const mdpLigne = (b) => { const m = motDePasseDe(b); return m ? `<span class="liste-mdp"><span>Mot de passe <b class="num">${esc(m)}</b></span><span class="lien" role="button" data-a="copier-acces-de" data-v="${b.slug}">Copier le lien et le mot de passe</span></span>` : ""; };
  const cartes = l.map((b, i) => { const large = i === 0 && !q && l.length > 2; return `<button type="button" class="carte${large ? " large" : ""}" data-a="ouvrir" data-v="${b.slug}">
      <div class="carte-photo">${photo(large && b.photos[0] ? b.photos[0].src : vignette(b), i < 6)}${b.photos.length ? "" : '<span class="carte-vide">Ajoutez une première photo</span>'}${etatPuce(b, "etat")}</div>
      <div class="carte-prix num">${esc(prixTexte(b))}</div>${mdpLigne(b)}
      <div class="carte-titre">${esc(b.titre)}</div>
      <div class="puces"><span class="puce">${esc(lieu(b))}</span>${b.surface ? `<span class="puce num">${milliers(b.surface)} m²</span>` : ""}${b.chambres ? `<span class="puce">${pluriel(b.chambres, "chambre", "chambres")}</span>` : ""}</div>
    </button>`; }).join("");
  const liste = `<div class="liste-tete"><span>Bien</span><span>Prix</span><span>Visibilité</span></div>` + l.map((b) => `<button type="button" class="liste-ligne" data-a="ouvrir" data-v="${b.slug}">
      <span class="liste-bien"><span class="liste-photo">${photo(vignette(b))}</span><span style="min-width:0"><span class="liste-titre">${esc(b.titre)}</span><span class="sous">${esc(lieu(b))}, ${esc(b.type)}, réf. ${esc(b.ref)}</span><span class="liste-prix-tel num">${esc(prixTexte(b))}</span><span class="liste-mdp-tel">${mdpLigne(b)}</span></span></span>
      <span class="liste-col-prix"><span class="liste-prix num">${esc(prixTexte(b))}</span>${mdpLigne(b)}</span>
      <span>${b.statut === "enligne" ? '<span class="sous" style="margin:0">En ligne</span>' : etatPuce(b)}</span>
    </button>`).join("");
  // Sans le menu de gauche (téléphone, tablette), les trois sites en tête, dans leur ordre : Genève, Dubaï, Marbella.
  const villes = q || estOngletStatut() ? "" : `<div class="choix-groupe villes" role="group" aria-label="Sites">${[...SITES, ["tous", "Tout"]].map(([s, nom]) => `<button type="button" data-a="aller-site" data-v="${s}" aria-pressed="${S.site === s}">${nom}<sup class="num">${BIENS.filter((b) => b.statut !== "archivee" && (s === "tous" || b.site === s)).length}</sup></button>`).join("")}</div>`;
  return `${villes}<h1 class="titre-page"><em>${titre}</em></h1>
  ${q ? "" : `<div class="ligne-onglets"><div class="onglets" role="group" aria-label="Type de bien">${groupes.map((g) => `<button type="button" data-a="groupe" data-v="${g}" aria-pressed="${S.groupe === g}">${g}</button>`).join("")}</div>
    <div class="vues"><button type="button" data-a="affichage" data-v="grille" aria-pressed="${S.affichage === "grille"}">Grille</button><button type="button" data-a="affichage" data-v="liste" aria-pressed="${S.affichage === "liste"}">Liste</button></div></div>`}
  <div class="ligne-compte">
    <div class="compte num">${l.length} <em>${l.length > 1 ? "biens" : "bien"}</em></div>
    <div class="filtres">
      ${selectsFiltres("f", !q)}
      <button type="button" class="btn" data-a="creer">Nouvelle annonce</button>
    </div>
    <div class="filtres-tel"><button type="button" class="btn btn-blanc" data-a="filtres">Filtres${filtresActifs() ? ` (${filtresActifs()})` : ""}</button><button type="button" class="btn" data-a="creer">Nouvelle annonce</button></div>
  </div>
  ${q ? `<div class="puce-recherche">Recherche : ${esc(S.q)}<button type="button" data-a="effacer-q" aria-label="Effacer la recherche">×</button></div>` : ""}
  ${!l.length ? `<div class="vide">${S.statut === "archivee" && !q ? "Aucun bien archivé. « Archivée », sur la fiche d’un bien vendu ou retiré, l’y range." : "Aucun bien ne correspond à ces filtres."}</div>` : S.affichage === "grille" ? `<div class="cartes">${cartes}</div>` : `<div>${liste}</div>`}`;
}

/* Fiche */
function vueFiche() {
  const b = bienDe(S.bien);
  const n = b.photos.length, i = Math.min(S.photo, Math.max(n - 1, 0));
  const recs = RECHERCHES.filter((r) => correspond(r, b));
  const specs = [["Surface", b.surface, " m²"], ["Terrain", b.terrain, " m²"], ["Pièces", b.pieces, ""], ["Chambres", b.chambres, ""], ["Salles de bains", b.sdb, ""], ["Places de parc", b.parkings, ""]].filter((x) => x[1] != null);
  const surSite = b.statut === "enligne" || b.statut === "privee";
  const en = S.langue === "en";
  const blocs = en ? b.en.description : b.description;
  const pr = b.proprietaire;
  return `<div class="f-haut">
    <button type="button" class="retour" data-a="retour">← ${estOngletStatut() ? ONGLETS_STATUT.find(([k]) => k === S.statut)[1] : S.site === "tous" ? "Portefeuille" : NOM_SITE[S.site]}</button>
    <span class="espace"></span>
    <div class="choix-groupe" role="group" aria-label="Visibilité">${[["enligne", "En ligne"], ["privee", "Privée"], ["masquee", "Masquée"], ["archivee", "Archivée"]].map(([k, l]) => `<button type="button" data-a="visi" data-v="${k}" aria-pressed="${b.statut === k}">${l}</button>`).join("")}</div>
    <button type="button" class="lien lien-rouge effacer" data-a="effacer">Effacer</button>
    <button type="button" class="btn" data-a="modifier">Modifier l’annonce</button>
    <span class="saut" aria-hidden="true"></span>
    <span class="visi-tel"><select id="f-visi" class="saisie" data-c="visi" aria-label="Visibilité">${options(b.statut, [...(b.statut === "acompleter" ? [["acompleter", "Sans photo"]] : []), ["enligne", "En ligne"], ["privee", "Privée"], ["masquee", "Masquée"], ["archivee", "Archivée"], ["effacer", "Effacer"]])}</select></span>
  </div>
  <div class="f-photo" style="background-image:url('${n ? b.photos[i].src : ""}')">
    ${n ? `<button type="button" class="gerer" data-a="photos">Gérer les photos</button>
      ${n > 1 ? `<button type="button" class="rond gauche" data-a="photo-pas" data-v="-1" aria-label="Photo précédente">←</button><button type="button" class="rond droite" data-a="photo-pas" data-v="1" aria-label="Photo suivante">→</button>` : ""}
      <span class="compteur num">${i + 1} / ${n}</span>` : `<button type="button" class="vide-photo" data-a="photos">Ajouter des photos</button>`}
  </div>
  ${n > 1 ? `<div class="vignettes">${b.photos.map((p, k) => `<button type="button" data-a="photo-voir" data-v="${k}" aria-pressed="${k === i}" aria-label="Photo ${k + 1}">${photo(p.vignette || p.src)}</button>`).join("")}</div>` : ""}
  <div class="f-puces"><span class="puce">${esc(b.type)}, ${b.transaction === "vente" ? "À vendre" : "À louer"}</span>${etatPuce(b)}<span class="ref num">Réf. ${esc(b.ref)}</span>${surSite ? `<a class="lien voir-site" href="${LIEN_SITE[b.site] + b.slug}" target="_blank" rel="noopener">Voir sur le site ↗</a>` : ""}<a class="lien telecharger-pdf" href="${lienPdf(b, "anonyme")}" download data-a="pdf-prepare">Télécharger le PDF ↓</a></div>
  ${b.statut === "privee" ? `<div class="f-mdp"><span>Mot de passe <b class="num">${esc(b.motDePasse)}</b></span><button type="button" class="lien" data-a="copier-acces">Copier le lien et le mot de passe</button><button type="button" class="lien" data-a="changer-mdp">Changer</button></div>` : ""}
  ${b.statut !== "privee" && (REGLAGES.verrous[b.site] || b.reserve) && b.cle ? `<div class="f-mdp"><span>${REGLAGES.verrous[b.site] ? "Fiche verrouillée, mot de passe" : "Mot de passe du bien"} <b class="num">${esc(b.cle)}</b></span><button type="button" class="lien" data-a="copier-cle">Copier le lien et le mot de passe</button><button type="button" class="lien" data-a="changer-cle">Changer</button></div>` : ""}
  <div class="f-tete">
    <div><h1 class="f-titre">${esc(b.titre)}</h1></div>
    <div class="f-prix num">${esc(prixTexte(b))}</div>
  </div>
  ${specs.length ? `<div class="specs">${specs.map(([l, val, u]) => `<div class="spec"><span>${l}</span><b class="num">${milliers(val)}${u}</b></div>`).join("")}</div>` : ""}
  ${dispositionFiche(
    `<div class="bloc">
      <div class="bloc-tete"><h2 class="grand"><em>Présentation</em></h2><div class="choix-groupe petit" role="group" aria-label="Langue"><button type="button" data-a="langue" data-v="fr" aria-pressed="${!en}">Français</button><button type="button" data-a="langue" data-v="en" aria-pressed="${en}">Anglais</button></div></div>
      <div class="texte" lang="${S.langue}">
        ${en && b.en.titre ? `<p class="accroche">${esc(b.en.titre)}</p>` : ""}
        ${blocs.map((x) => typeof x === "string" ? `<p>${esc(x)}</p>` : x[0] === "titre" ? `<h3>${esc(x[1])}</h3>` : `<ul>${x[1].map((it) => `<li>${esc(it)}</li>`).join("")}</ul>`).join("")}
      </div>
    </div>`,
    [panneau("Documents", b.pdf.length + (b.internes || []).length, "ajouter-document", "Ajouter", fichesPdf(b) + listeDocuments(b)),
     panneau("Vidéos", b.videos.length, "ajouter-video", "Ajouter une vidéo", b.videos.length
        ? b.videos.map((d, k) => `<div class="rangee"><span class="rangee-texte"><b>${esc(d.titre)}</b><span class="sous">Vidéo</span></span><button type="button" class="lien lien-rouge" data-a="retirer-video" data-v="${k}">Retirer</button></div>`).join("")
        : '<p class="non">Aucune vidéo.</p>'),
     panneau("Propriétaire", "", "proprietaire", pr.nom ? "Modifier" : "Renseigner",
        `<dl class="fiche-proprio">${[["Nom", pr.nom], ["Téléphone", pr.tel], ["E-mail", pr.email], ["Adresse", pr.adresse], ["Note", pr.note]].map(([l, x]) => `<dt>${l}</dt><dd${x ? "" : ' class="non"'}>${x ? esc(x) : "Non renseigné"}</dd>`).join("")}
          <dt>Mandat</dt><dd>${b.partage.mode === "direct" ? "En direct" : "Partagé avec " + [b.partage.agence, b.partage.agent].filter(Boolean).map(esc).join(", ")}</dd>
          <dt>Commission</dt><dd${b.commission == null ? ' class="non"' : ""}>${b.commission == null ? "Inconnue" : esc(pourcent(b.commission))}</dd></dl>`),
     panneau("Contacts", recs.length, "", "", recs.length
        ? recs.map((r) => `<button type="button" class="rangee rangee-lien" data-a="voir-recherche" data-v="${r.id}"><span class="rangee-texte"><b>${esc(r.nom)}</b><span class="sous">${esc(criteres(r))}</span></span><span class="fleche" aria-hidden="true">→</span></button>`).join("")
        : '<p class="non">Aucun client ne cherche ce bien pour l’instant.</p>')])}`;
}

// La fiche PDF de l'annonce, composée par Alix à la demande (gestion/actions.mjs, sous « pdf »), dans la langue
// choisie sur la fiche. « marque » porte le logo et les coordonnées du courtier ; « anonyme » n'en a aucun. Le lien sous
// le titre donne la fiche anonyme (Greg, vocal du 10.12.2026) ; Documents propose les deux.
const lienPdf = (b, version = "marque") => `/api/gestion/annonces/${b.slug}/pdf?version=${version}&langue=${S.langue}`;
const fichesPdf = (b) => [["marque", "Fiche de l’annonce", "avec le logo et vos coordonnées"], ["anonyme", "Fiche anonyme", "sans logo ni coordonnées"]]
  .map(([v, titre, sous]) => `<a class="rangee rangee-lien" href="${lienPdf(b, v)}" download data-a="pdf-prepare"><span class="rangee-texte"><b>${titre}</b><span class="sous">PDF à télécharger, ${S.langue === "en" ? "en anglais" : "en français"}, ${sous}</span></span><span class="fleche" aria-hidden="true">↓</span></a>`).join("");

// Les fichiers déposés dans Documents (Greg, 10.12.2026) : « Sur le site » (annonce.documents, liés sur la page du bien),
// puis « Interne » (les pièces du coffre, lues avec le propriétaire, socle.js), et les envois en cours au bout d'Interne.
// Un groupe vide ne s'affiche pas. Une ligne entière ouvre la fenêtre du document (fenetres.js, fenetreDocument).
// Le genre d'un document public suit son extension (la même règle que le serveur) : PDF, image ou fichier Office.
const GENRE_EXT = { pdf: "PDF", jpg: "Photo", jpeg: "Photo", png: "Photo", webp: "Photo", heic: "Photo", heif: "Photo",
  doc: "Word", docx: "Word", xls: "Excel", xlsx: "Excel", ppt: "PowerPoint", pptx: "PowerPoint", mp4: "Vidéo", mov: "Vidéo" };
const genreFichier = (fichier) => GENRE_EXT[(/\.([a-z0-9]+)$/i.exec(fichier || "")?.[1] || "").toLowerCase()] || "PDF";
// « 2,4 Mo », « 40 Ko ».
function poidsTexte(n) {
  if (!(n > 0)) return "";
  if (n < 1000 * 1000) return Math.max(1, Math.round(n / 1000)) + " Ko";
  const mo = n / (1000 * 1000);
  return (mo < 10 ? mo.toFixed(1).replace(".", ",").replace(/,0$/, "") : String(Math.round(mo))) + " Mo";
}
const AVEC_APERCU = new Set(["PDF", "Photo", "Vidéo"]);
// Un document de la fiche, public (« site », par son rang) ou interne (par son fichier), dans une seule forme.
function documentDe(b, origine, cle) {
  if (origine === "site") {
    const d = b.pdf[+cle];
    if (!d) return null;
    const url = "documents/" + encodeURIComponent(d.fichier);
    return { origine, cle: String(cle), fichier: d.fichier, titre: d.titre, genre: d.genre || genreFichier(d.fichier), poids: d.poids || 0, type: "", url, telecharger: url };
  }
  const p = (b.internes || []).find((x) => x.fichier === cle);
  if (!p) return null;
  const url = `/api/gestion/annonces/${encodeURIComponent(b.slug)}/pieces/${encodeURIComponent(p.fichier)}`;
  return { origine, cle, fichier: p.fichier, titre: p.titre, genre: p.genre || "PDF", poids: p.poids || 0, type: p.type || "", url, telecharger: url + "?telecharger=1" };
}
const sousDocument = (d) => [d.genre, poidsTexte(d.poids)].filter(Boolean).join(", ");
// La ligne entière ouvre le document (le bouton s'étend sur toute la rangée, app.css) ; sur ordinateur, « Retirer »
// paraît au survol ou au focus, avant la flèche (Julien, 10.12.2026) ; au doigt, il reste dans la feuille.
const ligneDocument = (d) => `<div class="rangee rangee-lien doc-ligne"><button type="button" class="rangee-texte doc-ouvrir" data-a="doc-voir" data-v="${d.origine}:${esc(d.cle)}"><b>${esc(d.titre)}</b><span class="sous">${esc(sousDocument(d))}</span></button><button type="button" class="lien lien-rouge doc-retirer-ligne" data-a="doc-retirer-ligne" data-v="${d.origine}:${esc(d.cle)}">Retirer</button><span class="fleche" aria-hidden="true">${AVEC_APERCU.has(d.genre) ? "→" : "↓"}</span></div>`;
// Un fichier qui part : « Envoi… » et une jauge fine ; refusé, la raison du serveur et une croix pour effacer la ligne.
const ligneEnvoi = (e) => `<div class="rangee doc-envoi${e.erreur ? " refuse" : ""}" data-envoi="${e.id}"><span class="rangee-texte"><b>${esc(e.titre)}</b>${e.erreur
  ? `<span class="sous doc-refus">${esc(e.erreur)}</span>` : `<span class="sous">Envoi…</span><span class="jauge" aria-hidden="true"><span style="width:${Math.round(e.progres * 100)}%"></span></span>`}</span>${e.erreur
  ? `<button type="button" class="doc-effacer" data-a="doc-envoi-effacer" data-v="${e.id}" aria-label="Effacer">×</button>` : ""}</div>`;
const groupeDocuments = (titre, lignes) => lignes.length ? `<div class="doc-groupe"><span class="doc-etiquette">${titre}</span>${lignes.join("")}</div>` : "";
function listeDocuments(b) {
  const site = b.pdf.map((x, k) => ligneDocument(documentDe(b, "site", k)));
  const interne = [...(b.internes || []).map((p) => ligneDocument(documentDe(b, "interne", p.fichier))), ...(b.envois || []).map(ligneEnvoi)];
  if (!site.length && !interne.length) return '<p class="non">Aucun document, par exemple une plaquette, des plans ou un mandat.</p>';
  return groupeDocuments("Sur le site", site) + groupeDocuments("Interne", interne);
}

// « 2,5 % » d'une commission 2.5.
const pourcent = (n) => String(n).replace(".", ",") + " %";
// Les documents, vidéos, propriétaire et recherches d'une fiche : en colonne à droite de la présentation (choix de Julien).
const dispositionFiche = (pres, panneaux) => `<div class="f-corps">${pres}<aside class="cote">${panneaux.join("")}</aside></div>`;

// Un panneau de la colonne de droite d'une fiche : titre et nombre, une seule action à droite, puis son contenu.
const panneau = (titre, n, action, libelle, contenu) => `<section class="panneau${S.ouverts.has(titre) ? " ouvert" : ""}">
  <div class="panneau-tete"><h2><button type="button" class="deplier" data-a="panneau" data-v="${titre}" aria-expanded="${S.ouverts.has(titre)}">${titre}${n ? `<sup class="num">${n}</sup>` : ""}</button></h2>${action ? `<button type="button" class="btn btn-blanc" data-a="${action}">${libelle}</button>` : ""}</div>
  <div class="panneau-corps">${contenu}</div></section>`;

/* Recherches et activité d'Alix */
function vueRecherches() {
  // Un contact ouvert a sa page à lui : rien d'autre que lui (Julien, 22.11.2026).
  const ouvert = RECHERCHES.find((r) => r.id === S.ouverte);
  if (ouvert) return `<button type="button" class="retour" data-a="c-retour">← Contacts</button>
    <div class="contacts-tete"><h1 class="titre-page titre-contact">${esc(ouvert.nom)}</h1>${puceContact(ouvert)}</div>
    <div class="sous contact-phrase">${esc(phraseContact(ouvert))}</div>${blocNotes("contact", ouvert.id, ouvert.brut?.notes)}${contactOuvert(ouvert)}`;
  const f = filtreContacts(), nb = (k) => RECHERCHES.filter((r) => dansFiltre(r, k)).length;
  return `${choixCarnet()}<div class="contacts-tete"><h1 class="titre-page"><em>${titreCarnet("Clients")}</em></h1><button type="button" class="btn contacts-nouveau" data-a="recherche-form" aria-label="Nouveau contact"><span class="plus-signe">+</span><span class="plus-mot">Nouveau</span></button></div>
  ${RECHERCHES.length ? `<div class="contacts-q-ligne"><input class="saisie contacts-q" id="contacts-q" type="search" value="${esc(S.contacts.q)}" placeholder="Chercher" aria-label="Chercher un contact"><button type="button" class="btn btn-blanc contacts-trier" data-a="c-trier">Trier</button></div>
  <div class="contacts-barre"><div class="choix-groupe contacts-filtres"${S.contacts.q ? " hidden" : ""}>${FILTRES_CONTACTS.filter(([k]) => k === f || nb(k)).map(([k, l]) => `<button type="button" data-a="c-filtre" data-v="${k}" aria-pressed="${f === k}">${l} <span class="num">${nb(k)}</span></button>`).join("")}</div>
  <select id="contacts-tri" class="contacts-tri" aria-label="Trier">${options(S.contacts.tri, TRIS_CONTACTS)}</select></div>
  <div id="contacts-liste">${listeContacts()}</div>` : '<div class="vide">Aucun contact. « Nouveau » en ajoute un, ou dictez-le à Alix.</div>'}`;
}
const TRIS_CONTACTS = [["recent", "Les plus récents"], ["alpha", "Ordre alphabétique"]];
const afficherContacts = () => { const n = contactsVisibles().length; return n ? `Afficher ${pluriel(n, "contact", "contacts")}` : "Aucun contact"; };
// Les lignes de la liste : 30 à la fois, puis « Voir les suivants ».
function listeContacts() {
  const tous = contactsVisibles(), vus = tous.slice(0, S.contacts.n), reste = tous.length - vus.length;
  if (!tous.length) return `<div class="vide">${S.contacts.q ? "Aucun contact ne correspond." : "Aucun contact ici."}</div>`;
  return vus.map(ligneContact).join("") + (reste ? `<button type="button" class="contacts-suite" data-a="c-plus">Voir les ${Math.min(reste, 30)} suivants</button>` : "");
}
function puceContact(r) {
  return r.statut === "en-attente" || r.statut === "suspendue" || r.statut === "conclue" ? `<span class="puce puce-${r.statut}">${STATUT_NOM[r.statut]}</span>`
    : r.relance ? `<span class="puce${aRelancer(r) ? " puce-relance" : ""}">${dateCourte(r.relance)}</span>` : "";
}
function ligneContact(r) {
  return `<div class="rech-item contact"><button type="button" class="rech-tete" data-a="c-ouvrir" data-v="${r.id}"><span style="min-width:0"><span class="rech-nom">${esc(r.nom)}</span><span class="sous">${esc(phraseContact(r))}</span></span>${puceContact(r)}</button></div>`;
}
// Un contact ouvert : quatre faits ; le reste derrière « Tout voir ». Ses notes sont au-dessus (blocNotes).
function contactOuvert(r) {
  const c = r.brut?.criteres || {}, cl = r.brut?.client || {}, biens = BIENS.filter((b) => correspond(r, b)), tout = S.contacts.tout === r.id;
  const qui = [cl.telephone, cl.direct === false && cl.apporteur ? "envoyé par " + cl.apporteur : ""].filter(Boolean).join(", ");
  const types = (c.types || []).map((t) => TYPE_NOM[t] || t).join(" ou ");
  const budget = r.ideal && r.max ? (r.ideal >= 1000000 ? `${enM(r.ideal)} à ${montantCourt(r.max, r.devise)}` : `${milliers(r.ideal)} à ${montantCourt(r.max, r.devise)}`) : r.max ? "jusqu’à " + montantCourt(r.max, r.devise) : r.ideal ? montantCourt(r.ideal, r.devise) : "";
  const fait = (lab, val) => (val ? `<div><span class="lab">${lab}</span><span class="val">${esc(val)}</span></div>` : "");
  const retours = r.envois.filter((e) => e.retour).length;
  const envois = r.envois.length ? `${pluriel(r.envois.length, "bien envoyé", "biens envoyés")}${retours ? ", " + pluriel(retours, "retour", "retours") : ""}` : "";
  const details = tout ? `<div class="contact-tout">
      ${[["Quartiers", (c.quartiers || []).join(", ")], ["Surface", c.surface ? c.surface + " m² au moins" : ""], ["Parcelle", c.terrain ? c.terrain + " m² au moins" : ""],
        ["Chambres", c.chambres || ""], ["Salles de bains", c.sdb || ""], ["Places", [c.parking ? c.parking + " parking" : "", c.garage ? c.garage + " garage" : ""].filter(Boolean).join(", ")],
        ["Piscine", { piscine: "Existante", piscinable: "Piscinable" }[c.piscineVoulue] || ""],
        ["Rénovation", c.renovation ? "Oui" + (c.budgetRenovation ? ", travaux " + montantCourt(c.budgetRenovation, r.devise) : "") : c.renovation === false ? "Non" : ""],
        ["Indispensable", (c.indispensables || []).join(", ")], ["Refuse", (c.redhibitoires || []).join(", ")],
        ["Délai", ({ immediat: "Immédiat", "3-mois": "3 mois", "6-mois": "6 mois", flexible: "Flexible" }[c.delai] || "") + (c.delai === "flexible" && c.delaiAvant ? ", avant le " + dateLongue(c.delaiAvant) : "")],
        ["Financement", { confirme: "Confirmé", "a-confirmer": "À confirmer" }[c.financement] || ""], ["Off-market", c.offMarket === true ? "Oui" : c.offMarket === false ? "Non" : ""],
        ["E-mail", cl.email || ""], ["Dernier contact", r.brut?.suivi?.dernierContact ? dateLongue(r.brut.suivi.dernierContact) : ""]]
        .map(([l, v]) => fait(l, String(v))).join("")}
      ${r.envois.map((e) => `<div class="contact-envoi"><span class="lab">Envoyé le ${dateLongue(e.envoye)}</span><span class="val">${esc(e.reference || e.slug)}${e.retour ? `, « ${esc(e.retour)} »` : ""}</span></div>`).join("")}
      ${biens.map((b) => `<button type="button" class="rech-bien" data-a="ouvrir" data-v="${b.slug}"><span class="liste-photo">${photo(vignette(b))}</span><span style="min-width:0;flex:1"><span class="liste-titre">${esc(b.titre)}</span><span class="sous">${esc(lieu(b))}, ${esc(prixTexte(b))}</span></span>${etatPuce(b)}</button>`).join("")}
    </div>` : "";
  return `<div class="rech-corps contact-corps">
    ${qui ? `<div class="sous">${esc(qui)}</div>` : ""}
    <div class="contact-faits">${fait("Cherche", [types ? types[0].toUpperCase() + types.slice(1) : "", r.transaction === "location" ? "location" : "achat"].filter(Boolean).join(", "))}${fait("Où", r.lieux.join(", "))}${fait("Budget", budget)}${fait("Relance", r.relance ? dateLongue(r.relance) : "")}</div>
    <div class="contact-pied"><button type="button" class="btn" data-a="recherche-form" data-v="${r.id}">Modifier</button><button type="button" class="btn btn-blanc" data-a="recherche-suppr" data-v="${r.id}">Supprimer</button>
      <span class="sous">${[envois, biens.length ? pluriel(biens.length, "bien correspond", "biens correspondent") : ""].filter(Boolean).join(", ")}</span>
      <button type="button" class="lien-tout" data-a="c-tout" data-v="${r.id}" aria-expanded="${tout}">${tout ? "Moins" : "Tout voir"}</button></div>
    ${details}</div>`;
}
// Les notes d'un client ou d'un partenaire, écrites dans sa fiche (Greg et Julien, 09.12.2026) : toujours là, même vides,
// enregistrées seules à la sortie du champ et après une pause de frappe (brouillons.js, notes de la fiche).
const blocNotes = (carnet, id, texte) => `<div class="fiche-notes"><div class="fiche-notes-tete"><label for="notes-fiche">Notes</label><span class="notes-etat" id="notes-etat" role="status"></span></div>
  <textarea class="saisie" id="notes-fiche" data-carnet="${carnet}" data-id="${id}" rows="1" placeholder="Ajouter une note">${esc(texte || "")}</textarea></div>`;
/* Partenaires : le carnet de ceux avec qui Greg travaille, dessiné comme les clients. */
function vuePartenaires() {
  const ouvert = PARTENAIRES.find((p) => p.id === S.partenaires.ouvert);
  if (ouvert) {
    const fait = (lab, val) => (val ? `<div><span class="lab">${lab}</span><span class="val">${esc(val)}</span></div>` : "");
    const societe = ouvert.affiche !== ouvert.societe ? ouvert.societe : "";
    // Dans l'ordre du formulaire ; les notes sont au-dessus (blocNotes).
    const faits = fait("E-mail", ouvert.email) + fait("Téléphone", ouvert.telephone);
    return `<button type="button" class="retour" data-a="pt-retour">← Partenaires</button>
    <div class="contacts-tete"><h1 class="titre-page titre-contact">${esc(ouvert.affiche)}</h1></div>
    ${societe ? `<div class="sous contact-phrase">${esc(societe)}</div>` : ""}${blocNotes("partenaire", ouvert.id, ouvert.notes)}
    <div class="rech-corps contact-corps">
      ${faits ? `<div class="contact-faits">${faits}</div>` : ""}
      <div class="contact-pied"><button type="button" class="btn" data-a="pt-form" data-v="${ouvert.id}">Modifier</button><button type="button" class="btn btn-blanc" data-a="pt-suppr" data-v="${ouvert.id}">Supprimer</button></div>
    </div>`;
  }
  return `${choixCarnet()}<div class="contacts-tete"><h1 class="titre-page"><em>${titreCarnet("Partenaires")}</em></h1><button type="button" class="btn contacts-nouveau" data-a="pt-form" aria-label="Nouveau partenaire"><span class="plus-signe">+</span><span class="plus-mot">Nouveau</span></button></div>
  ${PARTENAIRES.length ? `<div class="contacts-q-ligne"><input class="saisie contacts-q" id="partenaires-q" type="search" value="${esc(S.partenaires.q)}" placeholder="Chercher" aria-label="Chercher un partenaire"><button type="button" class="btn btn-blanc contacts-trier" data-a="pt-trier">Trier</button></div>
  <div class="contacts-barre"><select id="partenaires-tri" class="contacts-tri" aria-label="Trier">${options(S.partenaires.tri, TRIS_CONTACTS)}</select></div>
  <div id="partenaires-liste">${listePartenaires()}</div>` : '<div class="vide">Aucun partenaire.</div>'}`;
}
const afficherPartenaires = () => { const n = partenairesVisibles().length; return n ? `Afficher ${pluriel(n, "partenaire", "partenaires")}` : "Aucun partenaire"; };
// 30 lignes à la fois, puis « Voir les suivants », comme les clients.
function listePartenaires() {
  const tous = partenairesVisibles(), vus = tous.slice(0, S.partenaires.n), reste = tous.length - vus.length;
  if (!tous.length) return '<div class="vide">Aucun partenaire ne correspond.</div>';
  return vus.map((p) => `<div class="rech-item contact partenaire"><button type="button" class="rech-tete" data-a="pt-ouvrir" data-v="${p.id}"><span style="min-width:0"><span class="rech-nom">${esc(p.affiche)}</span>${p.affiche !== p.societe && p.societe ? `<span class="sous">${esc(p.societe)}</span>` : ""}</span></button></div>`).join("")
    + (reste ? `<button type="button" class="contacts-suite" data-a="pt-plus">Voir les ${Math.min(reste, 30)} suivants</button>` : "");
}
// L'activité d'Alix : qui lui a écrit, lu sur le socle MEGGA par le serveur (gestion/alix.mjs), administrateur seulement.
const JOURNAL = { jours: "", donnees: null, erreur: "", ouvert: null };
const JOURS = { jour: "1", sept: "7", trente: "30" };
function chargerJournal() {
  const j = JOURS[S.alix];
  if (JOURNAL.jours === j) return;
  Object.assign(JOURNAL, { jours: j, donnees: null, erreur: "" });
  API.journalAlix(j).then((r) => { if (JOURNAL.jours === j) { JOURNAL.donnees = r; fondre("#vue .rech-item, #vue .vide"); rendreGarder(); } })
    .catch((e) => { if (JOURNAL.jours === j) { JOURNAL.erreur = e.message; JOURNAL.donnees = { personnes: [], total: 0 }; rendreGarder(); } });
}
const heure = (t) => { const d = new Date(t * 1000), z = (n) => String(n).padStart(2, "0"); return `${z(d.getDate())}.${z(d.getMonth() + 1)} à ${z(d.getHours())} h ${z(d.getMinutes())}`; };
function vueAlix() {
  if (!REGLAGES.admin) return `<h1 class="titre-page"><em>Activité</em></h1><div class="vide">Réservé à l’administrateur de l’agence.</div>`;
  chargerJournal();
  const d = JOURNAL.donnees, n = d ? d.total || 0 : 0, roles = { visiteur: "Visiteur", partenaire: "Partenaire", bloque: "Bloqué" };
  const personnes = d ? d.personnes.map((p) => {
    const o = JOURNAL.ouvert === p.personne, chiffres = String(p.personne).replace(/\D/g, "");
    return `<div class="rech-item"><button type="button" class="rech-tete" data-a="journal-deplier" data-v="${esc(p.personne)}" aria-expanded="${o}"><span style="min-width:0"><span class="rech-nom">${esc(p.nom || "Sans nom WhatsApp")}</span><span class="sous">${esc(telephone("+" + chiffres) || p.personne)}, ${esc(roles[p.role] || "Visiteur")}, dernier message le ${heure(p.dernier)}</span></span><span class="puce">${pluriel(p.messages, "message", "messages")}</span></button>
      ${o ? `<div class="rech-corps">${p.extraits.map((m) => `<div class="extrait${m.sens === "envoye" ? " envoye" : ""}"><span class="sous">${m.sens === "envoye" ? "Alix" : esc(p.nom || "Message reçu")}, ${heure(m.quand)}</span><p>${esc(m.texte)}</p></div>`).join("")}
        <div class="rech-actions"><a class="btn" href="https://wa.me/${chiffres}" target="_blank" rel="noopener">Écrire sur WhatsApp</a><a class="btn btn-blanc" href="tel:+${chiffres}">Appeler</a></div></div>` : ""}</div>`;
  }).join("") : "";
  return `<h1 class="titre-page"><em>Activité</em></h1>
  <div class="ligne-compte"><div class="compte num">${d ? n : ""} <em>${d ? (n > 1 ? "personnes" : "personne") : ""}</em></div><div class="choix-groupe">${[["jour", "Aujourd’hui"], ["sept", "7 jours"], ["trente", "30 jours"]].map(([k, l]) => `<button type="button" data-a="alix" data-v="${k}" aria-pressed="${S.alix === k}">${l}</button>`).join("")}</div></div>
  ${JOURNAL.erreur ? `<div class="vide">${esc(JOURNAL.erreur)}</div>` : !d ? "" : personnes || `<div class="vide">Personne n’a écrit à Alix sur cette période.</div>`}`;
}
