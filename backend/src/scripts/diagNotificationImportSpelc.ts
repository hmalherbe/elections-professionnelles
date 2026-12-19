/**
 * Diagnostic en lecture seule (aucune écriture) : pourquoi un compte
 * admin_spelc n'a-t-il pas reçu l'alerte SMS/email "import mis à jour"
 * (voir services/importNotifications.ts) après un import académique ?
 * Vérifie, dans l'ordre où notifyImportUpdate() les détermine :
 *   1. Le compte existe-t-il, avec quel canal/mobile/spelc ?
 *   2. Son Spelc est-il bien rattaché à l'académie importée (spelcAcademies) ?
 *   3. Le fournisseur SMS est-il opérationnel (checkSmsProviderReady) ?
 *   4. Y a-t-il bien eu un import académique récent pour cette académie ?
 *
 * Usage (dans le conteneur backend) :
 *   npx tsx src/scripts/diagNotificationImportSpelc.ts "admin.spelc.ca@elections-pro.fr" "Nice"
 */
import { db, migrate } from "../db/index.js";
import { spelcAcademies } from "../services/reference.js";
import { checkSmsProviderReady, getActiveSmsProvider } from "../services/smsProvider.js";
import { getGlobalSmsSender, getBrevoApiKey } from "../services/brevo.js";
import { isSmsenvoiConfigured } from "../services/smsenvoi.js";

migrate();

const email = process.argv[2];
const academieAttendue = process.argv[3];

if (!email) {
  console.error('Usage : npx tsx src/scripts/diagNotificationImportSpelc.ts "<email>" ["<académie importée>"]');
  process.exit(1);
}

console.log(`\n=== Compte "${email}" ===`);
const user = db
  .prepare("SELECT id, email, role, spelc, academie, mobile, notification_channel FROM users WHERE email = ?")
  .get(email) as
  | { id: number; email: string; role: string; spelc: string | null; academie: string | null; mobile: string | null; notification_channel: string }
  | undefined;

if (!user) {
  console.log("❌ Aucun compte avec cet email. Vérifiez l'orthographe exacte (y compris la casse et les accents).");
  process.exit(0);
}
console.log(`Rôle : ${user.role}`);
console.log(`Spelc : ${user.spelc ?? "(aucun)"}`);
console.log(`Canal de notification : ${user.notification_channel}`);
console.log(`Mobile renseigné : ${user.mobile ? `oui (${user.mobile})` : "NON"}`);

if (user.role !== "admin_spelc") {
  console.log("⚠️  Ce compte n'est pas admin_spelc : l'alerte d'import ne cible que les comptes admin_spelc.");
}
if (user.notification_channel !== "sms") {
  console.log(
    `❌ CAUSE PROBABLE : le canal de notification de ce compte est "${user.notification_channel}", pas "sms". ` +
      "Aucun SMS n'est envoyé dans ce cas (un email l'est, si une clé Brevo est configurée — voir plus bas). " +
      'Changez le canal en "SMS" dans l\'onglet Utilisateurs (admin général) pour recevoir des SMS.'
  );
} else if (!user.mobile || !user.mobile.trim()) {
  console.log(
    '❌ CAUSE PROBABLE : canal "sms" choisi, mais aucun numéro de mobile renseigné sur ce compte — ' +
      "aucun SMS ne peut être envoyé sans destinataire. Renseignez le mobile dans l'onglet Utilisateurs."
  );
} else {
  console.log('✅ Canal "sms" + mobile renseigné : ce compte est éligible à recevoir un SMS.');
}

if (user.spelc) {
  const academies = spelcAcademies(user.spelc);
  console.log(`\nAcadémie(s) rattachée(s) à son Spelc "${user.spelc}" (référentiel actuel) : ${academies.join(", ") || "(aucune trouvée)"}`);
  if (academies.length === 0) {
    console.log(
      "❌ CAUSE PROBABLE : aucune académie n'est retrouvée pour ce Spelc dans le référentiel (onglet Référentiels) — " +
        "un import académique ne peut donc jamais être rattaché à ce compte, quel que soit le canal choisi."
    );
  } else if (academieAttendue && !academies.includes(academieAttendue)) {
    console.log(
      `❌ CAUSE PROBABLE : l'import visait l'académie "${academieAttendue}", qui NE correspond PAS exactement ` +
        `(casse/accents/espaces compris) à ${JSON.stringify(academies)} — une académie mal orthographiée dans le ` +
        "référentiel ne matche jamais textuellement, même si le bon établissement était visé."
    );
  } else if (academieAttendue) {
    console.log(`✅ "${academieAttendue}" correspond bien à une académie rattachée à ce Spelc.`);
  }
}

console.log("\n=== Fournisseur SMS (configuration globale, admin général) ===");
const provider = getActiveSmsProvider();
console.log(`Fournisseur actif : ${provider}`);
console.log(`Expéditeur SMS global configuré : ${getGlobalSmsSender() ? "oui" : "NON"}`);
if (provider === "Brevo") {
  console.log(`Clé API Brevo configurée : ${getBrevoApiKey() ? "oui" : "NON"}`);
} else {
  console.log(`Identifiants SMSenvoi configurés : ${isSmsenvoiConfigured() ? "oui" : "NON"}`);
}
const readyError = checkSmsProviderReady();
if (readyError) {
  console.log(`❌ CAUSE PROBABLE : le fournisseur SMS n'est PAS opérationnel : ${readyError.error}`);
  console.log(
    "   Tant que ceci n'est pas corrigé (onglet Paramètres, admin général), AUCUN SMS ne part jamais, pour aucun " +
      "compte — l'alerte d'import se contente alors de ne rien envoyer silencieusement (jamais d'erreur visible " +
      "côté import, qui réussit malgré tout)."
  );
} else {
  console.log("✅ Le fournisseur SMS est opérationnel.");
}

if (academieAttendue) {
  console.log(`\n=== Derniers imports académiques pour "${academieAttendue}" ===`);
  const imports = db
    .prepare("SELECT id, degre, filename, imported_at, row_count FROM imports WHERE scope = 'academique' AND academie = ? ORDER BY id DESC LIMIT 5")
    .all(academieAttendue) as { id: number; degre: string; filename: string; imported_at: string; row_count: number }[];
  if (imports.length === 0) {
    console.log("❌ Aucun import académique trouvé pour cette académie — l'alerte n'a alors jamais pu se déclencher.");
  } else {
    for (const i of imports) {
      console.log(`  #${i.id} — ${i.degre} — ${i.filename} — ${i.imported_at} — ${i.row_count} ligne(s)`);
    }
  }
}

console.log("\n(Lecture seule — rien n'a été modifié.)");
