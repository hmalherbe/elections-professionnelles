import { parseDateEmargement } from "../lib/dateEmargement.js";
import { normalizeName } from "../lib/normalize.js";
import type { ScrutinCode } from "../lib/scrutins.js";

/**
 * Format confirmé sur un vrai fichier agricole (décembre 2026) : mêmes noms
 * de champs que le "fichier des électeurs" côté CCM (éducation nationale)
 * — nomEtablissement/nomCollege, pas affectation/corps comme on l'avait
 * initialement supposé en l'absence d'exemple réel. On garde affectation/
 * corps en repli (anciens noms supposés) au cas où un format différent
 * apparaîtrait un jour, mais les nouveaux noms sont prioritaires dès qu'ils
 * sont présents. Pas de notion d'académie ici : l'établissement (lycée
 * agricole) sert directement de valeur pour "etablissement".
 */
export interface RawEmargementItem {
  nom: string;
  prenom: string;
  dateEmargement: string | null;
  corps?: string | null;
  affectation?: string | null;
  nomCollege?: string | null;
  nomEtablissement?: string | null;
  referenceBulletin?: string | null;
}

export interface RawEmargementFile {
  totalCount?: number;
  items: RawEmargementItem[];
}

export interface EmargementRow {
  scrutin: ScrutinCode;
  nom: string;
  prenom: string;
  nomNorm: string;
  prenomNorm: string;
  dateEmargement: string | null;
  corps: string | null;
  etablissement: string | null;
  referenceBulletin: string | null;
  votant: 0 | 1;
}

export function parseEmargementsJson(raw: unknown): RawEmargementItem[] {
  if (raw && typeof raw === "object" && Array.isArray((raw as RawEmargementFile).items)) {
    return (raw as RawEmargementFile).items;
  }
  if (Array.isArray(raw)) return raw as RawEmargementItem[];
  throw new Error("Format JSON inattendu : un champ 'items' (tableau) est requis.");
}

export function buildEmargementRow(item: RawEmargementItem, scrutin: ScrutinCode): EmargementRow {
  const dateEmargement = parseDateEmargement(item.dateEmargement);
  return {
    scrutin,
    nom: item.nom ?? "",
    prenom: item.prenom ?? "",
    nomNorm: normalizeName(item.nom),
    prenomNorm: normalizeName(item.prenom),
    dateEmargement,
    corps: item.corps ?? item.nomCollege ?? null,
    etablissement: item.affectation ?? item.nomEtablissement ?? null,
    referenceBulletin: item.referenceBulletin ?? null,
    votant: dateEmargement ? 1 : 0,
  };
}
