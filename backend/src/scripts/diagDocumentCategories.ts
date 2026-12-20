/**
 * Diagnostic en lecture seule : liste toutes les catégories du Centre de
 * dépôt et de partage de documents (deposit ET readonly) avec, pour chacune,
 * les documents qu'elle contient et leur ciblage (diffusé à tous les Spelcs,
 * ou à une liste précise — pour une catégorie "readonly" ; le Spelc déposant
 * pour une catégorie "deposit"). Ne modifie rien en base.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagDocumentCategories.ts
 */
import { db, migrate } from "../db/index.js";

migrate();

interface CategoryRow {
  id: number;
  name: string;
  kind: "deposit" | "readonly";
  created_at: string;
}

interface DocumentRow {
  id: number;
  spelc: string | null;
  shared_with_all: number;
  original_name: string;
  size_bytes: number;
  uploaded_at: string;
  uploader_email: string | null;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

const categories = db.prepare("SELECT id, name, kind, created_at FROM document_categories ORDER BY kind, name").all() as CategoryRow[];

if (categories.length === 0) {
  console.log("Aucune catégorie de document en base (même pas les 2 catégories de dépôt fixes — vérifier que la migration a tourné).");
  process.exit(0);
}

for (const cat of categories) {
  console.log(`\n=== [${cat.kind}] "${cat.name}" (id ${cat.id}, créée le ${cat.created_at}) ===`);

  const docs = db
    .prepare(
      `SELECT d.id, d.spelc, d.shared_with_all, d.original_name, d.size_bytes, d.uploaded_at, u.email AS uploader_email
       FROM documents d
       LEFT JOIN users u ON u.id = d.uploaded_by
       WHERE d.category_id = ?
       ORDER BY d.uploaded_at DESC`
    )
    .all(cat.id) as DocumentRow[];

  if (docs.length === 0) {
    console.log("  (aucun document déposé)");
    continue;
  }

  for (const doc of docs) {
    const targets = db.prepare("SELECT spelc FROM document_targets WHERE document_id = ?").all(doc.id) as { spelc: string }[];
    let scope: string;
    if (cat.kind === "deposit") {
      scope = `déposé par le Spelc ${doc.spelc ?? "?"}`;
    } else if (doc.shared_with_all) {
      scope = "diffusé à TOUS les Spelcs";
    } else if (targets.length > 0) {
      scope = `diffusé à : ${targets.map((t) => t.spelc).join(", ")}`;
    } else {
      scope = "⚠️ ni diffusé à tous, ni ciblé — invisible pour tout Spelc/académie (incohérence à vérifier)";
    }
    console.log(
      `  - "${doc.original_name}" (${formatSize(doc.size_bytes)}), déposé le ${doc.uploaded_at} par ${doc.uploader_email ?? "compte supprimé"} — ${scope}`
    );
  }
}

console.log(`\n(${categories.length} catégorie(s) au total.)`);
