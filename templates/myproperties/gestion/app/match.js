// Match (Greg, vocal du 13.12.2026 ; maquette validée par Julien le 14.12.2026) : les biens qui répondent aux recherches
// des clients, les plus récents d'abord. À gauche, un bien par ligne ; à droite, le bien choisi et les clients qui le
// cherchent. Pour chacun, Valider (un envoi du bien noté dans sa recherche, visible dans Contacts et sur la fiche) ou
// Écarter (il ne revient plus). Les deux s'annulent quelques secondes. Rien ne part vers le client : Greg le contacte
// lui-même. Les paires et leur état viennent du serveur (gestion/clients.mjs, GET /clients/correspondances).

const MATCH = [];
const CHERCHE_ENCORE = ["active", "en-attente"];

// Le bien est-il déjà noté comme envoyé à ce client ? Par son slug (Valider) ou par sa référence (un envoi noté par Alix).
const envoiDe = (r, slug) => {
  const ref = bienDe(slug)?.ref;
  return r.envois.filter((e) => e.slug === slug || (ref && e.reference === ref)).sort((a, b) => b.id - a.id)[0] || null;
};
const valideeMatch = (p) => !!envoiDe(p.r, p.slug);
const aTraiter = (p) => !p.ecartee && !valideeMatch(p);
const nouvelle = (p) => aTraiter(p) && !p.vue;
// Les paires montrées : leur recherche cherche encore et leur bien est là. Chacune garde sa recherche (p.r), pour ne
// pas la rechercher à chaque ligne.
function pairesMatch() {
  const par = new Map(RECHERCHES.map((r) => [r.id, r]));
  return MATCH.filter((p) => { p.r = par.get(p.recherche); return p.r && CHERCHE_ENCORE.includes(p.r.statut) && bienDe(p.slug); });
}
// Le nombre du menu : les biens qui ont encore un client à valider ou à écarter, comme la liste (Julien, 18.12.2026).
// Le point bleu, lui, dit ce qui est nouveau.
const nbATraiterMatch = () => new Set(pairesMatch().filter(aTraiter).map((p) => p.slug)).size;

// Les biens, dans l'ordre des paires (la plus récente d'abord) : à traiter, puis traités (au moins un client validé),
// et le bien montré à droite.
function biensMatch() {
  const ordre = [], par = new Map();
  for (const p of pairesMatch()) {
    if (!par.has(p.slug)) { par.set(p.slug, []); ordre.push(p.slug); }
    par.get(p.slug).push(p);
  }
  const l = ordre.map((slug) => ({ b: bienDe(slug), paires: par.get(slug) }));
  const aFaire = l.filter((x) => x.paires.some(aTraiter)), faits = l.filter((x) => !x.paires.some(aTraiter) && x.paires.some(valideeMatch));
  return { aFaire, faits, choisi: [...aFaire, ...faits].find((x) => x.b.slug === S.match.bien) || aFaire[0] || null };
}
// Sur téléphone, la liste seule tant qu'aucun bien n'est ouvert.
const detailMontre = () => S.match.ouvert || !ecranEtroit();

const initiales = (nom) => nom.split(/\s+/).filter((m) => /\p{L}/u.test(m)).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
const ligneBienMatch = (x, choisi, petit) => {
  const clients = x.paires.filter((p) => !p.ecartee).length;
  return `<button type="button" class="m-bien${petit ? " petit" : ""}" data-a="m-bien" data-v="${x.b.slug}"${choisi ? ' aria-current="true"' : ""}>
    <span class="m-vignette">${photo(vignette(x.b))}</span>
    <span class="m-bien-texte"><span class="m-bien-titre">${esc(x.b.titre)}</span>${petit ? "" : `<span class="sous">${pluriel(clients, "client", "clients")}</span>`}</span>
    ${petit ? "" : `<span class="m-point${x.paires.some(nouvelle) ? " allume" : ""}" aria-hidden="true"></span>`}</button>`;
};
function ligneClientMatch(p) {
  const r = p.r, envoi = envoiDe(r, p.slug);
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
  const { aFaire, faits, choisi: x } = biensMatch(), montre = detailMontre() && x?.b.slug;
  if (!aFaire.length && !faits.length) return `<h1 class="titre-page">Match</h1><div class="vide">Aucune correspondance pour l’instant.</div>`;
  const clients = x ? x.paires.filter((p) => !p.ecartee).sort((a, b) => aTraiter(b) - aTraiter(a)) : [];
  return `<div class="match${S.match.ouvert ? " match-ouvert" : ""}">
    <div class="m-liste">
      <h1 class="titre-page">Match</h1>
      <div class="m-biens">${aFaire.map((y) => ligneBienMatch(y, y.b.slug === montre)).join("")}</div>
      ${faits.length ? `<div class="m-traites"><button type="button" class="m-plier" data-a="m-traites" aria-expanded="${S.match.traites}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>Traités · <span class="num">${faits.length}</span></button>
        ${S.match.traites ? `<div class="m-biens">${faits.map((y) => ligneBienMatch(y, y.b.slug === montre, true)).join("")}</div>` : ""}</div>` : ""}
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
      : '<div class="vide m-fini"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/></svg>Tout est traité.</div>'}</div>
  </div>`;
}

// Le bien montré : ses paires nouvelles deviennent vues (le point bleu s'éteint au prochain dessin). Appelé par rendre().
// Une paire déjà en route vers le serveur n'y repart pas.
const enVue = new Set();
function voirMatch() {
  const x = detailMontre() && biensMatch().choisi;
  if (!x) return;
  const neuves = x.paires.filter((p) => nouvelle(p) && !enVue.has(p));
  if (!neuves.length) return;
  neuves.forEach((p) => enVue.add(p));
  const maintenant = new Date().toISOString();
  API.marquerCorrespondances(neuves.map((p) => [p.recherche, p.slug]), { vue: true })
    .then(() => { neuves.forEach((p) => { p.vue = maintenant; }); if (S.vue === "match") setTimeout(() => { if (S.vue === "match" && $("#voile").hidden) rendreGarder(); }, 1200); else rendreNav(); })
    .catch(() => {}).finally(() => neuves.forEach((p) => enVue.delete(p)));
}

// Relu à l'ouverture de la gestion et à chaque ouverture de Match : un contact ou un bien ajouté entre-temps y arrive.
function chargerMatch() {
  return API.correspondances().then((r) => { MATCH.splice(0, MATCH.length, ...(r.correspondances || [])); }).catch(() => {});
}

const paireDe = (v) => { const [recherche, slug] = String(v).split(" "); return MATCH.find((p) => p.recherche === recherche && p.slug === slug); };
// Le dernier client d'un bien traité : le bien passe dans « Traités », la page s'ouvre sur le suivant.
function apresGesteMatch(slug) {
  setTimeout(() => {
    if (S.vue !== "match") return;
    if (S.match.bien === slug && !pairesMatch().some((p) => p.slug === slug && aTraiter(p))) S.match.bien = biensMatch().aFaire[0]?.b.slug || null;
    rendreGarder();
  }, 700);
}
// Un bien écarté quitte aussi la fiche du client et le panneau Contacts du bien, sans relire le serveur (qui ne le rend
// plus : gestion/clients.mjs). Rend de quoi l'y remettre si Greg annule.
function retirerDuContact(p) {
  const r = RECHERCHES.find((x) => x.id === p.recherche), b = bienDe(p.slug);
  const dansR = !!r && r.biens.includes(p.slug), dansB = !!b?.recherches?.includes(p.recherche);
  if (dansR) r.biens = r.biens.filter((s) => s !== p.slug);
  if (dansB) b.recherches = b.recherches.filter((id) => id !== p.recherche);
  return () => {
    const r2 = RECHERCHES.find((x) => x.id === p.recherche), b2 = bienDe(p.slug);
    if (dansR && r2 && !r2.biens.includes(p.slug)) r2.biens = [...r2.biens, p.slug];
    if (dansB && b2?.recherches && !b2.recherches.includes(p.recherche)) b2.recherches = [...b2.recherches, p.recherche];
  };
}
const remplacerRecherche = (brut) => { const r = rechercheDepuis(brut), i = RECHERCHES.findIndex((x) => x.id === r.id); if (i >= 0) RECHERCHES[i] = r; };

// Un double clic ne note pas deux fois le même geste.
const gesteEnCours = new Set();
const allerAvantMatch = A.aller;
Object.assign(A, {
  aller: (v) => {
    if (v === "match") chargerMatch().then(() => { if (S.vue === "match" && $("#voile").hidden) rendreGarder(); else rendreNav(); });
    return allerAvantMatch(v);
  },
  "m-bien": (v) => { S.match.bien = v; S.match.ouvert = true; rendreGarder(); if (ecranEtroit()) remonter(); },
  "m-fermer": () => { S.match.ouvert = false; rendreGarder(); },
  "m-traites": () => { S.match.traites = !S.match.traites; rendreGarder(); },
  "m-valider": (v) => {
    const p = paireDe(v), r = p?.r;
    if (!r || valideeMatch(p) || gesteEnCours.has(p)) return;
    S.match.bien = p.slug; gesteEnCours.add(p);
    agir(() => API.noterEnvoi(r.id, p.slug, bienDe(p.slug)?.ref).finally(() => gesteEnCours.delete(p)), (rep) => {
      remplacerRecherche(rep.recherche);
      rendreGarder(); apresGesteMatch(p.slug);
      const envoi = envoiDe(rechercheDepuis(rep.recherche), p.slug);
      toast("Validé", envoi && { libelle: "Annuler", faire: () => agir(() => API.retirerEnvoi(r.id, envoi.id), (x) => { remplacerRecherche(x.recherche); S.match.bien = p.slug; rendreGarder(); }) });
    });
  },
  "m-ecarter": (v) => {
    const p = paireDe(v), r = p?.r;
    if (!r || p.ecartee || gesteEnCours.has(p)) return;
    S.match.bien = p.slug; gesteEnCours.add(p);
    agir(() => API.marquerCorrespondances([[p.recherche, p.slug]], { ecartee: true }).finally(() => gesteEnCours.delete(p)), () => {
      p.ecartee = new Date().toISOString();
      const remettre = retirerDuContact(p);
      rendreGarder(); apresGesteMatch(p.slug);
      toast("Écarté", { libelle: "Annuler", faire: () => agir(() => API.marquerCorrespondances([[p.recherche, p.slug]], { ecartee: false }), () => { p.ecartee = null; remettre(); S.match.bien = p.slug; rendreGarder(); }) });
    });
  },
});
