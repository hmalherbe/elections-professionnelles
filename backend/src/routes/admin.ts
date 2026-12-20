import { Router } from "express";
import bcrypt from "bcryptjs";
import multer from "multer";
import { db } from "../db/index.js";
import { requireAuth, requireRole, MESSAGERIE_ROLES, NATIONAL_MESSAGERIE_ROLES, type Role } from "../middleware/auth.js";
import {
  loadAcademieScrutinsWorkbook,
  loadDepartementsWorkbook,
  loadSmsQuotaWorkbook,
  loadRelanceSmsPlanWorkbook,
  listRelanceSmsPlan,
  loadParticipationSimulWorkbook,
  listParticipationSimul,
  clearDeptCache,
} from "../services/reference.js";
import { getTestContactSettings, setSetting, isSiteDisabled, setSiteDisabled } from "../services/settings.js";
import { isBrevoApiKeyConfigured, maskedBrevoApiKey, saveBrevoApiKey, getGlobalSmsSender, setGlobalSmsSender } from "../services/brevo.js";
import { isSmsenvoiConfigured, saveSmsenvoiCredentials, getSmsenvoiEmail } from "../services/smsenvoi.js";
import { getActiveSmsProvider, setActiveSmsProvider } from "../services/smsProvider.js";
import { smsQuotaStatus } from "../services/smsQuota.js";
import { isValidSmsSender } from "../lib/smsSender.js";
import { getFuzzyMatchThreshold, setFuzzyMatchThreshold } from "../services/fuzzyMatching.js";
import { listAllRelanceTracking, refreshPendingRelanceTracking, getRelanceDailyStatsAll } from "../services/relanceTracking.js";
import { importUsersFromFile } from "../services/userImport.js";
import { resetImportedData } from "../services/imports.js";
import { getAdminStatsAvancees } from "../services/adminStats.js";
import { matchedAdherents, needsRelance } from "./brevo.js";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

const ALL_ROLES: Role[] = ["admin_general", "admin_academique", "admin_spelc", ...MESSAGERIE_ROLES];

router.use(requireAuth, requireRole("admin_general"));

const NOTIFICATION_CHANNELS = ["email", "sms", "none"];

router.get("/users", (_req, res) => {
  const rows = db
    .prepare(
      "SELECT id, email, role, academie, spelc, nom, prenom, mobile, notification_channel, must_change_password, created_at FROM users ORDER BY created_at DESC"
    )
    .all();
  res.json({ users: rows });
});

router.post("/users", (req, res) => {
  const { email, password, role, academie, spelc, nom, prenom, mobile, notificationChannel } = req.body ?? {};
  if (!email || !password || !role) {
    res.status(400).json({ error: "email, password et role sont requis." });
    return;
  }
  if (!ALL_ROLES.includes(role)) {
    res.status(400).json({ error: "Rôle invalide." });
    return;
  }
  if (role === "admin_academique" && !academie) {
    res.status(400).json({ error: "Une académie est requise pour un admin académique." });
    return;
  }
  if (role === "admin_spelc" && !spelc) {
    res.status(400).json({ error: "Un Spelc est requis pour un admin Spelc." });
    return;
  }
  if (MESSAGERIE_ROLES.includes(role) && !NATIONAL_MESSAGERIE_ROLES.includes(role) && !academie && !spelc) {
    res.status(400).json({ error: "Une académie ou un Spelc est requis pour ce rôle." });
    return;
  }
  if (notificationChannel !== undefined && !NOTIFICATION_CHANNELS.includes(notificationChannel)) {
    res.status(400).json({ error: "Canal de notification invalide." });
    return;
  }
  // Rôle national (ex. directeur de campagne) : couvre toutes les académies
  // et tous les Spelcs, jamais rattaché à l'un ou l'autre — une académie/un
  // Spelc éventuellement envoyé par erreur est ignoré plutôt que stocké.
  const isNational = NATIONAL_MESSAGERIE_ROLES.includes(role);
  try {
    const info = db
      .prepare(
        "INSERT INTO users (email, password_hash, role, academie, spelc, nom, prenom, mobile, notification_channel) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
      )
      .run(
        String(email).toLowerCase().trim(),
        bcrypt.hashSync(String(password), 10),
        role,
        isNational ? null : (academie ?? null),
        isNational ? null : (spelc ?? null),
        nom ?? null,
        prenom ?? null,
        mobile ? String(mobile).trim() : null,
        notificationChannel ?? "email"
      );
    res.status(201).json({ id: info.lastInsertRowid });
  } catch (err) {
    res.status(409).json({ error: "Un compte existe déjà avec cet email." });
  }
});

/**
 * Import en masse d'admins Spelc/académique depuis un CSV ou Excel.
 * Colonnes : type_admin (spelc|academique), nom, prenom, email, spelc,
 * academie. Mot de passe fixe (ElectionsCCM2026), à changer à la 1re
 * connexion — voir services/userImport.ts.
 */
router.post("/users/import", upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "Fichier requis." });
    return;
  }
  try {
    const result = await importUsersFromFile(req.file.buffer, req.file.originalname);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

/**
 * Modifie l'email, le mobile et/ou le canal de notification d'un compte
 * existant — utile pour corriger une adresse de convention non joignable
 * (ex. créée sous un domaine fictif) par la vraie adresse de la personne, ou
 * pour changer sa préférence de notification du Centre de messagerie à sa
 * place (ex. elle n'a pas encore de numéro mobile saisi et ne peut donc pas
 * le faire elle-même depuis son propre compte), sans avoir à supprimer/
 * recréer le compte (impossible pour l'admin général, dont la suppression
 * est bloquée).
 */
router.put("/users/:id", (req, res) => {
  const { email, mobile, notificationChannel } = req.body ?? {};
  if (!email || typeof email !== "string" || !email.trim()) {
    res.status(400).json({ error: "Email requis." });
    return;
  }
  if (notificationChannel !== undefined && !NOTIFICATION_CHANNELS.includes(notificationChannel)) {
    res.status(400).json({ error: "Canal de notification invalide." });
    return;
  }
  try {
    const info = db
      .prepare("UPDATE users SET email = ?, mobile = ?, notification_channel = COALESCE(?, notification_channel) WHERE id = ?")
      .run(String(email).toLowerCase().trim(), mobile ? String(mobile).trim() : null, notificationChannel ?? null, req.params.id);
    if (info.changes === 0) {
      res.status(404).json({ error: "Compte introuvable." });
      return;
    }
    res.json({ ok: true });
  } catch {
    res.status(409).json({ error: "Un compte existe déjà avec cet email." });
  }
});

/**
 * Supprime un compte admin Spelc/académique. Un compte qui a déjà importé
 * un fichier, déposé un document, envoyé une relance ou validé/rejeté un
 * rapprochement approximatif (onglet Adhérents) est référencé par
 * imported_by/uploaded_by/created_by/owner_user_id/reviewed_by dans
 * d'autres tables (clé étrangère vers users, sans cascade) : supprimer
 * l'utilisateur sans y toucher d'abord viole cette contrainte — erreur 500
 * ("Erreur interne du serveur") constatée en conditions réelles sur un
 * compte ayant déjà revu des rapprochements (adherent_fuzzy_matches.
 * reviewed_by, oublié dans une première version de ce correctif). On
 * détache donc ces historiques du compte avant de le supprimer : à NULL
 * pour les tables où la colonne l'autorise, réattribués à l'admin général
 * qui effectue la suppression pour relance_tracking.owner_user_id (NOT
 * NULL).
 */
router.delete("/users/:id", (req, res) => {
  const targetId = Number(req.params.id);
  const tx = db.transaction(() => {
    db.prepare("UPDATE imports SET imported_by = NULL WHERE imported_by = ?").run(targetId);
    db.prepare("UPDATE adherents SET uploaded_by = NULL WHERE uploaded_by = ?").run(targetId);
    db.prepare("UPDATE documents SET uploaded_by = NULL WHERE uploaded_by = ?").run(targetId);
    db.prepare("UPDATE document_folders SET created_by = NULL WHERE created_by = ?").run(targetId);
    // Oubliée des détachements ci-dessus (reviewed_by n'a pas de ON DELETE) :
    // un utilisateur ayant déjà validé/rejeté au moins un rapprochement
    // approximatif (onglet Adhérents) faisait échouer la suppression sur la
    // contrainte de clé étrangère (erreur 500, "BLANDIN SEBASTIEN" / Haute-
    // Normandie — constaté en conditions réelles).
    db.prepare("UPDATE adherent_fuzzy_matches SET reviewed_by = NULL WHERE reviewed_by = ?").run(targetId);
    db.prepare("UPDATE relance_tracking SET owner_user_id = ? WHERE owner_user_id = ?").run(req.user!.id, targetId);
    db.prepare("DELETE FROM users WHERE id = ? AND role != 'admin_general'").run(targetId);
  });
  tx();
  res.status(204).end();
});

router.post("/reference/departements", upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "Fichier requis." });
    return;
  }
  try {
    const result = await loadDepartementsWorkbook(req.file.buffer);
    clearDeptCache();
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

/**
 * Plafond de crédits SMS par Spelc (nom en colonne B, crédits alloués en
 * colonne D) : réparti par la fédération au prorata du nombre d'adhérents,
 * à partir du volume total de crédits achetés en début de campagne — voir
 * services/smsQuota.ts pour le blocage des campagnes une fois le plafond
 * atteint.
 */
router.post("/reference/sms-quota", upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "Fichier requis." });
    return;
  }
  try {
    const result = await loadSmsQuotaWorkbook(req.file.buffer);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

/**
 * Plan de relance SMS par Spelc et par jour du scrutin (Oui/Non), saisi
 * manuellement par la fédération — voir loadRelanceSmsPlanWorkbook, utilisé
 * en mode simulation par /brevo/campaigns/simulate.
 */
router.post("/reference/relance-sms-plan", upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "Fichier requis." });
    return;
  }
  try {
    const result = await loadRelanceSmsPlanWorkbook(req.file.buffer);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.get("/reference/relance-sms-plan", (_req, res) => {
  res.json({ rows: listRelanceSmsPlan() });
});

/**
 * Taux de participation simulé par jour du scrutin (colonnes "Date" /
 * "participation") — voir loadParticipationSimulWorkbook, utilisé pour
 * générer un scénario de test des relances.
 */
router.post("/reference/participation-simul", upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "Fichier requis." });
    return;
  }
  try {
    const result = await loadParticipationSimulWorkbook(req.file.buffer);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.get("/reference/participation-simul", (_req, res) => {
  res.json({ rows: listParticipationSimul() });
});

router.post("/reference/academie-scrutins", upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "Fichier requis." });
    return;
  }
  try {
    const result = await loadAcademieScrutinsWorkbook(req.file.buffer);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.get("/reference/academies", (_req, res) => {
  const rows = db
    .prepare(
      `SELECT DISTINCT academie FROM ref_academie_scrutins
       UNION SELECT DISTINCT academie FROM ref_departements ORDER BY academie`
    )
    .all() as { academie: string }[];
  res.json({ academies: rows.map((r) => r.academie) });
});

/**
 * Libellés CCMA/CCMI/CCMD... du scrutin 1er/2nd degré par académie — sert à
 * étiqueter correctement les boutons d'import académique de l'admin général
 * (onglet Imports), qui peut déposer ces fichiers pour n'importe quelle
 * académie sans passer par le compte de son admin académique.
 */
router.get("/reference/academie-scrutins", (_req, res) => {
  const rows = db
    .prepare("SELECT academie, type_1d AS type1d, type_2d AS type2d FROM ref_academie_scrutins ORDER BY academie")
    .all();
  res.json({ academieScrutins: rows });
});

/**
 * Liste des noms de Spelc connus (voir ref_spelc) — l'académie d'un Spelc
 * n'est plus dérivée d'ici (une seule valeur, incapable de représenter un
 * Spelc à cheval sur plusieurs académies) mais de ref_departements, voir
 * services/reference.ts spelcAcademies().
 */
router.get("/reference/spelcs", (_req, res) => {
  const rows = db.prepare("SELECT spelc FROM ref_spelc ORDER BY spelc").all();
  res.json({ spelcs: rows });
});

/**
 * Mail/mobile de test globaux : utilisés partout où le mode test est actif
 * (campagnes Brevo des Spelcs), configurés une seule fois par l'admin
 * général plutôt que ressaisis à chaque écran.
 */
router.get("/test-settings", (_req, res) => {
  res.json(getTestContactSettings());
});

router.put("/test-settings", (req, res) => {
  const { testEmail, testMobile } = req.body ?? {};
  if (testEmail !== undefined) setSetting("test_email", String(testEmail));
  if (testMobile !== undefined) setSetting("test_mobile", String(testMobile));
  res.json(getTestContactSettings());
});

/**
 * Clé API Brevo unique, partagée par tous les syndicats adhérents (voir
 * services/brevo.ts) : réglée une seule fois ici plutôt qu'une clé par
 * compte admin Spelc comme auparavant.
 */
router.get("/brevo-settings", (_req, res) => {
  res.json({ configured: isBrevoApiKeyConfigured(), maskedKey: maskedBrevoApiKey(), smsSender: getGlobalSmsSender() });
});

router.put("/brevo-settings", (req, res) => {
  const { apiKey, smsSender } = req.body ?? {};
  // Un espace ou retour à la ligne collé par erreur avec la clé (fréquent en
  // copier-coller depuis le tableau de bord Brevo) la rend invalide sans
  // qu'aucun message ne le laisse deviner : on l'écarte à la saisie plutôt
  // que de forcer l'admin à le repérer lui-même dans un champ masqué.
  const trimmedKey = typeof apiKey === "string" ? apiKey.trim() : "";
  if (smsSender !== undefined && (typeof smsSender !== "string" || !isValidSmsSender(smsSender))) {
    res.status(400).json({ error: "Sender ID invalide (11 caractères max, lettres et chiffres uniquement, au moins une lettre)." });
    return;
  }
  if (!trimmedKey && smsSender === undefined) {
    res.status(400).json({ error: "apiKey ou smsSender requis." });
    return;
  }
  if (trimmedKey) saveBrevoApiKey(trimmedKey);
  if (smsSender !== undefined) setGlobalSmsSender(smsSender);
  res.json({ configured: isBrevoApiKeyConfigured(), maskedKey: maskedBrevoApiKey(), smsSender: getGlobalSmsSender() });
});

/**
 * Prestataire d'envoi SMS actif (Brevo ou SMSenvoi, voir
 * services/smsProvider.ts) et identifiants SMSenvoi — le mail reste
 * toujours sur Brevo, seul l'envoi SMS est basculable. Les identifiants
 * SMSenvoi (email + mot de passe du compte) sont stockés chiffrés au repos,
 * comme la clé API Brevo (voir services/smsenvoi.ts).
 */
router.get("/sms-provider-settings", (_req, res) => {
  res.json({
    activeProvider: getActiveSmsProvider(),
    smsenvoiConfigured: isSmsenvoiConfigured(),
    smsenvoiEmail: getSmsenvoiEmail(),
  });
});

router.put("/sms-provider-settings", (req, res) => {
  const { activeProvider, smsenvoiEmail, smsenvoiPassword } = req.body ?? {};
  if (activeProvider !== undefined && activeProvider !== "Brevo" && activeProvider !== "SMSenvoi") {
    res.status(400).json({ error: 'activeProvider doit être "Brevo" ou "SMSenvoi".' });
    return;
  }
  if ((smsenvoiEmail !== undefined) !== (smsenvoiPassword !== undefined)) {
    res.status(400).json({ error: "smsenvoiEmail et smsenvoiPassword doivent être fournis ensemble." });
    return;
  }
  if (smsenvoiEmail !== undefined) {
    const trimmedEmail = typeof smsenvoiEmail === "string" ? smsenvoiEmail.trim() : "";
    const trimmedPassword = typeof smsenvoiPassword === "string" ? smsenvoiPassword : "";
    if (!trimmedEmail || !trimmedPassword) {
      res.status(400).json({ error: "Email et mot de passe SMSenvoi requis." });
      return;
    }
    saveSmsenvoiCredentials(trimmedEmail, trimmedPassword);
  }
  if (activeProvider !== undefined) setActiveSmsProvider(activeProvider);
  res.json({
    activeProvider: getActiveSmsProvider(),
    smsenvoiConfigured: isSmsenvoiConfigured(),
    smsenvoiEmail: getSmsenvoiEmail(),
  });
});

/**
 * Seuil de tolérance (en nombre de caractères de différence) pour le
 * rapprochement approximatif adhérent/émargement — voir
 * services/fuzzyMatching.ts. Un seul réglage global, partagé par tous les
 * Spelcs.
 */
router.get("/fuzzy-threshold", (_req, res) => {
  res.json({ threshold: getFuzzyMatchThreshold() });
});

router.put("/fuzzy-threshold", (req, res) => {
  const { threshold } = req.body ?? {};
  const n = Number(threshold);
  if (!Number.isFinite(n) || n < 0) {
    res.status(400).json({ error: "Seuil invalide." });
    return;
  }
  setFuzzyMatchThreshold(n);
  res.json({ threshold: getFuzzyMatchThreshold() });
});

/**
 * Réinitialise l'application : supprime le fichier national CCMMEP, tous
 * les fichiers académiques (1er/2nd degré) et tous les fichiers d'adhérents
 * de chaque Spelc — voir services/imports.ts resetImportedData(). Conserve
 * les référentiels (départements/Spelc/académies, scrutins académiques,
 * crédits SMS) et les résultats 2022 (données statiques, non stockées en
 * base).
 */
router.post("/reset-imported-data", (_req, res) => {
  res.json(resetImportedData());
});

/**
 * Journal des relances par personne, tous Spelcs confondus, avec statut
 * d'envoi et clics — mis à jour au fil du temps par le sondage périodique de
 * l'API Brevo (voir services/relanceTracking.ts), jamais disponible en
 * totalité au moment de l'envoi lui-même.
 */
router.get("/relance-log", (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 200, 2000);
  const entries = listAllRelanceTracking(limit).map((r) => ({
    timestamp: r.created_at,
    type: r.type,
    provider: "Brevo",
    scope: r.scope,
    campagneTag: r.campagne_tag,
    nom: r.nom,
    prenom: r.prenom,
    contact: r.contact,
    testMode: Boolean(r.test_mode),
    success: r.statusLabel !== "echec",
    errorMessage: r.error_message,
    deliveryStatus: r.delivery_status,
    clicked: Boolean(r.clicked),
    clickedAt: r.clicked_at,
    lastCheckedAt: r.last_checked_at,
  }));
  res.json({ entries });
});

/** Sonde Brevo immédiatement pour toutes les relances en attente (bouton "Vérifier maintenant"). */
router.post("/relance-log/refresh", async (_req, res) => {
  const result = await refreshPendingRelanceTracking();
  res.json(result);
});

/**
 * Nombre de relances mail/SMS envoyées par jour, tous Spelc confondus —
 * pour l'onglet "Statistiques relances" (tableau + histogrammes).
 */
router.get("/relance-stats", (_req, res) => {
  res.json({ rows: getRelanceDailyStatsAll() });
});

/**
 * Tous les plafonds de crédits SMS configurés (voir services/smsQuota.ts) —
 * pour afficher la ligne de référence "quota alloué" sur l'histogramme
 * cumulatif des relances SMS, par Spelc ou en somme nationale.
 */
router.get("/sms-quotas", (_req, res) => {
  const rows = db.prepare("SELECT spelc, credits FROM ref_sms_quota").all() as { spelc: string; credits: number }[];
  res.json({ rows });
});

/**
 * Détail du plafond de crédits SMS (plafond/consommé/restant) pour chaque
 * Spelc connu du référentiel (ref_spelc) — y compris ceux sans plafond
 * configuré (quota null, voir services/smsQuota.ts), pour la carte
 * "Détails crédits SMS par Spelc" (onglet Référentiels, sous la carte
 * d'import du fichier crédits).
 */
router.get("/sms-quota-details", (_req, res) => {
  const spelcs = (db.prepare("SELECT spelc FROM ref_spelc ORDER BY spelc").all() as { spelc: string }[]).map(
    (r) => r.spelc
  );
  const details = db
    .prepare("SELECT spelc, adherents_gratuits, achats_supplementaires FROM ref_sms_quota")
    .all() as { spelc: string; adherents_gratuits: number | null; achats_supplementaires: number | null }[];
  const detailsBySpelc = new Map(details.map((d) => [d.spelc, d]));
  const rows = spelcs.map((spelc) => ({
    spelc,
    ...smsQuotaStatus(spelc),
    adherentsGratuits: detailsBySpelc.get(spelc)?.adherents_gratuits ?? null,
    achatsSupplementaires: detailsBySpelc.get(spelc)?.achats_supplementaires ?? null,
  }));
  res.json({ rows });
});

/**
 * Pour chaque Spelc connu (ref_spelc), nombre d'adhérents actuellement
 * chargés et date du dernier import — permet de savoir d'un coup d'œil
 * quels Spelc n'ont encore jamais importé leur fichier adhérents
 * (nbAdherents = 0, derniereMaj = null), à distinguer d'un fichier importé
 * puis entièrement vidé (import-all/adherents.ts remplace la liste du
 * Spelc, elle peut donc redevenir vide sans que l'import n'ait "disparu").
 */
router.get("/adherents-import-status", (_req, res) => {
  const rows = db
    .prepare(
      `SELECT rs.spelc, COUNT(a.id) AS nbAdherents, MAX(a.uploaded_at) AS derniereMaj
       FROM ref_spelc rs
       LEFT JOIN adherents a ON a.spelc = rs.spelc
       GROUP BY rs.spelc
       ORDER BY rs.spelc`
    )
    .all() as { spelc: string; nbAdherents: number; derniereMaj: string | null }[];
  // Même calcul que la carte "Adhérents à relancer" du tableau de bord
  // Spelc (voir routes/brevo.ts#restantARelancer) : adhérents retrouvés
  // dans les émargements (local ou national) et pas encore votants.
  // "rapproches" : même définition que l'inverse de "jamaisRetrouves" de la
  // carte "Qualité du rapprochement" (services/adminStats.ts) — adhérents
  // reconnus dans au moins un des deux émargements, qu'ils aient voté ou non.
  const withRelance = rows.map((r) => {
    if (r.nbAdherents === 0) return { ...r, rapproches: 0, aRelancer: 0 };
    const recipients = matchedAdherents(r.spelc);
    return {
      ...r,
      rapproches: recipients.filter((p) => p.localMatched || p.nationalMatched).length,
      aRelancer: recipients.filter(needsRelance).length,
    };
  });
  res.json({ rows: withRelance });
});

/**
 * Participation nationale, adhérents uniquement, croisée entre le scrutin
 * national CCMMEP et les scrutins académiques locaux (CCMI = 1er degré,
 * CCMA = 2nd degré) — deux scrutins distincts, chacun avec son propre
 * émargement (voir services/imports.ts#runImport, scrutinTypeFixed). Pas de
 * moyen de calculer ça nationalement en une seule requête SQL : `emargements`
 * n'a pas de clé commune entre une ligne nationale et une ligne locale pour
 * la même personne, seul le rapprochement par identité (nom/prénom/Spelc,
 * via matchedAdherents) relie les deux — déjà fait, Spelc par Spelc, pour
 * la carte "Adhérents à relancer" (voir /adherents-import-status ci-dessus),
 * donc on reprend ce même calcul (plutôt qu'une nouvelle requête nationale
 * non filtrée par spelc, dont le coût est documenté dans routes/brevo.ts).
 */
router.get("/participation-croisee-nationale", (_req, res) => {
  const spelcs = (db.prepare("SELECT spelc FROM ref_spelc ORDER BY spelc").all() as { spelc: string }[]).map(
    (r) => r.spelc
  );
  let inscritsCcmi = 0;
  let votantsCcmi = 0;
  let inscritsCcma = 0;
  let votantsCcma = 0;
  let ccmepOnly = 0;
  let localOnly = 0;
  let both = 0;
  let neither = 0;
  let totalAdherents = 0;
  for (const spelc of spelcs) {
    for (const r of matchedAdherents(spelc)) {
      // "Rapproché" = retrouvé dans au moins un des deux scrutins (national
      // ou local), pas simplement déposé par le Spelc dans son fichier
      // adhérents — un adhérent jamais retrouvé nulle part (nom mal
      // orthographié, doublon, personne non électrice...) n'a aucune donnée
      // de vote fiable et ne doit pas gonfler le dénominateur "n'a voté nulle
      // part" ci-dessous.
      const rapproche = Boolean(r.localMatched) || Boolean(r.nationalMatched);
      if (!rapproche) continue;
      totalAdherents++;
      if (r.localMatched) {
        if (r.degreLocal === "1D") {
          inscritsCcmi++;
          if (r.votantLocal) votantsCcmi++;
        } else if (r.degreLocal === "2D") {
          inscritsCcma++;
          if (r.votantLocal) votantsCcma++;
        }
      }
      const votedNational = Boolean(r.nationalMatched) && Boolean(r.votantNational);
      const votedLocal = Boolean(r.localMatched) && Boolean(r.votantLocal);
      if (votedNational && votedLocal) both++;
      else if (votedNational) ccmepOnly++;
      else if (votedLocal) localOnly++;
      else neither++;
    }
  }
  res.json({
    ccmi: { inscrits: inscritsCcmi, votants: votantsCcmi },
    ccma: { inscrits: inscritsCcma, votants: votantsCcma },
    ccmepOnly,
    localOnly,
    both,
    neither,
    totalAdherents,
  });
});

/**
 * Mode maintenance : coupe l'accès au site pour tous les rôles sauf l'admin
 * général (voir index.ts pour l'application effective du blocage, et
 * services/settings.ts pour le détail). GET pour afficher l'état actuel du
 * bouton dans l'onglet Paramètres, POST pour le faire basculer.
 */
router.get("/site-status", (_req, res) => {
  res.json({ disabled: isSiteDisabled() });
});

router.post("/site-status", (req, res) => {
  const { disabled } = req.body ?? {};
  if (typeof disabled !== "boolean") {
    res.status(400).json({ error: "disabled (booléen) est requis." });
    return;
  }
  setSiteDisabled(disabled);
  res.json({ disabled });
});

/**
 * Statistiques transversales (tous Spelc) pour l'admin général : désinscriptions
 * par canal, écart crédits SMS réels/estimés, Spelc proches du plafond SMS,
 * efficacité des relances, Spelc n'ayant encore rien envoyé malgré des
 * non-votants, qualité du rapprochement adhérents/émargements — voir
 * services/adminStats.ts pour le détail de chaque calcul.
 */
router.get("/stats-avancees", (_req, res) => {
  res.json(getAdminStatsAvancees());
});

export default router;
