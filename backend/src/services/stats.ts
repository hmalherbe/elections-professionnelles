import { db } from "../db/index.js";
import { spelcAcademies } from "./reference.js";
import { normalizeName } from "../lib/normalize.js";
import {
  adherentContactFor,
  adherentExistsClause,
  buildAdherentContactMap,
  buildAdherentIdentitySets,
  electeurMatchesAdherent,
} from "./fuzzyMatching.js";

export type Scope = "national" | "academique";

/**
 * Retourne les ids des imports "actuels" (les plus récents) pour un scope
 * donné. On départage par id (auto-incrémenté, donc strictement croissant)
 * plutôt que par imported_at seul : deux imports faits dans la même
 * seconde auraient sinon le même horodatage (résolution SQLite à la
 * seconde) et seraient tous deux considérés "les plus récents", ce qui
 * doublerait les émargements comptés.
 */
export function currentImportIds(scope: Scope, academie: string | null): number[] {
  if (scope === "national") {
    const row = db
      .prepare("SELECT id FROM imports WHERE scope = 'national' ORDER BY imported_at DESC, id DESC LIMIT 1")
      .get() as { id: number } | undefined;
    return row ? [row.id] : [];
  }
  if (!academie) return [];
  const rows = db
    .prepare(
      `SELECT i.id FROM imports i
       INNER JOIN (
         SELECT degre, MAX(id) AS max_id FROM imports
         WHERE scope = 'academique' AND academie = ? GROUP BY degre
       ) latest ON latest.degre = i.degre AND latest.max_id = i.id
       WHERE i.scope = 'academique' AND i.academie = ?`
    )
    .all(academie, academie) as { id: number }[];
  return rows.map((r) => r.id);
}

/**
 * Même logique que currentImportIds, mais pour l'import "actuel à une date
 * donnée" (le plus récent AVANT ou À cette date) plutôt que l'import
 * actuel tout court — sert à reconstituer l'état des émargements tel qu'il
 * était avant un envoi passé (voir services/adminStats.ts, efficacité des
 * relances). Les imports historiques ne sont jamais supprimés au réimport
 * (voir services/imports.ts), ce qui rend cette reconstitution possible.
 */
export function currentImportIdsAsOf(scope: Scope, academie: string | null, cutoffIso: string): number[] {
  if (scope === "national") {
    const row = db
      .prepare("SELECT id FROM imports WHERE scope = 'national' AND imported_at <= ? ORDER BY imported_at DESC, id DESC LIMIT 1")
      .get(cutoffIso) as { id: number } | undefined;
    return row ? [row.id] : [];
  }
  if (!academie) return [];
  const rows = db
    .prepare(
      `SELECT i.id FROM imports i
       INNER JOIN (
         SELECT degre, MAX(id) AS max_id FROM imports
         WHERE scope = 'academique' AND academie = ? AND imported_at <= ? GROUP BY degre
       ) latest ON latest.degre = i.degre AND latest.max_id = i.id
       WHERE i.scope = 'academique' AND i.academie = ?`
    )
    .all(academie, cutoffIso, academie) as { id: number }[];
  return rows.map((r) => r.id);
}

function idsPlaceholder(ids: number[]): string {
  return ids.map(() => "?").join(",");
}

export interface ParticipationRow {
  label: string;
  inscrits: number;
  votants: number;
  taux: number;
  // Même ventilation, restreinte au 1er degré (CCMI) et au 2nd degré (CCMA)
  // via la colonne `degre` (voir lib/degre.ts) — plus robuste au niveau
  // national que `scrutin_type`, dont le libellé réel varie par académie
  // (CCMI/CCMA/CCMD/CCML1D/CCML2D…), alors que le degré, lui, est uniforme.
  inscritsCcmi: number;
  votantsCcmi: number;
  tauxCcmi: number;
  inscritsCcma: number;
  votantsCcma: number;
  tauxCcma: number;
  // Mêmes ventilations CCMI/CCMA, restreintes aux électeurs reconnus comme
  // adhérents d'un Spelc (voir adherentExistsClause).
  adherentsInscritsCcmi: number;
  adherentsVotantsCcmi: number;
  adherentsTauxCcmi: number;
  adherentsInscritsCcma: number;
  adherentsVotantsCcma: number;
  adherentsTauxCcma: number;
}

export interface AcademieNode extends ParticipationRow {
  spelcs: ParticipationRow[];
}

interface DegreAdherentRaw {
  inscritsCcmi: number;
  votantsCcmi: number;
  inscritsCcma: number;
  votantsCcma: number;
  adherentsInscritsCcmi: number;
  adherentsVotantsCcmi: number;
  adherentsInscritsCcma: number;
  adherentsVotantsCcma: number;
}

function emptyDegreAdherentRaw(): DegreAdherentRaw {
  return {
    inscritsCcmi: 0,
    votantsCcmi: 0,
    inscritsCcma: 0,
    votantsCcma: 0,
    adherentsInscritsCcmi: 0,
    adherentsVotantsCcmi: 0,
    adherentsInscritsCcma: 0,
    adherentsVotantsCcma: 0,
  };
}

function toParticipationRow(label: string, inscrits: number, votants: number, raw: DegreAdherentRaw): ParticipationRow {
  const pct = (num: number, den: number) => (den ? num / den : 0);
  return {
    label,
    inscrits,
    votants,
    taux: pct(votants, inscrits),
    inscritsCcmi: raw.inscritsCcmi,
    votantsCcmi: raw.votantsCcmi,
    tauxCcmi: pct(raw.votantsCcmi, raw.inscritsCcmi),
    inscritsCcma: raw.inscritsCcma,
    votantsCcma: raw.votantsCcma,
    tauxCcma: pct(raw.votantsCcma, raw.inscritsCcma),
    adherentsInscritsCcmi: raw.adherentsInscritsCcmi,
    adherentsVotantsCcmi: raw.adherentsVotantsCcmi,
    adherentsTauxCcmi: pct(raw.adherentsVotantsCcmi, raw.adherentsInscritsCcmi),
    adherentsInscritsCcma: raw.adherentsInscritsCcma,
    adherentsVotantsCcma: raw.adherentsVotantsCcma,
    adherentsTauxCcma: pct(raw.adherentsVotantsCcma, raw.adherentsInscritsCcma),
  };
}

interface TreeAcc {
  inscrits: number;
  votants: number;
  raw: DegreAdherentRaw;
}

function newTreeAcc(): TreeAcc {
  return { inscrits: 0, votants: 0, raw: emptyDegreAdherentRaw() };
}

function bumpTreeAcc(acc: TreeAcc, votant: number): void {
  acc.inscrits++;
  acc.votants += votant;
}

function bumpDegreRaw(raw: DegreAdherentRaw, degre: string, votant: number, isAdherent: boolean): void {
  if (degre === "1D") {
    raw.inscritsCcmi++;
    raw.votantsCcmi += votant;
    if (isAdherent) {
      raw.adherentsInscritsCcmi++;
      raw.adherentsVotantsCcmi += votant;
    }
  } else if (degre === "2D") {
    raw.inscritsCcma++;
    raw.votantsCcma += votant;
    if (isAdherent) {
      raw.adherentsInscritsCcma++;
      raw.adherentsVotantsCcma += votant;
    }
  }
}

/**
 * CCMI (1er degré) / CCMA (2nd degré) par académie, en cascade par Spelc —
 * calculés à partir des VRAIS scrutins académiques locaux (import
 * scope='academique' de CETTE académie), pas du fichier national CCMMEP :
 * CCMMEP et les scrutins locaux CCMI/CCMA sont deux élections distinctes,
 * chacune avec son propre émargement (voir services/imports.ts#runImport,
 * scrutinTypeFixed) — une académie sans fichier local importé n'a donc
 * aucune ligne ici (inscritsCcmi/Ccma restent à 0, affichés "--" côté
 * frontend) même si son fichier national CCMMEP, lui, est déjà chargé.
 */
function localCcmiCcmaByAcademie(
  academies: string[],
  adherentSets: Map<string, Set<string>>
): Map<string, { academie: DegreAdherentRaw; spelcs: Map<string, DegreAdherentRaw> }> {
  const result = new Map<string, { academie: DegreAdherentRaw; spelcs: Map<string, DegreAdherentRaw> }>();
  for (const academie of academies) {
    const academieRaw = emptyDegreAdherentRaw();
    const spelcRaw = new Map<string, DegreAdherentRaw>();
    const ids = currentImportIds("academique", academie);
    if (ids.length > 0) {
      const placeholders = idsPlaceholder(ids);
      const rows = db
        .prepare(
          `SELECT COALESCE(spelc, 'Non déterminé') AS spelcLabel, spelc, nom_norm AS nomNorm,
                  prenom_norm AS prenomNorm, nom_naissance_norm AS nomNaissanceNorm, degre, votant
           FROM emargements WHERE import_id IN (${placeholders})`
        )
        .all(...ids) as {
          spelcLabel: string;
          spelc: string | null;
          nomNorm: string;
          prenomNorm: string;
          nomNaissanceNorm: string | null;
          degre: string;
          votant: number;
        }[];
      for (const row of rows) {
        const isAdherent = electeurMatchesAdherent(adherentSets, row.spelc, row.nomNorm, row.prenomNorm, row.nomNaissanceNorm);
        bumpDegreRaw(academieRaw, row.degre, row.votant, isAdherent);
        const s = spelcRaw.get(row.spelcLabel) ?? emptyDegreAdherentRaw();
        bumpDegreRaw(s, row.degre, row.votant, isAdherent);
        spelcRaw.set(row.spelcLabel, s);
      }
    }
    result.set(academie, { academie: academieRaw, spelcs: spelcRaw });
  }
  return result;
}

/**
 * TCD participation par académie, en cascade par Spelc (scrutin national
 * CCMMEP, colonnes "Inscrits"/"Votants"/"Taux de participation"). Agrégation
 * faite en JS, en une seule passe sur l'import courant (potentiellement des
 * centaines de milliers de lignes) : une sous-requête SQL corrélée par
 * ligne (voir buildAdherentIdentitySets) deviendrait ici bien trop lente, et
 * comme le backend est mono-thread (Node), toute l'application reste
 * bloquée pendant toute sa durée. Les colonnes CCMI/CCMA, elles, viennent
 * des vrais scrutins académiques locaux (voir localCcmiCcmaByAcademie) —
 * une académie n'a jamais plus d'un import local par degré à la fois, donc
 * une requête par académie reste bornée et rapide.
 */
export function participationTreeNational(): AcademieNode[] {
  const ids = currentImportIds("national", null);
  if (ids.length === 0) return [];
  const placeholders = idsPlaceholder(ids);

  const rows = db
    .prepare(
      `SELECT COALESCE(academie, 'Non déterminé') AS academie, COALESCE(spelc, 'Non déterminé') AS spelcLabel,
              votant
       FROM emargements WHERE import_id IN (${placeholders})`
    )
    .all(...ids) as {
      academie: string;
      spelcLabel: string;
      votant: number;
    }[];

  const academieAcc = new Map<string, TreeAcc>();
  const spelcAccByAcademie = new Map<string, Map<string, TreeAcc>>();

  for (const row of rows) {
    const a = academieAcc.get(row.academie) ?? newTreeAcc();
    bumpTreeAcc(a, row.votant);
    academieAcc.set(row.academie, a);

    const spelcMap = spelcAccByAcademie.get(row.academie) ?? new Map<string, TreeAcc>();
    const s = spelcMap.get(row.spelcLabel) ?? newTreeAcc();
    bumpTreeAcc(s, row.votant);
    spelcMap.set(row.spelcLabel, s);
    spelcAccByAcademie.set(row.academie, spelcMap);
  }

  // "Non déterminé" (académie non résolue) n'a pas de scrutin local propre —
  // on ne cherche un import académique que pour les académies réelles.
  const academiesReelles = [...academieAcc.keys()].filter((a) => a !== "Non déterminé");
  const adherentSets = buildAdherentIdentitySets();
  const localByAcademie = localCcmiCcmaByAcademie(academiesReelles, adherentSets);

  return [...academieAcc.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([academie, acc]) => {
      const local = localByAcademie.get(academie);
      const spelcMap = spelcAccByAcademie.get(academie) ?? new Map<string, TreeAcc>();
      // Union des Spelc vus côté national (CCMMEP) et côté scrutin local —
      // un Spelc présent dans le fichier local mais absent du national (cas
      // rare, en pratique CCMMEP couvre tous les électeurs) ne doit pas
      // perdre silencieusement ses chiffres CCMI/CCMA.
      const spelcLabels = new Set([...spelcMap.keys(), ...(local?.spelcs.keys() ?? [])]);
      return {
        ...toParticipationRow(academie, acc.inscrits, acc.votants, local?.academie ?? emptyDegreAdherentRaw()),
        spelcs: [...spelcLabels].sort((a, b) => a.localeCompare(b)).map((label) => {
          const s = spelcMap.get(label) ?? newTreeAcc();
          const localSpelc = local?.spelcs.get(label) ?? emptyDegreAdherentRaw();
          return toParticipationRow(label, s.inscrits, s.votants, localSpelc);
        }),
      };
    });
}

export interface ScopeFilter {
  scope: Scope;
  academie?: string | null;
  spelc?: string | null;
  /** Restreint au 1er ou au 2nd degré ; omis ou null = les deux degrés. */
  degre?: "1D" | "2D" | null;
}

/**
 * Pour un scope académique, l'académie est nécessaire pour retrouver les
 * imports "actuels" (ils sont groupés par académie). Un tableau de bord
 * Spelc ne connaît que le Spelc : on retrouve alors la ou les académies via
 * le référentiel des départements plutôt que de renvoyer un résultat vide —
 * un Spelc peut être à cheval sur plusieurs académies (ex.
 * "Centre-Poitou-Charente" sur Orléans-Tours ET Poitiers), auquel cas ses
 * statistiques doivent agréger les deux.
 */
function effectiveAcademies(filter: ScopeFilter): string[] {
  if (filter.academie) return [filter.academie];
  if (!filter.spelc) return [];
  return spelcAcademies(filter.spelc);
}

/** Ids des imports "actuels" pertinents pour ce filtre : le dernier import
 * national pour un scope national, ou l'union des derniers imports
 * académiques de la ou des académies du filtre (via effectiveAcademies). */
function currentImportIdsForFilter(filter: ScopeFilter): number[] {
  if (filter.scope === "national") return currentImportIds("national", null);
  return effectiveAcademies(filter).flatMap((academie) => currentImportIds("academique", academie));
}

function whereForScope(filter: ScopeFilter, ids: number[]): { clause: string; params: unknown[] } {
  const parts = [`import_id IN (${idsPlaceholder(ids)})`];
  const params: unknown[] = [...ids];
  if (filter.spelc) {
    parts.push("spelc = ?");
    params.push(filter.spelc);
  } else if (filter.academie) {
    // Un Spelc filtre déjà implicitement sur son académie (ils appartiennent
    // tous les deux au même import "académique"). Mais pour le scope
    // "national", tous les académies partagent le même import CCMMEP : sans
    // ce filtre, une académie sans Spelc précisé verrait les chiffres de la
    // France entière plutôt que les siens.
    parts.push("academie = ?");
    params.push(filter.academie);
  }
  if (filter.degre) {
    parts.push("degre = ?");
    params.push(filter.degre);
  }
  return { clause: parts.join(" AND "), params };
}

export function camembert(filter: ScopeFilter): { votants: number; nonVotants: number; academie: string | null } {
  // "academie" retourné sert à l'affichage (titre de la carte côté frontend) :
  // pour un Spelc à cheval sur plusieurs académies, elles sont jointes
  // ("Orléans-Tours / Poitiers") plutôt que de n'en montrer qu'une seule.
  const academie = effectiveAcademies(filter).join(" / ") || null;
  const ids = currentImportIdsForFilter(filter);
  if (ids.length === 0) return { votants: 0, nonVotants: 0, academie };
  const { clause, params } = whereForScope(filter, ids);
  const row = db
    .prepare(`SELECT COUNT(*) AS total, SUM(votant) AS votants FROM emargements WHERE ${clause}`)
    .get(...params) as { total: number; votants: number };
  return { votants: row.votants ?? 0, nonVotants: (row.total ?? 0) - (row.votants ?? 0), academie };
}

/**
 * Même chose que camembert(), restreint aux électeurs reconnus comme
 * adhérents d'un Spelc (voir adherentExistsClause) — la "Vue Spelc" d'un
 * admin Spelc affiche ce résultat sous celui de camembert() (qui, lui,
 * compte tous les électeurs rattachés au territoire du Spelc, adhérents ou
 * non), pour qu'il voie aussi la participation propre à ses adhérents.
 */
export function camembertAdherents(filter: ScopeFilter): { votants: number; nonVotants: number } {
  const ids = currentImportIdsForFilter(filter);
  if (ids.length === 0) return { votants: 0, nonVotants: 0 };
  const { clause, params } = whereForScope(filter, ids);
  const row = db
    .prepare(`SELECT COUNT(*) AS total, SUM(e.votant) AS votants FROM emargements e WHERE ${clause} AND ${adherentExistsClause()}`)
    .get(...params) as { total: number; votants: number };
  return { votants: row.votants ?? 0, nonVotants: (row.total ?? 0) - (row.votants ?? 0) };
}

export interface CourbePoint {
  date: string;
  inscrits: number;
  votants: number;
  taux: number;
}

/**
 * Courbe des taux de participation cumulés par jour, reconstruite à partir
 * des dates d'émargement individuelles contenues dans l'import le plus
 * récent (chaque fichier CCMMEP étant cumulatif par nature, un seul import
 * suffit à reconstituer l'historique complet des jours déjà écoulés).
 */
export function courbeCumulative(filter: ScopeFilter): CourbePoint[] {
  const ids = currentImportIdsForFilter(filter);
  if (ids.length === 0) return [];
  const { clause, params } = whereForScope(filter, ids);

  const totalRow = db.prepare(`SELECT COUNT(*) AS total FROM emargements WHERE ${clause}`).get(...params) as {
    total: number;
  };
  const inscrits = totalRow.total ?? 0;

  const dayRows = db
    .prepare(
      `SELECT substr(date_emargement, 1, 10) AS day, COUNT(*) AS count
       FROM emargements WHERE ${clause} AND date_emargement IS NOT NULL
       GROUP BY day ORDER BY day`
    )
    .all(...params) as { day: string; count: number }[];

  let cumulativeVotants = 0;
  return dayRows.map((r) => {
    cumulativeVotants += r.count;
    return {
      date: r.day,
      inscrits,
      votants: cumulativeVotants,
      taux: inscrits ? cumulativeVotants / inscrits : 0,
    };
  });
}

/** Même chose que courbeCumulative(), restreint aux adhérents — voir camembertAdherents(). */
export function courbeCumulativeAdherents(filter: ScopeFilter): CourbePoint[] {
  const ids = currentImportIdsForFilter(filter);
  if (ids.length === 0) return [];
  const { clause, params } = whereForScope(filter, ids);
  const adherentExists = adherentExistsClause();

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM emargements e WHERE ${clause} AND ${adherentExists}`)
    .get(...params) as { total: number };
  const inscrits = totalRow.total ?? 0;

  const dayRows = db
    .prepare(
      `SELECT substr(e.date_emargement, 1, 10) AS day, COUNT(*) AS count
       FROM emargements e WHERE ${clause} AND ${adherentExists} AND e.date_emargement IS NOT NULL
       GROUP BY day ORDER BY day`
    )
    .all(...params) as { day: string; count: number }[];

  let cumulativeVotants = 0;
  return dayRows.map((r) => {
    cumulativeVotants += r.count;
    return {
      date: r.day,
      inscrits,
      votants: cumulativeVotants,
      taux: inscrits ? cumulativeVotants / inscrits : 0,
    };
  });
}

export interface ScrutinsFilter extends ScopeFilter {
  scrutinType?: string | null;
  votant?: "votant" | "non_votant" | null;
  /**
   * "oui"/"non" : comportement historique (adhérent au sens large,
   * catégorie comprise, vs aucune correspondance adhérents/sympathisants).
   * "sympathisant" / "adherent_sympathisant" : options ajoutées le
   * 2026-12-19 pour distinguer les deux listes (voir adherents.categorie) —
   * "adherent_sympathisant" = correspond à l'une OU l'autre (équivalent de
   * l'ancien "oui", avant l'introduction de la catégorie).
   */
  adherent?: "oui" | "non" | "sympathisant" | "adherent_sympathisant" | null;
  /** Nom de l'établissement (valeur de "affectation"), filtre exact. */
  affectation?: string | null;
  /** Recherche texte libre sur nom/prénom (sous-chaîne, insensible à la casse et aux accents). */
  search?: string | null;
  /** Responsable local assigné à l'adhérent à l'import (voir
   * adherents.responsable), filtre exact — n'a de sens qu'avec un Spelc
   * précis, comme le filtre "adherent" (voir showAdherentStatus). */
  responsable?: string | null;
}

export interface ScrutinsResult {
  groups: { scrutinType: string; total: number; votants: number }[];
  rows: Record<string, unknown>[];
  totalRows: number;
  /** Établissements disponibles sous les mêmes filtres (hors le filtre établissement
   * lui-même), pour le sélecteur dédié — voir scrutinsByEtablissement. */
  etablissementOptions: string[];
  /** Types de scrutin disponibles sous les mêmes filtres (hors le filtre type de
   * scrutin lui-même) : sans cette liste séparée, le sélecteur ne montrerait plus
   * que le type déjà sélectionné une fois `groups` filtré par ce même type. */
  scrutinTypeOptions: string[];
}

export function scrutinsTab(filter: ScrutinsFilter, limit = 200, offset = 0): ScrutinsResult {
  const ids = currentImportIdsForFilter(filter);
  if (ids.length === 0) return { groups: [], rows: [], totalRows: 0, etablissementOptions: [], scrutinTypeOptions: [] };

  // "core" : tout sauf le type de scrutin et l'établissement, pour pouvoir
  // calculer les options de CHACUN des deux sélecteurs sans jamais les
  // faire disparaître une fois sélectionnés eux-mêmes (même principe pour
  // les deux, voir whereForOptions/whereForScrutinTypeOptions ci-dessous).
  const coreParts = [`e.import_id IN (${idsPlaceholder(ids)})`];
  const coreParams: unknown[] = [...ids];
  if (filter.spelc) {
    coreParts.push("e.spelc = ?");
    coreParams.push(filter.spelc);
  } else if (filter.academie) {
    // Même correctif que whereForScope() : sans lui, une académie sans Spelc
    // précisé verrait les émargements de toute la France en scope national.
    coreParts.push("e.academie = ?");
    coreParams.push(filter.academie);
  }
  if (filter.votant === "votant") coreParts.push("e.votant = 1");
  if (filter.votant === "non_votant") coreParts.push("e.votant = 0");
  if (filter.search) {
    const needle = `%${normalizeName(filter.search)}%`;
    coreParts.push("(e.nom_norm LIKE ? OR e.prenom_norm LIKE ?)");
    coreParams.push(needle, needle);
  }

  // Le rapprochement adhérent n'a de sens qu'une fois filtré sur un Spelc précis
  // (les adhérents sont déclarés par Spelc). On l'exprime en EXISTS (plutôt
  // qu'un JOIN) pour ne jamais risquer de dupliquer une ligne si plusieurs
  // adhérents partagent le même nom/prénom au sein d'un Spelc.
  const adherentExists = adherentExistsClause();
  const showAdherentStatus = Boolean(filter.spelc);
  if (filter.spelc && filter.adherent === "oui") coreParts.push(adherentExists);
  else if (filter.spelc && filter.adherent === "non") coreParts.push(`NOT ${adherentExists}`);

  const scrutinTypeOptionsParts = [...coreParts];
  const scrutinTypeOptionsParams = [...coreParams];
  if (filter.affectation) {
    scrutinTypeOptionsParts.push("COALESCE(e.affectation, 'Non renseigné') = ?");
    scrutinTypeOptionsParams.push(filter.affectation);
  }
  const scrutinTypeOptions = (
    db
      .prepare(
        `SELECT DISTINCT COALESCE(e.scrutin_type, 'Non défini') AS t
         FROM emargements e WHERE ${scrutinTypeOptionsParts.join(" AND ")} ORDER BY t`
      )
      .all(...scrutinTypeOptionsParams) as { t: string }[]
  ).map((r) => r.t);

  const baseParts = [...coreParts];
  const baseParams = [...coreParams];
  if (filter.scrutinType) {
    baseParts.push("e.scrutin_type = ?");
    baseParams.push(filter.scrutinType);
  }

  const whereForOptions = baseParts.join(" AND ");
  const etablissementOptions = (
    db
      .prepare(
        `SELECT DISTINCT COALESCE(e.affectation, 'Non renseigné') AS etab
         FROM emargements e WHERE ${whereForOptions} ORDER BY etab`
      )
      .all(...baseParams) as { etab: string }[]
  ).map((r) => r.etab);

  const parts = [...baseParts];
  const params = [...baseParams];
  if (filter.affectation) {
    parts.push("COALESCE(e.affectation, 'Non renseigné') = ?");
    params.push(filter.affectation);
  }
  const where = parts.join(" AND ");

  const groups = db
    .prepare(
      `SELECT COALESCE(e.scrutin_type, 'Non défini') AS scrutinType, COUNT(*) AS total, SUM(e.votant) AS votants
       FROM emargements e WHERE ${where} GROUP BY scrutinType ORDER BY scrutinType`
    )
    .all(...params) as { scrutinType: string; total: number; votants: number }[];

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS c FROM emargements e WHERE ${where}`)
    .get(...params) as { c: number };

  const rows = db
    .prepare(
      `SELECT e.nom, e.prenom, e.scrutin_type AS scrutinType, e.votant, e.date_emargement AS dateEmargement,
              e.affectation, e.spelc, e.academie, e.degre
              ${showAdherentStatus ? `, CASE WHEN ${adherentExists} THEN 1 ELSE 0 END AS isAdherent` : ""}
       FROM emargements e WHERE ${where}
       ORDER BY COALESCE(e.affectation, 'Non renseigné'), e.nom, e.prenom LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset) as Record<string, unknown>[];

  return { groups, rows, totalRows: totalRow.c, etablissementOptions, scrutinTypeOptions };
}

export interface ScrutinsByEtablissementGroup {
  etablissement: string;
  rows: Record<string, unknown>[];
}

export interface ScrutinsByEtablissementResult {
  groups: { scrutinType: string; total: number; votants: number }[];
  /** Établissements disponibles sous les mêmes filtres, hors le filtre établissement
   * lui-même — pour pouvoir toujours en choisir un autre sans repasser par "Tous". */
  etablissementOptions: string[];
  /** Même principe pour le type de scrutin, hors le filtre type de scrutin lui-même. */
  scrutinTypeOptions: string[];
  /** Responsables locaux disponibles sous les mêmes filtres, hors le filtre
   * responsable lui-même — vide si aucun Spelc précis (showAdherentStatus
   * false) ou si aucun adhérent n'a de responsable renseigné. */
  responsableOptions: string[];
  etablissements: ScrutinsByEtablissementGroup[];
  totalRows: number;
}

interface EtablissementRawRow {
  nom: string;
  prenom: string;
  affectation: string;
  scrutinType: string | null;
  votant: number;
  dateEmargement: string | null;
  spelc: string | null;
  academie: string;
  degre: string;
  nomNorm: string;
  prenomNorm: string;
  nomNaissanceNorm: string | null;
}

/**
 * Même détail que scrutinsTab, mais groupé par établissement (trié par ordre
 * alphabétique), chaque établissement listant ses électeurs également triés
 * par ordre alphabétique — pas de pagination : tous les électeurs du
 * périmètre filtré sont chargés en une fois côté serveur. Un seul aller-retour
 * SQL (au lieu de trois, dont deux avec six sous-requêtes corrélées PAR LIGNE
 * pour le statut adhérent — voir buildAdherentContactMap, bien plus rapide
 * dès que ce périmètre dépasse quelques centaines de lignes) : rapprochement
 * adhérent, filtre "adherent", regroupement par établissement et calcul des
 * totaux par scrutin sont tous faits en mémoire une fois les lignes chargées.
 */
/** Catégorie "affichable" d'un électeur d'après les catégories d'adhérent
 * ayant produit sa correspondance (voir AdherentContact.categories) — null
 * si aucune correspondance. "adherent_sympathisant" couvre le cas rare
 * d'une identité présente dans les deux listes. */
function categorieFor(categories: Set<"adherent" | "sympathisant"> | undefined): AdherentStatusCategorie {
  if (!categories || categories.size === 0) return null;
  if (categories.has("adherent") && categories.has("sympathisant")) return "adherent_sympathisant";
  return categories.has("adherent") ? "adherent" : "sympathisant";
}

/** Le filtre "adherent" de l'onglet Scrutins (admin Spelc) face à la
 * catégorie affichable calculée par categorieFor() ci-dessus — voir
 * ScrutinsFilter.adherent pour la sémantique de chaque valeur. */
function matchesAdherentFilter(categorie: AdherentStatusCategorie, wanted: NonNullable<ScrutinsFilter["adherent"]>): boolean {
  switch (wanted) {
    case "non":
      return categorie === null;
    case "adherent_sympathisant":
      return categorie !== null;
    case "oui":
      return categorie === "adherent" || categorie === "adherent_sympathisant";
    case "sympathisant":
      return categorie === "sympathisant" || categorie === "adherent_sympathisant";
  }
}

type AdherentStatusCategorie = "adherent" | "sympathisant" | "adherent_sympathisant" | null;

export function scrutinsByEtablissement(filter: ScrutinsFilter): ScrutinsByEtablissementResult {
  const ids = currentImportIdsForFilter(filter);
  if (ids.length === 0) {
    return { groups: [], etablissementOptions: [], scrutinTypeOptions: [], responsableOptions: [], etablissements: [], totalRows: 0 };
  }

  // SANS le type de scrutin ni l'établissement (voir plus bas) : les options
  // de CHAQUE sélecteur se calculent sur ce périmètre commun, sans jamais se
  // faire disparaître elles-mêmes une fois sélectionnées.
  const coreParts = [`e.import_id IN (${idsPlaceholder(ids)})`];
  const coreParams: unknown[] = [...ids];
  if (filter.spelc) {
    coreParts.push("e.spelc = ?");
    coreParams.push(filter.spelc);
  } else if (filter.academie) {
    coreParts.push("e.academie = ?");
    coreParams.push(filter.academie);
  }
  if (filter.votant === "votant") coreParts.push("e.votant = 1");
  if (filter.votant === "non_votant") coreParts.push("e.votant = 0");
  if (filter.search) {
    const needle = `%${normalizeName(filter.search)}%`;
    coreParts.push("(e.nom_norm LIKE ? OR e.prenom_norm LIKE ?)");
    coreParams.push(needle, needle);
  }
  const where = coreParts.join(" AND ");

  const showAdherentStatus = Boolean(filter.spelc);
  const contactMap = showAdherentStatus ? buildAdherentContactMap(filter.spelc!) : null;

  const rawRows = db
    .prepare(
      `SELECT e.nom, e.prenom, COALESCE(e.affectation, 'Non renseigné') AS affectation, e.scrutin_type AS scrutinType,
              e.votant, e.date_emargement AS dateEmargement, e.spelc, e.academie, e.degre,
              e.nom_norm AS nomNorm, e.prenom_norm AS prenomNorm, e.nom_naissance_norm AS nomNaissanceNorm
       FROM emargements e WHERE ${where}`
    )
    .all(...coreParams) as EtablissementRawRow[];

  // categorie/responsable en champs plats (jamais le Set interne de
  // AdherentContact) : attendus tels quels par l'export Excel
  // (lib/scrutinsExport.ts) et l'affichage (ScrutinsTab.tsx).
  const rows: (Record<string, unknown> & {
    nom: string;
    prenom: string;
    affectation: string;
    scrutinType: string | null;
    categorie: AdherentStatusCategorie;
    responsable: string | null;
  })[] = rawRows.map((r) => {
    const { nomNorm, prenomNorm, nomNaissanceNorm, ...rest } = r;
    if (!contactMap) return { ...rest, categorie: null, responsable: null };
    const contact = adherentContactFor(contactMap, nomNorm, prenomNorm, nomNaissanceNorm);
    return {
      ...rest,
      categorie: categorieFor(contact?.categories),
      responsable: contact?.responsable ?? null,
      adherentMail: contact?.mail ?? null,
      adherentMobile: contact?.mobile ?? null,
    };
  });

  const adherentFiltered =
    showAdherentStatus && filter.adherent ? rows.filter((r) => matchesAdherentFilter(r.categorie, filter.adherent!)) : rows;

  // Chaque sélecteur respecte les AUTRES filtres mais pas le sien : le type
  // de scrutin disponible tient compte de l'établissement et du responsable
  // choisis (et inversement pour chacun), sans quoi sélectionner l'un ferait
  // disparaître les autres options de lui-même.
  const matchingScrutinType = (r: (typeof adherentFiltered)[number]) =>
    !filter.scrutinType || (r.scrutinType ?? "Non défini") === filter.scrutinType;
  const matchingAffectation = (r: (typeof adherentFiltered)[number]) =>
    !filter.affectation || r.affectation === filter.affectation;
  const matchingResponsable = (r: (typeof adherentFiltered)[number]) =>
    !filter.responsable || r.responsable === filter.responsable;

  const etablissementOptions = [
    ...new Set(adherentFiltered.filter(matchingScrutinType).filter(matchingResponsable).map((r) => r.affectation)),
  ].sort((a, b) => a.localeCompare(b, "fr"));
  const scrutinTypeOptions = [
    ...new Set(adherentFiltered.filter(matchingAffectation).filter(matchingResponsable).map((r) => r.scrutinType ?? "Non défini")),
  ].sort((a, b) => a.localeCompare(b, "fr"));
  const responsableOptions = showAdherentStatus
    ? [
        ...new Set(
          adherentFiltered
            .filter(matchingScrutinType)
            .filter(matchingAffectation)
            .map((r) => r.responsable)
            .filter((r): r is string => Boolean(r))
        ),
      ].sort((a, b) => a.localeCompare(b, "fr"))
    : [];

  const finalRows = adherentFiltered.filter((r) => matchingScrutinType(r) && matchingAffectation(r) && matchingResponsable(r));

  const groupsMap = new Map<string, { total: number; votants: number }>();
  for (const r of finalRows) {
    const scrutinType = (r.scrutinType as string | null) ?? "Non défini";
    const acc = groupsMap.get(scrutinType) ?? { total: 0, votants: 0 };
    acc.total++;
    acc.votants += r.votant as number;
    groupsMap.set(scrutinType, acc);
  }
  const groups = [...groupsMap.entries()]
    .map(([scrutinType, acc]) => ({ scrutinType, ...acc }))
    .sort((a, b) => a.scrutinType.localeCompare(b.scrutinType, "fr"));

  const byEtab = new Map<string, typeof finalRows>();
  for (const row of finalRows) {
    const list = byEtab.get(row.affectation);
    if (list) list.push(row);
    else byEtab.set(row.affectation, [row]);
  }

  const etablissements = [...byEtab.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], "fr"))
    .map(([etablissement, etabRows]) => ({
      etablissement,
      rows: etabRows.sort((a, b) => {
        const byNom = a.nom.localeCompare(b.nom, "fr");
        return byNom !== 0 ? byNom : a.prenom.localeCompare(b.prenom, "fr");
      }),
    }));

  return { groups, etablissementOptions, scrutinTypeOptions, responsableOptions, etablissements, totalRows: finalRows.length };
}

export interface EtablissementRow {
  affectation: string;
  inscrits: number;
  votants: number;
  taux: number;
  /** Parmi les électeurs de cet établissement reconnus comme adhérents (voir
   * adherentExistsClause) : inscrits, votants et taux correspondant — permet
   * de distinguer la participation de l'établissement dans son ensemble de
   * celle des seuls adhérents du (ou des, en scope académique) Spelc. */
  adherentsInscrits: number;
  adherentsVotants: number;
  adherentsTaux: number;
}

export function participationParEtablissement(filter: ScopeFilter): EtablissementRow[] {
  const ids = currentImportIdsForFilter(filter);
  if (ids.length === 0) return [];
  const { clause, params } = whereForScope(filter, ids);
  const rows = db
    .prepare(
      `SELECT COALESCE(affectation, 'Non renseigné') AS affectation, spelc, nom_norm AS nomNorm, prenom_norm AS prenomNorm,
              nom_naissance_norm AS nomNaissanceNorm, votant
       FROM emargements WHERE ${clause}`
    )
    .all(...params) as {
      affectation: string;
      spelc: string | null;
      nomNorm: string;
      prenomNorm: string;
      nomNaissanceNorm: string | null;
      votant: number;
    }[];

  const adherentSets = buildAdherentIdentitySets();

  interface Acc {
    inscrits: number;
    votants: number;
    adherentsInscrits: number;
    adherentsVotants: number;
  }
  const acc = new Map<string, Acc>();
  for (const row of rows) {
    const a = acc.get(row.affectation) ?? { inscrits: 0, votants: 0, adherentsInscrits: 0, adherentsVotants: 0 };
    a.inscrits++;
    a.votants += row.votant;
    if (electeurMatchesAdherent(adherentSets, row.spelc, row.nomNorm, row.prenomNorm, row.nomNaissanceNorm)) {
      a.adherentsInscrits++;
      a.adherentsVotants += row.votant;
    }
    acc.set(row.affectation, a);
  }

  return [...acc.entries()]
    .sort((a, b) => b[1].inscrits - a[1].inscrits)
    .map(([affectation, a]) => ({
      affectation,
      inscrits: a.inscrits,
      votants: a.votants,
      taux: a.inscrits ? a.votants / a.inscrits : 0,
      adherentsInscrits: a.adherentsInscrits,
      adherentsVotants: a.adherentsVotants,
      adherentsTaux: a.adherentsInscrits ? a.adherentsVotants / a.adherentsInscrits : 0,
    }));
}
