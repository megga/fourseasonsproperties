// Les biens renommés : l'ancien slug et le nouveau.
//
// Le château de Satigny (Greg, 22.11.2026 : « je ne veux pas que les gens voient que c'est le château de Choully ») :
// son nom sortait dans l'adresse de sa fiche, de ses photos et de ses PDF. Renommé, il garde ici son ancien slug, pour :
// - renvoyer l'ancienne adresse de la fiche à la nouvelle (_worker.js) : les liens déjà envoyés aux clients marchent ;
// - retrouver le privé du bien (propriétaire, partage, commission, gestion/clients.mjs) rangé sous l'ancien slug ;
// - garder le mot de passe de sa fiche sous le verrou du site (gestion/acces.mjs) ;
// - rattacher les envois déjà notés pour un contact (gestion/recherches-d1.mjs).
// Importé, jamais servi.

export const RENOMMES = {
  "satigny-chateau-de-choully": "satigny-demeure-xviiie-siecle",
};

/** Le slug d'aujourd'hui d'un bien, s'il a été renommé ; sinon le même. */
export const slugActuel = (slug) => RENOMMES[slug] || slug;

/** Une table rangée par slug ({ <slug>: valeur }), avec les entrées des anciens slugs reprises sous le nouveau
 *  (sans écraser une entrée déjà rangée sous le nouveau). Rend une nouvelle table. */
export function reprendreAnciens(table) {
  const sortie = { ...(table || {}) };
  for (const [ancien, nouveau] of Object.entries(RENOMMES)) {
    if (ancien in sortie) {
      if (!(nouveau in sortie)) sortie[nouveau] = sortie[ancien];
      delete sortie[ancien];
    }
  }
  return sortie;
}
