import { db } from "../db/index.js";

export function getSetting(key: string): string | null {
  const row = db.prepare("SELECT value FROM app_settings WHERE key = ?").get(key) as
    | { value: string | null }
    | undefined;
  return row?.value ?? null;
}

export function setSetting(key: string, value: string): void {
  db.prepare(
    `INSERT INTO app_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(key, value);
}

export interface TestContactSettings {
  testEmail: string | null;
  testMobile: string | null;
}

export function getTestContactSettings(): TestContactSettings {
  return {
    testEmail: getSetting("test_email"),
    testMobile: getSetting("test_mobile"),
  };
}

/**
 * Mode maintenance (admin général, onglet Paramètres) : quand actif, toutes
 * les requêtes API sont refusées (503) sauf pour l'admin général lui-même
 * et quelques routes toujours publiques (santé, config, authentification,
 * désinscription — voir index.ts) — permet de couper l'accès au site pour
 * tous les autres rôles le temps d'une intervention, sans jamais bloquer
 * l'admin général qui a activé le mode, ni le lien de désinscription
 * (obligation légale, jamais suspendue).
 */
export function isSiteDisabled(): boolean {
  return getSetting("site_disabled") === "1";
}

export function setSiteDisabled(disabled: boolean): void {
  setSetting("site_disabled", disabled ? "1" : "0");
}
