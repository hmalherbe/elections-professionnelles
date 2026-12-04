import { getBrevoApiKey, fetchSmsEvents } from "../services/brevo.js";

/**
 * Résumé propre (pas de JSON tronqué) des évènements SMS d'un tag : agrège
 * par message_id Brevo (chaque SMS génère plusieurs évènements —
 * accepted/sent puis delivered/softBounces/...) pour donner le VRAI nombre
 * de messages distincts par statut final, pas un comptage brut
 * d'évènements qui surcompterait. Utilise fetchSmsEvents() déjà corrigé
 * (pagine par 50, jusqu'à 5000 évènements).
 *
 * Usage : npx tsx src/scripts/diagSmsEventsSummary.ts <tag> [startDate] [endDate]
 */
const tag = process.argv[2];
const startDate = process.argv[3] ?? "2026-11-01";
const endDate = process.argv[4] ?? new Date().toISOString().slice(0, 10);

if (!tag) {
  console.error("Usage: npx tsx src/scripts/diagSmsEventsSummary.ts <tag> [startDate] [endDate]");
  process.exit(1);
}

const apiKey = getBrevoApiKey();
if (!apiKey) {
  console.error("Clé API Brevo non configurée.");
  process.exit(1);
}

const STATUS_PRIORITY = ["hardBounces", "blocked", "softBounces", "delivered", "sent", "accepted"];

(async () => {
  const events = await fetchSmsEvents(apiKey!, { tag, startDate, endDate, limit: 5000 });
  console.log(`${events.length} évènement(s) brut(s) reçu(s) pour le tag "${tag}".\n`);

  const byMessage = new Map<string, Set<string>>();
  for (const e of events as { messageId?: string; event?: string }[]) {
    const id = e.messageId ?? "(sans messageId)";
    if (!byMessage.has(id)) byMessage.set(id, new Set());
    if (e.event) byMessage.get(id)!.add(e.event);
  }

  console.log(`${byMessage.size} message(s) distinct(s) (par messageId).\n`);

  const finalStatusCounts = new Map<string, number>();
  for (const statuses of byMessage.values()) {
    const final = STATUS_PRIORITY.find((s) => statuses.has(s)) ?? "(statut inconnu)";
    finalStatusCounts.set(final, (finalStatusCounts.get(final) ?? 0) + 1);
  }

  console.log("Statut final par message (priorité hardBounces > blocked > softBounces > delivered > sent > accepted) :");
  for (const [status, count] of finalStatusCounts.entries()) {
    console.log(`   ${status} : ${count}`);
  }
})();
