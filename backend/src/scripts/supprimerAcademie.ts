/**
 * Supprime toute trace d'une académie du référentiel et des imports déjà
 * faits sous ce nom — pour une académie fantôme (ex. "localhost", saisie
 * de test) apparue dans la carte "Import académique, académie par
 * académie" de l'admin général (alimentée par ref_academie_scrutins) sans
 * jamais avoir été un vrai territoire.
 *
 * Supprime, dans cet ordre :
 *   - ref_academie_scrutins (le type de scrutin de cette académie) ;
 *   - ref_departements (tout département qui pointait dessus) ;
 *   - imports (et, par cascade, leurs emargements) faits sous ce nom.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/supprimerAcademie.ts "<nom académie>"
 */
import { db, migrate } from "../db/index.js";

migrate();

const academie = process.argv[2];
if (!academie) {
  console.error('Usage : npx tsx src/scripts/supprimerAcademie.ts "<nom académie>"');
  process.exit(1);
}

const importIds = (db.prepare("SELECT id FROM imports WHERE scope = 'academique' AND academie = ?").all(academie) as { id: number }[]).map(
  (r) => r.id
);
const emargementsCount = importIds.length
  ? (
      db
        .prepare(`SELECT COUNT(*) AS c FROM emargements WHERE import_id IN (${importIds.map(() => "?").join(",")})`)
        .get(...importIds) as { c: number }
    ).c
  : 0;
const departementsCount = (db.prepare("SELECT COUNT(*) AS c FROM ref_departements WHERE academie = ?").get(academie) as { c: number }).c;
const scrutinRow = db.prepare("SELECT 1 FROM ref_academie_scrutins WHERE academie = ?").get(academie);

console.log(`Académie "${academie}" :`);
console.log(`  - ref_academie_scrutins : ${scrutinRow ? "1 ligne" : "0 ligne"}`);
console.log(`  - ref_departements : ${departementsCount} ligne(s)`);
console.log(`  - imports : ${importIds.length} ligne(s), ${emargementsCount} émargement(s) associé(s) (supprimés en cascade)`);

const tx = db.transaction(() => {
  db.prepare("DELETE FROM ref_academie_scrutins WHERE academie = ?").run(academie);
  db.prepare("DELETE FROM ref_departements WHERE academie = ?").run(academie);
  db.prepare("DELETE FROM imports WHERE scope = 'academique' AND academie = ?").run(academie);
});
tx();

console.log("Supprimé.");
