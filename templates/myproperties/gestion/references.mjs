// Les références des biens : celle que Greg donne (« G8LR-2DW8 »), ou une
// référence opaque attribuée par le site au bien qui n'en a pas.
//
// Importé par gestion/annonces.mjs et scripts/myproperties-references.mjs,
// jamais servi. Les partenaires de Greg ne connaissent un bien que par sa
// référence (Alix, vitrine.mjs) : elle doit donc exister pour chaque bien,
// être unique, et ne rien dire du bien. Celle attribuée ici a la forme des
// références de Greg, quatre et quatre caractères tirés au hasard, sans
// commune, sans type, sans numéro d'ordre ; jamais une référence déjà prise.
//
// Elle est rangée dans le champ « reference » de l'annonce, sans la ligne
// « Référence » du tableau des détails : la page publique du bien ne change
// pas. La gestion et Alix la montrent.

// Ni 0 ni O, ni 1, I ou L : une référence se dicte et se recopie sans doute.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** Une référence comparable : majuscules, sans espace ni tiret. */
export const normaliserReference = (r) => String(r ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");

/** Les références déjà prises, annonces affichées et masquées. */
export function referencesPrises(donnees) {
  return new Set([...(donnees.annonces || []), ...(donnees.masquees || [])]
    .map((a) => normaliserReference(a.reference)).filter(Boolean));
}

/** Une référence neuve, « XXXX-XXXX », absente de `prises` (normalisées). */
export function nouvelleReference(prises, hasard = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  for (let essai = 0; essai < 100; essai++) {
    // 248 est le plus grand multiple de 31 sous 256 : pas de biais de tirage.
    const tirage = [...hasard(16)].filter((o) => o < 248).slice(0, 8);
    if (tirage.length < 8) continue;
    const brut = tirage.map((o) => ALPHABET[o % ALPHABET.length]).join("");
    if (!prises.has(brut)) return `${brut.slice(0, 4)}-${brut.slice(4)}`;
  }
  throw new Error("Aucune référence libre trouvée.");
}

/** L'annonce avec sa référence rangée juste après le prix, comme les autres. */
export function avecReference(annonce, reference) {
  const suite = {};
  for (const [k, v] of Object.entries(annonce)) {
    if (k === "reference") continue;
    suite[k] = v;
    if (k === "prix") suite.reference = reference;
  }
  if (!("reference" in suite)) suite.reference = reference;
  return suite;
}

/** Attribue une référence à chaque bien qui n'en a pas ; rend leur nombre. */
export function attribuerReferences(donnees, hasard) {
  const prises = referencesPrises(donnees);
  let n = 0;
  for (const liste of [donnees.annonces || [], donnees.masquees || []]) {
    for (let i = 0; i < liste.length; i++) {
      if (normaliserReference(liste[i].reference)) continue;
      const ref = nouvelleReference(prises, hasard);
      prises.add(normaliserReference(ref));
      liste[i] = avecReference(liste[i], ref);
      n++;
    }
  }
  return n;
}
