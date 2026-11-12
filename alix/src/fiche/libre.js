// Une fiche à partir de ce que le courtier donne sur WhatsApp — photos,
// description, quelques chiffres — pour un bien qui n'est pas (ou pas
// encore) sur le site. Même forme que la fiche que rend la gestion du site
// (gestion/fiche.mjs), pour la même mise en page (pdf.js).

const LIBELLES = {
  fr: { surface: "Surface habitable", chambres: "Chambres", sdb: "Salles de bains", pieces: "Pièces", terrain: "Surface du terrain", sur: "Prix sur demande" },
  en: { surface: "Living area", chambres: "Bedrooms", sdb: "Bathrooms", pieces: "Rooms", terrain: "Land area", sur: "Price on request" },
};

const court = (t, n) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const milliers = (n, langue) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, langue === "en" ? "," : "’");

/** `e` : les champs de l'outil fiche_pdf ; `description` déjà en blocs ; `contact` : le courtier, ou null. */
export function ficheLibre(e, description, contact) {
  const langue = e.langue === "en" ? "en" : "fr";
  const l = LIBELLES[langue];
  const c = e.chiffres || {};
  const entier = (v) => (Number.isInteger(v) && v >= 0 ? v : null);
  const chiffres = [
    entier(c.surface) != null && { libelle: l.surface, valeur: `${milliers(c.surface, langue)} m²` },
    entier(c.chambres) != null && { libelle: l.chambres, valeur: String(c.chambres) },
    entier(c.sdb) != null && { libelle: l.sdb, valeur: String(c.sdb) },
    entier(c.pieces) != null && { libelle: l.pieces, valeur: String(c.pieces) },
    entier(c.terrain) != null && { libelle: l.terrain, valeur: `${milliers(c.terrain, langue)} m²` },
  ].filter(Boolean).slice(0, 4);
  // « Libellé : valeur », une ligne par détail.
  const details = (e.details || [])
    .map((d) => String(d).split(/\s*:\s*/))
    .filter((p) => p.length >= 2 && p[0].trim() && p.slice(1).join(":").trim())
    .map((p) => [court(p[0], 60), court(p.slice(1).join(" : "), 120)])
    .slice(0, 30);
  return {
    langue,
    titre: court(e.titre, 140),
    adresse: court(e.adresse, 120),
    confidentiel: null,
    prix: court(e.prix, 60) || l.sur,
    accroche: court(e.accroche, 1000),
    description,
    chiffres,
    details,
    equipements: (e.equipements || []).map((x) => court(x, 40)).filter(Boolean).slice(0, 24),
    reference: null,
    photos: [],
    contact: contact && {
      nom: contact.nom,
      fonction: (langue === "en" ? (contact.en || {}).fonction : contact.fonction) || contact.fonction || "",
      email: contact.email || "",
      telephone: contact.telephone || "",
      site: "fourseasonsproperties.ch",
    },
  };
}
