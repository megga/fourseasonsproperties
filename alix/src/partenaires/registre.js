// Le registre des partenaires de Greg : un seul agent (« registre »), avec
// sa base SQL, que partagent les conversations de Greg et celles des
// partenaires.
//
//   partenaires    les numéros que Greg a ajoutés (« ajoute Marc Dupont,
//                  agence X, +41… ») ; un partenaire retiré y reste, éteint
//   demandes       une recherche d'un partenaire, transmise à Greg
//   propositions   les biens de cette demande (trois au plus), chacun avec
//                  le choix de Greg et ce qu'il en est advenu
//   refus          le dernier jour où un numéro inconnu a reçu le refus poli
//
// Phase 2 (Julien, 12.11.2026 : « Alix garde les demandes des partenaires ;
// quand Greg rentre un bien, elle lui dit : Marc et Sophie avaient un client
// pour ça », et « des règles par partenaire, pour ne pas solliciter Greg à
// chaque fois ») :
//   recherches     les recherches des clients des partenaires, gardées trois
//                  mois après la dernière fois qu'elles ont été faites
//   regles         ce qui part d'office à un partenaire, sans demander à Greg
//   suites         les demandes nées d'un bien entré en ligne pour une recherche gardée
//
// Toutes les méthodes sont appelées par RPC (getAgentByName). Une demande et
// ses propositions ne gardent que la référence et ce que la vitrine dit du
// bien ; une recherche, que ses critères : jamais de prix ni d'adresse d'un bien.
import { Agent } from "agents";
import { lireTables } from "../export-lecture.js";
import { correspondances } from "./reseau.js";

const GARDE = 30 * 86_400_000; // une demande sert un mois, puis s'efface
export const GARDE_RECHERCHE = 90 * 86_400_000; // une recherche, trois mois après la dernière fois
export const REGLES = ["partenaire", "normale", "lignes", "rien"];
const normaliser = (r) => String(r ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");

const jourDe = (t) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Zurich" }).format(t);
const identifiant = () => [...crypto.getRandomValues(new Uint8Array(8))].map((o) => "abcdefghijkmnpqrstuvwxyz23456789"[o % 32]).join("");

export class Partenaires extends Agent {
  /** L'export vers le socle (export.js) : en lecture seule. */
  async exporter() {
    return lireTables(this, ["partenaires", "regles", "demandes", "propositions", "recherches", "suites", "bloques"]);
  }

  tables() {
    if (this.pret) return;
    this.sql`CREATE TABLE IF NOT EXISTS partenaires (numero TEXT PRIMARY KEY, nom TEXT NOT NULL, agence TEXT, par TEXT, ajoute INTEGER, retire INTEGER)`;
    // Le nom de famille, à part, pour trier la liste (13.11.2026) ; un
    // registre plus ancien gagne la colonne, ses partenaires se trient par nom complet.
    try {
      this.sql`ALTER TABLE partenaires ADD COLUMN famille TEXT`;
    } catch (erreur) {
      if (!/duplicate column/i.test(String(erreur?.message))) throw erreur;
    }
    this.sql`CREATE TABLE IF NOT EXISTS demandes (id TEXT PRIMARY KEY, partenaire TEXT NOT NULL, courtier TEXT NOT NULL, compte TEXT NOT NULL, recherche TEXT, cree INTEGER, statut TEXT)`;
    this.sql`CREATE TABLE IF NOT EXISTS propositions (demande TEXT NOT NULL, rang INTEGER NOT NULL, reference TEXT NOT NULL, bien TEXT, choix TEXT, etat TEXT, decide INTEGER, PRIMARY KEY (demande, rang))`;
    this.sql`CREATE TABLE IF NOT EXISTS refus (numero TEXT PRIMARY KEY, jour TEXT)`;
    this.sql`CREATE TABLE IF NOT EXISTS recherches (id TEXT PRIMARY KEY, partenaire TEXT NOT NULL, criteres TEXT NOT NULL, resume TEXT NOT NULL, cree INTEGER, derniere INTEGER, close INTEGER)`;
    this.sql`CREATE TABLE IF NOT EXISTS regles (numero TEXT PRIMARY KEY, regle TEXT NOT NULL)`;
    this.sql`CREATE TABLE IF NOT EXISTS suites (demande TEXT PRIMARY KEY, recherche TEXT NOT NULL, depuis INTEGER)`;
    // Les numéros bloqués (Julien, 14.11.2026) : Alix ne leur répond plus, qu'ils soient partenaires ou visiteurs.
    this.sql`CREATE TABLE IF NOT EXISTS bloques (numero TEXT PRIMARY KEY, nom TEXT, par TEXT, depuis INTEGER)`;
    this.pret = true;
  }

  // ── Les numéros bloqués ─────────────────────────────────────────

  /** Ce numéro est-il bloqué ? */
  async estBloque(numero) {
    this.tables();
    const [b] = this.sql`SELECT numero FROM bloques WHERE numero = ${numero}`;
    return !!b;
  }

  /** Bloque un numéro, et retire le partenaire qu'il était ; rend {numero, nom, deja, etaitPartenaire}. */
  async bloquer({ numero, nom, par }) {
    this.tables();
    const [avant] = this.sql`SELECT numero FROM bloques WHERE numero = ${numero}`;
    const partenaire = await this.partenaire(numero);
    if (partenaire) await this.retirer(numero);
    this.sql`INSERT INTO bloques (numero, nom, par, depuis) VALUES (${numero}, ${nom || ""}, ${par || ""}, ${Date.now()})
      ON CONFLICT(numero) DO UPDATE SET nom = CASE WHEN excluded.nom != '' THEN excluded.nom ELSE bloques.nom END`;
    return { numero, nom: nom || partenaire?.nom || "", deja: !!avant, etaitPartenaire: !!partenaire };
  }

  /** Débloque un numéro ; rend le bloqué, ou null s'il ne l'était pas. */
  async debloquer(numero) {
    this.tables();
    const [b] = this.sql`SELECT numero AS numero, nom AS nom FROM bloques WHERE numero = ${numero}`;
    if (!b) return null;
    this.sql`DELETE FROM bloques WHERE numero = ${numero}`;
    return b;
  }

  async listerBloques() {
    this.tables();
    return this.sql`SELECT numero AS numero, nom AS nom, depuis AS depuis FROM bloques ORDER BY depuis DESC`;
  }

  // ── Les partenaires ─────────────────────────────────────────────

  /** Le partenaire actif de ce numéro (« +41… »), ou null. */
  async partenaire(numero) {
    this.tables();
    const [p] = this.sql`SELECT p.numero AS numero, p.nom AS nom, p.agence AS agence, p.par AS par, r.regle AS regle
      FROM partenaires p LEFT JOIN regles r ON r.numero = p.numero WHERE p.numero = ${numero} AND p.retire IS NULL`;
    return p ?? null;
  }

  /** Ajoute (ou rallume) un partenaire ; rend {partenaire, deja}. */
  async ajouter({ numero, nom, famille, agence, par }) {
    this.tables();
    const [avant] = this.sql`SELECT retire FROM partenaires WHERE numero = ${numero}`;
    const deja = !!avant && avant.retire === null;
    this.sql`INSERT INTO partenaires (numero, nom, famille, agence, par, ajoute, retire) VALUES (${numero}, ${nom}, ${famille || ""}, ${agence || ""}, ${par || ""}, ${Date.now()}, NULL)
      ON CONFLICT(numero) DO UPDATE SET nom = excluded.nom, famille = excluded.famille, agence = excluded.agence, par = excluded.par, retire = NULL`;
    return { partenaire: await this.partenaire(numero), deja };
  }

  /** Éteint un partenaire : il ne reçoit plus rien, ses demandes en cours non plus. */
  async retirer(numero) {
    this.tables();
    const p = await this.partenaire(numero);
    if (!p) return null;
    this.sql`UPDATE partenaires SET retire = ${Date.now()} WHERE numero = ${numero}`;
    return p;
  }

  async lister() {
    this.tables();
    return this.sql`SELECT p.numero AS numero, p.nom AS nom, p.agence AS agence, p.par AS par, r.regle AS regle
      FROM partenaires p LEFT JOIN regles r ON r.numero = p.numero WHERE p.retire IS NULL
      ORDER BY lower(COALESCE(NULLIF(p.famille, ''), p.nom)), lower(p.nom)`;
  }

  /** La règle d'un partenaire : ce qui lui part d'office (REGLES), ou « demander » pour l'effacer. */
  async definirRegle(numero, regle) {
    this.tables();
    if (regle === "demander") this.sql`DELETE FROM regles WHERE numero = ${numero}`;
    else if (REGLES.includes(regle)) this.sql`INSERT INTO regles (numero, regle) VALUES (${numero}, ${regle}) ON CONFLICT(numero) DO UPDATE SET regle = excluded.regle`;
    else throw new Error(`règle inconnue : ${regle}`);
    return this.partenaire(numero);
  }

  /** Vrai une fois par jour et par numéro : le refus poli part, puis plus rien jusqu'au lendemain. */
  async aRefuser(numero, maintenant = Date.now()) {
    this.tables();
    const jour = jourDe(maintenant);
    const [r] = this.sql`SELECT jour FROM refus WHERE numero = ${numero}`;
    if (r?.jour === jour) return false;
    this.sql`INSERT INTO refus (numero, jour) VALUES (${numero}, ${jour}) ON CONFLICT(numero) DO UPDATE SET jour = excluded.jour`;
    return true;
  }

  // ── Les demandes ────────────────────────────────────────────────

  /**
   * Une recherche d'un partenaire et ses biens (référence et vitrine) ; rend son
   * identifiant. `suite` : {recherche, depuis}, pour un bien entré en ligne qui
   * répond à une recherche gardée.
   */
  async creerDemande({ partenaire, courtier, compte, recherche, biens, suite }, maintenant = Date.now()) {
    this.tables();
    this.sql`DELETE FROM propositions WHERE demande IN (SELECT id FROM demandes WHERE cree < ${maintenant - GARDE})`;
    this.sql`DELETE FROM suites WHERE demande IN (SELECT id FROM demandes WHERE cree < ${maintenant - GARDE})`;
    this.sql`DELETE FROM demandes WHERE cree < ${maintenant - GARDE}`;
    const id = identifiant();
    this.sql`INSERT INTO demandes (id, partenaire, courtier, compte, recherche, cree, statut) VALUES (${id}, ${partenaire}, ${courtier}, ${compte}, ${recherche}, ${maintenant}, 'nouvelle')`;
    (biens || []).slice(0, 3).forEach((b, rang) => {
      this.sql`INSERT INTO propositions (demande, rang, reference, bien) VALUES (${id}, ${rang}, ${b.reference}, ${JSON.stringify(b)})`;
    });
    if (suite) this.sql`INSERT INTO suites (demande, recherche, depuis) VALUES (${id}, ${String(suite.recherche)}, ${Number(suite.depuis) || maintenant})`;
    return id;
  }

  /** La demande, ses propositions et son partenaire (même retiré), ou null. */
  async demande(id) {
    this.tables();
    const [d] = this.sql`SELECT * FROM demandes WHERE id = ${String(id)}`;
    if (!d) return null;
    const [p] = this.sql`SELECT numero, nom, agence, retire FROM partenaires WHERE numero = ${d.partenaire}`;
    const [r] = this.sql`SELECT regle FROM regles WHERE numero = ${d.partenaire}`;
    const [suite] = this.sql`SELECT recherche, depuis FROM suites WHERE demande = ${d.id}`;
    const propositions = this.sql`SELECT rang, reference, bien, choix, etat FROM propositions WHERE demande = ${d.id} ORDER BY rang`
      .map((x) => ({ ...x, bien: JSON.parse(x.bien || "{}") }));
    return { ...d, nom: p?.nom || d.partenaire, agence: p?.agence || "", actif: !!p && p.retire === null, regle: r?.regle || null, suite: suite || null, propositions };
  }

  /** Ce bien a-t-il déjà été proposé à ce partenaire ce mois-ci (demande ou suite) ? */
  async dejaPropose(partenaire, reference, depuis = Date.now() - GARDE) {
    this.tables();
    const refs = this.sql`SELECT p.reference AS reference FROM propositions p JOIN demandes d ON d.id = p.demande WHERE d.partenaire = ${partenaire} AND d.cree >= ${depuis}`;
    return refs.some((x) => normaliser(x.reference) === normaliser(reference));
  }

  // ── Les recherches gardées ──────────────────────────────────────

  /** Garde la recherche d'un client d'un partenaire ; la même, refaite, est seulement rafraîchie. */
  async retenirRecherche(partenaire, criteres, resume, maintenant = Date.now()) {
    this.tables();
    const [deja] = this.sql`SELECT id FROM recherches WHERE partenaire = ${partenaire} AND resume = ${resume} AND close IS NULL`;
    if (deja) {
      this.sql`UPDATE recherches SET derniere = ${maintenant}, criteres = ${JSON.stringify(criteres)} WHERE id = ${deja.id}`;
      return deja.id;
    }
    const id = `r${identifiant()}`;
    this.sql`INSERT INTO recherches (id, partenaire, criteres, resume, cree, derniere) VALUES (${id}, ${partenaire}, ${JSON.stringify(criteres)}, ${resume}, ${maintenant}, ${maintenant})`;
    return id;
  }

  /** Les recherches gardées en cours : ni closes, ni vieilles de plus de trois mois, d'un partenaire actif. */
  async recherchesActives(partenaire = null, maintenant = Date.now()) {
    this.tables();
    const lignes = this.sql`SELECT r.id AS id, r.partenaire AS partenaire, r.criteres AS criteres, r.resume AS resume, r.derniere AS derniere,
        p.nom AS nom, p.agence AS agence, p.par AS par
      FROM recherches r JOIN partenaires p ON p.numero = r.partenaire
      WHERE r.close IS NULL AND r.derniere >= ${maintenant - GARDE_RECHERCHE} AND p.retire IS NULL ORDER BY r.derniere DESC`;
    return lignes.filter((x) => !partenaire || x.partenaire === partenaire).map((x) => ({ ...x, criteres: JSON.parse(x.criteres) }));
  }

  /** Clôt une recherche gardée (le client a trouvé, ou ne cherche plus) ; rend son résumé, ou null. */
  async clore(id) {
    this.tables();
    const [r] = this.sql`SELECT r.resume AS resume, p.nom AS nom FROM recherches r JOIN partenaires p ON p.numero = r.partenaire WHERE r.id = ${String(id)} AND r.close IS NULL`;
    if (!r) return null;
    this.sql`UPDATE recherches SET close = ${Date.now()} WHERE id = ${String(id)}`;
    return r;
  }

  /** Un bien vient d'entrer en ligne (signalé par le site) : les correspondances se cherchent juste après. */
  async signalerBien(reference) {
    await this.schedule(1, "chercherCorrespondances", { reference: String(reference).slice(0, 40) });
  }

  /** La tâche planifiée par signalerBien (reseau.js). */
  async chercherCorrespondances(payload) {
    await correspondances(this, payload?.reference);
  }

  async marquerDemande(id, statut) {
    this.tables();
    this.sql`UPDATE demandes SET statut = ${statut} WHERE id = ${String(id)}`;
  }

  /**
   * Retient le choix de Greg pour une proposition, s'il n'y en a pas déjà un :
   * rend {ok: true}, ou {ok: false, choix, etat} (déjà décidé, ou inconnu).
   * Sans attente entre la lecture et l'écriture : deux touchers ne passent pas tous les deux.
   */
  async reserver(id, rang, choix) {
    this.tables();
    const [p] = this.sql`SELECT choix, etat FROM propositions WHERE demande = ${String(id)} AND rang = ${Number(rang)}`;
    if (!p) return { ok: false, inconnue: true };
    if (p.choix) return { ok: false, choix: p.choix, etat: p.etat };
    this.sql`UPDATE propositions SET choix = ${choix}, etat = 'en cours', decide = ${Date.now()} WHERE demande = ${String(id)} AND rang = ${Number(rang)}`;
    return { ok: true };
  }

  /** Ce qu'il est advenu du choix ; « liberer » efface le choix (un envoi qui a échoué se retente). */
  async terminer(id, rang, etat) {
    this.tables();
    if (etat === "liberer") this.sql`UPDATE propositions SET choix = NULL, etat = NULL, decide = NULL WHERE demande = ${String(id)} AND rang = ${Number(rang)}`;
    else this.sql`UPDATE propositions SET etat = ${etat} WHERE demande = ${String(id)} AND rang = ${Number(rang)}`;
  }

  /** Les demandes d'un partenaire, les plus récentes d'abord (pour sa conversation). */
  async demandesDe(partenaire, depuis = Date.now() - 7 * 86_400_000) {
    this.tables();
    const ids = this.sql`SELECT id FROM demandes WHERE partenaire = ${partenaire} AND cree >= ${depuis} ORDER BY cree DESC LIMIT 5`;
    return Promise.all(ids.map((x) => this.demande(x.id)));
  }

  /** Les demandes d'un courtier qui attendent encore un choix (pour sa conversation). */
  async enAttente(courtier, depuis = Date.now() - 14 * 86_400_000) {
    this.tables();
    const ids = this.sql`SELECT DISTINCT d.id AS id, d.cree AS cree FROM demandes d JOIN propositions p ON p.demande = d.id
      WHERE d.courtier = ${courtier} AND d.cree >= ${depuis} AND p.choix IS NULL ORDER BY d.cree DESC LIMIT 10`;
    return Promise.all(ids.map((x) => this.demande(x.id)));
  }
}
