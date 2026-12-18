/**
 * Nettoyage ponctuel des messages racine du Centre de messagerie créés sans
 * aucun destinataire (voir routes/messages.ts — un ciblage par rôle+Spelc
 * ne correspondant à aucun compte créait le message quand même, désormais
 * refusé pour les futurs envois). Supprime uniquement les fils racine
 * (parent_message_id NULL) n'ayant aucune ligne message_user_links ; les
 * éventuelles réponses d'un tel fil sont supprimées en cascade (FK ON
 * DELETE CASCADE sur messages.parent_message_id).
 *
 * Mode dry-run par défaut ; ajouter --apply pour supprimer réellement.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/supprimerMessagesOrphelins.ts            (dry-run)
 *   npx tsx src/scripts/supprimerMessagesOrphelins.ts --apply    (applique)
 */
import { db, migrate } from "../db/index.js";

migrate();

const apply = process.argv.includes("--apply");

const rows = db
  .prepare(
    `SELECT m.id, m.subject, m.created_at, u.email AS sender_email
     FROM messages m
     LEFT JOIN users u ON u.id = m.sender_user_id
     WHERE m.parent_message_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM message_user_links WHERE message_id = m.id)`
  )
  .all() as { id: number; subject: string | null; created_at: string; sender_email: string | null }[];

if (rows.length === 0) {
  console.log("Aucun message orphelin (sans destinataire) trouvé — rien à faire.");
  process.exit(0);
}

console.log(`${rows.length} message(s) orphelin(s) ${apply ? "à supprimer" : "seraient supprimés (dry-run)"} :`);
for (const r of rows) console.log(`  #${r.id} "${r.subject ?? "(sans objet)"}" — de ${r.sender_email ?? "?"} — ${r.created_at}`);

if (!apply) {
  console.log("\nDry-run — rien n'a été modifié. Relancez avec --apply pour supprimer réellement.");
  process.exit(0);
}

const result = db.prepare(`DELETE FROM messages WHERE id IN (${rows.map(() => "?").join(",")})`).run(...rows.map((r) => r.id));
console.log(`\n${result.changes} message(s) supprimé(s).`);
