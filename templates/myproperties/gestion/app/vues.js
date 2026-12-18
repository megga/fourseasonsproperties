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
    ${allume("contacts") ? `<button type="button" class="nav-groupe" data-a="aller" data-v="recherches"><span class="barre-active"></span>Contacts</button>
    ${CARNETS.map(([k, nom, l]) => `<button type="button" class="sous" data-a="aller" data-v="${k}"${cur(v === k)}><span class="barre-active"></span>${nom}<sup class="num">${l.length}</sup></button>`).join("")}` : ""}
    ${allume("match") ? `<button type="button" class="nav-groupe" data-a="aller" data-v="match"${cur(v === "match")}><span class="barre-active"></span>Match${nbATraiterMatch() ? `<sup class="num m-compte">${nbATraiterMatch()}</sup>` : ""}</button>` : ""}
    ${allume("notes") ? navNotes(cur(v === "notes")) : ""}
    ${allume("fiche-pdf") ? `<button type="button" class="nav-groupe" data-a="aller" data-v="fiches"${cur(v === "fiches")}><span class="barre-active"></span>Fiches PDF</button>` : ""}
    ${allume("alix") ? `<div class="nav-tete">Alix</div>
    <button type="button" data-a="aller" data-v="alix"${cur(v === "alix")}><span class="barre-active"></span>Activité</button>
    <button type="button" data-a="aller" data-v="parametres"${cur(v === "parametres")}><span class="barre-active"></span>Paramètres</button>` : ""}
    ${REGLAGES.admin && allume("sites") ? `<div class="nav-tete">Sites</div>
    <button type="button" data-a="aller" data-v="acces"${cur(v === "acces")}><span class="barre-active"></span>Accès</button>` : ""}`;
  // Réglages (le pied du menu, statique dans index.html) ne règle que les sites (T3) ; avec l'Apparence, il est là pour tous.
  $('.rail-liens [data-a="reglages"]').hidden = !allume("sites") && !allume("apparence");
  $("#bas").innerHTML = [["portefeuille", "Portefeuille", "aller", "portefeuille"], ["recherches", "Contacts", "aller", "recherches", "contacts"], ["alix", "Activité", "aller", "alix", "alix"], ["plus", "Plus", "plus", ""]]
    .filter(([, , , , module]) => !module || allume(module)).map(([k, l, a, val]) => `<button type="button" data-a="${a}" data-v="${val}"${cur(v === k || (k === "recherches" && v === "partenaires") || (k === "plus" && ["parametres", "versions", "acces", "match", "fiches"].includes(v)))}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[k]}</svg>${l}</button>`).join("");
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
  const specs = [["Surface", b.surface, " m²"], ["Terrain", b.terrain, " m²"], ["Pièces", b.pieces, ""], ["Chambres", b.chambres, ""], ["Salles de bains", b.sdb, ""], ["Places de parc", b.parkings, ""],
    [b.etageLibelle, b.etage || null, ""]].filter((x) => x[1] != null);
  const surSite = b.statut === "enligne" || b.statut === "privee";
  const en = S.langue === "en";
  const blocs = en ? b.en.description : b.description;
  const pr = b.proprietaire;
  // Ouverte depuis un contact ou Match, la fiche y ramène, sous leur nom (Greg, 18.12.2026).
  const contact = S.depuis === "recherches" && RECHERCHES.find((r) => r.id === S.ouverte);
  const depuis = contact ? ["recherches", contact.nom] : S.depuis === "match" ? ["match", "Match"] : null;
  return `<div class="f-haut">
    <button type="button" class="retour" data-a="retour"${depuis ? ` data-v="${depuis[0]}"` : ""}>← ${depuis ? esc(depuis[1]) : estOngletStatut() ? ONGLETS_STATUT.find(([k]) => k === S.statut)[1] : S.site === "tous" ? "Portefeuille" : NOM_SITE[S.site]}</button>
    <span class="espace"></span>
    <div class="choix-groupe" role="group" aria-label="Visibilité">${[["enligne", "En ligne"], ...(allume("sites") ? [["privee", "Privée"]] : []), ["masquee", "Masquée"], ["archivee", "Archivée"]].map(([k, l]) => `<button type="button" data-a="visi" data-v="${k}" aria-pressed="${b.statut === k}">${l}</button>`).join("")}</div>
    ${allume("fiche-pdf") ? `<button type="button" class="btn btn-pdf" id="pdf-bouton" data-a="pdf-menu" aria-haspopup="dialog" aria-expanded="false">${allume("apparence") ? "PDF" : "PDF ↓"}</button>` : ""}
    <button type="button" class="lien lien-rouge effacer" data-a="effacer">Effacer</button>
    <span class="saut" aria-hidden="true"></span>
    <span class="visi-tel"><select id="f-visi" class="saisie" data-c="visi" aria-label="Visibilité">${options(b.statut, [...(b.statut === "acompleter" ? [["acompleter", "Sans photo"]] : []), ["enligne", "En ligne"], ...(allume("sites") ? [["privee", "Privée"]] : []), ["masquee", "Masquée"], ["archivee", "Archivée"], ["effacer", "Effacer"]])}</select></span>
  </div>
  <div class="f-photo" style="background-image:url('${n ? b.photos[i].src : ""}')">
    ${n ? `<button type="button" class="gerer" data-a="photos">Gérer les photos</button>
      ${n > 1 ? `<button type="button" class="rond gauche" data-a="photo-pas" data-v="-1" aria-label="Photo précédente">←</button><button type="button" class="rond droite" data-a="photo-pas" data-v="1" aria-label="Photo suivante">→</button>` : ""}
      <span class="compteur num">${i + 1} / ${n}</span>` : `<button type="button" class="vide-photo" data-a="photos">Ajouter des photos</button>`}
  </div>
  ${n > 1 ? `<div class="vignettes">${b.photos.map((p, k) => `<button type="button" data-a="photo-voir" data-v="${k}" aria-pressed="${k === i}" aria-label="Photo ${k + 1}">${photo(p.vignette || p.src)}</button>`).join("")}</div>` : ""}
  <div class="f-puces"><span class="puce">${esc(b.type)}, ${b.transaction === "vente" ? "À vendre" : "À louer"}</span>${etatPuce(b)}<span class="ref num">Réf. ${esc(b.ref)}</span>${surSite ? `<a class="lien voir-site" href="${LIEN_SITE[b.site] + b.slug}" target="_blank" rel="noopener">${allume("apparence") ? "Voir sur le site" : "Voir sur le site ↗"}</a>` : ""}</div>
  ${b.statut === "privee" ? `<div class="f-mdp"><span>Mot de passe <b class="num">${esc(b.motDePasse)}</b></span><button type="button" class="lien" data-a="copier-acces">Copier le lien et le mot de passe</button><button type="button" class="lien" data-a="changer-mdp">Changer</button></div>` : ""}
  ${b.statut !== "privee" && (REGLAGES.verrous[b.site] || b.reserve) && b.cle ? `<div class="f-mdp"><span>${REGLAGES.verrous[b.site] ? "Fiche verrouillée, mot de passe" : "Mot de passe du bien"} <b class="num">${esc(b.cle)}</b></span><button type="button" class="lien" data-a="copier-cle">Copier le lien et le mot de passe</button><button type="button" class="lien" data-a="changer-cle">Changer</button></div>` : ""}
  <div class="f-tete">
    <div><h1 class="f-titre" lang="${S.langue}">${esc(en && b.en.titre ? b.en.titre : b.titre)}</h1></div>
    <div class="f-prix num">${esc(prixTexte(b))}</div>
  </div>
  ${specs.length ? `<div class="specs">${specs.map(([l, val, u]) => `<div class="spec"><span>${l}</span><b class="num">${milliers(val)}${u}</b></div>`).join("")}</div>` : ""}
  ${dispositionFiche(
    // Sur l'iPhone, Notes juste après les chiffres, avant la présentation (maquette « Fiche d'un bien sur l'iPhone ») ;
    // au bureau, le premier panneau de la colonne de droite.
    `${ecranEtroit() && allume("notes") ? panneauNotesBien(b) : ""}<div class="bloc">
      <div class="bloc-tete"><h2 class="grand"><em>Présentation</em></h2><div class="pres-actions"><div class="choix-groupe petit" role="group" aria-label="Langue"><button type="button" data-a="langue" data-v="fr" aria-pressed="${!en}">Français</button><button type="button" data-a="langue" data-v="en" aria-pressed="${en}">Anglais</button></div><button type="button" class="btn btn-blanc pres-modifier" data-a="modifier">Modifier</button></div></div>
      ${bandeauRevoir(b)}
      <div class="texte" lang="${S.langue}">
        ${blocs.map((x) => typeof x === "string" ? `<p>${esc(x)}</p>` : x[0] === "titre" ? `<h3>${esc(x[1])}</h3>` : `<ul>${x[1].map((it) => `<li>${esc(it)}</li>`).join("")}</ul>`).join("")}
      </div>
    </div>`,
    [ecranEtroit() || !allume("notes") ? "" : panneauNotesBien(b),
     panneau("Documents", b.pdf.length + (b.internes || []).length, "ajouter-document", "Ajouter", listeDocuments(b)),
     panneau("Vidéos", b.videos.length, "ajouter-video", "Ajouter une vidéo", b.videos.length || (b.envoisVideos || []).length
        ? `${b.videos.length ? `<div class="tuiles tuiles-videos">${b.videos.map((d, k) => tuileVideo(d, k)).join("")}</div>` : ""}${(b.envoisVideos || []).map(ligneEnvoi).join("")}`
        : '<p class="non">Aucune vidéo.</p>'),
     panneau("Propriétaire", "", "proprietaire", pr.nom ? "Modifier" : "Renseigner",
        `<dl class="fiche-proprio">${[["Nom", pr.nom], ["Téléphone", pr.tel], ["E-mail", pr.email], ["Adresse", pr.adresse], ["Note", pr.note]].map(([l, x]) => `<dt>${l}</dt><dd${x ? "" : ' class="non"'}>${x ? esc(x) : "Non renseigné"}</dd>`).join("")}
          <dt>Mandat</dt><dd>${b.partage.mode === "direct" ? "En direct" : "Partagé avec " + [b.partage.agence, b.partage.agent].filter(Boolean).map(esc).join(", ")}</dd>
          <dt>Commission</dt><dd${b.commission == null ? ' class="non"' : ""}>${b.commission == null ? "Inconnue" : esc(pourcent(b.commission))}</dd></dl>`,
        // Rien de renseigné : au téléphone, une seule ligne avec « Renseigner », sans rien à déplier (mobile.css).
        proprietaireVide(b) ? "proprio-vide" : ""),
     allume("contacts") && panneau("Contacts", recs.length, "", "", recs.length
        ? recs.map((r) => `<button type="button" class="rangee rangee-lien" data-a="voir-recherche" data-v="${r.id}"><span class="rangee-texte"><b>${esc(r.nom)}</b><span class="sous">${esc(criteres(r))}</span></span><span class="fleche" aria-hidden="true">→</span></button>`).join("")
        : '<p class="non">Aucun client ne cherche ce bien pour l’instant.</p>')])}`;
}

// La fiche PDF de l'annonce, composée par Alix à la demande (gestion/actions.mjs, sous « pdf »). « marque » porte le logo
// et les coordonnées du courtier ; « anonyme » n'en a aucun. Les quatre se choisissent depuis « PDF ↓ » en tête de fiche
// (fenetres.js, menuPdf), en français ou en anglais, quelle que soit la langue lue dans Présentation.
const lienPdf = (b, version, langue) => `/api/gestion/annonces/${b.slug}/pdf?version=${version}&langue=${langue}`;
// Les passages anglais à revoir (écrits à la main, leur français a changé depuis) : « titre », « accroche », rangs des blocs.
function passagesARevoir(b) {
  const r = b.en.revoir || {};
  return [...(r.titre ? ["titre"] : []), ...(r.accroche ? ["accroche"] : []), ...(Array.isArray(r.description) ? r.description : [])];
}
const bandeauRevoir = (b) => { const n = passagesARevoir(b).length; return n ? `<div class="revoir" role="status"><span class="revoir-texte">${pluriel(n, "passage", "passages")} en anglais à revoir</span><span class="revoir-actions"><button type="button" class="btn btn-blanc" data-a="en-retraduire">Retraduire</button><button type="button" class="btn btn-blanc" data-a="en-garder">Garder</button></span></div>` : ""; };
const proprietaireVide = (b) => { const p = b.proprietaire; return !p.nom && !p.tel && !p.email && !p.adresse && !p.note && b.partage.mode === "direct" && b.commission == null; };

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
// Un fichier qui part : « Envoi… » et une jauge fine ; refusé, la raison du serveur et une croix pour effacer la ligne.
const ligneEnvoi = (e) => `<div class="rangee doc-envoi${e.erreur ? " refuse" : ""}" data-envoi="${e.id}"><span class="rangee-texte"><b>${esc(e.titre)}</b>${e.erreur
  ? `<span class="sous doc-refus">${esc(e.erreur)}</span>` : `<span class="sous">Envoi…</span><span class="jauge" aria-hidden="true"><span style="width:${Math.round(e.progres * 100)}%"></span></span>`}</span>${e.erreur
  ? `<button type="button" class="doc-effacer" data-a="doc-envoi-effacer" data-v="${e.id}" aria-label="Effacer">×</button>` : ""}</div>`;
const groupeDocuments = (titre, tuiles, envois = []) => tuiles.length || envois.length ? `<div class="doc-groupe"><span class="doc-etiquette">${titre}</span>${tuiles.length ? `<div class="tuiles">${tuiles.join("")}</div>` : ""}${envois.join("")}</div>` : "";
function listeDocuments(b) {
  const site = b.pdf.map((x, k) => tuileDocument(documentDe(b, "site", k)));
  const interne = (b.internes || []).map((p) => tuileDocument(documentDe(b, "interne", p.fichier)));
  const envois = (b.envois || []).map(ligneEnvoi);
  if (!site.length && !interne.length && !envois.length) return '<p class="non">Aucun document, par exemple une plaquette, des plans ou un mandat.</p>';
  return groupeDocuments("Sur le site", site) + groupeDocuments("Interne", interne, envois);
}
// Les vignettes de Documents et Vidéos (V2.5.0) : carrées, le titre dessous pour un document, dessus pour une vidéo. Au
// survol (ordinateur), un contour et la croix en haut à droite ; au doigt, la croix toujours là (mobile.css).
// Un PDF : une page stylisée et le badge rouge ; Word, Excel, PowerPoint : leur logo (icones/), centré, sur fond sable.
const LOGO_GENRE = { Word: "icones/word.svg", Excel: "icones/excel.svg", PowerPoint: "icones/powerpoint.svg" };
const estHeic = (d) => /hei[cf]/i.test(d.type || "") || /\.hei[cf]$/i.test(d.fichier || "");
const pageStylisee = '<span class="tuile-page" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>';
function visuelDocument(d) {
  if (d.genre === "Photo" && !estHeic(d)) return `<img class="tuile-img" src="${d.url}" alt="" loading="lazy">`;
  if (LOGO_GENRE[d.genre]) return `<img class="tuile-logo" src="${LOGO_GENRE[d.genre]}" alt="">`;
  if (d.genre === "Vidéo") return '<span class="tuile-lecture" aria-hidden="true"></span>';
  return pageStylisee + (d.genre === "PDF" ? '<span class="tuile-badge" aria-hidden="true">PDF</span>' : "");
}
// Word, Excel, PowerPoint, et une photo que le navigateur ne sait pas montrer : pas d'aperçu, le clic télécharge.
const sansApercu = (d) => !AVEC_APERCU.has(d.genre) || (d.genre === "Photo" && estHeic(d));
const tuileDocument = (d) => `<div class="tuile tuile-doc tuile-${d.genre === "PowerPoint" ? "ppt" : plat(d.genre)}"><button type="button" class="tuile-ouvrir" data-a="doc-voir" data-v="${d.origine}:${esc(d.cle)}" aria-label="${esc(d.titre)}, ${esc(sousDocument(d))}"><span class="tuile-visuel">${visuelDocument(d)}</span><span class="tuile-titre" aria-hidden="true">${esc(d.titre)}</span></button><button type="button" class="tuile-x" data-a="doc-retirer-ligne" data-v="${d.origine}:${esc(d.cle)}" aria-label="Retirer ${esc(d.titre)}">×</button></div>`;
// Une vidéo : déposée (servie sous videos/), ou un lien vers un autre site, qui s'ouvre à part.
const lienVideo = (d) => /^https?:\/\//i.test(d.fichier);
const urlVideo = (d) => lienVideo(d) ? d.fichier : "videos/" + encodeURIComponent(d.fichier);
// Sur ordinateur, sa première image (preload="metadata", la durée s'écrit à son arrivée, evenements.js) ; au doigt,
// l'icône de lecture seule : rien ne se charge.
const tuileVideo = (d, k) => `<div class="tuile tuile-video"><button type="button" class="tuile-ouvrir" data-a="video-voir" data-v="${k}" aria-label="${esc(d.titre)}, Vidéo"><span class="tuile-visuel">${!lienVideo(d) && !ecranEtroit() ? `<video class="tuile-film" src="${urlVideo(d)}#t=0.1" preload="metadata" muted playsinline tabindex="-1" aria-hidden="true"></video>` : ""}<span class="tuile-lecture" aria-hidden="true"></span><span class="tuile-sur" aria-hidden="true"><b>${esc(d.titre)}</b><span class="tuile-duree num"></span></span></span></button><button type="button" class="tuile-x" data-a="retirer-video" data-v="${k}" aria-label="Retirer ${esc(d.titre)}">×</button></div>`;

// « 2,5 % » d'une commission 2.5.
const pourcent = (n) => String(n).replace(".", ",") + " %";
// Les documents, vidéos, propriétaire et recherches d'une fiche : en colonne à droite de la présentation (choix de Julien).
// Un panneau d'un module éteint vaut false (le panneau Contacts) : il ne se dessine pas.
const dispositionFiche = (pres, panneaux) => `<div class="f-corps">${pres}<aside class="cote">${panneaux.filter(Boolean).join("")}</aside></div>`;

// Un panneau de la colonne de droite d'une fiche : titre et nombre, une seule action à droite, puis son contenu.
const panneau = (titre, n, action, libelle, contenu, cls = "") => `<section class="panneau${S.ouverts.has(titre) ? " ouvert" : ""}${cls ? " " + cls : ""}">
  <div class="panneau-tete"><h2><button type="button" class="deplier" data-a="panneau" data-v="${titre}" aria-expanded="${S.ouverts.has(titre)}">${titre}${n ? `<sup class="num">${n}</sup>` : ""}</button></h2>${action ? `<button type="button" class="btn btn-blanc" data-a="${action}">${libelle}</button>` : ""}</div>
  <div class="panneau-corps">${contenu}</div></section>`;

/* Recherches et activité d'Alix */
function vueRecherches() {
  // Un contact ouvert a sa page à lui : rien d'autre que lui (Julien, 22.11.2026).
  const ouvert = RECHERCHES.find((r) => r.id === S.ouverte);
  if (ouvert) return `<button type="button" class="retour" data-a="c-retour">← ${S.contacts.depuisMatch === ouvert.id ? "Match" : "Contacts"}</button>
    <div class="contacts-tete"><h1 class="titre-page titre-contact">${esc(ouvert.nom)}</h1>${puceContact(ouvert)}</div>
    <div class="sous contact-phrase">${esc(phraseContact(ouvert))}</div>${allume("notes") ? panneauNotesClient(ouvert) : ""}${contactOuvert(ouvert)}`;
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
// Un contact ouvert : quatre faits, puis le reste, déplié d'office (Greg, 18.12.2026) ; « Moins » le replie,
// S.contacts.tout est alors le contact replié. Ses notes sont au-dessus (le panneau Notes,
// notes-fiches.js).
function contactOuvert(r) {
  const c = r.brut?.criteres || {}, cl = r.brut?.client || {}, biens = BIENS.filter((b) => correspond(r, b)), tout = S.contacts.tout !== r.id;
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
      ${r.envois.map((e) => `<div class="contact-envoi"><span class="lab">Envoyé le ${dateLongue(e.envoye)}</span><span class="val">${esc(bienDe(e.slug)?.titre || e.reference || e.slug)}${e.retour ? `, « ${esc(e.retour)} »` : ""}</span></div>`).join("")}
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
// Les notes d'un partenaire, écrites dans sa fiche (Greg et Julien, 09.12.2026) : toujours là, même vides, enregistrées
// seules à la sortie du champ et après une pause de frappe (brouillons.js, notes de la fiche). Celles d'un client sont
// devenues des notes de l'espace Notes (étape 2, notes-fiches.js).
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
const JOURNAL = { jours: "", donnees: null, erreur: "", ouvert: null, tour: 0 };
const JOURS = { jour: "1", sept: "7", trente: "30" };
function chargerJournal() {
  const j = JOURS[S.alix];
  // Après une erreur, arriver sur la page la relit (clePage, menus.js : la page dessinée juste avant celle-ci).
  if (JOURNAL.jours === j && (!JOURNAL.erreur || clePage.startsWith("alix|"))) return;
  const tour = ++JOURNAL.tour, ici = () => JOURNAL.tour === tour;
  let fin = 0;
  Object.assign(JOURNAL, { jours: j, donnees: null, erreur: "" });
  // Alix endormie (gestion/alix.mjs, reessayer) : un essai toutes les 5 s, pendant 90 s à partir du premier échec, tant
  // que la page reste ouverte sur cette période ; l'erreur ne paraît qu'à l'abandon. La page quittée, le prochain passage
  // relit tout. Une réponse tardive ne redessine que la page Activité (une note en cours de saisie ailleurs reste).
  const essayer = () => API.journalAlix(j).then((r) => { if (ici()) { JOURNAL.donnees = r; if (S.vue === "alix") { fondre("#vue .rech-item, #vue .vide"); rendreGarder(); } } })
    .catch((e) => {
      if (!ici()) return;
      fin ||= Date.now() + 90000;
      if (e.reponse?.reessayer && Date.now() + 5000 < fin) return setTimeout(() => { if (ici()) { if (S.vue === "alix") essayer(); else JOURNAL.jours = ""; } }, 5000);
      JOURNAL.erreur = e.message; JOURNAL.donnees = { personnes: [], total: 0 }; if (S.vue === "alix") rendreGarder();
    });
  essayer();
}
const heure = (t) => { const d = new Date(t * 1000), z = (n) => String(n).padStart(2, "0"); return `${z(d.getDate())}.${z(d.getMonth() + 1)} à ${z(d.getHours())} h ${z(d.getMinutes())}`; };
function vueAlix() {
  if (!REGLAGES.admin) return `<h1 class="titre-page"><em>Activité</em></h1><div class="vide">Réservé à l’administrateur de l’agence.</div>`;
  chargerJournal();
  // Le nombre est toujours écrit, caché tant qu'il n'est pas connu : les périodes ne bougent pas quand il arrive (téléphone).
  const d = JOURNAL.erreur ? null : JOURNAL.donnees, n = d ? d.total || 0 : 0, roles = { visiteur: "Visiteur", partenaire: "Partenaire", bloque: "Bloqué" };
  const personnes = d ? d.personnes.map((p) => {
    const o = JOURNAL.ouvert === p.personne, chiffres = String(p.personne).replace(/\D/g, "");
    return `<div class="rech-item"><button type="button" class="rech-tete" data-a="journal-deplier" data-v="${esc(p.personne)}" aria-expanded="${o}"><span style="min-width:0"><span class="rech-nom">${esc(p.nom || "Sans nom WhatsApp")}</span><span class="sous">${esc(telephone("+" + chiffres) || p.personne)}, ${esc(roles[p.role] || "Visiteur")}, dernier message le ${heure(p.dernier)}</span></span><span class="puce">${pluriel(p.messages, "message", "messages")}</span></button>
      ${o ? `<div class="rech-corps">${p.extraits.map((m) => `<div class="extrait${m.sens === "envoye" ? " envoye" : ""}"><span class="sous">${m.sens === "envoye" ? "Alix" : esc(p.nom || "Message reçu")}, ${heure(m.quand)}</span><p>${esc(m.texte)}</p></div>`).join("")}
        <div class="rech-actions"><a class="btn" href="https://wa.me/${chiffres}" target="_blank" rel="noopener">Écrire sur WhatsApp</a><a class="btn btn-blanc" href="tel:+${chiffres}">Appeler</a></div></div>` : ""}</div>`;
  }).join("") : "";
  return `<h1 class="titre-page"><em>Activité</em></h1>
  <div class="ligne-compte"><div class="compte num"${d ? "" : ' style="visibility:hidden"'}>${n} <em>${n > 1 ? "personnes" : "personne"}</em></div><div class="choix-groupe">${[["jour", "Aujourd’hui"], ["sept", "7 jours"], ["trente", "30 jours"]].map(([k, l]) => `<button type="button" data-a="alix" data-v="${k}" aria-pressed="${S.alix === k}">${l}</button>`).join("")}</div></div>
  ${JOURNAL.erreur ? `<div class="vide">${esc(JOURNAL.erreur)}</div>` : !d ? '<div class="vide"><span class="fp-roue" role="img" aria-label="Chargement" style="display:inline-block"></span></div>' : personnes || `<div class="vide">Personne n’a écrit à Alix sur cette période.</div>`}`;
}
