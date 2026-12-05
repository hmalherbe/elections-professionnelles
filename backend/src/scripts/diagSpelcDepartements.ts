import { db } from "../db/index.js";

/**
 * Diagnostic : quels départements sont rattachés à un Spelc donné (ou à
 * tous), d'après le référentiel officiel (ref_departements) — pour
 * confirmer/infirmer une hypothèse de correspondance entre un nom utilisé
 * dans un fichier externe (ex. "Toulouse - Gascogne - Pyrénées" dans le
 * fichier crédits SMS) et le nom officiel du Spelc (ex. "Haute-Garonne
 * Ariège Gers").
 *
 * Usage : npx tsx src/scripts/diagSpelcDepartements.ts ["<nom du Spelc>"]
 * (sans argument : liste tous les Spelc avec leurs départements)
 */
const filtre = process.argv[2];

const rows = db
  .prepare(
    `SELECT spelc, GROUP_CONCAT(departement, ', ') AS departements
     FROM ref_departements
     ${filtre ? "WHERE spelc = ?" : ""}
     GROUP BY spelc
     ORDER BY spelc`
  )
  .all(...(filtre ? [filtre] : [])) as { spelc: string; departements: string }[];

if (rows.length === 0) {
  console.log(filtre ? `Aucun département trouvé pour "${filtre}".` : "Aucun département dans le référentiel.");
  process.exit(0);
}

for (const r of rows) {
  console.log(`${r.spelc} : ${r.departements}`);
}
