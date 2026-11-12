// La fiche d'une annonce, prête à mettre en page — pour le PDF qu'Alix
// compose et envoie sur WhatsApp (Worker fourseasons-alix, alix/src/fiche/pdf.js).
//
// Importé par gestion/actions.mjs, jamais servi. Le site fournit les mots,
// Alix la mise en page : la fiche dit ici ce que la page du bien dit, dans
// la langue demandée, avec les traductions du site lui-même — celles de
// l'annonce (clé « en ») et celles du châssis (config/myproperties-chassis.json),
// comme le fait myproperties-anglais.py pour le miroir anglais.
//
// Un mandat off-market garde sa discrétion : la commune seule, « adresse sur
// demande », et la mention de confidentialité des fiches de Grégory.

// Les pictogrammes du site et leur nom (cf. ICONES de myproperties-annonces.py).
export const ICONES = {
  "air-conditioner": "Climatisation", "cable-tv": "Télévision", "chimney": "Cheminée",
  "dish-washer": "Lave-vaisselle", "elevator": "Ascenseur", "fire-extinguisher": "Extincteur",
  "garage": "Garage", "garden": "Jardin", "grill": "Barbecue", "gym": "Salle de sport",
  "heater": "Chauffage", "internet": "Internet", "iron": "Buanderie", "kids-zone": "Espace enfants",
  "kitchen": "Cuisine", "laundry": "Buanderie", "lockpad": "Portail sécurisé", "microwave": "Micro-ondes",
  "pet-friendly": "Animaux acceptés", "pool": "Piscine", "refrigerator": "Réfrigérateur",
  "security-cameras": "Vidéosurveillance", "smoking-area": "Espace fumeurs", "sports-fields": "Terrain de sport",
};

// Les quatre chiffres clés de la fiche, dans l'ordre du modèle, puis de quoi
// compléter quand l'un manque (un terrain n'a ni chambres ni salles de bains).
const CHIFFRES = ["Surface habitable", "Chambres", "Salles de bains", "Pièces", "Surface du terrain", "Parkings"];

const MOTS = {
  fr: { adresseSurDemande: "adresse sur demande", confidentiel: "Document confidentiel, mandat off-market", sur: "Prix sur demande" },
  en: { adresseSurDemande: "address on request", confidentiel: "Confidential document, off-market mandate", sur: "Price on request" },
};

/** Le châssis aplati en une table français → anglais. */
export function tableChassis(chassis) {
  const table = {};
  for (const [cle, rubrique] of Object.entries(chassis || {})) {
    if (!cle.startsWith("_") && rubrique && typeof rubrique === "object") Object.assign(table, rubrique);
  }
  return table;
}

/**
 * La fiche d'une annonce dans une langue (« fr » ou « en »). `contact` : le
 * courtier dont la fiche portera les coordonnées, s'il y en a.
 */
export function ficheDe(annonce, { langue = "fr", chassis = {}, communes = {}, contact = null } = {}) {
  const en = langue === "en";
  const t = en ? tableChassis(chassis) : {};
  const tr = (v) => (en ? t[v] ?? v : v);
  const a = en ? annonce.en || {} : annonce;
  const mots = MOTS[en ? "en" : "fr"];
  const commune = en ? communes[annonce.localite] ?? annonce.localite : annonce.localite;

  // Le tableau des détails, comme sur la page : la valeur anglaise de
  // l'annonce si elle en a une, sinon celle du châssis.
  const valeursEn = (annonce.en || {}).details || [];
  const details = (annonce.details || []).map(([l, v], i) => [tr(l), en ? valeursEn[i] || tr(v) : v]);
  const parLibelle = Object.fromEntries((annonce.details || []).map(([l], i) => [l, details[i][1]]));

  const chiffres = [];
  for (const l of CHIFFRES) {
    if (chiffres.length === 4) break;
    if (parLibelle[l] != null && parLibelle[l] !== "") chiffres.push({ libelle: tr(l), valeur: parLibelle[l] });
  }

  const prive = !!annonce.prive;
  return {
    langue: en ? "en" : "fr",
    titre: a.titre || annonce.titre,
    adresse: prive ? `${commune}, ${mots.adresseSurDemande}` : a.adresse || annonce.adresse,
    confidentiel: prive ? mots.confidentiel : null,
    prix: en ? (annonce.en || {}).prix || tr(annonce.prix) : annonce.prix,
    accroche: a.accroche || annonce.accroche,
    description: a.description || annonce.description || [],
    chiffres,
    details,
    equipements: [...new Set((annonce.equipements || []).map((e) => ICONES[e]).filter(Boolean))].map(tr),
    reference: annonce.reference || null,
    // La première photo fait la couverture. Les chemins se lisent sous la
    // gestion, avec la même session (ou la même clé) que cette fiche.
    photos: (annonce.photos || []).map(([f]) => `/gestion/images/${encodeURIComponent(f)}`),
    contact: contact && {
      nom: contact.nom,
      fonction: (en ? (contact.en || {}).fonction : contact.fonction) || contact.fonction || "",
      email: contact.email || "",
      telephone: contact.telephone || "",
      site: "fourseasonsproperties.ch",
    },
  };
}
