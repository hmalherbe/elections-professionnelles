/**
 * Parse une date d'émargement. Trois formats observés ou documentés sur le
 * scrutin CCMMEP (éducation nationale), repris ici par défaut pour les 2
 * scrutins agricoles tant que leur format réel n'est pas confirmé (voir
 * buildEmargementRow) : "AAAAMMJJ HH:MM:SS" (format de test 2022) ; "AAMMJJ
 * HHMMSS" (mentionné par la spécification, jamais rencontré en pratique) ;
 * "JJ/MM/AAAA HH:MM:SS" (fichier réel de décembre 2026, confirmé en
 * production côté CCM). Retourne un ISO string, ou null si la valeur est
 * absente/invalide (= non émargé).
 */
export function parseDateEmargement(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  const [datePart, timePartRaw] = raw.trim().split(/\s+/, 2);
  if (!datePart) return null;
  const timePart = (timePartRaw ?? "").replace(/:/g, "");

  let year: number;
  let month: number;
  let day: number;
  if (datePart.includes("/")) {
    const parts = datePart.split("/");
    if (parts.length !== 3) return null;
    day = Number(parts[0]);
    month = Number(parts[1]);
    year = Number(parts[2]);
  } else if (datePart.length === 8) {
    year = Number(datePart.slice(0, 4));
    month = Number(datePart.slice(4, 6));
    day = Number(datePart.slice(6, 8));
  } else if (datePart.length === 6) {
    year = 2000 + Number(datePart.slice(0, 2));
    month = Number(datePart.slice(2, 4));
    day = Number(datePart.slice(4, 6));
  } else {
    return null;
  }

  const hh = Number(timePart.slice(0, 2) || "0");
  const mm = Number(timePart.slice(2, 4) || "0");
  const ss = Number(timePart.slice(4, 6) || "0");

  if (!year || !month || !day) return null;
  const date = new Date(Date.UTC(year, month - 1, day, hh, mm, ss));
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}
