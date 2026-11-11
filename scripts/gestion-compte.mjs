#!/usr/bin/env node
// Fabrique l'entrée d'un compte de la gestion, à coller dans la variable
// GESTION_COMPTES (Cloudflare Pages → Settings → Environment variables).
//
// Le mot de passe se tape à l'invite, sans écho, et n'est écrit nulle part :
// seule son empreinte PBKDF2 sort du script.
//
// Usage :
//   node scripts/gestion-compte.mjs <courtier> <email> [admin]
//   node scripts/gestion-compte.mjs gregory-lyonnet gregory@fourseasonsproperties.ch admin
//
// <courtier> est le slug du courtier dans config/myproperties-objets.json.
// « admin » lui donne la main sur toutes les annonces, pas seulement les siennes.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fabriquerHash } from "../templates/myproperties/gestion/serveur.mjs";

const [courtier, email, role] = process.argv.slice(2);
if (!courtier || !email) {
  console.error("Usage : node scripts/gestion-compte.mjs <courtier> <email> [admin]");
  process.exit(1);
}

const ICI = path.dirname(fileURLToPath(import.meta.url));
const objets = JSON.parse(fs.readFileSync(path.join(ICI, "..", "config", "myproperties-objets.json"), "utf8"));
if (!objets.courtiers.some((c) => c.slug === courtier)) {
  console.error(`Courtier inconnu : ${courtier}. Connus : ${objets.courtiers.map((c) => c.slug).join(", ")}`);
  process.exit(1);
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
console.log("\nÀ ajouter au tableau GESTION_COMPTES :\n");
console.log(JSON.stringify(entree));
