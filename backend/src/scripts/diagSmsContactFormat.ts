import { db } from "../db/index.js";

/**
 * Diagnostic : les numéros réellement stockés/envoyés pour les SMS
 * commencent-ils bien par l'indicatif pays "33" (voir normalizeFrenchMobile,
 * lib/phone.ts) ? Vérifie les VRAIES valeurs en base plutôt que de se fier
 * à la seule lecture du code. Numéros masqués (seuls les 2 premiers et 2
 * derniers chiffres affichés).
 *
 * Usage : npx tsx src/scripts/diagSmsContactFormat.ts
 */
const rows = db.prepare("SELECT contact FROM relance_tracking WHERE type = 'sms'").all() as { contact: string }[];

if (rows.length === 0) {
  console.log("Aucune ligne de suivi SMS en base.");
  process.exit(0);
}

function mask(contact: string): string {
  if (contact.length <= 4) return "*".repeat(contact.length);
  return `${contact.slice(0, 2)}${"*".repeat(contact.length - 4)}${contact.slice(-2)}`;
}

const byPrefix = new Map<string, number>();
const examples = new Map<string, string>();
for (const r of rows) {
  const prefix = r.contact.startsWith("33")
    ? "33… (sans +, format attendu)"
    : r.contact.startsWith("+33")
      ? "+33…"
      : r.contact.startsWith("0")
        ? "0… (national, pas international)"
        : `autre (longueur ${r.contact.length})`;
  byPrefix.set(prefix, (byPrefix.get(prefix) ?? 0) + 1);
  if (!examples.has(prefix)) examples.set(prefix, mask(r.contact));
}

console.log(`${rows.length} ligne(s) de suivi SMS au total.\n`);
console.log("Répartition par format de numéro stocké (contact) :");
for (const [prefix, count] of byPrefix.entries()) {
  console.log(`   ${prefix} : ${count}  (ex. "${examples.get(prefix)}")`);
}
