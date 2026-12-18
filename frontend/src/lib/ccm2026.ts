import type { CcmAcademieMap } from "../data/ccm2022AcademieMap";

/**
 * Résultats CCM 2026 (Comité consultatif ministériel des maîtres de
 * l'enseignement privé sous contrat, et commissions consultatives mixtes
 * académiques) — données figées extraites des procès-verbaux transmis.
 * Réutilise la géométrie de carte de ccm2022AcademieMap.ts (contours des
 * académies, inchangés d'une année sur l'autre), seules les voix/sièges
 * changent — voir data/ccm2026Results.ts.
 */

export interface Ccm2026OsEntry {
  os: string;
  sieges: number;
  /** null = non communiqué dans la source (voir provenance "reconstitue_sans_voix"). */
  votes: number | null;
}

export type Ccm2026Provenance = "officiel_signe" | "officiel_non_signe" | "reconstitue" | "reconstitue_estime";

export const PROVENANCE_LABELS: Record<Ccm2026Provenance, string> = {
  officiel_signe: "PV officiel signé",
  officiel_non_signe: "PV officiel (non scanné/signé)",
  reconstitue: "Reconstitué — non officiel",
  reconstitue_estime: "Reconstitué, valeurs estimées — à confirmer",
};

// Ordre = priorité d'affichage (plus gros syndicats d'abord, national 2026).
export const ALL_OS_2026 = [
  "CFDT",
  "SPELC",
  "SNEC-CFTC",
  "CGT",
  "SUNDEP",
  "SNEP-UNSA",
  "SYNEP-CFE-CGC",
  "FNEC FP-FO",
  "SNALC",
  "STC",
  "LAB-SLB",
  "Autres",
] as const;

export const OS_LABELS_2026: Record<string, string> = {
  CFDT: "Fep-CFDT",
  SPELC: "Spelc",
  "SNEC-CFTC": "Snec-CFTC",
  CGT: "CGT Enseignement privé",
  SUNDEP: "SUNDEP Solidaires",
  "SNEP-UNSA": "Snep-UNSA",
  "SYNEP-CFE-CGC": "Synep CFE-CGC",
  "FNEC FP-FO": "FNEC FP-FO",
  SNALC: "SNALC",
  STC: "STC Education",
  "LAB-SLB": "LAB-SLB (liste commune)",
  Autres: "Autres / liste commune non affectée",
};

// 4 couleurs reprises telles quelles de la palette validée CCM 2022 (lib/ccm2022.ts) —
// mêmes organisations majoritaires, même usage en choroplèthe (carte : voir
// Ccm2026MapPanel, limité à ces 4 + "Autres" pour rester lisible en all-pairs CVD).
// Les autres organisations n'apparaissent qu'en tableau (texte = identité
// principale, couleur = appoint) et reprennent une palette qualitative étendue.
export const OS_COLORS_2026: Record<string, string> = {
  CFDT: "#2261dd",
  SPELC: "#009476",
  "SNEC-CFTC": "#cd5800",
  CGT: "#a2008f",
  SUNDEP: "#6a4ce2",
  "SNEP-UNSA": "#ec4647",
  "SYNEP-CFE-CGC": "#008a17",
  "FNEC FP-FO": "#f2a600",
  SNALC: "#ee7fac",
  STC: "#5b7a8c",
  "LAB-SLB": "#9c8650",
  Autres: "#8a9088",
};

// Carte (choroplèthe) : identité par couleur sur un all-pairs — limité aux 4
// organisations validées colorblind-safe en 2022 (voir skill dataviz : plus de
// 3-4 séries en all-pairs ne passe plus la séparation CVD). Toute académie dont
// le leader n'est pas l'une d'elles est coloré "Autres" sur la carte, mais son
// vrai leader reste lisible dans l'infobulle/tableau.
export const MAP_OS = ["CFDT", "SPELC", "SNEC-CFTC", "CGT"] as const;

export function formatVotes2026(n: number | null): string {
  if (n === null) return "n.c.";
  return n.toLocaleString("fr-FR");
}

export function votesFor2026(entries: Ccm2026OsEntry[], os: string): number | null {
  const e = entries.find((e) => e.os === os);
  return e ? e.votes : null;
}

/** L'organisation n'a tout simplement pas présenté de liste dans ce
 * scrutin — à distinguer de Ccm2026OsEntry.votes === null (liste présentée,
 * mais nombre de voix non communiqué dans la source, ex. Aix-Marseille). */
export function hasEntry2026(entries: Ccm2026OsEntry[], os: string): boolean {
  return entries.some((e) => e.os === os);
}

export function siegesFor2026(entries: Ccm2026OsEntry[], os: string): number {
  return entries.find((e) => e.os === os)?.sieges ?? 0;
}

/** Leader(s) au sens "sièges" uniquement (le vote peut manquer — voir Ccm2026OsEntry.votes). */
export function leaderInfo2026(entries: Ccm2026OsEntry[]): { leaders: Ccm2026OsEntry[]; tie: boolean } {
  if (!entries.length) return { leaders: [], tie: false };
  const top = Math.max(...entries.map((e) => e.sieges));
  if (top === 0) return { leaders: [], tie: false };
  const leaders = entries.filter((e) => e.sieges === top);
  return { leaders, tie: leaders.length > 1 };
}

/** Géométrie de carte réutilisée telle quelle depuis 2022 (contours académiques
 * inchangés) — voir data/ccm2022AcademieMap.ts. */
export function academieGeo(map2022: CcmAcademieMap, academie: string) {
  return map2022.academies[academie];
}
