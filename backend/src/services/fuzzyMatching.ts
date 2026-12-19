import { db } from "../db/index.js";
import { getSetting, setSetting } from "./settings.js";
import { currentImportIds } from "./stats.js";
import { spelcAcademies } from "./reference.js";
import { normalizeName } from "../lib/normalize.js";

const DEFAULT_THRESHOLD = 1;
const MAX_THRESHOLD = 3;

/** Nombre de caractères de différence toléré (nom ET prénom), réglable par
 * l'admin général — voir onglet Paramètres. Plafonné pour éviter un réglage
 * qui rendrait le rapprochement approximatif non fiable. */
export function getFuzzyMatchThreshold(): number {
  const raw = getSetting("fuzzy_match_threshold");
  const n = raw ? Number(raw) : DEFAULT_THRESHOLD;
  return Number.isFinite(n) && n >= 0 ? Math.min(Math.floor(n), MAX_THRESHOLD) : DEFAULT_THRESHOLD;
}

export function setFuzzyMatchThreshold(n: number): void {
  setSetting("fuzzy_match_threshold", String(Math.max(0, Math.min(Math.floor(n), MAX_THRESHOLD))));
}

/** Distance de Levenshtein, avec sortie anticipée si la différence de
 * longueur dépasse déjà le seuil (évite le calcul complet sur des chaînes
 * trop différentes pour avoir une chance d'être proches). */
function withinDistance(a: string, b: string, threshold: number): boolean {
  if (Math.abs(a.length - b.length) > threshold) return false;
  const m = a.length;
  const n = b.length;
  const dp = new Array(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[n] <= threshold;
}

/** Un nom (ou prénom) normalisé, tiret traité comme un espace (ex.
 * "SOUSSI-OUADA" / "SOUSSI OUADA", ou "ANNE-CHARLOTTE" / "ANNE CHARLOTTE")
 * — ne sert pas à une comparaison floue mais à élargir la correspondance
 * EXACTE elle-même (voir identityKeys/nomMatchClause/prenomEqualClause) :
 * une différence d'un seul tiret entre ce qui est déclaré par le Spelc et
 * le fichier CCMMEP ne laisse aucune ambiguïté sur la personne, contrairement
 * à une distance de Levenshtein quelconque, qui elle reste une simple
 * suggestion à valider (voir prenomCompatible pour le reste de la tolérance
 * sur le prénom — prénoms composés, variante orthographique). */
function collapseHyphens(nomNorm: string): string {
  return nomNorm.replace(/-/g, " ").replace(/\s+/g, " ").trim();
}

/** Fragment SQL : deux expressions normalisées sont-elles égales, tiret et
 * espace confondus (voir collapseHyphens) ? Base de nomMatchClause() et de
 * la comparaison du prénom dans adherentExistsClause()/
 * adherentContactSelectFragment(). */
function hyphenInsensitiveEqual(a: string, b: string): string {
  return `(${a} = ${b} OR REPLACE(${a}, '-', ' ') = REPLACE(${b}, '-', ' '))`;
}

/** Mots d'un prénom normalisé, espace et tiret traités de façon identique
 * (ex. "Thi-Hoang-Liên" et "Thi Hoang Lien" donnent les mêmes mots) — un
 * mot d'une seule lettre est ignoré (trop permissif en comparaison floue,
 * ex. une initiale). */
function prenomWords(prenomNorm: string): string[] {
  return prenomNorm.split(/[\s-]+/).filter((w) => w.length >= 2);
}

/**
 * Le prénom d'un adhérent et celui d'un électeur désignent-ils la même
 * personne au sens large, au-delà de la simple distance de Levenshtein sur
 * la chaîne entière :
 *   - tiret/espace sans incidence (ex. adhérent "Thi-Hoang-Liên" / électeur
 *     "Thi Hoang Lien" — même mots, juste séparés différemment) ;
 *   - prénom composé : tous les mots du prénom le plus court (en nombre de
 *     mots) se retrouvent, chacun à une distance <= seuil, parmi les mots
 *     de l'autre — ex. adhérent "Mirinah" / électeur "Mamy Mirinah", ou
 *     adhérent "Audrey-Francine" / électeur "Audrey" (le fichier CCMMEP
 *     porte parfois le prénom légal complet, le Spelc le seul prénom
 *     d'usage, et inversement selon la source).
 * Une personne différente partageant un nom proche ET un mot de prénom isolé
 * (ex. "Marie" très courant) reste filtrée par la règle existante : une
 * suggestion n'est créée que si un seul candidat unique est trouvé au total
 * (voir refreshFuzzyCandidates) — une coïncidence ambiguë ne propose rien.
 */
export function prenomCompatible(aPrenomNorm: string, ePrenomNorm: string, threshold: number): boolean {
  if (withinDistance(aPrenomNorm, ePrenomNorm, threshold)) return true;
  const aWords = prenomWords(aPrenomNorm);
  const eWords = prenomWords(ePrenomNorm);
  if (aWords.length === 0 || eWords.length === 0) return false;
  const [shorter, longer] = aWords.length <= eWords.length ? [aWords, eWords] : [eWords, aWords];
  return shorter.every((sw) => longer.some((lw) => withinDistance(sw, lw, threshold)));
}

/**
 * Fragment SQL : les noms de l'alias adhérent "ad" (nom ET, si renseigné,
 * nom de naissance) et de l'alias émargement "e" (nom ET, si renseigné, nom
 * de naissance) se recoupent-ils sur au moins une des quatre combinaisons ?
 * Symétrique : un nom d'usage différent du nom de naissance existe des deux
 * côtés (adhérent déclaré par son Spelc, électeur du fichier CCMMEP), et
 * l'un ou l'autre peut porter la correspondance. Chaque combinaison tolère
 * aussi un tiret à la place d'un espace, ou l'inverse (voir
 * collapseHyphens) : REPLACE(..., '-', ' ') compare les deux chaînes tiret
 * et espace confondus, sans affecter l'égalité stricte déjà couverte.
 */
function nomMatchClause(adAlias: string, eAlias: string): string {
  return `(
    ${hyphenInsensitiveEqual(`${adAlias}.nom_norm`, `${eAlias}.nom_norm`)}
    OR (${eAlias}.nom_naissance_norm IS NOT NULL AND ${hyphenInsensitiveEqual(`${adAlias}.nom_norm`, `${eAlias}.nom_naissance_norm`)})
    OR (${adAlias}.nom_naissance_norm IS NOT NULL AND ${hyphenInsensitiveEqual(`${adAlias}.nom_naissance_norm`, `${eAlias}.nom_norm`)})
    OR (${adAlias}.nom_naissance_norm IS NOT NULL AND ${eAlias}.nom_naissance_norm IS NOT NULL
        AND ${hyphenInsensitiveEqual(`${adAlias}.nom_naissance_norm`, `${eAlias}.nom_naissance_norm`)})
  )`;
}

/** Fragment SQL : le prénom de l'alias adhérent et celui de l'alias
 * émargement sont-ils égaux, tiret et espace confondus (voir
 * hyphenInsensitiveEqual) ? Même tolérance que nomMatchClause(), côté
 * prénom — ex. adhérent "Anne-Charlotte" / électeur "Anne Charlotte". */
function prenomEqualClause(adAlias: string, eAlias: string): string {
  return hyphenInsensitiveEqual(`${adAlias}.prenom_norm`, `${eAlias}.prenom_norm`);
}

/**
 * Fragment SQL réutilisable : un électeur (alias "e") a-t-il un adhérent
 * correspondant, exact OU approximatif validé ? Entouré de parenthèses pour
 * rester correct une fois combiné avec NOT par l'appelant.
 */
export function adherentExistsClause(): string {
  return `(
    EXISTS (
      SELECT 1 FROM adherents ad
      WHERE ad.spelc = e.spelc AND ${nomMatchClause("ad", "e")} AND ${prenomEqualClause("ad", "e")}
    )
    OR EXISTS (
      SELECT 1 FROM adherent_fuzzy_matches fm
      WHERE fm.status = 'valide' AND fm.spelc = e.spelc
        AND fm.candidate_nom_norm = e.nom_norm AND fm.candidate_prenom_norm = e.prenom_norm
    )
  )`;
}

/**
 * Fragment SQL : mail et mobile de l'adhérent correspondant à l'électeur
 * (alias "e"), s'il y en a un — même règle de correspondance que
 * adherentExistsClause() (exact d'abord, rapprochement approximatif validé
 * en repli), mais renvoie la valeur plutôt qu'un simple booléen. Utilisé
 * pour l'export Excel de l'onglet Scrutins (coordonnées de l'adhérent),
 * où le périmètre est déjà réduit à un seul Spelc — pas adapté à un scan
 * à l'échelle nationale (voir buildAdherentIdentitySets pour ce cas).
 */
export function adherentContactSelectFragment(e: string, alias: string): string {
  // Le mail/mobile vient toujours de la ligne adherents COURANTE (retrouvée
  // par identité, pas par un adherent_id qui ne survit pas à un réimport —
  // voir le commentaire de la table dans db/index.ts), jamais figé sur la
  // suggestion elle-même : une personne peut mettre à jour son mail sans que
  // son rapprochement déjà validé n'ait besoin d'être refait.
  return `
    COALESCE(
      (SELECT ad.mail FROM adherents ad WHERE ad.spelc = ${e}.spelc AND ${nomMatchClause("ad", e)} AND ${prenomEqualClause("ad", e)} LIMIT 1),
      (SELECT ad2.mail FROM adherent_fuzzy_matches fm
       INNER JOIN adherents ad2 ON ad2.spelc = fm.spelc AND ad2.nom_norm = fm.adherent_nom_norm AND ad2.prenom_norm = fm.adherent_prenom_norm
       WHERE fm.status = 'valide' AND fm.spelc = ${e}.spelc
         AND fm.candidate_nom_norm = ${e}.nom_norm AND fm.candidate_prenom_norm = ${e}.prenom_norm LIMIT 1)
    ) AS ${alias}Mail,
    COALESCE(
      (SELECT ad.mobile FROM adherents ad WHERE ad.spelc = ${e}.spelc AND ${nomMatchClause("ad", e)} AND ${prenomEqualClause("ad", e)} LIMIT 1),
      (SELECT ad2.mobile FROM adherent_fuzzy_matches fm
       INNER JOIN adherents ad2 ON ad2.spelc = fm.spelc AND ad2.nom_norm = fm.adherent_nom_norm AND ad2.prenom_norm = fm.adherent_prenom_norm
       WHERE fm.status = 'valide' AND fm.spelc = ${e}.spelc
         AND fm.candidate_nom_norm = ${e}.nom_norm AND fm.candidate_prenom_norm = ${e}.prenom_norm LIMIT 1)
    ) AS ${alias}Mobile
  `;
}

/**
 * Équivalent de adherentExistsClause(), mais calculé une fois en mémoire
 * (un Set d'identités "nom_norm|prenom_norm" par Spelc) plutôt que par une
 * sous-requête SQL corrélée réévaluée à chaque ligne — nécessaire pour les
 * statistiques qui scannent TOUT l'import national (des centaines de
 * milliers de lignes) : une sous-requête corrélée par ligne, répétée pour
 * chacune des colonnes CCMI/CCMA (voir participationTreeNational), revient
 * à potentiellement plus d'un million d'évaluations et devient visiblement
 * lent (plusieurs minutes, tout le backend bloqué pendant ce temps — Node
 * est mono-thread). adherentExistsClause() reste adaptée (et plus simple)
 * pour une requête déjà filtrée sur un seul Spelc ou une seule académie
 * ET dont le résultat reste limité (scrutinsTab, qui pagine à 200 lignes) :
 * pour un Spelc avec plusieurs centaines d'adhérents ET plusieurs milliers
 * d'émargements à parcourir sans pagination (scrutinsByEtablissement), six
 * sous-requêtes corrélées par ligne (adherentExistsClause + les deux appels
 * d'adherentContactSelectFragment) redevient trop coûteux (45 secondes
 * constatées) — voir buildAdherentContactMap ci-dessous pour ce cas.
 */
export function buildAdherentIdentitySets(): Map<string, Set<string>> {
  const bySpelc = new Map<string, Set<string>>();
  const add = (spelc: string | null, nomNorm: string, prenomNorm: string) => {
    if (!spelc) return;
    const set = bySpelc.get(spelc) ?? new Set<string>();
    for (const nom of [nomNorm, collapseHyphens(nomNorm)]) {
      for (const prenom of [prenomNorm, collapseHyphens(prenomNorm)]) {
        set.add(`${nom}|${prenom}`);
      }
    }
    bySpelc.set(spelc, set);
  };

  const adherentRows = db.prepare("SELECT spelc, nom_norm, prenom_norm, nom_naissance_norm FROM adherents").all() as {
    spelc: string;
    nom_norm: string;
    prenom_norm: string;
    nom_naissance_norm: string | null;
  }[];
  for (const r of adherentRows) {
    add(r.spelc, r.nom_norm, r.prenom_norm);
    if (r.nom_naissance_norm && r.nom_naissance_norm !== r.nom_norm) add(r.spelc, r.nom_naissance_norm, r.prenom_norm);
  }

  const fuzzyRows = db
    .prepare(
      `SELECT spelc, candidate_nom_norm AS nomNorm, candidate_prenom_norm AS prenomNorm
       FROM adherent_fuzzy_matches WHERE status = 'valide'`
    )
    .all() as { spelc: string; nomNorm: string; prenomNorm: string }[];
  for (const r of fuzzyRows) add(r.spelc, r.nomNorm, r.prenomNorm);

  return bySpelc;
}

export interface AdherentContact {
  mail: string | null;
  mobile: string | null;
  /** Responsable local assigné à cet adhérent à l'import (voir
   * adherents.responsable) — permet de découper le suivi/les relances par
   * responsable dans les grandes académies (onglet Scrutins). */
  responsable: string | null;
  /** Catégorie(s) d'adhérent ayant produit la correspondance (un adhérent
   * ET un sympathisant partageant la même identité, cas rare, apparaissent
   * tous les deux ici) — voir adherents.categorie. */
  categories: Set<"adherent" | "sympathisant">;
}

interface AdherentContactSource {
  mail: string | null;
  mobile: string | null;
  responsable: string | null;
  categorie: "adherent" | "sympathisant";
}

/**
 * Équivalent de buildAdherentIdentitySets(), pour un seul Spelc et en
 * conservant le mail/mobile/responsable/catégorie de l'adhérent associé à
 * chaque identité — remplace les six sous-requêtes corrélées par ligne
 * (adherentExistsClause + adherentContactSelectFragment) par un calcul
 * unique en mémoire pour scrutinsByEtablissement (voir ce commentaire plus
 * haut). identityKeys() couvre les quatre combinaisons nom/nom de naissance
 * de part et d'autre (symétrique, comme nomMatchClause), donc le même jeu
 * de clés peut servir aussi bien à construire cette map (côté adhérent)
 * qu'à l'interroger (côté électeur, voir adherentContactFor) : un électeur
 * et un adhérent partagent une clé dès que l'une des quatre combinaisons
 * coïncide.
 */
export function buildAdherentContactMap(spelc: string): Map<string, AdherentContact> {
  const map = new Map<string, AdherentContact>();
  const add = (nomNorm: string, nomNaissanceNorm: string | null, prenomNorm: string, source: AdherentContactSource) => {
    for (const key of identityKeys(nomNorm, nomNaissanceNorm, prenomNorm)) {
      const existing = map.get(key);
      if (existing) {
        // Le mail/mobile/responsable du PREMIER match restent (même priorité
        // qu'avant cette extension : adhérents directs d'abord, rapprochements
        // approximatifs ensuite) — seule la catégorie s'accumule, pour
        // reconnaître une identité présente à la fois côté adhérents ET
        // sympathisants (cas rare).
        existing.categories.add(source.categorie);
      } else {
        map.set(key, { mail: source.mail, mobile: source.mobile, responsable: source.responsable, categories: new Set([source.categorie]) });
      }
    }
  };

  const adherentRows = db
    .prepare("SELECT nom_norm, prenom_norm, nom_naissance_norm, mail, mobile, responsable, categorie FROM adherents WHERE spelc = ?")
    .all(spelc) as {
    nom_norm: string;
    prenom_norm: string;
    nom_naissance_norm: string | null;
    mail: string | null;
    mobile: string | null;
    responsable: string | null;
    categorie: "adherent" | "sympathisant";
  }[];
  for (const r of adherentRows) {
    add(r.nom_norm, r.nom_naissance_norm, r.prenom_norm, {
      mail: r.mail,
      mobile: r.mobile,
      responsable: r.responsable,
      categorie: r.categorie,
    });
  }

  const fuzzyRows = db
    .prepare(
      `SELECT fm.candidate_nom_norm AS nomNorm, fm.candidate_prenom_norm AS prenomNorm,
              ad.mail AS mail, ad.mobile AS mobile, ad.responsable AS responsable, ad.categorie AS categorie
       FROM adherent_fuzzy_matches fm
       INNER JOIN adherents ad ON ad.spelc = fm.spelc AND ad.nom_norm = fm.adherent_nom_norm AND ad.prenom_norm = fm.adherent_prenom_norm
       WHERE fm.status = 'valide' AND fm.spelc = ?`
    )
    .all(spelc) as {
    nomNorm: string;
    prenomNorm: string;
    mail: string | null;
    mobile: string | null;
    responsable: string | null;
    categorie: "adherent" | "sympathisant";
  }[];
  for (const r of fuzzyRows) {
    add(r.nomNorm, null, r.prenomNorm, { mail: r.mail, mobile: r.mobile, responsable: r.responsable, categorie: r.categorie });
  }

  return map;
}

/** Contact de l'adhérent correspondant à cet électeur dans la map construite
 * par buildAdherentContactMap(), s'il y en a un — `null` sinon. */
export function adherentContactFor(
  map: Map<string, AdherentContact>,
  nomNorm: string,
  prenomNorm: string,
  nomNaissanceNorm: string | null
): AdherentContact | null {
  for (const key of identityKeys(nomNorm, nomNaissanceNorm, prenomNorm)) {
    const contact = map.get(key);
    if (contact) return contact;
  }
  return null;
}

/** Un électeur (son Spelc, nom, prénom, nom de naissance déjà normalisés)
 * a-t-il un adhérent correspondant, d'après les ensembles construits par
 * buildAdherentIdentitySets() ? Même règle que adherentExistsClause(). */
export function electeurMatchesAdherent(
  adherentSets: Map<string, Set<string>>,
  spelc: string | null,
  nomNorm: string,
  prenomNorm: string,
  nomNaissanceNorm: string | null
): boolean {
  if (!spelc) return false;
  const set = adherentSets.get(spelc);
  if (!set) return false;
  const prenoms = [prenomNorm, collapseHyphens(prenomNorm)];
  const noms = [nomNorm, collapseHyphens(nomNorm)];
  if (nomNaissanceNorm && nomNaissanceNorm !== nomNorm) {
    noms.push(nomNaissanceNorm, collapseHyphens(nomNaissanceNorm));
  }
  for (const nom of noms) for (const prenom of prenoms) if (set.has(`${nom}|${prenom}`)) return true;
  return false;
}

interface AdherentForMatching {
  id: number;
  nom_norm: string;
  prenom_norm: string;
  nom_naissance_norm: string | null;
}

interface EmargementIdentity {
  nom: string;
  prenom: string;
  nom_norm: string;
  prenom_norm: string;
  nom_naissance_norm: string | null;
}

/** Les clés "nom|prénom" d'une identité (nom d'usage, nom de naissance s'il
 * diffère, et pour chacun la variante tiret/espace confondus — voir
 * collapseHyphens), pour construire ou interroger un set d'identités en
 * tenant compte du nom de naissance de part et d'autre. */
export function identityKeys(nomNorm: string, nomNaissanceNorm: string | null, prenomNorm: string): string[] {
  const noms = new Set<string>([nomNorm, collapseHyphens(nomNorm)]);
  if (nomNaissanceNorm && nomNaissanceNorm !== nomNorm) {
    noms.add(nomNaissanceNorm);
    noms.add(collapseHyphens(nomNaissanceNorm));
  }
  const prenoms = new Set<string>([prenomNorm, collapseHyphens(prenomNorm)]);
  const keys: string[] = [];
  for (const nom of noms) for (const prenom of prenoms) keys.push(`${nom}|${prenom}`);
  return keys;
}

/** Un adhérent (nom ET, si renseigné, nom de naissance) a-t-il une
 * correspondance exacte dans l'ensemble d'identités des émargements
 * (lui-même construit avec le nom de naissance des électeurs, voir
 * loadMatchingContext) ? */
function isExactlyMatched(
  emargIdentitySet: Set<string>,
  nomNorm: string,
  nomNaissanceNorm: string | null,
  prenomNorm: string
): boolean {
  return identityKeys(nomNorm, nomNaissanceNorm, prenomNorm).some((k) => emargIdentitySet.has(k));
}

/**
 * Charge le contexte commun aux fonctions ci-dessous : les émargements
 * courants (national + locaux de la ou des académies du Spelc), dédoublonnés
 * par identité, et les adhérents du Spelc — rien de spécifique au calcul des
 * candidats approximatifs lui-même.
 */
function loadMatchingContext(spelc: string): {
  uniqueEmargs: EmargementIdentity[];
  emargIdentitySet: Set<string>;
  adherents: (AdherentForMatching & { nom: string; prenom: string; nom_naissance: string | null })[];
} {
  const academies = spelcAcademies(spelc);
  if (academies.length === 0) return { uniqueEmargs: [], emargIdentitySet: new Set(), adherents: [] };

  // Un Spelc peut être à cheval sur plusieurs académies (ex.
  // "Centre-Poitou-Charente" sur Orléans-Tours ET Poitiers) : un de ses
  // adhérents peut être électeur dans n'importe laquelle selon son
  // département, donc on cherche dans les émargements locaux de TOUTES.
  const localIds = academies.flatMap((academie) => currentImportIds("academique", academie));
  const nationalIds = currentImportIds("national", null);
  const allIds = [...localIds, ...nationalIds];
  if (allIds.length === 0) return { uniqueEmargs: [], emargIdentitySet: new Set(), adherents: [] };

  const placeholders = allIds.map(() => "?").join(",");
  const emargs = db
    .prepare(
      `SELECT nom, prenom, nom_norm, prenom_norm, nom_naissance_norm FROM emargements WHERE spelc = ? AND import_id IN (${placeholders})`
    )
    .all(spelc, ...allIds) as EmargementIdentity[];
  const uniqueEmargs = [...new Map(emargs.map((e) => [`${e.nom_norm}|${e.prenom_norm}`, e])).values()];
  const emargIdentitySet = new Set(uniqueEmargs.flatMap((e) => identityKeys(e.nom_norm, e.nom_naissance_norm, e.prenom_norm)));

  const adherents = db
    .prepare("SELECT id, nom, prenom, nom_naissance, nom_norm, prenom_norm, nom_naissance_norm FROM adherents WHERE spelc = ?")
    .all(spelc) as (AdherentForMatching & { nom: string; prenom: string; nom_naissance: string | null })[];

  return { uniqueEmargs, emargIdentitySet, adherents };
}

/** Candidats approximatifs d'un adhérent (nom OU nom de naissance de
 * l'adhérent, comparé au nom OU nom de naissance de l'électeur — les quatre
 * combinaisons — ET prénom, tous deux à une distance <= seuil), dédoublonnés
 * par identité — une même personne peut apparaître dans le scrutin national
 * ET le scrutin local. */
function findCandidates(
  a: AdherentForMatching,
  uniqueEmargs: EmargementIdentity[],
  threshold: number
): EmargementIdentity[] {
  const candidates: EmargementIdentity[] = [];
  for (const e of uniqueEmargs) {
    const nomProche =
      withinDistance(a.nom_norm, e.nom_norm, threshold) ||
      (Boolean(e.nom_naissance_norm) && withinDistance(a.nom_norm, e.nom_naissance_norm!, threshold)) ||
      (Boolean(a.nom_naissance_norm) && withinDistance(a.nom_naissance_norm!, e.nom_norm, threshold)) ||
      (Boolean(a.nom_naissance_norm) &&
        Boolean(e.nom_naissance_norm) &&
        withinDistance(a.nom_naissance_norm!, e.nom_naissance_norm!, threshold));
    if (!nomProche) continue;
    if (!prenomCompatible(a.prenom_norm, e.prenom_norm, threshold)) continue;
    candidates.push(e);
  }
  return [...new Map(candidates.map((c) => [`${c.nom_norm}|${c.prenom_norm}`, c])).values()];
}

/**
 * Recherche, pour les adhérents de ce Spelc non déjà retrouvés par
 * correspondance exacte, les candidats approximatifs parmi les émargements
 * des scrutins courants (national + local) — nom OU nom de naissance, ET
 * prénom, tous les deux à une distance <= seuil courant. N'enregistre une
 * suggestion que s'il y a EXACTEMENT un candidat : par sécurité, une
 * ambiguïté (plusieurs identités différentes également proches) ne propose
 * personne plutôt que de risquer un mauvais rapprochement (voir
 * ADR implicite validé avec le client). Idempotent : une suggestion déjà
 * proposée, quel que soit son statut, n'est jamais recréée (index unique).
 */
export function refreshFuzzyCandidates(spelc: string): { created: number; unmatchedExamined: number } {
  const threshold = getFuzzyMatchThreshold();
  const { uniqueEmargs, emargIdentitySet, adherents } = loadMatchingContext(spelc);

  const insert = db.prepare(
    `INSERT OR IGNORE INTO adherent_fuzzy_matches
       (spelc, adherent_nom, adherent_prenom, adherent_nom_norm, adherent_prenom_norm, adherent_nom_naissance, adherent_nom_naissance_norm,
        candidate_nom, candidate_prenom, candidate_nom_norm, candidate_prenom_norm)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  let created = 0;
  let unmatchedExamined = 0;
  const tx = db.transaction(() => {
    for (const a of adherents) {
      if (isExactlyMatched(emargIdentitySet, a.nom_norm, a.nom_naissance_norm, a.prenom_norm)) continue; // déjà trouvé exactement
      unmatchedExamined++;

      const uniqueCandidates = findCandidates(a, uniqueEmargs, threshold);
      if (uniqueCandidates.length !== 1) continue;

      const cand = uniqueCandidates[0];
      const info = insert.run(
        spelc,
        a.nom,
        a.prenom,
        a.nom_norm,
        a.prenom_norm,
        a.nom_naissance,
        a.nom_naissance_norm,
        cand.nom,
        cand.prenom,
        cand.nom_norm,
        cand.prenom_norm
      );
      if (info.changes > 0) created++;
    }
  });
  tx();
  return { created, unmatchedExamined };
}

export interface UnmatchedAdherentRow {
  id: number;
  nom: string;
  prenom: string;
  nomNaissance: string | null;
  /** aucun_candidat/ambigu/a_rafraichir : pas (encore) de suggestion en file
   * — en_attente/valide/rejete : déjà traité, statut de la ligne en file. */
  status: "aucun_candidat" | "ambigu" | "a_rafraichir" | "en_attente" | "valide" | "rejete";
  /** Nom(s) prénom(s) des candidats trouvés (0, 1 ou plusieurs selon le statut). */
  candidats: string[];
}

/**
 * Liste nommément, pour ce Spelc, tous les adhérents non retrouvés par
 * correspondance exacte (le détail derrière le compteur "adhérent(s) non
 * retrouvé(s) examiné(s)" affiché après un rafraîchissement des
 * rapprochements) — avec leur statut : déjà en file de validation (quel
 * que soit son état), ambigu (plusieurs candidats, jamais proposé), ou sans
 * aucun candidat proche.
 */
export function listUnmatchedAdherents(spelc: string): UnmatchedAdherentRow[] {
  const threshold = getFuzzyMatchThreshold();
  const { uniqueEmargs, emargIdentitySet, adherents } = loadMatchingContext(spelc);

  // Rattachées à l'identité (nom/prénom normalisés) de l'adhérent courant,
  // pas à un adherent_id qui ne survit pas à un réimport du fichier
  // adhérents — voir le commentaire de la table dans db/index.ts.
  const existingRows = db
    .prepare(
      `SELECT adherent_nom_norm AS adherentNomNorm, adherent_prenom_norm AS adherentPrenomNorm,
              status, candidate_nom AS candidateNom, candidate_prenom AS candidatePrenom
       FROM adherent_fuzzy_matches WHERE spelc = ?`
    )
    .all(spelc) as {
    adherentNomNorm: string;
    adherentPrenomNorm: string;
    status: "en_attente" | "valide" | "rejete";
    candidateNom: string;
    candidatePrenom: string;
  }[];
  const existingByIdentity = new Map<string, typeof existingRows>();
  for (const row of existingRows) {
    const key = `${row.adherentNomNorm}|${row.adherentPrenomNorm}`;
    const arr = existingByIdentity.get(key) ?? [];
    arr.push(row);
    existingByIdentity.set(key, arr);
  }

  const result: UnmatchedAdherentRow[] = [];
  for (const a of adherents) {
    if (isExactlyMatched(emargIdentitySet, a.nom_norm, a.nom_naissance_norm, a.prenom_norm)) continue; // déjà trouvé exactement

    const existing = existingByIdentity.get(`${a.nom_norm}|${a.prenom_norm}`) ?? [];
    if (existing.length > 0) {
      // Priorité au statut le plus avancé si plusieurs lignes existent.
      const chosen = existing.find((e) => e.status === "valide") ?? existing.find((e) => e.status === "en_attente") ?? existing[0];
      result.push({
        id: a.id,
        nom: a.nom,
        prenom: a.prenom,
        nomNaissance: a.nom_naissance,
        status: chosen.status,
        candidats: existing.map((e) => `${e.candidateNom} ${e.candidatePrenom}`),
      });
      continue;
    }

    const uniqueCandidates = findCandidates(a, uniqueEmargs, threshold);
    const status =
      uniqueCandidates.length === 0 ? "aucun_candidat" : uniqueCandidates.length === 1 ? "a_rafraichir" : "ambigu";
    result.push({
      id: a.id,
      nom: a.nom,
      prenom: a.prenom,
      nomNaissance: a.nom_naissance,
      status,
      candidats: uniqueCandidates.map((c) => `${c.nom} ${c.prenom}`),
    });
  }

  return result;
}

/**
 * Liste des électeurs distincts (nom, prénom) des scrutins courants
 * (national + local) de ce Spelc, triée alphabétiquement — sert à peupler
 * la liste déroulante de rapprochement manuel (UnmatchedAdherentsPanel),
 * pour associer un adhérent non retrouvé à n'importe quel électeur et pas
 * seulement aux candidats proches détectés automatiquement.
 */
export function listCurrentElecteurs(spelc: string): { nom: string; prenom: string }[] {
  const { uniqueEmargs } = loadMatchingContext(spelc);
  return uniqueEmargs
    .map((e) => ({ nom: e.nom, prenom: e.prenom }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr") || a.prenom.localeCompare(b.prenom, "fr"));
}

/** Spelc d'un adhérent, pour vérifier les droits d'accès avant un rapprochement manuel. */
export function adherentSpelc(adherentId: number): string | null {
  const row = db.prepare("SELECT spelc FROM adherents WHERE id = ?").get(adherentId) as { spelc: string } | undefined;
  return row?.spelc ?? null;
}

/**
 * Rapprochement manuel explicite d'un adhérent avec un électeur choisi dans
 * la liste complète (pas seulement les candidats proches suggérés) — admin
 * Spelc ou admin général, depuis UnmatchedAdherentsPanel. Contrairement aux
 * suggestions automatiques (toujours en_attente tant que non validées), un
 * choix manuel est directement enregistré "valide" : c'est l'admin
 * lui-même qui vient de faire l'identification, pas un rapprochement
 * approximatif à vérifier. Upsert (ON CONFLICT) : si une ligne existe déjà
 * pour ce couple adhérent/candidat (ex. rejetée puis reconsidérée), elle
 * est simplement validée plutôt que dupliquée.
 */
export function manuallyMatchAdherent(
  adherentId: number,
  candidateNom: string,
  candidatePrenom: string,
  reviewedBy: number
): void {
  // adherentId désigne la ligne adherents COURANTE (celle que le frontend
  // vient de lister) : on en résout l'identité ici pour l'enregistrer, car
  // c'est elle qui doit survivre à un futur réimport, pas cet id lui-même
  // (voir le commentaire de la table dans db/index.ts).
  const adherent = db
    .prepare("SELECT spelc, nom, prenom, nom_norm, prenom_norm, nom_naissance, nom_naissance_norm FROM adherents WHERE id = ?")
    .get(adherentId) as
    | { spelc: string; nom: string; prenom: string; nom_norm: string; prenom_norm: string; nom_naissance: string | null; nom_naissance_norm: string | null }
    | undefined;
  if (!adherent) return;

  const nomNorm = normalizeName(candidateNom);
  const prenomNorm = normalizeName(candidatePrenom);
  db.prepare(
    `INSERT INTO adherent_fuzzy_matches
       (spelc, adherent_nom, adherent_prenom, adherent_nom_norm, adherent_prenom_norm, adherent_nom_naissance, adherent_nom_naissance_norm,
        candidate_nom, candidate_prenom, candidate_nom_norm, candidate_prenom_norm, status, reviewed_by, reviewed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'valide', ?, datetime('now'))
     ON CONFLICT(spelc, adherent_nom_norm, adherent_prenom_norm, candidate_nom_norm, candidate_prenom_norm)
     DO UPDATE SET status = 'valide', reviewed_by = excluded.reviewed_by, reviewed_at = datetime('now')`
  ).run(
    adherent.spelc,
    adherent.nom,
    adherent.prenom,
    adherent.nom_norm,
    adherent.prenom_norm,
    adherent.nom_naissance,
    adherent.nom_naissance_norm,
    candidateNom,
    candidatePrenom,
    nomNorm,
    prenomNorm,
    reviewedBy
  );
}

export interface FuzzyMatchRow {
  id: number;
  adherentNom: string;
  adherentPrenom: string;
  adherentNomNaissance: string | null;
  candidateNom: string;
  candidatePrenom: string;
  status: "en_attente" | "valide" | "rejete";
  createdAt: string;
  reviewedAt: string | null;
}

export function listFuzzyMatches(spelc: string, status?: "en_attente" | "valide" | "rejete"): FuzzyMatchRow[] {
  const clause = status ? "AND status = ?" : "";
  const params: unknown[] = status ? [spelc, status] : [spelc];
  return db
    .prepare(
      `SELECT id, adherent_nom AS adherentNom, adherent_prenom AS adherentPrenom,
              adherent_nom_naissance AS adherentNomNaissance, candidate_nom AS candidateNom,
              candidate_prenom AS candidatePrenom, status, created_at AS createdAt,
              reviewed_at AS reviewedAt
       FROM adherent_fuzzy_matches
       WHERE spelc = ? ${clause}
       ORDER BY created_at DESC`
    )
    .all(...params) as FuzzyMatchRow[];
}

/** Spelc propriétaire d'une suggestion, pour vérifier les droits d'accès avant de la modifier. */
export function fuzzyMatchSpelc(id: number): string | null {
  const row = db.prepare(`SELECT spelc FROM adherent_fuzzy_matches WHERE id = ?`).get(id) as { spelc: string } | undefined;
  return row?.spelc ?? null;
}

export function reviewFuzzyMatch(id: number, status: "valide" | "rejete", reviewedBy: number): boolean {
  const info = db
    .prepare(`UPDATE adherent_fuzzy_matches SET status = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?`)
    .run(status, reviewedBy, id);
  return info.changes > 0;
}
