#!/usr/bin/env node
// Fabrique l'entrée d'un compte de la gestion, à coller dans la variable
// GESTION_COMPTES (Cloudflare Pages → Settings → Environment variables).
//
// Le mot de passe se tape à l'invite, sans écho, et n'est écrit nulle part :
// seule son empreinte PBKDF2 sort du script.
//
// Usage :
//   node scripts/gestion-compte.mjs <courtier> <email> [admin] [--sans-verifier]
//   node scripts/gestion-compte.mjs gregory-lyonnet gl@fourseasonsgroup.ch admin
//
// <courtier> est le slug du courtier, vérifié dans la base D1 du client (scripts/lire-d1.mjs : wrangler connecté
// au compte, une lecture seule). CLIENT=<clé> pour un autre client que fourseasons.
// --sans-verifier saute cette vérification : pour le premier compte d'un client neuf, dont la base n'a pas encore
// de courtiers (seul l'import de la gestion les y met, et il demande un compte administrateur).
// « admin » lui donne la main sur toutes les annonces, pas seulement les siennes.

import { lireReste } from "./lire-d1.mjs";
import { fabriquerHash } from "../templates/myproperties/gestion/serveur.mjs";

const sansVerifier = process.argv.includes("--sans-verifier");
const [courtier, email, role] = process.argv.slice(2).filter((a) => a !== "--sans-verifier");
if (!courtier || !email) {
  console.error("Usage : node scripts/gestion-compte.mjs <courtier> <email> [admin] [--sans-verifier]");
  process.exit(1);
}

if (!sansVerifier) {
  const objets = lireReste(process.env.CLIENT || "fourseasons");
  if (!objets.courtiers.some((c) => c.slug === courtier)) {
    console.error(`Courtier inconnu : ${courtier}. Connus : ${objets.courtiers.map((c) => c.slug).join(", ")}`);
    process.exit(1);
  }
}

function demander(question) {
  return new Promise((resolve) => {
    process.stdout.write(question);
    const entree = process.stdin;
    entree.setRawMode?.(true);
    entree.resume();
    let saisi = "";
    entree.on("data", function lire(octets) {
      for (const c of octets.toString("utf8")) {
        if (c === "\r" || c === "\n") {
          entree.setRawMode?.(false);
          entree.pause();
          entree.off("data", lire);
          process.stdout.write("\n");
          return resolve(saisi);
        }
        if (c === "\u0003") process.exit(130);
        if (c === "\u007f") saisi = saisi.slice(0, -1);
        else saisi += c;
      }
    });
  });
}

const motDePasse = await demander("Mot de passe (10 caractères au moins) : ");
if (motDePasse.length < 10) {
  console.error("Trop court.");
  process.exit(1);
}
if ((await demander("Encore une fois : ")) !== motDePasse) {
  console.error("Les deux saisies diffèrent.");
  process.exit(1);
}

const entree = { courtier, email, role: role === "admin" ? "admin" : "courtier", hash: await fabriquerHash(motDePasse) };
console.log("\nÀ ajouter au tableau GESTION_COMPTES (ou GESTION_COMPTES_EQUIPE pour un compte de l'équipe MEGGA) :\n");
console.log(JSON.stringify(entree));
