/**
 * Ajoute le département 975 (Saint-Pierre-et-Miquelon) au référentiel
 * ref_departements, rattaché au Spelc "Haute-Normandie" et à l'académie
 * "Normandie" — jusqu'ici absent de la table (voir
 * diagDepartement975Et00.ts), ce qui classait ses 48 électeurs dans
 * "Non déterminé" (voir diagNonDetermineSousNonDetermine.ts).
 *
 * ATTENTION : ref_departements est entièrement remplacée à chaque
 * réimport du fichier Excel référentiel "départements/Spelc/académie"
 * (voir services/reference.ts#loadDepartementsWorkbook) — cette
 * correction en base sautera au prochain réimport si la ligne
 * "975 / Haute-Normandie / Normandie" n'est pas aussi ajoutée dans le
 * fichier source lui-même (même situation déjà rencontrée pour les
 * départements 73/74).
 *
 * Mode dry-run par défaut ; ajouter --apply pour appliquer réellement.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/ajouterDepartement975Normandie.ts            (dry-run)
 *   npx tsx src/scripts/ajouterDepartement975Normandie.ts --apply    (applique)
 */
import { db, migrate } from "../db/index.js";

migrate();

const DEPARTEMENT = "975";
const SPELC = "Haute-Normandie";
const ACADEMIE = "Normandie";
const apply = process.argv.includes("--apply");

const existing = db.prepare("SELECT spelc, academie FROM ref_departements WHERE departement = ?").get(DEPARTEMENT) as
  | { spelc: string; academie: string }
  | undefined;

if (existing) {
  console.log(`Département ${DEPARTEMENT} déjà présent : Spelc "${existing.spelc}", académie "${existing.academie}".`);
  if (existing.spelc === SPELC && existing.academie === ACADEMIE) {
    console.log("Déjà correct, rien à faire.");
    process.exit(0);
  }
  console.log(`${apply ? "Mise à jour" : "Serait mis à jour (dry-run)"} vers Spelc "${SPELC}", académie "${ACADEMIE}".`);
  if (apply) db.prepare("UPDATE ref_departements SET spelc = ?, academie = ? WHERE departement = ?").run(SPELC, ACADEMIE, DEPARTEMENT);
} else {
  console.log(`Département ${DEPARTEMENT} absent — ${apply ? "ajouté" : "serait ajouté (dry-run)"} avec Spelc "${SPELC}", académie "${ACADEMIE}".`);
  if (apply) db.prepare("INSERT INTO ref_departements (departement, spelc, academie) VALUES (?, ?, ?)").run(DEPARTEMENT, SPELC, ACADEMIE);
}

console.log("\n--- emargements (déjà importés) ---");
const rows = db.prepare("SELECT spelc, academie, COUNT(*) AS n FROM emargements WHERE departement = ? GROUP BY spelc, academie").all(
  DEPARTEMENT
) as { spelc: string | null; academie: string | null; n: number }[];
const aCorrigerCount = rows
  .filter((r) => r.spelc !== SPELC || r.academie !== ACADEMIE)
  .reduce((sum, r) => sum + r.n, 0);
for (const r of rows) console.log(`  spelc="${r.spelc}" academie="${r.academie}" : ${r.n} ligne(s)`);
console.log(`-> ${aCorrigerCount} ligne(s) ${apply ? "corrigée(s)" : "à corriger (dry-run)"}.`);
if (apply && aCorrigerCount > 0) {
  db.prepare(
    "UPDATE emargements SET spelc = ?, academie = ? WHERE departement = ? AND (spelc IS NULL OR spelc != ? OR academie IS NULL OR academie != ?)"
  ).run(SPELC, ACADEMIE, DEPARTEMENT, SPELC, ACADEMIE);
}

if (!apply) {
  console.log("\nDry-run — rien n'a été modifié. Relancez avec --apply pour appliquer réellement.");
} else {
  console.log(
    "\nRedémarrez le conteneur backend (docker compose restart backend) pour recharger les caches en mémoire.\n" +
      'ATTENTION : ajoutez aussi la ligne "975 / Haute-Normandie / Normandie" dans le fichier Excel référentiel source, ' +
      "sinon cette correction sautera au prochain réimport."
  );
}
