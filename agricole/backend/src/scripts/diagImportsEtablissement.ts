import { db } from "../db/index.js";

/**
 * Diagnostic : les imports agricoles récents ont-ils bien un établissement
 * renseigné (voir correctif parsers/emargements.ts, nomEtablissement) ? Pour
 * chaque scrutin, liste les imports récents (date, nb lignes) et, pour le
 * plus récent de chacun, la part de lignes avec un établissement NULL.
 *
 * Usage : npx tsx src/scripts/diagImportsEtablissement.ts
 */
const imports = db
  .prepare("SELECT id, scrutin, filename, imported_at, row_count FROM imports ORDER BY imported_at DESC LIMIT 10")
  .all() as { id: number; scrutin: string; filename: string | null; imported_at: string; row_count: number }[];

console.log("10 imports les plus récents :");
for (const imp of imports) {
  console.log(`   #${imp.id} scrutin=${imp.scrutin} fichier="${imp.filename ?? "?"}" ${imp.imported_at} (${imp.row_count} lignes)`);
}

const scrutins = [...new Set(imports.map((i) => i.scrutin))];
console.log("\n-- Détail établissement sur le dernier import de chaque scrutin :");
for (const scrutin of scrutins) {
  const latest = db
    .prepare("SELECT id, imported_at FROM imports WHERE scrutin = ? ORDER BY imported_at DESC, id DESC LIMIT 1")
    .get(scrutin) as { id: number; imported_at: string } | undefined;
  if (!latest) continue;
  const total = (db.prepare("SELECT COUNT(*) AS n FROM emargements WHERE import_id = ?").get(latest.id) as { n: number }).n;
  const nullEtab = (
    db.prepare("SELECT COUNT(*) AS n FROM emargements WHERE import_id = ? AND etablissement IS NULL").get(latest.id) as {
      n: number;
    }
  ).n;
  console.log(
    `   ${scrutin} : import #${latest.id} (${latest.imported_at}), ${total} lignes, ${nullEtab} sans établissement (${total > 0 ? ((nullEtab / total) * 100).toFixed(0) : 0}%)`
  );
}
