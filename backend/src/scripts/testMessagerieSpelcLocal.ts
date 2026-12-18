/**
 * Test de bout en bout, en conditions réelles, de "Côté Spelc local" :
 * un admin Spelc doit pouvoir écrire à un animateur de son réseau local
 * (ou un directeur de campagne), et recevoir sa réponse.
 *
 * Crée un compte animateur temporaire rattaché à un Spelc existant, vérifie
 * qu'il apparaît bien dans la liste de destinataires que l'admin Spelc
 * obtiendrait (même requête que GET /messages/compose-options), envoie un
 * vrai message via le service de production (createMessage), vérifie qu'il
 * arrive dans la boîte de réception de l'animateur (listInbox/getThread),
 * répond (replyToMessage), vérifie que ça remonte bien non lu pour l'admin
 * Spelc — puis supprime tout ce que ce script a créé (compte de test et
 * message de test), qu'il ait réussi ou échoué.
 *
 * notification_channel du compte de test est forcé à 'none' pour ne
 * déclencher aucun envoi e-mail/SMS réel.
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/testMessagerieSpelcLocal.ts ["<nom du Spelc>"]
 *   (par défaut : le premier Spelc trouvé ayant un compte admin_spelc)
 */
import bcrypt from "bcryptjs";
import { db, migrate } from "../db/index.js";
import { createMessage, listInbox, getThread, replyToMessage } from "../services/messages.js";

migrate();

const TEST_EMAIL = "test-animateur-messagerie@exemple-test.fr";
let failures = 0;

function check(label: string, ok: boolean, detail?: string) {
  console.log(`${ok ? "✅" : "❌"} ${label}${detail ? " — " + detail : ""}`);
  if (!ok) failures++;
}

// Nettoyage d'un éventuel résidu d'une exécution précédente interrompue.
db.prepare("DELETE FROM users WHERE email = ?").run(TEST_EMAIL);

const spelcArg = process.argv[2];
const adminSpelc = (
  spelcArg
    ? db.prepare("SELECT id, email, spelc FROM users WHERE role = 'admin_spelc' AND spelc = ?").get(spelcArg)
    : db.prepare("SELECT id, email, spelc FROM users WHERE role = 'admin_spelc' ORDER BY id LIMIT 1").get()
) as { id: number; email: string; spelc: string } | undefined;

if (!adminSpelc) {
  console.error(spelcArg ? `Aucun compte admin_spelc pour le Spelc "${spelcArg}".` : "Aucun compte admin_spelc trouvé en base.");
  process.exit(1);
}
const admin = adminSpelc;
console.log(`Spelc de test : "${admin.spelc}" (admin : ${admin.email})\n`);

let animateurId: number | null = null;
let messageId: number | null = null;

async function run() {
  // 1. Création du compte animateur temporaire, rattaché au même Spelc.
  const info = db
    .prepare(
      `INSERT INTO users (email, password_hash, role, spelc, nom, prenom, notification_channel)
       VALUES (?, ?, 'animateur', ?, 'TEST', 'ANIMATEUR', 'none')`
    )
    .run(TEST_EMAIL, bcrypt.hashSync("mot-de-passe-de-test-temporaire", 4), admin.spelc);
  animateurId = info.lastInsertRowid as number;
  check("Compte animateur de test créé", true, `id=${animateurId}`);

  // 2. Même requête que GET /messages/compose-options pour un admin_spelc
  //    (routes/messages.ts) : l'animateur doit y apparaître.
  const candidates = db
    .prepare(`SELECT id, email FROM users WHERE role IN ('animateur','directeur_campagne') AND spelc = ?`)
    .all(admin.spelc) as { id: number; email: string }[];
  check(
    "L'animateur de test apparaît dans les destinataires proposés à l'admin Spelc",
    candidates.some((c) => c.id === animateurId)
  );

  // 3. Envoi d'un vrai message (même service que POST /messages).
  messageId = await createMessage({
    senderId: admin.id,
    subject: "Test automatique — Côté Spelc local",
    body: "Message de test automatique, sera supprimé à la fin de ce script.",
    categoryId: null,
    recipientIds: [animateurId],
  });
  check("Message envoyé par l'admin Spelc", true, `message #${messageId}`);

  // 4. L'animateur doit le voir dans sa boîte de réception, non lu.
  const animateurInbox = listInbox(animateurId, null);
  const received = animateurInbox.find((m) => m.id === messageId);
  check("Le message apparaît dans la boîte de réception de l'animateur", Boolean(received));
  check("Le message est marqué non lu pour l'animateur", Boolean(received?.unread));

  // 5. Ouvrir le fil (marque lu) puis répondre, comme le ferait l'animateur.
  const thread = getThread(messageId, animateurId);
  check("L'animateur peut ouvrir le fil", Boolean(thread));
  const replyId = await replyToMessage({ rootMessageId: messageId, senderId: animateurId, body: "Réponse de test automatique." });
  check("La réponse de l'animateur est acceptée", replyId !== null);

  // 6. L'admin Spelc doit voir le fil remonter en non lu suite à la réponse.
  const adminInbox = listInbox(admin.id, null);
  const adminView = adminInbox.find((m) => m.id === messageId);
  check("Le fil réapparaît comme non lu pour l'admin Spelc après la réponse", Boolean(adminView?.unread));
  check("La réponse est bien comptabilisée", adminView?.replyCount === 1);
}

run()
  .catch((err) => {
    console.error("\nErreur inattendue pendant le test :", err);
    failures++;
  })
  .finally(() => {
    if (messageId) db.prepare("DELETE FROM messages WHERE id = ?").run(messageId);
    if (animateurId) db.prepare("DELETE FROM users WHERE id = ?").run(animateurId);
    console.log("\n(Compte et message de test supprimés — aucune trace laissée en base.)");
    console.log(failures === 0 ? "\n✅ Tous les contrôles sont passés." : `\n❌ ${failures} contrôle(s) en échec.`);
    process.exit(failures === 0 ? 0 : 1);
  });
