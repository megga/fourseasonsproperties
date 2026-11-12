// Le paquet « agents » ne se charge pas sous Node (il importe
// « cloudflare:workers ») : ce bouchon en garde ce dont Alix se sert. La base
// SQL est une vraie SQLite (node:sqlite), les tâches planifiées sont
// seulement notées, et les tests les déclenchent eux-mêmes (lancer()).
import { DatabaseSync } from "node:sqlite";

let suivant = 0;

export class Agent {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.base = new DatabaseSync(":memory:");
    this.taches = [];
  }

  sql(chaines, ...valeurs) {
    const requete = chaines.reduce((acc, s, i) => acc + s + (i < valeurs.length ? "?" : ""), "");
    return this.base.prepare(requete).all(...valeurs).map((ligne) => ({ ...ligne }));
  }

  async schedule(quand, callback, payload) {
    const time = quand instanceof Date ? Math.floor(quand.getTime() / 1000) : Math.floor((Date.now() + quand * 1000) / 1000);
    const tache = { id: `t${++suivant}`, callback, payload, time, type: quand instanceof Date ? "scheduled" : "delayed" };
    this.taches.push(tache);
    return tache;
  }

  async cancelSchedule(id) {
    const avant = this.taches.length;
    this.taches = this.taches.filter((t) => t.id !== id);
    return this.taches.length < avant;
  }

  async listSchedules() {
    return [...this.taches];
  }

  getSchedules() {
    return [...this.taches];
  }

  /** Pour les tests : exécute les tâches dues (toutes, si tout est vrai). */
  async lancer(tout = true) {
    const dues = this.taches.filter((t) => tout || t.time * 1000 <= Date.now());
    this.taches = this.taches.filter((t) => !dues.includes(t));
    for (const t of dues) await this[t.callback](t.payload, t);
  }
}

export async function getAgentByName(espace, nom) {
  return espace.get(espace.idFromName(nom));
}
