/**
 * Répare les noms de fichiers déjà stockés en base avant le correctif du
 * 2026-12-20 (voir lib/filename.ts#fixUploadFilename) : multer/busboy
 * décodaient les noms de fichiers multipart en latin1 au lieu d'UTF-8,
 * corrompant tout nom accentué (ex. "Capture d'écran...png" stocké comme
 * "Capture d'Ã©cran...png"). Ce correctif empêche le problème pour les
 * NOUVEAUX dépôts ; ce script répare ceux déjà en base.
 *
 * Sécurité : un nom n'est corrigé que si le réencoder en latin1 puis le
 * redécoder en UTF-8 donne un résultat (a) valide (sans caractère de
 * remplacement U+FFFD) ET (b) différent de l'original. Un nom déjà correct
 * (ex. "café.pdf") échoue systématiquement au test (a) — le réencoder en
 * latin1 puis le redécoder en UTF-8 produit une séquence invalide — donc
 * n'est JAMAIS modifié par erreur. Un nom purement ASCII échoue au test (b)
 * (aucun changement) et n'est pas touché non plus.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/repairMojibakeFilenames.ts            (aperçu, ne modifie rien)
 *   npx tsx src/scripts/repairMojibakeFilenames.ts --apply    (applique les corrections affichées)
 */
import { db, migrate } from "../db/index.js";

migrate();

const apply = process.argv.includes("--apply");

function candidateFix(original: string): string | null {
  const decoded = Buffer.from(original, "latin1").toString("utf8");
  if (decoded.includes("\uFFFD")) return null; // séquence invalide : nom déjà correct, ne pas toucher
  if (decoded === original) return null; // rien à changer (nom déjà ASCII)
  return decoded;
}

interface Target {
  table: string;
  idColumn: string;
  nameColumn: string;
  label: string;
}

const TARGETS: Target[] = [
  { table: "documents", idColumn: "id", nameColumn: "original_name", label: "Documents déposés" },
  { table: "message_attachments", idColumn: "id", nameColumn: "original_name", label: "Pièces jointes de messages" },
  { table: "imports", idColumn: "id", nameColumn: "filename", label: "Fichiers d'import quotidien" },
];

let totalFixed = 0;

for (const target of TARGETS) {
  const rows = db.prepare(`SELECT ${target.idColumn} AS id, ${target.nameColumn} AS name FROM ${target.table}`).all() as {
    id: number;
    name: string | null;
  }[];

  const candidates = rows
    .filter((r): r is { id: number; name: string } => typeof r.name === "string")
    .map((r) => ({ id: r.id, name: r.name, fixed: candidateFix(r.name) }))
    .filter((r) => r.fixed !== null) as { id: number; name: string; fixed: string }[];

  console.log(`\n=== ${target.label} (table ${target.table}) : ${candidates.length} nom(s) à corriger sur ${rows.length} ===`);
  if (candidates.length === 0) continue;

  for (const c of candidates) {
    console.log(`  #${c.id} : "${c.name}"  ->  "${c.fixed}"`);
  }

  if (apply) {
    const update = db.prepare(`UPDATE ${target.table} SET ${target.nameColumn} = ? WHERE ${target.idColumn} = ?`);
    const tx = db.transaction(() => {
      for (const c of candidates) update.run(c.fixed, c.id);
    });
    tx();
    console.log(`  -> ${candidates.length} ligne(s) mise(s) à jour.`);
    totalFixed += candidates.length;
  }
}

if (!apply) {
  console.log(
    "\nAperçu uniquement, rien n'a été modifié. Relancez avec --apply pour appliquer les corrections ci-dessus :\n  npx tsx src/scripts/repairMojibakeFilenames.ts --apply"
  );
} else {
  console.log(`\n✅ ${totalFixed} nom(s) de fichier corrigé(s) au total.`);
}
