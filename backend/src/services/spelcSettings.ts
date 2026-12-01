import { db } from "../db/index.js";
import { parseSocialLinks, type SocialLinks } from "../lib/socialLinks.js";

export interface SpelcSettings {
  socialLinks: SocialLinks;
  testEmail: string | null;
  testMobile: string | null;
}

interface SpelcSettingsRow {
  social_links: string | null;
  test_email: string | null;
  test_mobile: string | null;
}

export function getSpelcSettings(spelc: string): SpelcSettings {
  const row = db
    .prepare("SELECT social_links, test_email, test_mobile FROM spelc_settings WHERE spelc = ?")
    .get(spelc) as SpelcSettingsRow | undefined;
  return {
    socialLinks: parseSocialLinks(row?.social_links ?? null),
    testEmail: row?.test_email ?? null,
    testMobile: row?.test_mobile ?? null,
  };
}

export interface SpelcSettingsUpdate {
  socialLinks?: SocialLinks;
  testEmail?: string;
  testMobile?: string;
}

/** Mise à jour partielle : seuls les champs fournis sont modifiés. */
export function updateSpelcSettings(spelc: string, update: SpelcSettingsUpdate): void {
  const current = db
    .prepare("SELECT social_links, test_email, test_mobile FROM spelc_settings WHERE spelc = ?")
    .get(spelc) as SpelcSettingsRow | undefined;
  const next = {
    social_links: update.socialLinks !== undefined ? JSON.stringify(update.socialLinks) : (current?.social_links ?? null),
    test_email: update.testEmail !== undefined ? update.testEmail : (current?.test_email ?? null),
    test_mobile: update.testMobile !== undefined ? update.testMobile : (current?.test_mobile ?? null),
  };
  db.prepare(
    `INSERT INTO spelc_settings (spelc, social_links, test_email, test_mobile, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(spelc) DO UPDATE SET
       social_links = excluded.social_links,
       test_email = excluded.test_email,
       test_mobile = excluded.test_mobile,
       updated_at = datetime('now')`
  ).run(spelc, next.social_links, next.test_email, next.test_mobile);
}
