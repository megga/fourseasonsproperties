// Le profil WhatsApp d'Alix (scripts/alix-profil-whatsapp.mjs) : seul le mot
// Megga isolé devient « Four Seasons Properties », jamais un domaine ni une
// adresse. Rien n'est envoyé à Meta : seule la fonction de remplacement est lue.
//
// Usage : node tests/alix-profil-whatsapp.test.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const { remplace } = await import(pathToFileURL(path.join(ICI, "..", "scripts", "alix-profil-whatsapp.mjs")));

const CAS = [
  ["Megga", "Four Seasons Properties"],
  ["MEGGA, Genève", "Four Seasons Properties, Genève"],
  ["Assistante de Megga.", "Assistante de Four Seasons Properties."],
  ["(megga)", "(Four Seasons Properties)"],
  ["megga.ch", "megga.ch"],
  ["www.megga.ai", "www.megga.ai"],
  ["https://megga.ch/contact", "https://megga.ch/contact"],
  ["hello@megga.ch", "hello@megga.ch"],
  ["megga@exemple.ch", "megga@exemple.ch"],
  ["megga-erp", "megga-erp"],
  ["Megga, megga.ch et contact@megga.ai", "Four Seasons Properties, megga.ch et contact@megga.ai"],
  ["Meggatron", "Meggatron"],
];

let echecs = 0;
for (const [avant, attendu] of CAS) {
  const apres = remplace(avant);
  const ok = apres === attendu;
  if (!ok) echecs++;
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${JSON.stringify(avant)} devient ${JSON.stringify(apres)}`);
}
console.log(`\n${CAS.length - echecs} réussis, ${echecs} échoués`);
if (echecs) process.exit(1);
