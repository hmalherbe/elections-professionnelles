/**
 * Retire du scrutin local CCMA (2nd degré) de Normandie les 18 lignes
 * erronées du CNED et du Réseau Canopé (établissements à code postal 86963/
 * 86961, Poitiers), par erreur dans le fichier académique importé — confirmé
 * comme une erreur du fichier source (pas un rattachement administratif
 * réel), voir diagSpelcAcademieMismatch.ts pour le détail des lignes.
 *
 * Mode dry-run par défaut (aucune modification, liste juste ce qui serait
 * supprimé) ; ajouter --apply pour supprimer réellement.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/supprimerCnedCanopeNormandie.ts            (dry-run)
 *   npx tsx src/scripts/supprimerCnedCanopeNormandie.ts --apply    (applique)
 */
import { db, migrate } from "../db/index.js";
import { currentImportIds } from "../services/stats.js";

migrate();

const ACADEMIE = "Normandie";
const SPELC = "Centre-Poitou-Charente - Poitiers";
const apply = process.argv.includes("--apply");

const ids = currentImportIds("academique", ACADEMIE);
if (ids.length === 0) {
  console.log(`Aucun import académique local actuel pour "${ACADEMIE}".`);
  process.exit(0);
}
const placeholders = ids.map(() => "?").join(",");

const rows = db
  .prepare(
    `SELECT id, nom, prenom, affectation FROM emargements
     WHERE import_id IN (${placeholders}) AND spelc = ?`
  )
  .all(...ids, SPELC) as { id: number; nom: string; prenom: string; affectation: string | null }[];

if (rows.length === 0) {
  console.log(`Aucune ligne "${SPELC}" trouvée dans l'import académique local actuel de "${ACADEMIE}" — rien à faire.`);
  process.exit(0);
}

console.log(`${rows.length} ligne(s) ${apply ? "à supprimer" : "seraient supprimées (dry-run)"} :`);
for (const r of rows) console.log(`  ${r.nom} ${r.prenom} — ${r.affectation ?? "(établissement vide)"}`);

if (!apply) {
  console.log("\nDry-run — rien n'a été modifié. Relancez avec --apply pour supprimer réellement.");
  process.exit(0);
}

const result = db
  .prepare(`DELETE FROM emargements WHERE id IN (${rows.map(() => "?").join(",")})`)
  .run(...rows.map((r) => r.id));

console.log(`\n${result.changes} ligne(s) supprimée(s).`);
console.log("Redémarrez le conteneur backend (docker compose restart backend) pour recharger les caches en mémoire.");
