// Match (Greg, vocal du 13.12.2026 ; maquette validée par Julien le 14.12.2026) : les biens qui répondent aux recherches
// des clients, les plus récents d'abord. À gauche, un bien par ligne ; à droite, le bien choisi et les clients qui le
// cherchent. Pour chacun, Valider (un envoi du bien noté dans sa recherche, visible dans Contacts et sur la fiche) ou
// Écarter (il ne revient plus). Les deux s'annulent quelques secondes. Rien ne part vers le client : Greg le contacte
// lui-même. Les paires et leur état viennent du serveur (gestion/clients.mjs, GET /clients/correspondances).

const MATCH = [];

const rechercheDe = (id) => RECHERCHES.find((r) => r.id === id);
const valideeMatch = (p) => (rechercheDe(p.recherche)?.envois || []).some((e) => e.slug === p.slug);
// Une paire montrée : sa recherche et son bien sont là.
const pairesMatch = () => MATCH.filter((p) => rechercheDe(p.recherche) && bienDe(p.slug));
const aTraiter = (p) => !p.ecartee && !valideeMatch(p);
const nouvelle = (p) => aTraiter(p) && !p.vue;
const nbNouvellesMatch = () => pairesMatch().filter(nouvelle).length;

// Les biens, dans l'ordre des paires (la plus récente d'abord) : à traiter, puis traités (au moins un client validé).
function biensMatch() {
  const ordre = [], par = new Map();
  for (const p of pairesMatch()) {
    if (!par.has(p.slug)) { par.set(p.slug, []); ordre.push(p.slug); }
    par.get(p.slug).push(p);
  }
  const l = ordre.map((slug) => ({ b: bienDe(slug), paires: par.get(slug) }));
  return { aFaire: l.filter((x) => x.paires.some(aTraiter)), faits: l.filter((x) => !x.paires.some(aTraiter) && x.paires.some(valideeMatch)) };
}
const bienChoisiMatch = () => {
  const { aFaire, faits } = biensMatch();
  return [...aFaire, ...faits].find((x) => x.b.slug === S.match.bien) || aFaire[0] || null;
};

const initiales = (nom) => nom.split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
const ligneBienMatch = (x, petit) => {
  const clients = x.paires.filter((p) => !p.ecartee).length, choisi = x.b.slug === bienChoisiMatch()?.b.slug;
  return `<button type="button" class="m-bien${petit ? " petit" : ""}" data-a="m-bien" data-v="${x.b.slug}"${choisi ? ' aria-current="true"' : ""}>
    <span class="m-vignette">${photo(vignette(x.b))}</span>
    <span class="m-bien-texte"><span class="m-bien-titre">${esc(x.b.titre)}</span>${petit ? "" : `<span class="sous">${pluriel(clients, "client", "clients")}</span>`}</span>
    ${petit ? "" : `<span class="m-point${x.paires.some(nouvelle) ? " allume" : ""}" aria-hidden="true"></span>`}</button>`;
};
function ligneClientMatch(p) {
  const r = rechercheDe(p.recherche), envoi = r.envois.find((e) => e.slug === p.slug);
  return `<div class="m-client${envoi ? " fait" : ""}">
    <span class="m-initiales" aria-hidden="true">${esc(initiales(r.nom))}</span>
    <span class="m-client-texte"><span class="m-nom-ligne"><button type="button" class="m-nom" data-a="voir-recherche" data-v="${r.id}">${esc(r.nom)}</button>${nouvelle(p) ? '<span class="m-neuf" aria-label="nouveau"></span>' : ""}</span>
      <span class="sous">${esc(criteres(r))}</span></span>
    ${envoi ? `<span class="m-valide"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>Validé le ${dateLongue(envoi.envoye)}</span>`
      : `<button type="button" class="btn btn-blanc m-valider" data-a="m-valider" data-v="${p.recherche} ${p.slug}">Valider</button>
      <button type="button" class="m-ecarter" data-a="m-ecarter" data-v="${p.recherche} ${p.slug}" aria-label="Écarter ${esc(r.nom)}" title="Écarter"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>`}
  </div>`;
}

function vueMatch() {
  const { aFaire, faits } = biensMatch(), x = bienChoisiMatch();
  if (!aFaire.length && !faits.length) return `<h1 class="titre-page">Match</h1><div class="vide">Aucune correspondance pour l’instant. Quand un bien répond à la recherche d’un client, il arrive ici.</div>`;
  const clients = x ? x.paires.filter((p) => !p.ecartee).sort((a, b) => aTraiter(b) - aTraiter(a)) : [];
  return `<div class="match${S.match.ouvert ? " match-ouvert" : ""}">
    <div class="m-liste">
      <h1 class="titre-page">Match</h1>
      <div class="m-biens">${aFaire.map((y) => ligneBienMatch(y)).join("")}</div>
      ${faits.length ? `<div class="m-traites"><button type="button" class="m-plier" data-a="m-traites" aria-expanded="${S.match.traites}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>Traités <span class="num">${faits.length}</span></button>
        ${S.match.traites ? `<div class="m-biens">${faits.map((y) => ligneBienMatch(y, true)).join("")}</div>` : ""}</div>` : ""}
    </div>
    <div class="m-detail">${x ? `
      <button type="button" class="retour m-retour" data-a="m-fermer">← Match</button>
      <div class="m-tete">
        <button type="button" class="m-photo" data-a="ouvrir" data-v="${x.b.slug}" aria-label="Ouvrir la fiche du bien">${photo(vignette(x.b))}</button>
        <div class="m-tete-texte"><h2 class="m-titre"><button type="button" data-a="ouvrir" data-v="${x.b.slug}">${esc(x.b.titre)}</button></h2>
          <p class="sous m-lieu">${esc(lieu(x.b))}, ${esc(prixTexte(x.b))}</p></div>
      </div>
      <h3 class="m-section">Clients</h3>
      <div class="m-clients">${clients.map(ligneClientMatch).join("")}</div>`
      : '<div class="vide">Tout est traité.</div>'}</div>
  </div>`;
}

// Le bien montré : ses paires nouvelles deviennent vues (le point bleu s'éteint au prochain dessin).
function voirMatch() {
  const x = bienChoisiMatch();
  if (!x) return;
  const neuves = x.paires.filter(nouvelle);
  if (!neuves.length) return;
  const maintenant = new Date().toISOString();
  API.marquerCorrespondances(neuves.map((p) => [p.recherche, p.slug]), { vue: true })
    .then(() => { neuves.forEach((p) => { p.vue = maintenant; }); if (S.vue === "match") setTimeout(() => { if (S.vue === "match" && $("#voile").hidden) rendreGarder(); }, 1200); else rendreNav(); })
    .catch(() => {});
}

function chargerMatch() {
  return API.correspondances().then((r) => { MATCH.splice(0, MATCH.length, ...(r.correspondances || [])); }).catch(() => {});
}

const paireDe = (v) => { const [recherche, slug] = String(v).split(" "); return MATCH.find((p) => p.recherche === recherche && p.slug === slug); };
// Le dernier client d'un bien traité : le bien passe dans « Traités », la page s'ouvre sur le suivant.
function apresGesteMatch(slug) {
  setTimeout(() => {
    if (S.vue !== "match") return;
    if (S.match.bien === slug && !pairesMatch().some((p) => p.slug === slug && aTraiter(p))) S.match.bien = biensMatch().aFaire[0]?.b.slug || null;
    rendreGarder(); voirMatch();
  }, 700);
}
const remplacerRecherche = (brut) => { const r = rechercheDepuis(brut), i = RECHERCHES.findIndex((x) => x.id === r.id); if (i >= 0) RECHERCHES[i] = r; };

Object.assign(A, {
  "m-bien": (v) => { S.match.bien = v; S.match.ouvert = true; rendreGarder(); if (ecranEtroit()) remonter(); voirMatch(); },
  "m-fermer": () => { S.match.ouvert = false; rendreGarder(); },
  "m-traites": () => { S.match.traites = !S.match.traites; rendreGarder(); },
  "m-valider": (v) => {
    const p = paireDe(v), r = p && rechercheDe(p.recherche);
    if (!r) return;
    S.match.bien = p.slug;
    agir(() => API.noterEnvoi(r.id, p.slug, bienDe(p.slug)?.ref), (rep) => {
      remplacerRecherche(rep.recherche);
      rendreGarder(); apresGesteMatch(p.slug);
      const envoi = rep.recherche.envois.find((e) => e.slug === p.slug);
      toast("Validé : noté dans la recherche de " + r.nom + ".", envoi && { libelle: "Annuler", faire: () => agir(() => API.retirerEnvoi(r.id, envoi.id), (x) => { remplacerRecherche(x.recherche); S.match.bien = p.slug; rendreGarder(); }) });
    });
  },
  "m-ecarter": (v) => {
    const p = paireDe(v), r = p && rechercheDe(p.recherche);
    if (!r) return;
    S.match.bien = p.slug;
    agir(() => API.marquerCorrespondances([[p.recherche, p.slug]], { ecartee: true }), () => {
      p.ecartee = new Date().toISOString();
      rendreGarder(); apresGesteMatch(p.slug);
      toast("Écarté.", { libelle: "Annuler", faire: () => agir(() => API.marquerCorrespondances([[p.recherche, p.slug]], { ecartee: false }), () => { p.ecartee = null; S.match.bien = p.slug; rendreGarder(); }) });
    });
  },
});
