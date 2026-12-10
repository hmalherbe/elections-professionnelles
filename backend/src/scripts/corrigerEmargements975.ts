/**
 * Corrige le Spelc/académie des émargements déjà importés pour le
 * département 975 (Saint-Pierre-et-Miquelon), d'après la ligne CURRENTE du
 * référentiel ref_departements (lue dynamiquement, pas de valeur en dur) —
 * le fichier Excel référentiel contient déjà "975 / Saint-Pierre-et-Miquelon
 * / Normandie", contrairement à ce que supposait ajouterDepartement975Normandie.ts
 * (qui forçait "Haute-Normandie" à tort). Remplace ce script : réimportez
 * d'abord le fichier référentiel via l'interface (admin général), PUIS
 * lancez celui-ci pour répercuter la correction sur les émargements déjà
 * importés (jamais mis à jour automatiquement par un réimport du
 * référentiel, voir le cas 73/74).
 *
 * Mode dry-run par défaut ; ajouter --apply pour appliquer réellement.
 *
 * Usage (dans le conteneur backend, APRÈS avoir réimporté le référentiel) :
 *   npx tsx src/scripts/corrigerEmargements975.ts            (dry-run)
 *   npx tsx src/scripts/corrigerEmargements975.ts --apply    (applique)
 */
import { db, migrate } from "../db/index.js";

migrate();

const DEPARTEMENT = "975";
const apply = process.argv.includes("--apply");

const ref = db.prepare("SELECT spelc, academie FROM ref_departements WHERE departement = ?").get(DEPARTEMENT) as
  | { spelc: string; academie: string }
  | undefined;

if (!ref) {
  console.error(`Département ${DEPARTEMENT} absent de ref_departements — réimportez d'abord le fichier référentiel.`);
  process.exit(1);
}
console.log(`Référentiel actuel pour le département ${DEPARTEMENT} : Spelc "${ref.spelc}", académie "${ref.academie}".`);

const rows = db
  .prepare("SELECT spelc, academie, COUNT(*) AS n FROM emargements WHERE departement = ? GROUP BY spelc, academie")
  .all(DEPARTEMENT) as { spelc: string | null; academie: string | null; n: number }[];
const aCorrigerCount = rows.filter((r) => r.spelc !== ref.spelc || r.academie !== ref.academie).reduce((sum, r) => sum + r.n, 0);

console.log("\n--- emargements (déjà importés) ---");
for (const r of rows) console.log(`  spelc="${r.spelc}" academie="${r.academie}" : ${r.n} ligne(s)`);
console.log(`-> ${aCorrigerCount} ligne(s) ${apply ? "corrigée(s)" : "à corriger (dry-run)"}.`);
if (apply && aCorrigerCount > 0) {
  db.prepare(
    "UPDATE emargements SET spelc = ?, academie = ? WHERE departement = ? AND (spelc IS NULL OR spelc != ? OR academie IS NULL OR academie != ?)"
  ).run(ref.spelc, ref.academie, DEPARTEMENT, ref.spelc, ref.academie);
}

if (!apply) {
  console.log("\nDry-run — rien n'a été modifié. Relancez avec --apply pour appliquer réellement.");
} else {
  console.log("\nRedémarrez le conteneur backend (docker compose restart backend) pour recharger les caches en mémoire.");
}
