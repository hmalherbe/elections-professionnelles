/**
 * Diagnostic en lecture seule : pourquoi un message envoyé (depuis l'admin
 * général, ciblage par rôle+Spelc) à un Spelc donné n'apparaît pas dans la
 * boîte de réception du compte admin Spelc correspondant — compare la
 * valeur exacte de users.spelc (avec les codes caractères, pour repérer un
 * espace/accent différent de celui utilisé au moment de l'envoi) à
 * ref_spelc.spelc, et vérifie si des lignes message_user_links existent pour
 * ce compte.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagMessageSpelc.ts "Côte d'Azur"
 */
import { db, migrate } from "../db/index.js";

migrate();

const spelcArg = process.argv[2];
if (!spelcArg) {
  console.error("Usage: npx tsx src/scripts/diagMessageSpelc.ts \"<nom du Spelc>\"");
  process.exit(1);
}

function showCodes(value: string): string {
  return [...value].map((c) => `${c}(${c.codePointAt(0)})`).join(" ");
}

console.log(`Recherche autour de : "${spelcArg}"\n`);

// Toute apostrophe (droite, courbe...) ou espace devient un joker SQL '%' :
// on ne sait pas quelle apostrophe/espace exact est stocké en base, donc on
// ne la retire pas (ça casserait le LIKE, la chaîne réelle la contient
// toujours) — on la remplace par un joker pour matcher n'importe laquelle.
const likePattern = `%${spelcArg.replace(/['’ ]/g, "%")}%`;

const refRows = db.prepare("SELECT spelc FROM ref_spelc WHERE spelc LIKE ?").all(likePattern) as {
  spelc: string;
}[];
console.log(`ref_spelc — ${refRows.length} correspondance(s) (motif "${likePattern}") :`);
for (const r of refRows) console.log(`  "${r.spelc}" — codes: ${showCodes(r.spelc)}`);

const userRows = db
  .prepare("SELECT id, email, role, spelc, academie FROM users WHERE role = 'admin_spelc' AND spelc LIKE ?")
  .all(likePattern) as { id: number; email: string; role: string; spelc: string | null; academie: string | null }[];
console.log(`\nComptes admin_spelc correspondants — ${userRows.length} :`);
for (const u of userRows) {
  console.log(`  id=${u.id} email=${u.email} spelc="${u.spelc}" — codes: ${u.spelc ? showCodes(u.spelc) : "(null)"}`);
}

if (refRows.length === 0 && userRows.length === 0) {
  console.log("\nAucune correspondance même avec un motif élargi — liste complète pour comparaison visuelle :");
  const allRefSpelcs = db.prepare("SELECT spelc FROM ref_spelc ORDER BY spelc").all() as { spelc: string }[];
  console.log(`\nTous les ref_spelc.spelc (${allRefSpelcs.length}) :`);
  for (const r of allRefSpelcs) console.log(`  "${r.spelc}"`);
  const allAdminSpelcUsers = db.prepare("SELECT id, email, spelc FROM users WHERE role = 'admin_spelc' ORDER BY spelc").all() as {
    id: number;
    email: string;
    spelc: string | null;
  }[];
  console.log(`\nTous les comptes admin_spelc (${allAdminSpelcUsers.length}) :`);
  for (const u of allAdminSpelcUsers) console.log(`  id=${u.id} email=${u.email} spelc="${u.spelc}"`);
  process.exit(0);
}

if (userRows.length === 0) {
  console.log("\nAucun compte admin_spelc ne correspond — vérifiez l'orthographe exacte utilisée à la création du compte.");
  process.exit(0);
}

const exactRef = refRows.find((r) => userRows.some((u) => u.spelc === r.spelc));
if (!exactRef && refRows.length > 0) {
  console.log(
    "\n⚠️  Aucune valeur de ref_spelc.spelc ne correspond EXACTEMENT à users.spelc pour ce(s) compte(s) — " +
      "si l'admin général a choisi le Spelc dans une liste basée sur ref_spelc, la résolution des destinataires " +
      "(qui compare users.spelc à la valeur choisie) peut échouer silencieusement."
  );
}

for (const u of userRows) {
  const links = db
    .prepare(
      `SELECT mul.message_id, mul.read_at, m.subject, m.created_at, m.sender_user_id
       FROM message_user_links mul JOIN messages m ON m.id = mul.message_id
       WHERE mul.user_id = ? ORDER BY m.created_at DESC`
    )
    .all(u.id) as { message_id: number; read_at: string | null; subject: string | null; created_at: string; sender_user_id: number | null }[];
  console.log(`\nmessage_user_links pour ${u.email} (id=${u.id}) — ${links.length} ligne(s) :`);
  for (const l of links) {
    console.log(`  message #${l.message_id} "${l.subject ?? "(sans objet)"}" — créé ${l.created_at} — lu: ${l.read_at ?? "non"}`);
  }
}

console.log("\nDerniers messages racine envoyés (tous destinataires confondus) :");
const recentMessages = db
  .prepare(
    `SELECT m.id, m.subject, m.created_at, u.email AS sender_email,
            (SELECT COUNT(*) FROM message_user_links WHERE message_id = m.id) AS recipient_count
     FROM messages m LEFT JOIN users u ON u.id = m.sender_user_id
     WHERE m.parent_message_id IS NULL ORDER BY m.created_at DESC LIMIT 10`
  )
  .all() as { id: number; subject: string | null; created_at: string; sender_email: string | null; recipient_count: number }[];
for (const m of recentMessages) {
  console.log(`  #${m.id} "${m.subject ?? "(sans objet)"}" — de ${m.sender_email ?? "?"} — ${m.created_at} — ${m.recipient_count} destinataire(s)`);
}

console.log("\n(Lecture seule — rien n'a été modifié.)");
