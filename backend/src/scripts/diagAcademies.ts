/**
 * Diagnostic en lecture seule (aucune modification) pour comprendre pourquoi
 * aucun fichier d'import académique n'a encore été choisi pour une liste
 * d'académies données. Vérifie, pour chacune :
 *   - sa présence dans ref_academie_scrutins (type de scrutin attendu) ;
 *   - sa présence dans ref_departements (départements qui lui sont rattachés) ;
 *   - le nombre de comptes admin_academique dont le champ "academie" la cible ;
 *   - l'historique des imports (scope='academique') déjà faits sous ce nom,
 *     par degré.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagAcademies.ts "Mayotte" "Nouvelle-Calédonie" "Orléans-Tours"
 */
import { db, migrate } from "../db/index.js";

migrate();

const academies = process.argv.slice(2);
if (academies.length === 0) {
  console.error('Usage : npx tsx src/scripts/diagAcademies.ts "<académie 1>" ["<académie 2>" ...]');
  process.exit(1);
}

for (const academie of academies) {
  console.log(`\n=== ${academie} ===`);

  const scrutinRow = db.prepare("SELECT type_1d, type_2d FROM ref_academie_scrutins WHERE academie = ?").get(academie) as
    | { type_1d: string; type_2d: string }
    | undefined;
  console.log(
    scrutinRow
      ? `  ref_academie_scrutins : OK (1D=${scrutinRow.type_1d}, 2D=${scrutinRow.type_2d})`
      : "  ref_academie_scrutins : ABSENTE — l'académie n'est pas dans ce référentiel"
  );

  const departements = db.prepare("SELECT departement, spelc FROM ref_departements WHERE academie = ?").all(academie) as {
    departement: string;
    spelc: string;
  }[];
  console.log(
    departements.length
      ? `  ref_departements : ${departements.length} département(s) — ${departements.map((d) => `${d.departement} (${d.spelc})`).join(", ")}`
      : "  ref_departements : ABSENTE — aucun département rattaché à cette académie"
  );

  const admins = db
    .prepare("SELECT id, email FROM users WHERE role = 'admin_academique' AND academie = ?")
    .all(academie) as { id: number; email: string }[];
  console.log(
    admins.length
      ? `  comptes admin_academique : ${admins.length} — ${admins.map((a) => a.email).join(", ")}`
      : "  comptes admin_academique : AUCUN — personne n'a de compte pour importer cette académie"
  );

  const imports = db
    .prepare(
      "SELECT degre, filename, imported_at, row_count FROM imports WHERE scope = 'academique' AND academie = ? ORDER BY imported_at DESC"
    )
    .all(academie) as { degre: string | null; filename: string | null; imported_at: string; row_count: number }[];
  console.log(
    imports.length
      ? `  imports : ${imports.length} — ` +
          imports.map((i) => `[${i.degre ?? "?"}] ${i.filename ?? "(sans nom)"} le ${i.imported_at} (${i.row_count} lignes)`).join(" | ")
      : "  imports : AUCUN — jamais importé sous ce nom exact"
  );
}

console.log("\n(Lecture seule — rien n'a été modifié.)");
