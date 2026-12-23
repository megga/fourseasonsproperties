/* Navigation */
// Les deux carnets sous Contacts (Greg, vocal du 09.12.2026) : les clients (les recherches) et les partenaires.
const CARNETS = [["recherches", "Clients", RECHERCHES], ["partenaires", "Partenaires", PARTENAIRES]];
// Sans le menu de gauche (téléphone, tablette), le choix du carnet en tête de la vue, sans nombre (Julien, 19.12.2026).
const choixCarnet = () => `<div class="choix-groupe carnets" role="group" aria-label="Contacts">${CARNETS.map(([k, nom]) => `<button type="button" data-a="aller" data-v="${k}" aria-pressed="${S.vue === k}">${nom}</button>`).join("")}</div>`;
// Le grand titre : « Contacts » avec les pastilles (téléphone, tablette), le nom du carnet sans elles (ordinateur). L'un
// des deux mots est caché (display:none, app.css) : les lecteurs d'écran n'en lisent qu'un.
const titreCarnet = (nom) => `<span class="titre-carnets">Contacts</span><span class="titre-carnet">${nom}</span>`;
// En attendant les données : la place des lignes à venir, en gris (.squelette, app.css).
const squelettes = (n, avecPhoto = true) => `<div class="squelettes" aria-hidden="true">${`<div class="squelette">${avecPhoto ? '<i class="sq-photo"></i>' : ""}<span><i class="sq-titre"></i><i class="sq-sous"></i></span></div>`.repeat(n)}</div>`;
let entreeActive = "";
const ICONES = { portefeuille: "house", recherches: "user", alix: "comment", reglages: "sliders", plus: "ellipsis" };
function rendreNav() {
  $("#version").textContent = VERSIONS[0].numero;
  const v = S.vue === "fiche" ? "portefeuille" : S.vue;
  const cur = (ok) => ok ? ' aria-current="page"' : "";
  const n = (s) => BIENS.filter((b) => !aPart(b) && (s === "tous" || b.site === s)).length, onglet = v === "portefeuille" && estOngletStatut();
  // Un nombre s'écrit une fois lu, jamais un zéro qui change ensuite.
  const sup = (lu, k) => (lu ? `<sup class="num">${k()}</sup>` : "");
  $("#nav").innerHTML = `<div class="nav-tete">Biens</div>
    <button type="button" data-a="aller-site" data-v="tous"${cur(v === "portefeuille" && S.site === "tous" && !onglet)}><span class="barre-active"></span>Portefeuille${sup(S.pret, () => n("tous"))}</button>
    ${SITES.map(([s, nom]) => `<button type="button" class="sous" data-a="aller-site" data-v="${s}"${cur(v === "portefeuille" && S.site === s && !onglet)}><span class="barre-active"></span>${nom}${sup(S.pret, () => n(s))}</button>`).join("")}
    ${ONGLETS_STATUT.map(([k, nom]) => `<button type="button" data-a="aller-statut" data-v="${k}"${cur(onglet && S.statut === k)}><span class="barre-active"></span>${nom}${sup(S.pret, () => BIENS.filter((b) => b.statut === k).length)}</button>`).join("")}
    ${allume("contacts") ? `<button type="button" class="nav-groupe" data-a="aller" data-v="recherches"><span class="barre-active"></span>Contacts</button>
    ${CARNETS.map(([k, nom, l]) => `<button type="button" class="sous" data-a="aller" data-v="${k}"${cur(v === k)}><span class="barre-active"></span>${nom}${sup(S.carnets, () => l.length)}</button>`).join("")}` : ""}
    ${allume("match") ? `<button type="button" class="nav-groupe" data-a="aller" data-v="match"${cur(v === "match")}><span class="barre-active"></span>Match${nbATraiterMatch() ? `<sup class="num m-compte">${nbATraiterMatch()}</sup>` : ""}</button>` : ""}
    ${allume("envois") ? `<button type="button" class="nav-groupe" data-a="aller" data-v="envois"${cur(v === "envois")}><span class="barre-active"></span>Envois${nbARelancer() ? `<sup class="num">${nbARelancer()}</sup>` : ""}</button>` : ""}
    ${allume("notes") ? navNotes(cur(v === "notes")) : ""}
    ${allume("fiche-pdf") ? `<button type="button" class="nav-groupe" data-a="aller" data-v="fiches"${cur(v === "fiches")}><span class="barre-active"></span>Fiches PDF</button>` : ""}
    ${allume("alix") ? `<div class="nav-tete">Alix</div>
    <button type="button" data-a="aller" data-v="alix"${cur(v === "alix")}><span class="barre-active"></span>Activité</button>
    <button type="button" data-a="aller" data-v="parametres"${cur(v === "parametres")}><span class="barre-active"></span>Paramètres</button>` : ""}
    ${REGLAGES.admin && allume("sites") ? `<div class="nav-tete">Sites</div>
    <button type="button" data-a="aller" data-v="acces"${cur(v === "acces")}><span class="barre-active"></span>Accès</button>` : ""}`;
  // La page qui s'ouvre a son entrée à l'écran, même sur une fenêtre basse ; le menu relu ensuite reste où on l'a mis.
  const active = $('#nav [aria-current="page"]'), cle = active ? active.dataset.a + active.dataset.v : "";
  if (cle !== entreeActive) { entreeActive = cle; active?.scrollIntoView({ block: "nearest" }); }
  // Réglages (le pied du menu, statique dans index.html) ne règle que les sites (T3) ; avec l'Apparence, il est là pour tous.
  $('.rail-liens [data-a="reglages"]').hidden = !allume("sites") && !allume("apparence");
  $("#bas").innerHTML = [["portefeuille", "Portefeuille", "aller", "portefeuille"], ["recherches", "Contacts", "aller", "recherches", "contacts"], ["alix", "Activité", "aller", "alix", "alix"], ["plus", "Plus", "plus", ""]]
    .filter(([, , , , module]) => !module || allume(module)).map(([k, l, a, val]) => `<button type="button" data-a="${a}" data-v="${val}"${cur(v === k || (k === "recherches" && v === "partenaires") || (k === "plus" && ["parametres", "versions", "acces", "match", "fiches", "envois"].includes(v)))}>${fa(ICONES[k], 22)}${l}</button>`).join("");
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
// Les archivés (vendus, retirés) et les masqués ne se montrent que dans leur onglet (Greg, 21.12.2026, pour les masqués).
const aPart = (b) => b.statut === "archivee" || b.statut === "masquee";
const portee = () => BIENS.filter((b) => (S.site === "tous" || b.site === S.site) && (!aPart(b) || S.statut === b.statut));
function filtrer() {
  // Chaque mot compte, dans n'importe quel ordre : « villa cologny » trouve la villa de Cologny.
  const q = plat(S.q).split(/\s+/).filter(Boolean).join(" "), mots = q.split(" ");
  const contient = (b) => { const t = plat([b.titre, b.ref, b.commune, b.quartier, b.adresse, b.type].join(" ")); return mots.every((m) => t.includes(m)); };
  let l = (q ? BIENS : portee()).filter((b) => (q || S.groupe === "Tous" || GROUPES[b.type] === S.groupe)
    && (q || !S.lieu || lieuFiltre(b) === S.lieu) && (!S.trans || b.transaction === S.trans) && (!S.statut || b.statut === S.statut)
    && (!q || contient(b)));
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
  // Sans le menu de gauche (téléphone, tablette), les trois sites en tête, dans leur ordre : Genève, Dubaï, Marbella.
  const choixVille = () => `<div class="choix-groupe villes" role="group" aria-label="Sites">${[...SITES, ["tous", "Tout"]].map(([s, nom]) => `<button type="button" data-a="aller-site" data-v="${s}" aria-pressed="${S.site === s}">${nom}${S.pret ? `<sup class="num">${BIENS.filter((b) => !aPart(b) && (s === "tous" || b.site === s)).length}</sup>` : ""}</button>`).join("")}</div>`;
  if (!S.pret) return `${choixVille()}<h1 class="titre-page"><em>${S.site === "tous" ? "Portefeuille" : NOM_SITE[S.site]}</em></h1><div class="squelettes" aria-hidden="true"><i class="sq-onglets"></i><i class="sq-compte"></i></div>${squelettes(5)}`;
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
  // Au téléphone, une ligne garde le titre, la commune et le prix : le reste (.pas-tel) se lit sur la fiche (Julien, 23.12.2026).
  const titreLigne = (b) => { const n = communeEnTete(b.titre, lieu(b)); return n ? `<span class="pas-tel">${esc(b.titre.slice(0, n))}</span>${esc(b.titre.slice(n))}` : esc(b.titre); };
  const liste = `<div class="liste-tete"><span>Bien</span><span>Prix</span><span>Visibilité</span></div>` + l.map((b) => `<button type="button" class="liste-ligne" data-a="ouvrir" data-v="${b.slug}">
      <span class="liste-bien"><span class="liste-photo">${photo(vignette(b))}</span><span style="min-width:0"><span class="liste-titre">${titreLigne(b)}</span><span class="sous">${esc(lieu(b))}<span class="pas-tel">, ${esc(b.type)}, réf. ${esc(b.ref)}</span></span><span class="liste-prix-tel num">${esc(prixTexte(b))}</span><span class="liste-mdp-tel">${mdpLigne(b)}</span></span></span>
      <span class="liste-col-prix"><span class="liste-prix num">${esc(prixTexte(b))}</span>${mdpLigne(b)}</span>
      ${b.statut === "enligne" ? '<span class="pas-tel"><span class="sous" style="margin:0">En ligne</span></span>' : `<span>${etatPuce(b)}</span>`}
    </button>`).join("");
  const villes = q || estOngletStatut() ? "" : choixVille();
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
    [b.etageLibelle, b.etage || null, ""], ["Surface utile", b.utile, " m²"], ["Terrasse", b.terrasse, " m²"],
    // Le chauffage et l'énergie, des mots sur deux colonnes (toute la largeur sur téléphone) ; un trou qu'ils laissent
    // avant eux, un équipement le comble (.specs, grid-auto-flow: dense).
    ["Année de construction", b.annee, "", true], ["Année de rénovation", b.renovation, "", true], ["Chauffage", b.chauffage || null, "", true, "spec-mots"], ["Énergie", b.energie || null, "", true, "spec-mots"],
    ...[["Ascenseur", b.ascenseur], ["Appartement indépendant", b.appartement], ["Dépendance", b.dependance]].map(([l, o = {}]) => [l, o.v === "oui" ? (o.m2 ? milliers(o.m2) + " m²" : "Oui") : o.v === "non" ? "Non" : null, "", true]),
  ].filter((x) => x[1] != null);
  const surSite = b.statut === "enligne" || b.statut === "privee";
  const en = S.langue === "en";
  const blocs = en ? b.en.description : b.description;
  const pr = b.proprietaire;
  // Ouverte depuis un contact, Match ou les Envois, la fiche y ramène, sous leur nom (Greg, 18.12.2026).
  const contact = S.depuis === "recherches" && RECHERCHES.find((r) => r.id === S.ouverte);
  const depuis = contact ? ["recherches", contact.nom] : S.depuis === "match" ? ["match", "Match"] : S.depuis === "envois" ? ["envois", "Envois"] : null;
  return `<div class="f-haut">
    <button type="button" class="retour" data-a="retour"${depuis ? ` data-v="${depuis[0]}"` : ""}>← ${depuis ? esc(depuis[1]) : S.q.trim() ? "Recherche" : estOngletStatut() ? ONGLETS_STATUT.find(([k]) => k === S.statut)[1] : S.site === "tous" ? "Portefeuille" : NOM_SITE[S.site]}</button>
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
  ${specs.length ? `<div class="specs">${specs.map(([l, val, u, brut, genre]) => `<div class="spec${genre ? " " + genre : ""}"><span>${l}</span><b class="num">${brut ? esc(val) : milliers(esc(val))}${u}</b></div>`).join("")}</div>` : ""}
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
     // Le propriétaire et les clients arrivent après le bien : des lignes grises d'ici là.
     !S.carnets ? panneau("Propriétaire", "", "", "", squelettes(3, false)) : panneau("Propriétaire", "", "proprietaire", pr.nom ? "Modifier" : "Renseigner",
        `<dl class="fiche-proprio">${[["Nom", pr.nom], ["Téléphone", pr.tel], ["E-mail", pr.email], ["Adresse", pr.adresse], ["Note", pr.note]].map(([l, x]) => `<dt>${l}</dt><dd${x ? "" : ' class="non"'}>${x ? esc(x) : "Non renseigné"}</dd>`).join("")}
          <dt>Mandat</dt><dd>${b.partage.mode === "direct" ? "En direct" : "Partagé avec " + [b.partage.agence, b.partage.agent].filter(Boolean).map(esc).join(", ")}</dd>
          <dt>Commission</dt><dd${b.commission == null ? ' class="non"' : ""}>${b.commission == null ? "Inconnue" : esc(pourcent(b.commission))}</dd></dl>`,
        // Rien de renseigné : au téléphone, une seule ligne avec « Renseigner », sans rien à déplier (mobile.css).
        proprietaireVide(b) ? "proprio-vide" : ""),
     allume("contacts") && panneau("Contacts", S.carnets ? recs.length : "", "", "", !S.carnets ? squelettes(2, false) : recs.length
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
  if (ouvert) return contactOuvert(ouvert);
  if (!S.carnets && S.ouverte) return squelettes(4, false);
  const f = filtreContacts(), nb = (k) => RECHERCHES.filter((r) => dansFiltre(r, k)).length;
  return `${choixCarnet()}<div class="contacts-tete"><h1 class="titre-page"><em>${titreCarnet("Clients")}</em></h1><button type="button" class="btn contacts-nouveau" data-a="recherche-form" aria-label="Nouveau contact"><span class="plus-signe">+</span><span class="plus-mot">Nouveau</span></button></div>
  ${RECHERCHES.length ? `<div class="contacts-q-ligne"><input class="saisie contacts-q" id="contacts-q" type="search" value="${esc(S.contacts.q)}" placeholder="Chercher" aria-label="Chercher un contact"><button type="button" class="btn btn-blanc contacts-trier" data-a="c-trier">Trier</button></div>
  <div class="contacts-barre"><div class="choix-groupe contacts-filtres"${S.contacts.q ? " hidden" : ""}>${FILTRES_CONTACTS.filter(([k]) => k === f || nb(k)).map(([k, l]) => `<button type="button" data-a="c-filtre" data-v="${k}" aria-pressed="${f === k}">${l} <span class="num">${nb(k)}</span></button>`).join("")}</div>
  <select id="contacts-tri" class="contacts-tri" aria-label="Trier">${options(S.contacts.tri, TRIS_CONTACTS)}</select></div>
  <div id="contacts-liste">${listeContacts()}</div>` : !S.carnets ? squelettes(6, false) : '<div class="vide">Aucun contact. « Nouveau » en ajoute un, ou dictez-le à Alix.</div>'}`;
}
const TRIS_CONTACTS = [["recent", "Les plus récents"], ["alpha", "Ordre alphabétique"]];
const afficherContacts = () => { const n = contactsVisibles().length; return n ? `Afficher ${pluriel(n, "contact", "contacts")}` : "Aucun contact"; };
// Les lignes de la liste : 30 à la fois, puis « Voir les suivants ».
function listeContacts() {
  const tous = contactsVisibles(), vus = tous.slice(0, S.contacts.n), reste = tous.length - vus.length;
  if (!tous.length) return `<div class="vide">${S.contacts.q ? "Aucun contact ne correspond." : "Aucun contact ici."}</div>`;
  return vus.map(ligneContact).join("") + (reste ? `<button type="button" class="contacts-suite" data-a="c-plus">Voir les ${Math.min(reste, 30)} suivants</button>` : "");
}
// La page client repensée (maquette validée par Julien le 19.12.2026, planches 38 à 42) : des icônes au trait (1,6,
// couleur du texte), le logo WhatsApp plein.
const IC_CLIENT = {
  tel: "phone", mail: "envelope", cloche: "bell", par: "user", type: "house", lieu: "location-dot", budget: "money-bill",
  surface: "expand", parcelle: "tree", chambres: "bed", sdb: "bath", places: "car", piscine: "person-swimming",
  renovation: "screwdriver-wrench", delai: "calendar", financement: "building-columns", offmarket: "lock", oui: "check",
  non: "ban", envoi: "paper-plane", retour: "comment",
};
// Le logo WhatsApp (Simple Icons), plein, de la couleur du texte.
const LOGO_WHATSAPP = '<path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/>';
const icClient = (k, t = 18) => k === "wa"
  ? `<svg class="cp-i" width="${t}" height="${t}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${LOGO_WHATSAPP}</svg>`
  : fa(IC_CLIENT[k], t, 'class="cp-i" aria-hidden="true"');

// Le dernier envoi d'un bien à ce client, par son slug ou par sa référence (comme envoiDe de match.js, qui n'est chargé
// qu'avec le module match).
const envoiDuBien = (r, b) => r.envois.filter((e) => e.slug === b.slug || (b.ref && e.reference === b.ref)).sort((x, y) => y.id - x.id)[0] || null;
// Les biens d'un contact : ceux qui correspondent à sa recherche, et ceux qu'on lui a envoyés. Chacun avec son envoi.
function biensDuContact(r) {
  const l = BIENS.filter((b) => correspond(r, b)).map((b) => ({ b, e: envoiDuBien(r, b) }));
  const vus = new Set(l.map((x) => x.e).filter(Boolean));
  for (const e of r.envois) {
    if (vus.has(e)) continue;
    const b = (e.slug && bienDe(e.slug)) || (e.reference && BIENS.find((x) => x.ref === e.reference)) || null;
    if (b && l.some((x) => x.b === b)) continue;
    l.push({ b, e: b ? envoiDuBien(r, b) || e : e });
    vus.add(e);
  }
  // Les biens envoyés d'abord, le plus récent en tête.
  return l.sort((x, y) => !!y.e - !!x.e || (x.e && y.e ? y.e.envoye.localeCompare(x.e.envoye) : 0));
}
function puceContact(r) {
  return r.statut === "en-attente" || r.statut === "suspendue" || r.statut === "conclue" ? `<span class="puce puce-${r.statut}">${STATUT_NOM[r.statut]}</span>`
    : r.relance ? `<span class="puce puce-date${aRelancer(r) ? " puce-relance" : ""}">${icClient("cloche", 16)}${dateCourte(r.relance)}</span>` : "";
}
function ligneContact(r) {
  const n = biensDuContact(r).length;
  return `<div class="rech-item contact"><button type="button" class="rech-tete" data-a="c-ouvrir" data-v="${r.id}"><span style="min-width:0"><span class="rech-nom">${esc(r.nom)}</span>${phraseContact(r) ? `<span class="sous">${esc(phraseContact(r))}</span>` : ""}</span>
    <span class="cp-ligne-d"><span class="cp-nb">${n ? icClient("type", 16) + pluriel(n, "bien", "biens") : ""}</span><span class="cp-date">${puceContact(r)}</span></span></button></div>`;
}
// « 12 décembre », l'année en plus si ce n'est pas celle-ci.
const dateEnvoi = (d) => (d.slice(0, 4) === jourGeneve().slice(0, 4) ? dateLongue(d).replace(/\u00a0\d{4}$/, "") : dateLongue(d));
// Le bien d'un envoi, jamais par un code : son titre ; s'il n'est plus là, le titre noté par les Envois ou la
// référence tapée sans fiche, sinon « Bien retiré ».
const titreEnvoye = (e) => bienDe(e.slug)?.titre || (!e.slug || e.origine === "gestion" ? e.reference : "") || "Bien retiré";
// Sa recherche, un critère par ligne. Un critère vide ne s'affiche pas.
function criteresContact(r) {
  const c = r.brut?.criteres || {}, nb = (n, un, plus) => (n ? pluriel(+n, un, plus) : "");
  const types = (c.types || []).map((t) => TYPE_NOM[t] || t).join(" ou ");
  const quoi = [types ? types[0].toUpperCase() + types.slice(1) : "", r.transaction === "location" ? "location" : "achat"].filter(Boolean).join(", ");
  const budget = r.ideal && r.max ? (r.ideal >= 1000000 ? `${enM(r.ideal)} à ${montantCourt(r.max, r.devise)}` : `${milliers(r.ideal)} à ${montantCourt(r.max, r.devise)}`) : r.max ? "jusqu’à " + montantCourt(r.max, r.devise) : r.ideal ? montantCourt(r.ideal, r.devise) : "";
  const delai = { immediat: "Délai immédiat", "3-mois": "Délai 3 mois", "6-mois": "Délai 6 mois", flexible: "Délai flexible" }[c.delai] || "";
  const lab = (l, v) => (v ? `<span class="lab">${l} :</span> ${esc(v)}` : "");
  const liste = [
    ["type", esc(quoi[0].toUpperCase() + quoi.slice(1))], ["lieu", esc(r.lieux.join(", "))], ["budget", esc(budget)],
    ["surface", c.surface ? esc(c.surface + " m² au moins") : ""], ["parcelle", c.terrain ? esc("Parcelle " + c.terrain + " m² au moins") : ""],
    ["chambres", esc(c.chambresMax ? chambresPhrase(c.chambres, c.chambresMax) : nb(c.chambres, "chambre", "chambres"))], ["sdb", esc(nb(c.sdb, "salle de bains", "salles de bains"))],
    ["places", esc([c.parking ? c.parking + " parking" : "", c.garage ? c.garage + " garage" : ""].filter(Boolean).join(", "))],
    ["piscine", esc({ piscine: "Piscine existante", piscinable: "Piscinable" }[c.piscineVoulue] || "")],
    ["renovation", lab("Rénovation", c.renovation ? "oui" + (c.budgetRenovation ? ", travaux " + montantCourt(c.budgetRenovation, r.devise) : "") : c.renovation === false ? "non" : "")],
    ["delai", esc(delai + (c.delai === "flexible" && c.delaiAvant ? ", avant le " + dateLongue(c.delaiAvant) : ""))],
    ["financement", esc({ confirme: "Financement confirmé", "a-confirmer": "Financement à confirmer" }[c.financement] || "")],
    ["offmarket", lab("Off-market", c.offMarket === true ? "oui" : c.offMarket === false ? "non" : "")],
    ["oui", lab("Indispensable", (c.indispensables || []).join(", "))], ["non", lab("Refuse", (c.redhibitoires || []).join(", "))],
  ].filter(([, v]) => v);
  // « Achat » seul, sans aucun autre critère : rien à dire de sa recherche.
  return liste.length === 1 && !types && r.transaction !== "location" ? [] : liste;
}
// Un contact ouvert : son nom et de quoi le joindre, sa recherche, ses biens ; ses notes à droite (notes-fiches.js).
function contactOuvert(r) {
  // Le téléphone est un champ libre : seul un numéro écrit avec son indicatif (+ ou 00) est remis en forme et ouvre
  // WhatsApp ; un numéro national (« 079 412 08 33 ») reste tel quel et s'appelle tel quel.
  const cl = r.brut?.client || {}, brutTel = String(cl.telephone || "").replace(/\(0\)/g, "").trim(), intl = /^(\+|00)/.test(brutTel);
  const tel = brutTel ? (intl && telephone(brutTel)) || String(cl.telephone).trim() : "", chiffres = tel.replace(/\D/g, ""), href = (intl ? "+" : "") + chiffres;
  const wa = intl && chiffres.length >= 8, notes = allume("notes");
  const appeler = tel ? `<a class="btn btn-blanc" href="tel:${href}">${icClient("tel")}Appeler</a>` : "";
  const whatsapp = wa ? `<a class="btn btn-blanc" href="https://wa.me/${chiffres}" target="_blank" rel="noopener">${icClient("wa")}Écrire sur WhatsApp</a>` : "";
  const ronds = [tel ? `<a href="tel:${href}">${icClient("tel", 22)}Appeler</a>` : "", wa ? `<a href="https://wa.me/${chiffres}" target="_blank" rel="noopener">${icClient("wa", 22)}WhatsApp</a>` : "",
    cl.email ? `<a href="mailto:${esc(cl.email)}">${icClient("mail", 22)}E-mail</a>` : ""].filter(Boolean);
  const joindre = [
    tel ? `<a class="cp-lien" href="tel:${href}">${icClient("tel")}<span class="num">${esc(tel)}</span></a>` : "",
    cl.email ? `<a class="cp-lien" href="mailto:${esc(cl.email)}">${icClient("mail")}<span>${esc(cl.email)}</span></a>` : "",
    cl.direct === false && cl.apporteur ? `<span>${icClient("par")}<span>Envoyé par ${esc(cl.apporteur)}</span></span>` : "",
    r.relance ? `<span${aRelancer(r) ? ' class="cp-relancer"' : ""}>${icClient("cloche")}<span>Relance le ${dateLongue(r.relance)}</span></span>` : "",
  ].filter(Boolean);
  const crit = criteresContact(r), biens = biensDuContact(r);
  const statut = ["en-attente", "suspendue", "conclue"].includes(r.statut) ? puceContact(r) : "";
  const recherche = crit.length ? `<section class="cp-bloc cp-recherche"><h2>Sa recherche</h2><ul class="cp-crit">${crit.map(([k, v]) => `<li>${icClient(k)}<span>${v}</span></li>`).join("")}</ul></section>` : "";
  const montres = biens.slice(0, S.contacts.nBiens), reste = biens.length - montres.length;
  const lignes = montres.map(({ b, e }) => {
    const suivi = e ? `<span class="cp-suivi"><span>${icClient("envoi", 16)}Envoyé le ${dateEnvoi(e.envoye)}</span>${e.retour ? `<span>${icClient("retour", 16)}<q>${esc(e.retour)}</q></span>` : e.repondu ? `<span>${icClient("retour", 16)}Répondu</span>` : ""}</span>` : "";
    return b ? `<button type="button" class="cp-bien" data-a="ouvrir" data-v="${b.slug}"><span class="liste-photo">${photo(vignette(b))}</span>
      <span class="cp-bien-texte"><span class="cp-bien-t">${esc(b.titre)}</span><span class="sous">${esc(lieu(b))}, <span class="num">${esc(prixTexte(b))}</span></span></span>${suivi}</button>`
      : `<div class="cp-bien"><span class="liste-photo"></span><span class="cp-bien-texte"><span class="cp-bien-t">${esc(titreEnvoye(e))}</span></span>${suivi}</div>`;
  }).join("");
  const blocBiens = biens.length ? `<section class="cp-bloc cp-biens-bloc"><h2>Biens qui correspondent <span class="num">${biens.length}</span></h2><div class="cp-biens">${lignes}</div>${reste ? `<button type="button" class="contacts-suite" data-a="c-biens-plus">Voir les ${Math.min(reste, 30)} suivants</button>` : ""}</section>` : "";
  const dOu = S.contacts.depuisMatch === r.id ? "Match" : S.contacts.depuisEnvois === r.id ? "Envois" : S.contacts.depuisBien?.client === r.id && bienDe(S.contacts.depuisBien.slug)?.titre || "Contacts";
  return `<div class="cp-haut"><button type="button" class="retour" data-a="c-retour">← ${esc(dOu)}</button><button type="button" class="cp-modifier-tel" data-a="recherche-form" data-v="${r.id}">Modifier</button></div>
    <div class="cp-tete"><div class="cp-nom"><h1 class="titre-page titre-contact">${esc(r.nom)}</h1>${statut}</div>
      <div class="cp-actions">${appeler}${whatsapp}<button type="button" class="btn" data-a="recherche-form" data-v="${r.id}">Modifier</button></div></div>
    ${ronds.length ? `<div class="cp-ronds">${ronds.join("")}</div>` : ""}
    ${joindre.length ? `<div class="cp-joindre">${joindre.join("")}</div>` : ""}
    <div class="cp-cols${notes ? "" : " cp-seule"}">${recherche}${notes ? `<div class="cp-notes">${panneauNotesClient(r)}</div>` : ""}${blocBiens}
      <button type="button" class="cp-supprimer" data-a="recherche-suppr" data-v="${r.id}">Supprimer</button></div>`;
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
    const faits = fait("E-mail", ouvert.email) + fait("Téléphone", allume("alix-panneau") ? telephoneLu(ouvert.telephone) : ouvert.telephone);
    return `<button type="button" class="retour" data-a="pt-retour">← Partenaires</button>
    <div class="contacts-tete"><h1 class="titre-page titre-contact">${esc(ouvert.affiche)}</h1></div>
    ${societe ? `<div class="sous contact-phrase">${esc(societe)}</div>` : ""}${blocNotes("partenaire", ouvert.id, ouvert.notes)}
    <div class="rech-corps contact-corps">
      ${faits ? `<div class="contact-faits">${faits}</div>` : ""}
      <div class="contact-pied"><button type="button" class="btn" data-a="pt-form" data-v="${ouvert.id}">Modifier</button><button type="button" class="btn btn-blanc" data-a="pt-suppr" data-v="${ouvert.id}">Supprimer</button></div>
    </div>`;
  }
  if (!S.carnets && S.partenaires.ouvert) return squelettes(4, false);
  return `${choixCarnet()}<div class="contacts-tete"><h1 class="titre-page"><em>${titreCarnet("Partenaires")}</em></h1><button type="button" class="btn contacts-nouveau" data-a="pt-form" aria-label="Nouveau partenaire"><span class="plus-signe">+</span><span class="plus-mot">Nouveau</span></button></div>
  ${PARTENAIRES.length ? `<div class="contacts-q-ligne"><input class="saisie contacts-q" id="partenaires-q" type="search" value="${esc(S.partenaires.q)}" placeholder="Chercher" aria-label="Chercher un partenaire"><button type="button" class="btn btn-blanc contacts-trier" data-a="pt-trier">Trier</button></div>
  <div class="contacts-barre"><select id="partenaires-tri" class="contacts-tri" aria-label="Trier">${options(S.partenaires.tri, TRIS_CONTACTS)}</select></div>
  <div id="partenaires-liste">${listePartenaires()}</div>` : !S.carnets ? squelettes(6, false) : '<div class="vide">Aucun partenaire.</div>'}`;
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
