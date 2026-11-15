// Les photos d'une plaquette PDF (Greg, 15.11.2026, avec « 6003 Plaquette de
// vente.pdf » : « tu as les photos dans le pdf que je t'ai envoyé »). Alix sort
// elle-même les images du PDF, ici, dans le Worker, sans service de plus :
//
//   - les JPEG du fichier (filtre DCTDecode) tels quels, octet pour octet ;
//   - les images compressées en Flate (RVB, 8 bits) refaites en PNG ;
//   - ni les petites images, ni les logos, ni les bandeaux, ni les images en
//     niveaux de gris (les plans), ni les doublons ; les plus grandes, dans
//     l'ordre du fichier ;
//   - puis le choix des plus belles, la couverture d'abord, comme pour une
//     fiche (choix-photos.js), et la lecture de ce qu'on y voit (lecture-photos.js).
//
// Les photos sorties deviennent des médias de la conversation comme les autres
// (« photo », un numéro), sans identifiant chez Meta : elles gardent celui du
// PDF et leur place dans le fichier, et se relisent du PDF quand il le faut
// (octetsMedia). Rien n'est stocké en plus ; le dernier PDF lu reste une minute
// en mémoire, le temps d'un tour.
import { telechargerMedia } from "./meta.js";
import { court, gestion } from "./gestion.js";
import { typeImage } from "./fiche/pdf.js";
import { choisirPhotos } from "./choix-photos.js";
import { lirePhotos } from "./lecture-photos.js";

export const POIDS_PDF = 30_000_000; // comme la gestion : 30 Mo par PDF
const MIN_COTE = 500; // pixels : au-dessous, un logo, une icône, une vignette
const MIN_PIXELS = 300_000;
const RAPPORT_MAX = 3; // plus allongée qu'un panorama : un bandeau ou un filet
const GARDEES = 30; // les plus grandes, avant le choix
const CHOISIES = 20;
const BRUT_MAX = 60_000_000; // octets décompressés d'une image Flate sans prédicteur
const FENETRE_DICT = 8192;

const enOctets = (t) => Uint8Array.from(t, (c) => c.charCodeAt(0));
const OBJ = enOctets("obj");
const STREAM = enOctets("stream");
const ENDSTREAM = enOctets("endstream");
const IMAGE = enOctets("/Image");
const BLANC = new Set([0, 9, 10, 12, 13, 32]);
const DELIMITEUR = new Set([...BLANC, 0x2f, 0x3c, 0x3e, 0x5b, 0x5d, 0x28, 0x29, 0x25]);

function chercher(o, motif, depuis = 0, jusqua = o.length) {
  for (let i = o.indexOf(motif[0], depuis); i >= 0 && i + motif.length <= jusqua; i = o.indexOf(motif[0], i + 1)) {
    let k = 1;
    while (k < motif.length && o[i + k] === motif[k]) k++;
    if (k === motif.length) return i;
  }
  return -1;
}

function chercherAvant(o, motif, avant, limite) {
  // lastIndexOf compte depuis la fin pour un départ négatif : on s'arrête avant.
  const depuis = (j) => (j >= limite && j >= 0 ? o.lastIndexOf(motif[0], j) : -1);
  for (let i = depuis(avant - motif.length); i >= limite; i = depuis(i - 1)) {
    let k = 1;
    while (k < motif.length && o[i + k] === motif[k]) k++;
    if (k === motif.length) return i;
  }
  return -1;
}

const lire = (o, a, b) => {
  let s = "";
  for (let i = a; i < b; i++) s += String.fromCharCode(o[i]);
  return s;
};

/** Le texte d'un objet « n 0 obj … » (jusqu'à son flux ou sa fin), ou "". */
function objet(o, n, cache) {
  if (cache.has(n)) return cache.get(n);
  const motif = enOctets(`${n} 0 obj`);
  let texte = "";
  for (let i = chercher(o, motif); i >= 0; i = chercher(o, motif, i + 1)) {
    if (i > 0 && !BLANC.has(o[i - 1])) continue;
    const fin = Math.min(o.length, i + 4096);
    const s = lire(o, i + motif.length, fin);
    texte = s.split(/endobj|\bstream\b/)[0];
    break;
  }
  cache.set(n, texte);
  return texte;
}

/** Un entier du dictionnaire, direct ou par référence (« /Length 12 0 R »). */
function entier(dict, nom, o, cache) {
  const m = new RegExp(`/${nom}\\s+(\\d+)(?:\\s+(\\d+)\\s+R)?`).exec(dict);
  if (!m) return null;
  if (m[2] === undefined) return Number(m[1]);
  const v = /^\s*(\d+)/.exec(objet(o, m[1], cache));
  return v ? Number(v[1]) : null;
}

/** Le nombre de canaux d'un espace de couleurs, ou null. */
function canaux(dict, o, cache) {
  let cs = /\/ColorSpace\s*(\/\w+|\[[^\]]*\]|\d+\s+\d+\s+R)/.exec(dict)?.[1] ?? "";
  if (/^\d/.test(cs)) cs = objet(o, cs.split(/\s+/)[0], cache).trim();
  if (/DeviceRGB|CalRGB/.test(cs)) return 3;
  if (/DeviceGray|CalGray/.test(cs)) return 1;
  if (/DeviceCMYK/.test(cs)) return 4;
  const icc = /ICCBased\s+(\d+)\s+\d+\s+R/.exec(cs);
  if (icc) return entier(objet(o, icc[1], cache), "N", o, cache);
  return null;
}

/** Largeur, hauteur et composantes d'un JPEG, lues dans son en-tête (SOF). */
export function dimensionsJpeg(o) {
  let i = 2;
  while (i + 9 < o.length) {
    if (o[i] !== 0xff) return null;
    const m = o[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01) { i += 2; continue; }
    const longueur = (o[i + 2] << 8) | o[i + 3];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { hauteur: (o[i + 5] << 8) | o[i + 6], largeur: (o[i + 7] << 8) | o[i + 8], composantes: o[i + 9] };
    }
    i += 2 + longueur;
  }
  return null;
}

/**
 * Les images d'un PDF qui ont l'air de photos, dans l'ordre du fichier : leur place
 * (debut, fin), leur forme (mode) et leur taille. Ni petites, ni allongées, ni grises,
 * ni en double ; les GARDEES plus grandes.
 */
export function imagesDuPdf(o) {
  const trouvees = [];
  const cache = new Map();
  const vues = new Set();
  for (let i = chercher(o, IMAGE); i >= 0; i = chercher(o, IMAGE, i + IMAGE.length)) {
    if (!DELIMITEUR.has(o[i + IMAGE.length] ?? 32)) continue; // /ImageB, /ImageC… d'un ProcSet
    const s = chercher(o, STREAM, i, Math.min(o.length, i + FENETRE_DICT));
    const d0 = chercherAvant(o, OBJ, i, Math.max(0, i - FENETRE_DICT));
    if (s < 0 || d0 < 0) continue;
    const dict = lire(o, d0 + OBJ.length, s);
    if (/endobj/.test(dict) || !/\/Subtype\s*\/Image\b/.test(dict) || /\/ImageMask\s+true/.test(dict)) continue;
    const filtres = (/\/Filter\s*(\[[^\]]*\]|\/\w+)/.exec(dict)?.[1] ?? "").match(/\/\w+/g) ?? [];
    const mode = filtres.join() === "/DCTDecode" ? "jpeg" : filtres.join() === "/FlateDecode,/DCTDecode" ? "flate-jpeg" : filtres.join() === "/FlateDecode" ? "flate" : null;
    if (!mode) continue; // JPEG 2000, CCITT, LZW… : pas pour une annonce
    // Le flux : après « stream » et sa fin de ligne, sur /Length, sinon jusqu'à « endstream ».
    let debut = s + STREAM.length;
    if (o[debut] === 13 && o[debut + 1] === 10) debut += 2;
    else if (o[debut] === 10 || o[debut] === 13) debut += 1;
    const longueur = entier(dict, "Length", o, cache);
    let fin = longueur != null && debut + longueur <= o.length ? debut + longueur : -1;
    if (fin >= 0) {
      let k = fin;
      while (k < o.length && BLANC.has(o[k])) k++;
      if (chercher(o, ENDSTREAM, k, k + ENDSTREAM.length) !== k) fin = -1;
    }
    if (fin < 0) {
      fin = chercher(o, ENDSTREAM, debut);
      if (fin < 0) continue;
      while (fin > debut && BLANC.has(o[fin - 1])) fin--;
    }
    let largeur = entier(dict, "Width", o, cache) ?? 0;
    let hauteur = entier(dict, "Height", o, cache) ?? 0;
    let n = canaux(dict, o, cache);
    if (mode === "jpeg") {
      const j = dimensionsJpeg(o.subarray(debut, Math.min(fin, debut + 65536)));
      if (!j) continue;
      ({ largeur, hauteur } = j);
      n = j.composantes;
      if (n !== 3 && n !== 4) continue; // un JPEG gris : un plan, un scan
    } else if (mode === "flate") {
      if (n !== 3 || entier(dict, "BitsPerComponent", o, cache) !== 8) continue;
    }
    if (Math.min(largeur, hauteur) < MIN_COTE || largeur * hauteur < MIN_PIXELS) continue;
    if (Math.max(largeur, hauteur) / Math.min(largeur, hauteur) > RAPPORT_MAX) continue;
    // Le même fichier posé deux fois : sa taille et ses premiers et derniers octets.
    const signature = `${fin - debut}:${lire(o, debut + 16, Math.min(fin, debut + 48))}:${lire(o, Math.max(debut, fin - 32), fin)}`;
    if (vues.has(signature)) continue;
    vues.add(signature);
    const predicteur = entier(dict, "Predictor", o, cache) ?? 1;
    const colonnes = entier(dict, "Columns", o, cache) ?? largeur;
    const couleurs = entier(dict, "Colors", o, cache) ?? 1;
    trouvees.push({ debut, fin, mode, largeur, hauteur, ...(mode === "flate" ? { predicteur, png: predicteur >= 10 && colonnes === largeur && couleurs === 3 } : {}) });
  }
  const grandes = new Set([...trouvees].sort((a, b) => b.largeur * b.hauteur - a.largeur * a.hauteur).slice(0, GARDEES));
  return trouvees.filter((x) => grandes.has(x));
}

async function transformer(octets, flux) {
  return new Uint8Array(await new Response(new Blob([octets]).stream().pipeThrough(flux)).arrayBuffer());
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(o) {
  let c = 0xffffffff;
  for (let i = 0; i < o.length; i++) c = CRC[(c ^ o[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function bloc(type, donnees) {
  const b = new Uint8Array(12 + donnees.length);
  const v = new DataView(b.buffer);
  v.setUint32(0, donnees.length);
  b.set(enOctets(type), 4);
  b.set(donnees, 8);
  v.setUint32(8 + donnees.length, crc32(b.subarray(4, 8 + donnees.length)));
  return b;
}

/** Un PNG RVB 8 bits, de ses données zlib déjà filtrées ligne à ligne (la forme d'un prédicteur PNG). */
function png(largeur, hauteur, zlib) {
  const tete = new Uint8Array(13);
  const v = new DataView(tete.buffer);
  v.setUint32(0, largeur);
  v.setUint32(4, hauteur);
  tete.set([8, 2, 0, 0, 0], 8);
  const parties = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloc("IHDR", tete), bloc("IDAT", zlib), bloc("IEND", new Uint8Array())];
  const sortie = new Uint8Array(parties.reduce((t, p) => t + p.length, 0));
  let k = 0;
  for (const p of parties) { sortie.set(p, k); k += p.length; }
  return sortie;
}

/** Les octets d'une image du PDF (repérée par imagesDuPdf), en JPEG ou en PNG. */
export async function octetsImage(pdf, im) {
  const brut = pdf.subarray(im.debut, im.fin);
  if (im.mode === "jpeg") return brut;
  if (im.mode === "flate-jpeg") return transformer(brut, new DecompressionStream("deflate"));
  // Flate : avec un prédicteur PNG, les données sont déjà celles d'un PNG ; sinon, un octet de filtre par ligne.
  if (im.png) return png(im.largeur, im.hauteur, brut);
  if (im.predicteur !== 1 || im.largeur * im.hauteur * 3 > BRUT_MAX) throw new Error("image du PDF illisible");
  const pixels = await transformer(brut, new DecompressionStream("deflate"));
  const ligne = im.largeur * 3;
  if (pixels.length < ligne * im.hauteur) throw new Error("image du PDF incomplète");
  const filtrees = new Uint8Array((ligne + 1) * im.hauteur);
  for (let y = 0; y < im.hauteur; y++) filtrees.set(pixels.subarray(y * ligne, (y + 1) * ligne), y * (ligne + 1) + 1);
  return png(im.largeur, im.hauteur, await transformer(filtrees, new CompressionStream("deflate")));
}

// Le dernier PDF lu, une minute : un tour relit souvent plusieurs de ses photos.
let recent = null;
export function telechargerPdf(env, id) {
  if (recent && recent.id === id && Date.now() - recent.t < 60_000) return recent.octets;
  const octets = telechargerMedia(env, id, POIDS_PDF);
  recent = { id, t: Date.now(), octets };
  octets.catch(() => { if (recent?.octets === octets) recent = null; });
  return octets;
}

/** Les octets d'un média reçu : chez Meta, ou relu dans le PDF d'où la photo a été sortie. */
export async function octetsMedia(env, m, max = 15_000_000) {
  if (!m?.pdf) return telechargerMedia(env, m.id, max);
  const o = await octetsImage(await telechargerPdf(env, m.pdf.id), m.pdf);
  if (!typeImage(o)) throw new Error("photo du PDF illisible");
  return o;
}

/** Un PDF reçu dans la conversation, par son numéro de média. */
export function pdfRecu(n, etat) {
  const m = etat.medias.find((x) => x.n === Number(n));
  if (!m) throw new Error("numéro de média inconnu");
  if (m.genre !== "document" || !/pdf/i.test(m.type || m.nom || "")) throw new Error("ce média n'est pas un PDF");
  return m;
}

/** Range un PDF reçu sur une annonce (30 Mo au plus, comme la gestion). */
export async function rangerDocument(env, compte, slug, m, titre, titreEn) {
  const octets = await telechargerMedia(env, m.id, POIDS_PDF);
  const q = new URLSearchParams({ titre: court(titre, 120), titre_en: court(titreEn, 120), nom: m.nom || "document.pdf" });
  const r = await gestion(env, compte, "POST", `/annonces/${encodeURIComponent(slug)}/documents?${q}`, octets, "application/pdf");
  m.range = slug;
  return r;
}

export const OUTIL_PHOTOS_PDF = {
  name: "photos_du_pdf",
  description: "Sort les photos d'un PDF reçu dans la conversation (plaquette de vente, dossier du bien) : les images du fichier, sans les logos, les petites images ni les plans, puis les plus belles, la couverture d'abord. Elles deviennent des photos reçues, avec leurs numéros de média, à utiliser comme les autres (preparer_annonce, ajouter_photos, fiche_pdf).",
  parameters: {
    type: "object",
    additionalProperties: false,
    required: ["media"],
    properties: {
      media: { type: "integer", description: "Le numéro de média du PDF." },
      max: { type: "integer", minimum: 1, maximum: 30, description: "Combien de photos au plus (20 par défaut)." },
    },
  },
};

/** L'outil photos_du_pdf : les photos sorties rejoignent les médias de la conversation. */
export async function photosDuPdf(env, e, etat, { choisir = choisirPhotos, lirePh = lirePhotos } = {}) {
  const m = pdfRecu(e.media, etat);
  const dire = (photos) => `${photos.length} photo(s) sortie(s) du PDF ${m.n}${m.nom ? ` (« ${m.nom} »)` : ""}, les plus belles, la couverture d'abord : média(s) ${photos.map((x) => x.n).join(", ")}. Sers-t'en comme de photos reçues (preparer_annonce avec ces médias, et le PDF en pdf) ; ne redemande pas les photos.`;
  const deja = etat.medias.filter((x) => x.depuis === m.n);
  if (deja.length) return dire(deja);
  const pdf = await telechargerPdf(env, m.id);
  const octets = [];
  const images = [];
  for (const im of imagesDuPdf(pdf)) {
    const o = await octetsImage(pdf, im).catch(() => null);
    if (o && typeImage(o)) { octets.push(o); images.push(im); }
  }
  if (!octets.length) return "Aucune photo n'a pu être sortie de ce PDF (ses images sont trop petites, en niveaux de gris ou dans un format que je ne lis pas). Dis-le simplement et demande les photos à part.";
  const max = Math.min(30, Math.max(1, Number(e.max) || CHOISIES));
  const choisies = (await choisir(env, octets, { max })).map((o) => octets.indexOf(o)).filter((i) => i >= 0);
  let n = Math.max(0, ...etat.medias.map((x) => x.n));
  const nouvelles = choisies.map((i) => ({ n: ++n, id: "", genre: "image", type: typeImage(octets[i]) === "png" ? "image/png" : "image/jpeg", depuis: m.n, pdf: { id: m.id, ...images[i] } }));
  etat.medias.push(...nouvelles);
  // Ce qu'on y voit, comme pour les photos envoyées : les octets sont déjà là.
  const parMedia = new Map(nouvelles.map((x, k) => [x, octets[choisies[k]]]));
  await lirePh(env, nouvelles, fetch, (x) => parMedia.get(x));
  return [dire(nouvelles), ...nouvelles.filter((x) => x.lecture).map((x) => `- média ${x.n} : ${x.lecture}`)].join("\n");
}
