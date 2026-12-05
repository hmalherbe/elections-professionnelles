import { db } from "../db/index.js";

/**
 * Diagnostic ciblé sur les 4 cas de correspondance encore en suspens entre
 * le fichier "Crédits SMS par Spelc" du 2026-12-05 et le référentiel
 * officiel (voir diagSpelcDepartements.ts pour le cas déjà résolu de
 * "Toulouse - Gascogne - Pyrénées" / "Haute-Garonne Ariège Gers") :
 *  - Centre-Poitou-Charente (1 ligne fichier) vs les 2 Spelc officiels
 *    "Centre-Poitou-Charente - Orléans-Tours" / "- Poitiers"
 *  - POLYNESIE FRANCAISE (fichier) : recherche d'un équivalent officiel
 *  - Antilles / Haute-Savoie : présents au référentiel mais absents du
 *    fichier crédits
 *
 * Usage : npx tsx src/scripts/diagSpelcCreditsMismatchs.ts
 */
function departements(spelc: string): string {
  const rows = db.prepare("SELECT departement FROM ref_departements WHERE spelc = ? ORDER BY departement").all(spelc) as {
    departement: string;
  }[];
  return rows.length > 0 ? rows.map((r) => r.departement).join(", ") : "(aucun département rattaché)";
}

console.log("-- Centre-Poitou-Charente (fichier : départements 16-17-18-28-36-37-41-45-79-86, 0 crédit)");
console.log(`Centre-Poitou-Charente - Orléans-Tours : ${departements("Centre-Poitou-Charente - Orléans-Tours")}`);
console.log(`Centre-Poitou-Charente - Poitiers : ${departements("Centre-Poitou-Charente - Poitiers")}`);

console.log("\n-- POLYNESIE FRANCAISE (fichier : départements 13-04/84-05, 216 crédits)");
const polynesie = db
  .prepare("SELECT spelc, academie FROM ref_spelc WHERE spelc LIKE '%olyn%' OR academie LIKE '%olyn%'")
  .all() as { spelc: string; academie: string }[];
console.log(polynesie.length > 0 ? polynesie : "Aucune entrée 'Polynésie' dans ref_spelc.");
const polynesieDept = db
  .prepare("SELECT departement, spelc, academie FROM ref_departements WHERE academie LIKE '%olyn%'")
  .all() as { departement: string; spelc: string; academie: string }[];
console.log("ref_departements (académie contenant 'olyn') :", polynesieDept.length > 0 ? polynesieDept : "(aucun)");
console.log(`Pour comparaison, Provence-Alpes : ${departements("Provence-Alpes")}`);

console.log("\n-- Antilles / Haute-Savoie (absents du fichier crédits)");
console.log(`Antilles : ${departements("Antilles")}`);
console.log(`Haute-Savoie : ${departements("Haute-Savoie")}`);
