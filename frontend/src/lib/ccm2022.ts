import type { CcmAcademieMap, CcmOsEntry } from "../data/ccm2022AcademieMap";

export const OS_LABELS: Record<string, string> = {
  CFDT: "Fep-CFDT",
  CFTC: "CFTC",
  CGT: "CGT Educ'action",
  SPELC: "Spelc",
  Autres: "Autres",
};

// Palette dédiée aux résultats CCM 2022 : 4 teintes validées colorblind-safe en
// comparaison "toutes paires" (choroplethe), au-delà de ce que la palette
// générale de l'appli (lib/colors.ts, prévue pour des séries adjacentes) peut
// garantir.
export const OS_COLORS: Record<string, string> = {
  CFDT: "#009476",
  CFTC: "#cd5800",
  CGT: "#a2008f",
  SPELC: "#2261dd",
  Autres: "#8a9088",
};

export const TABLE_OS = ["CFDT", "CFTC", "CGT", "SPELC", "Autres"] as const;

// Résultats nationaux CCMMEP 2022 (data/ccmmep2022Results.ts) : nomenclature
// plus fine que le tableau académique ci-dessus (TABLE_OS, agrégé à 5 postes
// faute de détail dans la source académie par académie) — reprend les mêmes
// teintes que la palette CCM 2026 (lib/ccm2026.ts, déjà validée colorblind-safe
// pour ce même usage en anneau) pour les organisations communes aux deux
// scrutins ; FO et le CNMEP (sans équivalent 2026) complètent la liste. Comme
// pour les anneaux CCM 2026, l'ordre d'affichage du graphique est trié par
// valeur décroissante (voir OsDonutCard) : la légende nommée directement +
// les traits de séparation blancs entre parts servent d'encodage secondaire
// indépendamment de l'ordre des teintes (skill dataviz).
export const CCMMEP_OS_2022 = [
  "CFDT",
  "SPELC",
  "CFTC",
  "CGT",
  "SUNDEP",
  "SYNEP-CFE-CGC",
  "SNEP-UNSA",
  "SNALC",
  "FO",
  "STC",
  "CNMEP",
] as const;

export const CCMMEP_OS_LABELS_2022: Record<string, string> = {
  CFDT: "Fep-CFDT",
  SPELC: "Spelc",
  CFTC: "CFTC",
  CGT: "CGT Educ'action Privé",
  SUNDEP: "Sundep",
  "SYNEP-CFE-CGC": "Synep CFE-CGC",
  "SNEP-UNSA": "Snep-Unsa",
  SNALC: "Snalc",
  FO: "FO",
  STC: "STC Éducation",
  CNMEP: "CNMEP",
};

export const CCMMEP_OS_COLORS_2022: Record<string, string> = {
  CFDT: "#009476",
  SPELC: "#2261dd",
  CFTC: "#cd5800",
  CGT: "#a2008f",
  SUNDEP: "#6a4ce2",
  "SYNEP-CFE-CGC": "#008a17",
  "SNEP-UNSA": "#ec4647",
  SNALC: "#ee7fac",
  FO: "#f2a600",
  STC: "#5b7a8c",
  CNMEP: "#8a9088",
};

export function leaderInfo(entries: CcmOsEntry[]): { leaders: CcmOsEntry[]; tie: boolean } {
  if (!entries.length) return { leaders: [], tie: false };
  const top = entries[0].sieges;
  const leaders = entries.filter((e) => e.sieges === top);
  return { leaders, tie: leaders.length > 1 };
}

export function formatVotes(n: number): string {
  return n.toLocaleString("fr-FR");
}

export function votesFor(entries: CcmOsEntry[], os: string): number {
  return entries.find((e) => e.os === os)?.votes ?? 0;
}

export function siegesFor(entries: CcmOsEntry[], os: string): number {
  return entries.find((e) => e.os === os)?.sieges ?? 0;
}

/**
 * Total national des voix obtenues par une organisation syndicale au CCM
 * 2022, toutes académies (1er + 2nd degré) et territoires d'outre-mer
 * confondus — donnée historique figée (voir ccm2022AcademieMap.ts),
 * utilisée en comparaison avec la participation CCMMEP 2026 (Vue nationale).
 */
export function totalVotesNational2022(map: CcmAcademieMap, os: string): number {
  let total = 0;
  for (const entry of Object.values(map.academies)) {
    total += votesFor(entry["1D"], os) + votesFor(entry["2D"], os);
  }
  for (const degre of ["1D", "2D"] as const) {
    for (const entries of Object.values(map.overseas[degre])) {
      total += votesFor(entries, os);
    }
  }
  return total;
}
