/**
 * Diagnostic en lecture seule : pourquoi les 18 lignes CNED/Réseau Canopé
 * (département 86, import académique local de Normandie) ressortent
 * maintenant avec spelc=null au lieu de "Centre-Poitou-Charente - Poitiers"
 * — vérifie l'entrée actuelle de ref_departements pour le département 86,
 * et le département brut stocké sur ces 18 lignes d'émargement.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagDepartement86.ts
 */
import { db, migrate } from "../db/index.js";
import { currentImportIds } from "../services/stats.js";

migrate();

const refRow = db.prepare("SELECT spelc, academie FROM ref_departements WHERE departement = ?").get("86") as
  | { spelc: string; academie: string }
  | undefined;
console.log("ref_departements, département 86 :", refRow ?? "ABSENT");

const ids = currentImportIds("academique", "Normandie");
if (ids.length === 0) {
  console.log('Aucun import académique local actuel pour "Normandie".');
  process.exit(0);
}
const placeholders = ids.map(() => "?").join(",");
const rows = db
  .prepare(
    `SELECT nom, prenom, departement, spelc, affectation FROM emargements WHERE import_id IN (${placeholders}) AND spelc IS NULL`
  )
  .all(...ids) as { nom: string; prenom: string; departement: string | null; spelc: string | null; affectation: string | null }[];
console.log(`\n${rows.length} ligne(s) à spelc NULL dans l'import local de Normandie :`);
for (const r of rows) console.log(`  ${r.nom} ${r.prenom} — département "${r.departement}" — ${r.affectation ?? "(établissement vide)"}`);

console.log("\n(Lecture seule — rien n'a été modifié.)");
