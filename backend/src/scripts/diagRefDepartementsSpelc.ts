/**
 * Diagnostic en lecture seule (aucune modification) : pour un Spelc donné,
 * liste tous les départements du référentiel (ref_departements, fichier
 * "départements/Spelc/académie" chargé par l'admin général) et l'académie
 * attribuée à chacun — spelcAcademies() (services/reference.ts) dérive les
 * académies d'un Spelc de cette table, PAS des fichiers d'émargement : un
 * Spelc rattaché à une académie inattendue vient donc d'une ligne erronée
 * ici (mauvaise académie pour un département), à corriger en réimportant le
 * référentiel corrigé plutôt que dans le code.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagRefDepartementsSpelc.ts "Centre-Poitou-Charente"
 */
import { db, migrate } from "../db/index.js";

migrate();

const spelc = process.argv[2];
if (!spelc) {
  console.error('Usage : npx tsx src/scripts/diagRefDepartementsSpelc.ts "<spelc>"');
  process.exit(1);
}

const rows = db
  .prepare("SELECT departement, academie FROM ref_departements WHERE spelc = ? ORDER BY academie, departement")
  .all(spelc) as { departement: string; academie: string }[];

console.log(`${rows.length} département(s) pour le Spelc "${spelc}" dans le référentiel :\n`);
const parAcademie = new Map<string, string[]>();
for (const r of rows) {
  const list = parAcademie.get(r.academie) ?? [];
  list.push(r.departement);
  parAcademie.set(r.academie, list);
}
for (const [academie, deps] of [...parAcademie.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  console.log(`  Académie "${academie}" : ${deps.join(", ")}`);
}

console.log("\n(Lecture seule — rien n'a été modifié.)");
