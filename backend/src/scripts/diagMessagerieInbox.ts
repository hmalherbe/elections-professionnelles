/**
 * Diagnostic en lecture seule : liste tout ce qu'un compte peut voir dans le
 * Centre de messagerie (fils où il est auteur ou destinataire) ainsi que
 * TOUS les messages (racines + réponses) dont il est l'auteur, pour
 * distinguer un vrai manque de la carte "Messages" (qui n'affiche qu'une
 * ligne par fil, pas par message) d'un oubli de réponses comptées dans un
 * fil existant. Ne modifie rien en base.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagMessagerieInbox.ts <email>
 */
import { db, migrate } from "../db/index.js";

migrate();

const email = process.argv[2];
if (!email) {
  console.error("Usage : npx tsx src/scripts/diagMessagerieInbox.ts <email>");
  process.exit(1);
}

const user = db.prepare("SELECT id, email, role, academie, spelc FROM users WHERE email = ?").get(email) as
  | { id: number; email: string; role: string; academie: string | null; spelc: string | null }
  | undefined;

if (!user) {
  console.error(`Aucun compte avec l'email "${email}".`);
  process.exit(1);
}

console.log(`Compte : ${user.email} — rôle ${user.role}, académie=${user.academie ?? "—"}, spelc=${user.spelc ?? "—"}\n`);

interface RootRow {
  id: number;
  subject: string | null;
  sender_user_id: number | null;
  sender_email: string | null;
  created_at: string;
  reply_count: number;
  category_id: number | null;
  category_name: string | null;
  link_exists: number;
}

const roots = db
  .prepare(
    `SELECT m.id, m.subject, m.sender_user_id, u.email AS sender_email, m.created_at, m.category_id, mc.name AS category_name,
            (SELECT COUNT(*) FROM messages r WHERE r.parent_message_id = m.id) AS reply_count,
            (SELECT COUNT(*) FROM message_user_links l WHERE l.message_id = m.id AND l.user_id = ?) AS link_exists
     FROM messages m
     LEFT JOIN users u ON u.id = m.sender_user_id
     LEFT JOIN message_categories mc ON mc.id = m.category_id
     WHERE m.parent_message_id IS NULL
       AND (m.sender_user_id = ? OR EXISTS (SELECT 1 FROM message_user_links l WHERE l.message_id = m.id AND l.user_id = ?))
     ORDER BY m.created_at DESC`
  )
  .all(user.id, user.id, user.id) as RootRow[];

console.log(`=== Fils visibles dans la carte "Messages" (ce que l'inbox doit afficher) : ${roots.length} ===`);
for (const r of roots) {
  console.log(
    `  #${r.id} "${r.subject || "(sans objet)"}" — de ${r.sender_email ?? "?"} (${r.created_at}) — catégorie: ${r.category_name ?? "aucune"} — ${r.reply_count} réponse(s) — lien message_user_links: ${r.link_exists ? "oui" : "non (auteur direct)"}`
  );
}

interface AuthoredRow {
  id: number;
  subject: string | null;
  parent_message_id: number | null;
  created_at: string;
}

const authored = db
  .prepare(
    `SELECT id, subject, parent_message_id, created_at FROM messages WHERE sender_user_id = ? ORDER BY created_at DESC`
  )
  .all(user.id) as AuthoredRow[];

console.log(`\n=== TOUS les messages rédigés par ce compte (racines + réponses) : ${authored.length} ===`);
for (const a of authored) {
  const kind = a.parent_message_id === null ? "NOUVEAU FIL" : `RÉPONSE dans le fil #${a.parent_message_id}`;
  console.log(`  #${a.id} [${kind}] "${a.subject || "(sans objet, normal pour une réponse)"}" — ${a.created_at}`);
}

const totalLinks = db.prepare("SELECT COUNT(*) AS n FROM message_user_links WHERE user_id = ?").get(user.id) as { n: number };
console.log(`\n=== Total de lignes message_user_links pour ce compte (destinataire d'un fil) : ${totalLinks.n} ===`);

console.log(
  `\nRésumé : ${roots.length} fil(s) devrait(ent) apparaître dans la carte "Messages". Si ce nombre est bien 3, le code affiche correctement la réalité des données ; sinon (3 affiché mais ${roots.length} attendu ici), c'est un vrai bug d'affichage à investiguer côté frontend/API.`
);
