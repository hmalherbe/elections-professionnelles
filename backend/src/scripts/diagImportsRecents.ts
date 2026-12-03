/**
 * Diagnostic en lecture seule (aucune modification) : liste les imports
 * académiques les plus récents, tous académies confondues, avec la
 * représentation exacte (y compris les codes de caractères) du nom
 * d'académie stocké — pour repérer un éventuel problème d'encodage/
 * normalisation Unicode (ex. "é" composé vs décomposé) qui ferait qu'une
 * requête filtrée sur le nom "attendu" ne retrouve pas le bon import.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagImportsRecents.ts [limite=15]
 */
import { db, migrate } from "../db/index.js";

migrate();

const limite = Number(process.argv[2] ?? 15);

const rows = db
  .prepare(
    `SELECT id, academie, degre, filename, imported_at, row_count
     FROM imports WHERE scope = 'academique' ORDER BY id DESC LIMIT ?`
  )
  .all(limite) as { id: number; academie: string; degre: string; filename: string | null; imported_at: string; row_count: number }[];

console.log(`${rows.length} import(s) académique(s) les plus récent(s) :\n`);
for (const r of rows) {
  const codes = Array.from(r.academie)
    .map((c) => c.codePointAt(0)!.toString(16))
    .join(",");
  console.log(
    `id=${r.id}  degre=${r.degre}  imported_at=${r.imported_at}  row_count=${r.row_count}  fichier="${r.filename}"\n` +
      `   academie="${r.academie}"  (longueur=${r.academie.length}, code points hex=[${codes}])`
  );
}

console.log("\n(Lecture seule — rien n'a été modifié.)");
