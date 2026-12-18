import type { Ccm2026OsEntry, Ccm2026Provenance } from "../lib/ccm2026";

/**
 * Résultats CCM 2026 (commissions consultatives mixtes académiques, CCMI/
 * CCMD pour le 1er degré, CCMA pour le 2nd degré) — extraits des procès-
 * verbaux transmis (60 fichiers : 1 par académie et par degré). Clés
 * académie = noms canoniques de data/ccm2022AcademieMap.ts, pour réutiliser
 * sa géométrie de carte telle quelle.
 *
 * provenance1D/2D :
 *  - "officiel_signe"    : PV scanné, signé par le bureau de vote (36/60).
 *  - "officiel_non_signe": PV généré nativement par la plateforme de vote,
 *                          même format officiel, mais sans version scannée/
 *                          signée retrouvée dans les documents transmis (10/60).
 *  - "reconstitue"       : document reconstitué à partir d'une autre
 *                          publication officielle de résultats (pas le PV
 *                          signé) — voix et sièges réels, juste pas le même
 *                          document (12/60).
 *  - "reconstitue_estime": reconstitué ET comportant des valeurs déduites/
 *                          manquantes à confirmer avec le vrai PV — Lyon
 *                          (votants/blancs déduits d'un taux arrondi) et
 *                          Aix-Marseille (nombre de voix non communiqué par
 *                          liste, seules les listes ayant obtenu un siège
 *                          sont connues) (2/60).
 *
 * "n.c." (votes: null) = non communiqué dans la source (Aix-Marseille
 * uniquement).
 */

export interface Ccm2026AcademieEntry {
  label1D: string;
  label2D: string;
  provenance1D: Ccm2026Provenance;
  provenance2D: Ccm2026Provenance;
  "1D": Ccm2026OsEntry[];
  "2D": Ccm2026OsEntry[];
}

export const CCM_2026_ACADEMIES: Record<string, Ccm2026AcademieEntry> = {
  "Aix-Marseille": {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "reconstitue_estime",
    provenance2D: "reconstitue_estime",
    "1D": [
      { os: "SNEC-CFTC", votes: null, sieges: 1 },
      { os: "CFDT", votes: null, sieges: 1 },
      { os: "SPELC", votes: null, sieges: 2 },
    ],
    "2D": [
      { os: "CGT", votes: null, sieges: 2 },
      { os: "SPELC", votes: null, sieges: 3 },
      { os: "CFDT", votes: null, sieges: 1 },
    ],
  },
  Amiens: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_signe",
    provenance2D: "officiel_signe",
    "1D": [
      { os: "SPELC", votes: 85, sieges: 1 },
      { os: "SNEC-CFTC", votes: 167, sieges: 3 },
      { os: "CGT", votes: 13, sieges: 0 },
    ],
    "2D": [
      { os: "SPELC", votes: 134, sieges: 1 },
      { os: "CGT", votes: 47, sieges: 0 },
      { os: "SNEC-CFTC", votes: 484, sieges: 3 },
      { os: "CFDT", votes: 186, sieges: 1 },
    ],
  },
  Besançon: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_non_signe",
    provenance2D: "officiel_non_signe",
    "1D": [
      { os: "SPELC", votes: 26, sieges: 0 },
      { os: "CFDT", votes: 85, sieges: 2 },
      { os: "SNEC-CFTC", votes: 59, sieges: 1 },
    ],
    "2D": [
      { os: "CFDT", votes: 278, sieges: 3 },
      { os: "CGT", votes: 79, sieges: 0 },
      { os: "SNEC-CFTC", votes: 81, sieges: 1 },
    ],
  },
  Bordeaux: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_signe",
    provenance2D: "officiel_signe",
    "1D": [
      { os: "LAB-SLB", votes: 63, sieges: 0 },
      { os: "SPELC", votes: 281, sieges: 2 },
      { os: "SNEC-CFTC", votes: 65, sieges: 0 },
      { os: "CFDT", votes: 389, sieges: 3 },
    ],
    "2D": [
      { os: "SNEC-CFTC", votes: 252, sieges: 0 },
      { os: "CGT", votes: 85, sieges: 0 },
      { os: "CFDT", votes: 794, sieges: 2 },
      { os: "SPELC", votes: 1093, sieges: 4 },
      { os: "LAB-SLB", votes: 61, sieges: 0 },
    ],
  },
  "Clermont-Ferrand": {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_non_signe",
    provenance2D: "officiel_non_signe",
    "1D": [
      { os: "CFDT", votes: 310, sieges: 3 },
      { os: "SNEC-CFTC", votes: 166, sieges: 1 },
    ],
    "2D": [
      { os: "SPELC", votes: 80, sieges: 0 },
      { os: "SNEC-CFTC", votes: 507, sieges: 2 },
      { os: "CGT", votes: 46, sieges: 0 },
      { os: "CFDT", votes: 563, sieges: 3 },
    ],
  },
  Corse: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_signe",
    provenance2D: "officiel_signe",
    "1D": [
      { os: "STC", votes: 13, sieges: 0 },
      { os: "SNEC-CFTC", votes: 36, sieges: 1 },
    ],
    "2D": [{ os: "CFDT", votes: 84, sieges: 2 }],
  },
  Créteil: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_signe",
    provenance2D: "officiel_signe",
    "1D": [
      { os: "SNEC-CFTC", votes: 188, sieges: 3 },
      { os: "CFDT", votes: 51, sieges: 0 },
      { os: "SPELC", votes: 59, sieges: 1 },
      { os: "Autres", votes: 40, sieges: 0 },
    ],
    "2D": [
      { os: "SUNDEP", votes: 120, sieges: 0 },
      { os: "CGT", votes: 476, sieges: 3 },
      { os: "SPELC", votes: 148, sieges: 0 },
      { os: "CFDT", votes: 238, sieges: 1 },
      { os: "SNEC-CFTC", votes: 303, sieges: 2 },
    ],
  },
  Dijon: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_signe",
    provenance2D: "officiel_signe",
    "1D": [
      { os: "CFDT", votes: 188, sieges: 3 },
      { os: "SNEC-CFTC", votes: 45, sieges: 0 },
      { os: "SNALC", votes: 7, sieges: 0 },
      { os: "SPELC", votes: 28, sieges: 0 },
    ],
    "2D": [
      { os: "CFDT", votes: 355, sieges: 3 },
      { os: "SNALC", votes: 35, sieges: 0 },
      { os: "SNEC-CFTC", votes: 224, sieges: 2 },
      { os: "SPELC", votes: 89, sieges: 0 },
      { os: "CGT", votes: 51, sieges: 0 },
    ],
  },
  Grenoble: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_non_signe",
    provenance2D: "officiel_non_signe",
    "1D": [
      { os: "CFDT", votes: 246, sieges: 3 },
      { os: "CGT", votes: 30, sieges: 0 },
      { os: "SPELC", votes: 196, sieges: 2 },
      { os: "SNEC-CFTC", votes: 60, sieges: 0 },
    ],
    "2D": [
      { os: "CGT", votes: 145, sieges: 0 },
      { os: "SNALC", votes: 52, sieges: 0 },
      { os: "SNEP-UNSA", votes: 229, sieges: 1 },
      { os: "SNEC-CFTC", votes: 107, sieges: 0 },
      { os: "CFDT", votes: 668, sieges: 3 },
      { os: "SPELC", votes: 418, sieges: 2 },
    ],
  },
  Guadeloupe: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_signe",
    provenance2D: "officiel_signe",
    "1D": [
      { os: "SNEC-CFTC", votes: 66, sieges: 1 },
      { os: "SPELC", votes: 47, sieges: 1 },
    ],
    "2D": [
      { os: "SPELC", votes: 66, sieges: 0 },
      { os: "SNEC-CFTC", votes: 208, sieges: 3 },
    ],
  },
  Guyane: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_signe",
    provenance2D: "officiel_signe",
    "1D": [
      { os: "SNEC-CFTC", votes: 8, sieges: 0 },
      { os: "SPELC", votes: 12, sieges: 0 },
      { os: "CGT", votes: 26, sieges: 2 },
    ],
    "2D": [
      { os: "CGT", votes: 34, sieges: 1 },
      { os: "SPELC", votes: 23, sieges: 0 },
    ],
  },
  Lille: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_signe",
    provenance2D: "officiel_signe",
    "1D": [
      { os: "SPELC", votes: 138, sieges: 0 },
      { os: "CFDT", votes: 157, sieges: 1 },
      { os: "SNEC-CFTC", votes: 824, sieges: 5 },
      { os: "Autres", votes: 37, sieges: 0 },
    ],
    "2D": [
      { os: "SYNEP-CFE-CGC", votes: 31, sieges: 0 },
      { os: "SNALC", votes: 60, sieges: 0 },
      { os: "CFDT", votes: 746, sieges: 2 },
      { os: "SNEC-CFTC", votes: 964, sieges: 3 },
      { os: "Autres", votes: 274, sieges: 1 },
    ],
  },
  Limoges: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_signe",
    provenance2D: "officiel_signe",
    "1D": [
      { os: "SPELC", votes: 22, sieges: 1 },
      { os: "CFDT", votes: 13, sieges: 0 },
      { os: "SNEC-CFTC", votes: 23, sieges: 1 },
    ],
    "2D": [
      { os: "CGT", votes: 46, sieges: 1 },
      { os: "CFDT", votes: 86, sieges: 1 },
      { os: "SPELC", votes: 63, sieges: 1 },
    ],
  },
  Lyon: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "reconstitue_estime",
    provenance2D: "reconstitue_estime",
    "1D": [
      { os: "CFDT", votes: 282, sieges: 3 },
      { os: "SNEC-CFTC", votes: 164, sieges: 1 },
      { os: "CGT", votes: 30, sieges: 0 },
      { os: "SPELC", votes: 276, sieges: 2 },
    ],
    "2D": [
      { os: "SNEP-UNSA", votes: 58, sieges: 0 },
      { os: "CGT", votes: 176, sieges: 0 },
      { os: "SPELC", votes: 270, sieges: 1 },
      { os: "SNEC-CFTC", votes: 417, sieges: 2 },
      { os: "CFDT", votes: 661, sieges: 3 },
      { os: "SUNDEP", votes: 53, sieges: 0 },
      { os: "FNEC FP-FO", votes: 80, sieges: 0 },
    ],
  },
  "Nancy-Metz": {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_signe",
    provenance2D: "officiel_signe",
    "1D": [
      { os: "CFDT", votes: 106, sieges: 1 },
      { os: "SNEC-CFTC", votes: 39, sieges: 0 },
      { os: "SPELC", votes: 136, sieges: 2 },
    ],
    "2D": [
      { os: "SPELC", votes: 182, sieges: 1 },
      { os: "SUNDEP", votes: 11, sieges: 0 },
      { os: "SNEC-CFTC", votes: 135, sieges: 1 },
      { os: "FNEC FP-FO", votes: 127, sieges: 1 },
      { os: "CFDT", votes: 315, sieges: 2 },
      { os: "CGT", votes: 58, sieges: 0 },
    ],
  },
  Nantes: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_non_signe",
    provenance2D: "officiel_non_signe",
    "1D": [
      { os: "SNEC-CFTC", votes: 540, sieges: 2 },
      { os: "CFDT", votes: 262, sieges: 1 },
      { os: "CGT", votes: 83, sieges: 0 },
      { os: "SPELC", votes: 756, sieges: 3 },
    ],
    "2D": [
      { os: "SNEC-CFTC", votes: 776, sieges: 2 },
      { os: "SYNEP-CFE-CGC", votes: 28, sieges: 0 },
      { os: "CGT", votes: 437, sieges: 1 },
      { os: "CFDT", votes: 817, sieges: 2 },
      { os: "SNEP-UNSA", votes: 32, sieges: 0 },
      { os: "SPELC", votes: 690, sieges: 1 },
    ],
  },
  Nice: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "reconstitue",
    provenance2D: "reconstitue",
    "1D": [
      { os: "CFDT", votes: 33, sieges: 0 },
      { os: "SPELC", votes: 156, sieges: 2 },
      { os: "SNEC-CFTC", votes: 145, sieges: 2 },
    ],
    "2D": [
      { os: "SPELC", votes: 617, sieges: 3 },
      { os: "SNALC", votes: 24, sieges: 0 },
      { os: "CFDT", votes: 175, sieges: 1 },
      { os: "SNEC-CFTC", votes: 204, sieges: 1 },
    ],
  },
  Normandie: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "reconstitue",
    provenance2D: "reconstitue",
    "1D": [
      { os: "CGT", votes: 44, sieges: 0 },
      { os: "CFDT", votes: 147, sieges: 2 },
      { os: "SNEC-CFTC", votes: 67, sieges: 1 },
      { os: "SPELC", votes: 170, sieges: 2 },
    ],
    "2D": [
      { os: "CGT", votes: 434, sieges: 2 },
      { os: "CFDT", votes: 376, sieges: 2 },
      { os: "SNEC-CFTC", votes: 269, sieges: 1 },
      { os: "SPELC", votes: 299, sieges: 1 },
    ],
  },
  "Orléans-Tours": {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_signe",
    provenance2D: "officiel_signe",
    "1D": [
      { os: "SPELC", votes: 281, sieges: 4 },
      { os: "CFDT", votes: 37, sieges: 0 },
      { os: "SNEC-CFTC", votes: 39, sieges: 0 },
      { os: "CGT", votes: 13, sieges: 0 },
    ],
    "2D": [
      { os: "CFDT", votes: 250, sieges: 2 },
      { os: "SPELC", votes: 255, sieges: 2 },
      { os: "SNEC-CFTC", votes: 129, sieges: 1 },
      { os: "CGT", votes: 131, sieges: 1 },
    ],
  },
  Paris: {
    label1D: "CCMD",
    label2D: "CCMA",
    provenance1D: "officiel_signe",
    provenance2D: "officiel_signe",
    "1D": [
      { os: "CFDT", votes: 109, sieges: 1 },
      { os: "SNEC-CFTC", votes: 72, sieges: 1 },
      { os: "SPELC", votes: 206, sieges: 3 },
    ],
    "2D": [
      { os: "CFDT", votes: 588, sieges: 3 },
      { os: "SPELC", votes: 242, sieges: 1 },
      { os: "SUNDEP", votes: 112, sieges: 0 },
      { os: "SNEC-CFTC", votes: 182, sieges: 1 },
      { os: "SYNEP-CFE-CGC", votes: 38, sieges: 0 },
      { os: "CGT", votes: 304, sieges: 1 },
    ],
  },
  Poitiers: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_signe",
    provenance2D: "officiel_signe",
    "1D": [
      { os: "CFDT", votes: 217, sieges: 3 },
      { os: "CGT", votes: 19, sieges: 0 },
      { os: "SNEC-CFTC", votes: 65, sieges: 0 },
      { os: "SPELC", votes: 100, sieges: 1 },
    ],
    "2D": [
      { os: "SPELC", votes: 58, sieges: 0 },
      { os: "CFDT", votes: 449, sieges: 3 },
      { os: "CGT", votes: 226, sieges: 2 },
      { os: "SNEC-CFTC", votes: 66, sieges: 0 },
    ],
  },
  "Polynésie française": {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "reconstitue",
    provenance2D: "reconstitue",
    "1D": [
      { os: "CFDT", votes: 7, sieges: 0 },
      { os: "SPELC", votes: 144, sieges: 2 },
      { os: "SNEC-CFTC", votes: 44, sieges: 0 },
      { os: "SNEP-UNSA", votes: 51, sieges: 1 },
    ],
    "2D": [
      { os: "CFDT", votes: 244, sieges: 2 },
      { os: "SPELC", votes: 14, sieges: 0 },
      { os: "SNEC-CFTC", votes: 118, sieges: 1 },
      { os: "SNEP-UNSA", votes: 20, sieges: 0 },
    ],
  },
  Reims: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_signe",
    provenance2D: "officiel_signe",
    "1D": [
      { os: "SNEC-CFTC", votes: 24, sieges: 0 },
      { os: "SPELC", votes: 168, sieges: 2 },
      { os: "CFDT", votes: 61, sieges: 1 },
    ],
    "2D": [
      { os: "CFDT", votes: 266, sieges: 2 },
      { os: "SNEC-CFTC", votes: 96, sieges: 0 },
      { os: "SPELC", votes: 323, sieges: 3 },
    ],
  },
  Rennes: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_signe",
    provenance2D: "officiel_signe",
    "1D": [
      { os: "SPELC", votes: 564, sieges: 2 },
      { os: "SNEC-CFTC", votes: 272, sieges: 1 },
      { os: "CGT", votes: 113, sieges: 0 },
      { os: "CFDT", votes: 663, sieges: 3 },
    ],
    "2D": [
      { os: "SNEP-UNSA", votes: 27, sieges: 0 },
      { os: "SNALC", votes: 29, sieges: 0 },
      { os: "SPELC", votes: 517, sieges: 1 },
      { os: "CGT", votes: 333, sieges: 0 },
      { os: "FNEC FP-FO", votes: 123, sieges: 0 },
      { os: "SYNEP-CFE-CGC", votes: 63, sieges: 0 },
      { os: "CFDT", votes: 1661, sieges: 4 },
      { os: "SNEC-CFTC", votes: 337, sieges: 1 },
    ],
  },
  "La Réunion": {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "reconstitue",
    provenance2D: "reconstitue",
    "1D": [
      { os: "SPELC", votes: 267, sieges: 3 },
      { os: "CFDT", votes: 65, sieges: 0 },
      { os: "SNEC-CFTC", votes: 32, sieges: 0 },
    ],
    "2D": [
      { os: "CFDT", votes: 96, sieges: 0 },
      { os: "SPELC", votes: 311, sieges: 3 },
      { os: "SNEC-CFTC", votes: 31, sieges: 0 },
    ],
  },
  Strasbourg: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_signe",
    provenance2D: "officiel_signe",
    "1D": [
      { os: "SNEC-CFTC", votes: 52, sieges: 1 },
      { os: "SPELC", votes: 81, sieges: 2 },
      { os: "CFDT", votes: 37, sieges: 0 },
    ],
    "2D": [
      { os: "SNALC", votes: 24, sieges: 0 },
      { os: "SNEC-CFTC", votes: 108, sieges: 0 },
      { os: "SPELC", votes: 303, sieges: 2 },
      { os: "CFDT", votes: 391, sieges: 3 },
    ],
  },
  Toulouse: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_signe",
    provenance2D: "officiel_signe",
    "1D": [
      { os: "CFDT", votes: 135, sieges: 1 },
      { os: "CGT", votes: 15, sieges: 0 },
      { os: "SNEC-CFTC", votes: 181, sieges: 1 },
      { os: "SPELC", votes: 361, sieges: 3 },
      { os: "SUNDEP", votes: 76, sieges: 0 },
    ],
    "2D": [
      { os: "CFDT", votes: 154, sieges: 0 },
      { os: "CGT", votes: 83, sieges: 0 },
      { os: "SNALC", votes: 46, sieges: 0 },
      { os: "SNEC-CFTC", votes: 689, sieges: 3 },
      { os: "SPELC", votes: 573, sieges: 2 },
      { os: "SUNDEP", votes: 328, sieges: 1 },
    ],
  },
  Versailles: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "officiel_non_signe",
    provenance2D: "officiel_non_signe",
    "1D": [
      { os: "CGT", votes: 32, sieges: 0 },
      { os: "CFDT", votes: 51, sieges: 0 },
      { os: "SPELC", votes: 168, sieges: 2 },
      { os: "SNEC-CFTC", votes: 261, sieges: 3 },
    ],
    "2D": [
      { os: "CFDT", votes: 423, sieges: 2 },
      { os: "FNEC FP-FO", votes: 30, sieges: 0 },
      { os: "CGT", votes: 374, sieges: 1 },
      { os: "SPELC", votes: 373, sieges: 1 },
      { os: "SNEC-CFTC", votes: 519, sieges: 2 },
      { os: "SNALC", votes: 135, sieges: 0 },
      { os: "SYNEP-CFE-CGC", votes: 79, sieges: 0 },
    ],
  },
  Montpellier: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "reconstitue",
    provenance2D: "reconstitue",
    "1D": [
      { os: "CFDT", votes: 161, sieges: 1 },
      { os: "CGT", votes: 46, sieges: 0 },
      { os: "SNEC-CFTC", votes: 242, sieges: 2 },
      { os: "SPELC", votes: 322, sieges: 2 },
    ],
    "2D": [
      { os: "CFDT", votes: 310, sieges: 1 },
      { os: "CGT", votes: 210, sieges: 1 },
      { os: "SNEC-CFTC", votes: 787, sieges: 3 },
      { os: "SPELC", votes: 362, sieges: 1 },
      { os: "SYNEP-CFE-CGC", votes: 52, sieges: 0 },
    ],
  },
  Martinique: {
    label1D: "CCMI",
    label2D: "CCMA",
    provenance1D: "reconstitue",
    provenance2D: "reconstitue",
    "1D": [
      { os: "SPELC", votes: 79, sieges: 2 },
      { os: "CFDT", votes: 13, sieges: 0 },
    ],
    "2D": [
      { os: "SNEC-CFTC", votes: 14, sieges: 0 },
      { os: "CFDT", votes: 50, sieges: 0 },
      { os: "SPELC", votes: 191, sieges: 3 },
    ],
  },
};

/** Résultats nationaux CCMMEP (Comité consultatif ministériel des maîtres
 * de l'enseignement privé) — élection unique, distincte des académies, non
 * agrégée sur la carte. PV officiel signé. */
export const CCM_2026_NATIONAL: { provenance: Ccm2026Provenance; entries: Ccm2026OsEntry[] } = {
  provenance: "officiel_signe",
  entries: [
    { os: "CGT", votes: 5127, sieges: 1 },
    { os: "STC", votes: 82, sieges: 0 },
    { os: "SPELC", votes: 13735, sieges: 3 },
    { os: "LAB-SLB", votes: 157, sieges: 0 },
    { os: "SNEP-UNSA", votes: 720, sieges: 0 },
    { os: "SYNEP-CFE-CGC", votes: 689, sieges: 0 },
    { os: "SNEC-CFTC", votes: 11744, sieges: 3 },
    { os: "FNEC FP-FO", votes: 563, sieges: 0 },
    { os: "SUNDEP", votes: 988, sieges: 0 },
    { os: "CFDT", votes: 15038, sieges: 3 },
    { os: "SNALC", votes: 763, sieges: 0 },
  ],
};
