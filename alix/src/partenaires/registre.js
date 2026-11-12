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
// Toutes les méthodes sont appelées par RPC (getAgentByName). Une demande et
// ses propositions ne gardent que la référence et ce que la vitrine dit du
// bien : jamais de prix ni d'adresse.
import { Agent } from "agents";

const GARDE = 30 * 86_400_000; // une demande sert un mois, puis s'efface

const jourDe = (t) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Zurich" }).format(t);
const identifiant = () => [...crypto.getRandomValues(new Uint8Array(8))].map((o) => "abcdefghijkmnpqrstuvwxyz23456789"[o % 32]).join("");

export class Partenaires extends Agent {
  tables() {
    if (this.pret) return;
    this.sql`CREATE TABLE IF NOT EXISTS partenaires (numero TEXT PRIMARY KEY, nom TEXT NOT NULL, agence TEXT, par TEXT, ajoute INTEGER, retire INTEGER)`;
    this.sql`CREATE TABLE IF NOT EXISTS demandes (id TEXT PRIMARY KEY, partenaire TEXT NOT NULL, courtier TEXT NOT NULL, compte TEXT NOT NULL, recherche TEXT, cree INTEGER, statut TEXT)`;
    this.sql`CREATE TABLE IF NOT EXISTS propositions (demande TEXT NOT NULL, rang INTEGER NOT NULL, reference TEXT NOT NULL, bien TEXT, choix TEXT, etat TEXT, decide INTEGER, PRIMARY KEY (demande, rang))`;
    this.sql`CREATE TABLE IF NOT EXISTS refus (numero TEXT PRIMARY KEY, jour TEXT)`;
    this.pret = true;
  }

  // ── Les partenaires ─────────────────────────────────────────────

  /** Le partenaire actif de ce numéro (« +41… »), ou null. */
  async partenaire(numero) {
    this.tables();
    const [p] = this.sql`SELECT numero, nom, agence, par FROM partenaires WHERE numero = ${numero} AND retire IS NULL`;
    return p ?? null;
  }

  /** Ajoute (ou rallume) un partenaire ; rend {partenaire, deja}. */
  async ajouter({ numero, nom, agence, par }) {
    this.tables();
    const [avant] = this.sql`SELECT retire FROM partenaires WHERE numero = ${numero}`;
    const deja = !!avant && avant.retire === null;
    this.sql`INSERT INTO partenaires (numero, nom, agence, par, ajoute, retire) VALUES (${numero}, ${nom}, ${agence || ""}, ${par || ""}, ${Date.now()}, NULL)
      ON CONFLICT(numero) DO UPDATE SET nom = excluded.nom, agence = excluded.agence, par = excluded.par, retire = NULL`;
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
    return this.sql`SELECT numero, nom, agence, par FROM partenaires WHERE retire IS NULL ORDER BY nom`;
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

  /** Une recherche d'un partenaire et ses biens (référence et vitrine) ; rend son identifiant. */
  async creerDemande({ partenaire, courtier, compte, recherche, biens }, maintenant = Date.now()) {
    this.tables();
    this.sql`DELETE FROM propositions WHERE demande IN (SELECT id FROM demandes WHERE cree < ${maintenant - GARDE})`;
    this.sql`DELETE FROM demandes WHERE cree < ${maintenant - GARDE}`;
    const id = identifiant();
    this.sql`INSERT INTO demandes (id, partenaire, courtier, compte, recherche, cree, statut) VALUES (${id}, ${partenaire}, ${courtier}, ${compte}, ${recherche}, ${maintenant}, 'nouvelle')`;
    (biens || []).slice(0, 3).forEach((b, rang) => {
      this.sql`INSERT INTO propositions (demande, rang, reference, bien) VALUES (${id}, ${rang}, ${b.reference}, ${JSON.stringify(b)})`;
    });
    return id;
  }

  /** La demande, ses propositions et son partenaire (même retiré), ou null. */
  async demande(id) {
    this.tables();
    const [d] = this.sql`SELECT * FROM demandes WHERE id = ${String(id)}`;
    if (!d) return null;
    const [p] = this.sql`SELECT numero, nom, agence, retire FROM partenaires WHERE numero = ${d.partenaire}`;
    const propositions = this.sql`SELECT rang, reference, bien, choix, etat FROM propositions WHERE demande = ${d.id} ORDER BY rang`
      .map((x) => ({ ...x, bien: JSON.parse(x.bien || "{}") }));
    return { ...d, nom: p?.nom || d.partenaire, agence: p?.agence || "", actif: !!p && p.retire === null, propositions };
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
