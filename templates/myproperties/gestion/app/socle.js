// La nouvelle gestion de Greg (maquette validée par Julien le 19.11.2026) : le socle.
// Le mouvement, les constantes, l'état de l'écran et la lecture des vraies annonces
// (config/myproperties-objets.json par /api/gestion/donnees), mises dans la forme de l'écran.

/* Le mouvement : Motion (le moteur de Framer Motion), rien si l'appareil demande moins d'animations. */
const MO = window.Motion, CALME = matchMedia("(prefers-reduced-motion: reduce)").matches;
const RESSORT = { type: "spring", stiffness: 420, damping: 36 };
const DOUX = { duration: 0.32, ease: [0.22, 0.61, 0.36, 1] };
// Une entrée rend la main au CSS à la fin (survols, états) ; une sortie garde son dernier état jusqu'à disparaître.
function anim(el, images, options = DOUX, sortie = false) {
  const cibles = typeof el === "string" ? [...document.querySelectorAll(el)] : el && el.length !== undefined ? [...el] : el ? [el] : [];
  if (!MO || CALME || !cibles.length) return null;
  try {
    const a = MO.animate(cibles, images, options);
    if (!sortie && a && a.then) a.then(() => cibles.forEach((c) => { c.style.transform = ""; c.style.opacity = ""; }));
    return a;
  } catch (e) { return null; }
}
let aFondre = "", attenteQ;
const fondre = (sel) => { aFondre = sel; };
function rejouerFondu() { if (aFondre) { anim(aFondre, { opacity: [0, 1] }, { duration: 0.26, ease: "easeOut" }); aFondre = ""; } }
const echelonne = (pas, depart = 0) => (MO && MO.stagger ? MO.stagger(pas, { startDelay: depart }) : 0);

const TAUX = { CHF: 1, EUR: 0.9244, AED: 0.22854 };
const SITES = [["geneve", "Genève"], ["dubai", "Dubaï"], ["marbella", "Marbella"]];
const NOM_SITE = Object.fromEntries(SITES);
const DEVISE_SITE = { geneve: "CHF", dubai: "AED", marbella: "EUR" };
// Les adresses publiques des biens, comme l'ancienne gestion (siteDuBien) : le domaine de chaque site, que /donnees
// envoie avec les annonces (charger).
const LIEN_SITE = {};
const GROUPES = { "Villa": "Villas", "Maison": "Villas", "Chalet": "Villas", "Maison individuelle": "Villas", "Maison de ville": "Villas", "Château": "Villas", "Propriété de campagne": "Villas", "Appartement": "Appartements", "Appartement terrasse": "Appartements", "Duplex": "Appartements", "Studio": "Appartements", "Attique": "Attiques", "Duplex en attique": "Attiques", "Immeuble": "Immeubles", "Terrain": "Terrains", "Bureau": "Bureaux" };
// Les types les plus courants d'abord : maisons, appartements, immeubles et terrains se voient sans dérouler (Greg, 22.11.2026).
const TYPES = [...new Set(["Villa", "Maison", "Chalet", "Appartement", "Attique", "Immeuble", "Terrain", ...Object.keys(GROUPES)])];
const PERIODES = ["mois", "semaine", "jour", "an"];
const STATUTS = { enligne: "En ligne", privee: "Privée", masquee: "Masquée", archivee: "Archivée", acompleter: "Sans photo" };
// Les deux onglets du menu de gauche qui montrent directement ces biens (Greg, 22.11.2026).
const ONGLETS_STATUT = [["masquee", "Masqués"], ["archivee", "Archivés"]];
// L'onglet est posé par le menu seulement : le filtre « Visibilité » d'un site ne l'allume pas (relecture du 22.11.2026).
const estOngletStatut = () => !!S.onglet && S.statut === S.onglet;

// Les données vivantes : remplies par charger(), tenues à jour après chaque enregistrement.
const BIENS = [];
const RECHERCHES = [];
// Les partenaires de Greg (vocal du 09.12.2026) : un carnet à part des clients, sous Contacts.
const PARTENAIRES = [];
let LIEUX = { geneve: [], dubai: [], marbella: [] };
const REGLAGES = { sites: { geneve: { ouvert: true, mdp: "", commun: true }, dubai: { ouvert: true, mdp: "", commun: true }, marbella: { ouvert: true, mdp: "", commun: true } }, cadenas: "", lus: false, admin: false, verrous: { geneve: false, dubai: false, marbella: false } };
const MOI = { role: "", via: "" };
// Les modules allumés de ce client (gestion/modules.mjs), que /donnees dit à charger(). Un écran, une entrée du menu ou
// un appel d'un module éteint ne se font pas. Avant la réponse, un module à scripts compte comme allumé si ses scripts
// sont là : le déploiement n'envoie que ceux des modules allumés (scripts/site-config.mjs).
let MODULES = null;
const SCRIPTS_CHARGES = { sites: () => typeof vueAcces === "function", match: () => typeof vueMatch === "function", notes: () => typeof window.vueNotes === "function",
  dictee: () => !!window.Dictee, "fiche-pdf": () => typeof window.vueFiches === "function", alix: () => typeof vueParametres === "function",
  "alix-panneau": () => !!window.AlixPanneau, apparence: () => !!window.Apparence, envois: () => typeof vueEnvois === "function",
  "envoi-match": () => typeof ligneEnvoiMatch === "function" };
const allume = (m) => (MODULES ? MODULES.has(m) : SCRIPTS_CHARGES[m] ? SCRIPTS_CHARGES[m]() : true);

// Genève par défaut, à la connexion comme à chaque retour sur la gestion (Julien, 19.11.2026). Recharger la page rend
// l'écran où l'on était (revue du 23.12.2026, historique.js). `avantQ` : les filtres d'avant une recherche ; `carnets` :
// les clients et les partenaires sont lus.
const S = { vue: "portefeuille", site: "geneve", groupe: "Tous", lieu: "", trans: "", statut: "", tri: "recent", prix: "", surface: "", affichage: "liste", onglet: "", q: "", avantQ: null, bien: null, photo: 0, langue: "fr", ouverte: null, depuis: null, alix: "jour", form: null, sale: false, pret: false, carnets: false, ouverts: new Set(), yDepuis: 0, contacts: { q: "", filtre: "", n: 30, tri: "recent", nBiens: 30, y: 0, depuisMatch: null, depuisEnvois: null, depuisBien: null }, partenaires: { q: "", n: 30, tri: "recent", ouvert: null, y: 0 }, match: { bien: null, traites: false, ouvert: false } };
// Un écran tactile (téléphone, iPad) : on y touche au lieu de glisser à la souris.
const TACTILE = matchMedia("(pointer: coarse)").matches;

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const plat = (t) => String(t || "").replace(/œ/gi, "oe").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const milliers = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "’");
const prixTexte = (b) => b.montant == null ? "Prix sur demande" : b.devise + " " + milliers(b.montant) + (b.transaction === "location" && b.periode ? " par " + b.periode : "");
const lieu = (b) => b.site === "geneve" ? b.commune : (b.quartier || b.commune);
// La commune est écrite sous le titre : en tête du titre (« Collonges Bellerive Villa familiale… », « Genève –
// Appartement… »), elle se répète, et la ligne du téléphone la coupe. Rend où commence le reste du titre, 0 si la commune
// n'est pas en tête ou fait partie d'un nom propre (« Marbella Club Villa »).
const racineMot = (m) => plat(m).replace(/s$/, "");
const GENRES_BIEN = /^(villa|appartement|maison|propri[ée]t[ée]|demeure|attique|duplex|triplex|penthouse|studio|loft|chalet|ch[âa]teau|domaine|immeuble|bureaux?|terrain)/i;
function communeEnTete(titre, commune) {
  const mots = String(commune || "").match(/[\p{L}\d]+/gu) || [];
  let reste = titre;
  for (const mot of mots) {
    const m = reste.match(/^[\s-]*([\p{L}\d]+)/u);
    if (!m || racineMot(m[1]) !== racineMot(mot)) return 0;
    reste = reste.slice(m[0].length);
  }
  const suite = reste.replace(/^(\s+[–—-]\s+|\s*[:,|]\s*|\s+)/, "");
  return mots.length && suite && (GENRES_BIEN.test(suite) || /^(\s+[–—-]\s|\s*[:,|])/.test(reste)) ? titre.length - suite.length : 0;
}
const lieuFiltre = (b) => S.site === "tous" ? b.commune : lieu(b);
const vignette = (b) => b.photos[0] ? (b.photos[0].vignette || b.photos[0].src) : "";
const bienDe = (slug) => BIENS.find((b) => b.slug === slug);
// Le mot de passe à donner pour un bien : celui d'un bien privé, sinon celui du verrou, si son site est verrouillé ou si
// le bien est bloqué pour un accès qui l'ouvre avec ce mot de passe (`reserves` de GET /acces, 09.12.2026).
const motDePasseDe = (b) => b.statut === "privee" ? b.motDePasse || "" : ((REGLAGES.verrous[b.site] || b.reserve) && b.cle) || "";
const famille = (t) => /appartement|attique|duplex|studio|loft/i.test(t) ? "appartement" : /terrain/i.test(t) ? "terrain" : /bureau/i.test(t) ? "bureau" : /immeuble/i.test(t) ? "immeuble" : "maison";
// Un mot de passe simple, facile à dicter, comme Alix (alix/src/acces.js) : un mot et quatre chiffres.
const MOTS = ["Leman", "Cedre", "Rive", "Jura", "Saleve", "Bise", "Voile", "Phare", "Iris", "Ambre", "Opale", "Saphir", "Topaze", "Azur", "Nacre", "Perle",
  "Chene", "Erable", "Tilleul", "Olivier", "Lavande", "Glycine", "Riviera", "Lavaux", "Coteau", "Verger", "Jardin", "Terrasse", "Horizon", "Aurore", "Zenith", "Boreal"];
const genererMdp = () => { const v = crypto.getRandomValues(new Uint32Array(2)); return MOTS[v[0] % MOTS.length] + "-" + String(v[1] % 10000).padStart(4, "0"); };
const etatPuce = (b, cls = "") => b.statut === "enligne" ? "" : `<span class="puce p-${b.statut} ${cls}">${STATUTS[b.statut]}</span>`;
// Une photo de carte, de liste ou de vignette : chargée quand elle approche de l'écran, décodée hors du fil principal,
// puis montrée en fondu (une photo déjà en mémoire s'affiche tout de suite, sans fondu : rien ne clignote au filtre).
const photo = (src, tot = false) => src ? `<img class="photo" src="${esc(src)}" alt="" draggable="false" decoding="async"${tot ? ' fetchpriority="high"' : ' loading="lazy"'}>` : "";
// Après un dessin : une photo déjà là s'affiche sans fondu ; les autres se montrent à leur arrivée (evenements.js).
const marquerPhotos = (racine) => racine.querySelectorAll("img.photo:not(.chargee)").forEach((i) => { if (i.complete && i.naturalWidth) i.classList.add("chargee", "deja"); });
// La fiche : les photos voisines se chargent d'avance, la suivante s'affiche sans attente.
function prechargerVoisines() {
  const b = S.vue === "fiche" && bienDe(S.bien);
  if (!b || b.photos.length < 2) return;
  const n = b.photos.length;
  [1, -1, 2].forEach((d) => { const p = b.photos[(S.photo + d + n) % n]; if (p) new Image().src = p.src; });
}
// Une case à cocher (app.css, .case) : data-a, data-v et data-k disent son geste, comme sur un bouton ; `el.checked` donne
// déjà le choix. Un geste qui demande une confirmation annule le clic : la case garde l'état en place.
const caseA = (a, v, k, mis, id = "") => `<input type="checkbox" class="case"${id && ` id="${id}"`} data-a="${a}" data-v="${v}" data-k="${esc(k)}"${mis ? " checked" : ""}>`;
const caseL = (a, v, k, mis, l) => `<label>${caseA(a, v, k, mis)}<span>${l}</span></label>`;
// Le serveur refuse : la case revient à ce qui est enregistré.
const caseSuit = (el, envoi) => envoi.catch((e) => { if (el?.type === "checkbox") el.checked = !el.checked; throw e; });
const pluriel = (n, un, plusieurs) => n + " " + (n > 1 ? plusieurs : un);
const options = (val, liste) => liste.map(([v, t]) => `<option value="${esc(v)}"${val === v ? " selected" : ""}>${esc(t)}</option>`).join("");

/* Une annonce du site dans la forme de l'écran. */
const nombre = (t) => { const m = /\d[\d’'\s]*/.exec(String(t || "")); const n = m ? parseInt(m[0].replace(/\D/g, ""), 10) : NaN; return Number.isFinite(n) ? n : null; };
const detail = (a, ...cles) => { for (const k of cles) { const l = (a.details || []).find((d) => d[0] === k); if (l) return l[1]; } return ""; };
// « Oui », « Non » ou une surface (« 80 m² », un oui) : { v: "oui" | "non" | "", m2: nombre ou null }.
const ouiNonDe = (t) => { const x = String(t || "").trim(); return !x ? { v: "", m2: null } : /^non\b/i.test(x) ? { v: "non", m2: null } : { v: "oui", m2: /m²/.test(x) ? nombre(x) : null }; };
const siteDe = (a) => a.localite_slug === "marbella" ? "marbella" : a.localite_slug === "dubai" ? "dubai" : "geneve";
const blocsEn = (d) => Array.isArray(d) ? d : [];
function bienDepuis(a, prive = {}, mdp = "") {
  const site = siteDe(a);
  const prix = String(a.prix || "");
  const photos = (a.photos || []).map(([f, legende], i) => ({ id: f, src: "images/" + encodeURIComponent(f), vignette: i === 0 && a.carte ? "images/" + encodeURIComponent(a.carte) : null, legende: legende || "", legendeEn: a.en?.photos?.[i] || "" }));
  return {
    slug: a.slug, site, titre: a.titre || "", commune: a.localite || "", quartier: detail(a, "Quartier"), adresse: a.adresse || "",
    type: a.categorie || "", transaction: a.transaction === "location" ? "location" : "vente",
    montant: /\d/.test(prix) ? nombre(prix.split("/")[0]) : null,
    devise: /^(EUR|AED)/.exec(prix)?.[1] || (/^CHF/.test(prix) ? "CHF" : DEVISE_SITE[site]),
    periode: /\/(mois|semaine|jour|an)/.exec(prix)?.[1] || "",
    ref: a.reference || "", accroche: a.accroche || "", description: Array.isArray(a.description) ? a.description : [],
    // L'anglais de l'annonce (fiche bilingue, V2.5.0) : ses textes, l'origine de chaque passage (« auto » traduit,
    // « main » écrit à la main) et les passages écrits à la main dont le français a changé depuis (`revoir`).
    en: { titre: a.en?.titre || "", accroche: a.en?.accroche || "", description: blocsEn(a.en?.description),
      origine: a.en?.origine || {}, revoir: a.en?.revoir || {} },
    langueOrigine: a.langueOrigine === "en" ? "en" : "fr",
    surface: nombre(detail(a, "Surface habitable")), terrain: nombre(detail(a, "Surface du terrain")), pieces: nombre(detail(a, "Pièces")),
    chambres: nombre(detail(a, "Chambres")), sdb: nombre(detail(a, "Salles de bains")), parkings: nombre(detail(a, "Parkings", "Places de parc")),
    // « Étages » garde son libellé : un duplex (« 4ᵉ et 5ᵉ ») ou, sur une villa, le nombre de niveaux.
    etage: detail(a, "Étage", "Étages"), etageLibelle: (a.details || []).some((d) => d[0] === "Étage") ? "Étage" : "Étages",
    // Le bâtiment (Greg, 21.12.2026) : « Type de chauffage » et « Surface des terrasses », écrits ainsi sur d'anciennes annonces,
    // se lisent comme « Chauffage » et « Surface de la terrasse » (bien.mjs les remplace à l'enregistrement).
    annee: nombre(detail(a, "Année de construction")), renovation: nombre(detail(a, "Année de rénovation")),
    chauffage: detail(a, "Chauffage", "Type de chauffage"), energie: detail(a, "Énergie"),
    utile: nombre(detail(a, "Surface utile")), terrasse: nombre(detail(a, "Surface de la terrasse", "Surface des terrasses")),
    ascenseur: ouiNonDe(detail(a, "Ascenseur")), appartement: ouiNonDe(detail(a, "Appartement indépendant")), dependance: ouiNonDe(detail(a, "Dépendance")),
    photos,
    // Un document public : [fichier, titre, genre] (« PDF », « Photo », « Word »…) ; sans genre, il suit l'extension (vues.js).
    // Le titre anglais d'un document ou d'une vidéo est à la même place dans en.documents, en.videos.
    pdf: (a.documents || []).map(([fichier, titre, genre], i) => ({ fichier, titre: titre || "Documentation", genre: genre || "", titreEn: a.en?.documents?.[i] || "" })),
    videos: (a.videos || []).map(([fichier, titre], i) => ({ fichier, titre: titre || "Vidéo", titreEn: a.en?.videos?.[i] || "" })),
    proprietaire: { nom: "", tel: "", email: "", adresse: "", note: "", ...(prive.proprietaire || {}), ...(prive.proprietaire?.telephone ? { tel: prive.proprietaire.telephone } : {}) },
    partage: { mode: "direct", agence: "", agent: "", ...(prive.partage || {}) },
    commission: prive.commission ?? null,
    // L'ordre d'ajout : la date posée à la création, sinon la place dans la donnée (les plus anciens d'abord).
    ajoutee: a.ajoutee || "", ordre: 0,
    motDePasse: mdp || "",
    statut: a.archivee ? "archivee" : a.masquee ? "masquee" : !photos.length ? "acompleter" : a.prive ? "privee" : "enligne",
    courtier: a.courtier,
  };
}
// Remplace un bien après un enregistrement, en gardant ce que le serveur ne renvoie pas (propriétaire, mot de passe).
function remplacerBien(annonce) {
  const i = BIENS.findIndex((b) => b.slug === annonce.slug), avant = BIENS[i];
  const neuf = bienDepuis(annonce, avant ? { proprietaire: avant.proprietaire, partage: avant.partage, commission: avant.commission } : {}, avant ? avant.motDePasse : "");
  if (avant) Object.assign(neuf, { recherches: avant.recherches, ordre: avant.ordre, cle: avant.cle, reserve: avant.reserve, internes: avant.internes, envois: avant.envois, envoisVideos: avant.envoisVideos });
  else neuf.ordre = Math.max(0, ...BIENS.map((b) => b.ordre)) + 1;
  if (i >= 0) BIENS[i] = neuf; else BIENS.unshift(neuf);
  return neuf;
}
// Une recherche du serveur (gestion/clients.mjs) dans la forme de l'écran.
const TYPE_NOM = { appartement: "appartement", villa: "villa", maison: "maison", chalet: "chalet", terrain: "terrain", immeuble: "immeuble", hotel: "hôtel", bureau: "bureau" };
const STATUT_NOM = { active: "Active", "en-attente": "En attente", suspendue: "Suspendue", conclue: "Conclue" };
const rechercheDepuis = (r) => ({
  id: r.id, cree: r.cree || "", nom: [r.client?.prenom, r.client?.nom].filter(Boolean).join(" "), transaction: r.criteres?.transaction || "vente",
  lieux: [...(r.criteres?.communes || []), ...(r.criteres?.quartiers || [])],
  type: (r.criteres?.types || []).map((t) => TYPE_NOM[t] || t).join(" ou "), min: r.criteres?.budgetMin || null,
  max: r.criteres?.budgetMax || null, ideal: r.criteres?.budgetIdeal || null,
  devise: r.criteres?.devise || "CHF", periode: r.criteres?.periode || "", chambres: r.criteres?.chambres || null, chambresMax: r.criteres?.chambresMax || null,
  statut: r.suivi?.statut || "active", relance: r.suivi?.relance || null, envois: r.envois || [],
  biens: r.tousLesBiens || r.biens || [], brut: r,
});
// « 1er décembre 2026 » d'une date « 2026-12-01 », sans coupure de ligne (espaces insécables).
const dateLongue = (d) => { const [a, m, j] = d.split("-").map(Number); return `${j === 1 ? "1er" : j}\u00a0${["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"][m - 1]}\u00a0${a}`; };

// Les contacts, concept A (Julien, 22.11.2026) : une ligne par contact, une phrase courte, la relance.
const MOIS_COURTS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const dateCourte = (d) => { const [, m, j] = d.split("-").map(Number); return `${j === 1 ? "1er" : j} ${MOIS_COURTS[m - 1]}`; };
const jourGeneve = (decalage = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date(Date.now() + decalage * 864e5));
// À relancer : une relance dans les sept jours (ou passée), sur un contact qui n'est ni conclu ni suspendu.
const aRelancer = (r) => !!r.relance && r.relance <= jourGeneve(7) && !["conclue", "suspendue"].includes(r.statut);
const montantCourt = (n, devise) => (n >= 1000000 ? `${enM(n)} M ${devise}` : `${milliers(n)} ${devise}`);
// « Villa à Cologny, 9 M CHF » ; « Location à Champel, 8 000 CHF ».
function phraseContact(r) {
  const c = r.brut?.criteres || {}, t = (c.types || [])[0], lieu = r.lieux[0];
  const quoi = r.transaction === "location" ? "Location" : t ? (TYPE_NOM[t] || t)[0].toUpperCase() + (TYPE_NOM[t] || t).slice(1) : "Achat";
  const budget = r.max ? montantCourt(r.max, r.devise) : r.ideal ? montantCourt(r.ideal, r.devise) : "";
  // Sans critère (un client entré par les Envois), rien : « Achat » seul ne dirait rien de vrai.
  if (quoi === "Achat" && !lieu && !budget) return "";
  return [quoi + (lieu ? " à " + lieu : ""), budget].filter(Boolean).join(", ");
}
const FILTRES_CONTACTS = [["relancer", "À relancer"], ["active", "Actifs"], ["en-attente", "En attente"], ["suspendue", "Suspendus"], ["conclue", "Conclus"]];
const dansFiltre = (r, f) => (f === "relancer" ? aRelancer(r) : r.statut === f);
// Le filtre de départ : « À relancer » s'il y en a, sinon les actifs.
const filtreContacts = () => S.contacts.filtre || (RECHERCHES.some(aRelancer) ? "relancer" : "active");
// Un numéro se cherche comme il se tape : « 079 412 », « +41 79 412 », « 0041 79 », avec ou sans espaces ni « (0) » ; un
// numéro étranger aussi au format de son pays (« 06 12 34 » pour « +33 6 12 34 56 78 »).
function aLeNumero(tel, q) {
  if (!/^[\d\s+().\/-]+$/.test(q)) return false;
  const chiffres = (t) => String(t || "").replace(/\(0\)/g, "").replace(/\D/g, "").replace(/^00/, ""), d = chiffres(tel), c = chiffres(q);
  if (/^0\d{4}/.test(c) && d.includes(c.slice(1))) return true;
  return c.length >= 3 && [d, d.startsWith("41") ? "0" + d.slice(2) : "", d.startsWith("0") ? "41" + d.slice(1) : ""].some((n) => n.includes(c));
}
function contactsVisibles() {
  const q = plat(S.contacts.q.trim()), f = filtreContacts();
  const liste = RECHERCHES.filter((r) => { const c = r.brut?.client || {};
    return q ? plat([r.nom, r.lieux.join(" "), phraseContact(r), c.email, c.apporteur, ...r.envois.map((e) => e.reference)].join(" ")).includes(q) || aLeNumero(c.telephone, q) : dansFiltre(r, f); });
  // « À relancer » : la relance la plus proche d'abord, quel que soit le tri (la vue de travail du jour). Ailleurs, le
  // dernier ajouté d'abord (Greg, 09.12.2026), ou le nom seul.
  const parNom = (a, b) => a.nom.localeCompare(b.nom, "fr");
  if (!q && f === "relancer") return liste.sort((a, b) => (a.relance || "9999").localeCompare(b.relance || "9999") || parNom(a, b));
  if (S.contacts.tri === "recent") return liste.sort((a, b) => b.cree.localeCompare(a.cree) || parNom(a, b));
  return liste.sort(parNom);
}
// Un partenaire du serveur (gestion/partenaires.mjs) : son nom affiché, prénom et nom, sinon sa société.
const partenaireDepuis = (p) => ({ ...p, affiche: [p.prenom, p.nom].filter(Boolean).join(" ") || p.societe || "" });
// La recherche par nom, société, e-mail ou téléphone ; le dernier ajouté d'abord, ou l'ordre alphabétique, comme les clients.
function partenairesVisibles() {
  const q = plat(S.partenaires.q.trim());
  const liste = PARTENAIRES.filter((p) => !q || plat([p.prenom, p.nom, p.societe, p.email].join(" ")).includes(q) || aLeNumero(p.telephone, q));
  const parNom = (a, b) => a.affiche.localeCompare(b.affiche, "fr");
  return liste.sort(S.partenaires.tri === "recent" ? (a, b) => b.cree.localeCompare(a.cree) || parNom(a, b) : parNom);
}
// Une recherche correspond-elle à un bien ? Le serveur en décide (règle « plus ou moins », vitrine.mjs). Sur une fiche,
// la liste complète des recherches qui veulent ce bien (recherchesDuBien) ; sinon les biens de chaque recherche (/clients).
const correspond = (r, b) => (b.recherches ? b.recherches.includes(r.id) : (r.biens || []).includes(b.slug));
function recherchesDuBien(slug) {
  API.prive(slug).then((r) => {
    const b = bienDe(slug);
    if (!b) return;
    b.recherches = (r.recherches || []).map((x) => x.id);
    if (r.proprietaire) b.proprietaire = { nom: "", email: "", adresse: "", note: "", ...r.proprietaire, tel: r.proprietaire.telephone || "" };
    if (r.partage) b.partage = { mode: "direct", agence: "", agent: "", ...r.partage };
    if ("commission" in r) b.commission = r.commission;
    // Les documents internes du bien (gestion seulement), comme le propriétaire : panneau Documents, groupe « Interne ».
    if (Array.isArray(r.pieces)) b.internes = r.pieces;
    if (S.vue === "fiche" && S.bien === slug && $("#voile").hidden) { fondre(".cote"); rendreGarder(); }
  }).catch(() => {});
}
const enM = (n) => milliers(+(n / 1000000).toFixed(2)).replace(".", ",");
function criteres(r) {
  const budget = r.min >= 1000000 && r.max >= 1000000 ? `${r.devise} ${enM(r.min)} à ${enM(r.max)} millions` : r.min && r.max ? `${r.devise} ${milliers(r.min)} à ${milliers(r.max)}` : r.max ? `jusqu’à ${r.devise} ${milliers(r.max)}` : r.min ? `dès ${r.devise} ${milliers(r.min)}` : "";
  return [r.transaction === "vente" ? "Achat" : "Location", r.lieux.join(" ou "), r.type, budget + (budget && r.periode ? " par " + r.periode : ""), chambresPhrase(r.chambres, r.chambresMax)].filter(Boolean).join(", ");
}
// « 5 chambres », « 5 à 6 chambres » (Greg, 21.12.2026), « jusqu’à 3 chambres ».
const chambresPhrase = (min, max) => (min && max ? `${min} à ${max} chambres` : max ? "jusqu’à " + pluriel(max, "chambre", "chambres") : min ? min + " chambres" : "");

/* Le chargement : les annonces d'abord (l'écran s'affiche), puis les accès, les clients et la liste des lieux. */
async function charger() {
  const d = await API.donnees();
  Object.assign(MOI, d.moi || {});
  if (Array.isArray(d.client?.modules)) MODULES = new Set(d.client.modules);
  for (const s of d.client?.sites || []) {
    LIEN_SITE[s.cle] = "https://" + s.domaine + "/property/";
    DOMAINES[s.cle] = s.domaine_affiche || s.domaine;
  }
  BROUILLON.purger();
  BROUILLON.ouvrir();
  REGLAGES.admin = MOI.role === "admin" && MOI.via !== "alix";
  // Les affichées viennent dans l'ordre de la donnée (la dernière ajoutée à la fin), puis les masquées.
  BIENS.splice(0, BIENS.length, ...d.annonces.map((a, i) => Object.assign(bienDepuis(a), { ordre: a.masquee ? i - d.annonces.length : i })));
  S.pret = true;
  reprendrePage();
  rendre();
  reprendreHauteur();
  const [acces, clients, lieux, alix, partenaires] = await Promise.all([
    allume("sites") ? API.acces().catch(() => null) : null, allume("contacts") ? API.clients().catch(() => null) : null,
    fetch("app/lieux.json", { credentials: "same-origin" }).then((r) => r.json()).catch(() => null),
    REGLAGES.admin && allume("alix") ? API.reglagesAlix().catch(() => null) : null, allume("contacts") ? API.partenaires().catch(() => null) : null,
    allume("match") ? chargerMatch() : null,
  ]);
  if (partenaires) PARTENAIRES.splice(0, PARTENAIRES.length, ...(partenaires.partenaires || []).map(partenaireDepuis));
  if (alix) lireParametres(alix.reglages);
  if (lieux) LIEUX = lieux;
  if (acces) lireAccesBiens(acces);
  if (acces) {
    BIENS.forEach((b) => { b.motDePasse = acces.biens?.[b.slug] || ""; b.cle = acces.cles?.[b.slug] || ""; });
    if (acces.verrous) Object.assign(REGLAGES.verrous, acces.verrous);
    if (acces.portes) for (const s of Object.keys(REGLAGES.sites)) { const p = acces.portes[s]; if (p) REGLAGES.sites[s] = { ouvert: !p.actif, mdp: p.motDePasse || "", commun: p.commun !== false }; }
    REGLAGES.cadenas = acces.cadenas || "";
    REGLAGES.lus = true;
  }
  if (clients) {
    BIENS.forEach((b) => { const p = clients.biens?.[b.slug]; if (p) { if (p.proprietaire) b.proprietaire = { nom: "", email: "", adresse: "", note: "", ...p.proprietaire, tel: p.proprietaire.telephone || "" }; if (p.partage) b.partage = { mode: "direct", agence: "", agent: "", ...p.partage }; b.commission = p.commission ?? null; } });
    RECHERCHES.splice(0, RECHERCHES.length, ...(clients.recherches || []).map(rechercheDepuis));
  }
  S.carnets = true;
  // Le portefeuille ne montre rien de ce qui vient d'arriver, hors le nombre de recherches : on ne redessine que le menu,
  // pour ne pas faire clignoter les cartes juste après l'arrivée.
  if (S.vue === "portefeuille") rendreNav(); else rendreGarder();
  reprendreHauteur(true);
}

// Les mots de passe des biens servent une fois (Greg, 22.11.2026) : un client qui ouvre un bien brûle le sien, et le
// serveur en crée un neuf à la lecture suivante. En revenant sur la gestion (onglet, application), on les relit ; la
// page ne se redessine que si l'un d'eux a changé.
function lireAccesBiens(acces) {
  let change = false;
  const reserves = new Set(acces.reserves || []);
  BIENS.forEach((b) => { const c = acces.cles?.[b.slug] || "", r = reserves.has(b.slug); if (b.cle !== c || !!b.reserve !== r) { b.cle = c; b.reserve = r; change = true; } });
  if (acces.verrous) for (const [s, v] of Object.entries(acces.verrous)) { if (REGLAGES.verrous[s] !== v) { REGLAGES.verrous[s] = v; change = true; } }
  return change;
}
let relectureAcces = 0;
function relireAcces() {
  if (!S.pret || document.hidden || !allume("sites") || Date.now() - relectureAcces < 15000) return;
  relectureAcces = Date.now();
  API.acces().then((acces) => { if (acces && lireAccesBiens(acces) && !document.querySelector("#voile:not([hidden])")) rendreGarder(); }).catch(() => {});
}
window.addEventListener("focus", relireAcces);
document.addEventListener("visibilitychange", relireAcces);

// Le téléphone (formulaires du propriétaire d'un bien et des paramètres d'Alix, journal d'Alix) : au socle, pour que le
// formulaire d'un bien ne dépende pas du module alix (app/parametres.js).
// Un numéro de téléphone gardé s'il a assez de chiffres, écrit avec son indicatif.
const telephone = (t) => {
  const c = String(t).replace(/[^\d+]/g, ""), n = (c.startsWith("+") ? c.slice(1) : c.replace(/^00/, "")).replace(/\D/g, "");
  if (n.length < 8) return "";
  const m = /^41(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(n) || /^33(\d)(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(n) || /^34(\d{3})(\d{3})(\d{3})$/.exec(n) || /^971(\d{2})(\d{3})(\d{4})$/.exec(n);
  return m ? "+" + n.slice(0, n.length - m.slice(1).join("").length) + " " + m.slice(1).join(" ") : "+" + n;
};
// Un téléphone écrit à la main, tel qu'il se lit : remis en forme avec son indicatif (+ ou 00) seulement ; un numéro
// national, ou plusieurs dans le champ, reste tel quel.
const telephoneLu = (t) => {
  const brut = String(t || "").trim(), n = brut.replace(/\(0\)/g, "");
  return (/^(\+|00)/.test(n) && n.replace(/\D/g, "").replace(/^00/, "").length <= 15 && !/[a-z/;,]/i.test(n) && telephone(n)) || brut;
};
// Les indicatifs : la Suisse et ses pays frontaliers en haut, puis les pays de Greg et de ses clients.
const INDICATIFS = [["41", "Suisse"], ["33", "France"], ["39", "Italie"], ["49", "Allemagne"], ["43", "Autriche"], ["423", "Liechtenstein"],
  ["34", "Espagne"], ["971", "Émirats arabes unis"], ["44", "Royaume-Uni"], ["32", "Belgique"], ["352", "Luxembourg"], ["377", "Monaco"], ["31", "Pays-Bas"],
  ["351", "Portugal"], ["1", "États-Unis et Canada"], ["966", "Arabie saoudite"], ["974", "Qatar"], ["965", "Koweït"], ["973", "Bahreïn"], ["968", "Oman"],
  ["90", "Turquie"], ["7", "Russie"], ["380", "Ukraine"], ["48", "Pologne"], ["46", "Suède"], ["47", "Norvège"], ["45", "Danemark"], ["30", "Grèce"],
  ["972", "Israël"], ["20", "Égypte"], ["212", "Maroc"], ["91", "Inde"], ["86", "Chine"], ["852", "Hong Kong"], ["65", "Singapour"], ["61", "Australie"], ["55", "Brésil"]];
// Un téléphone : l'indicatif du pays puis le numéro ; un numéro déjà connu est repris avec son indicatif.
function champTel(id, label = "Téléphone WhatsApp", valeur = "") {
  const n = String(valeur).replace(/[^\d]/g, "");
  const code = valeur ? (INDICATIFS.map((x) => x[0]).sort((a, b) => b.length - a.length).find((c) => n.startsWith(c)) || "41") : "41";
  const reste = valeur ? telephone("+" + n).slice(code.length + 1).trim() : "";
  return `<div class="champ c2"><label for="${id}-code">Indicatif</label><select class="saisie" id="${id}-code">${INDICATIFS.map(([c, p]) => `<option value="${c}"${c === code ? " selected" : ""}>${p} +${c}</option>`).join("")}</select></div>
  <div class="champ c2"><label for="${id}">${label}</label><input class="saisie num" id="${id}" inputmode="tel" value="${esc(reste)}"></div>`;
}
const telDe = (id) => { const n = $("#" + id).value.replace(/\D/g, "").replace(/^0+/, ""); return n ? telephone("+" + $("#" + id + "-code").value + n) : ""; };
