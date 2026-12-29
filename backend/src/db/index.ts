import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, "../../data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const dbPath = process.env.DATABASE_PATH ?? path.join(dataDir, "elections.sqlite");
export const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

export function migrate(): void {
  dropLegacyDocumentsTables();

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN (
        'admin_general','admin_academique','admin_spelc',
        'animateur','referent_elections','psa','directeur_campagne'
      )),
      academie TEXT,
      spelc TEXT,
      brevo_api_key TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);

    CREATE TABLE IF NOT EXISTS ref_departements (
      departement TEXT PRIMARY KEY,
      spelc TEXT NOT NULL,
      academie TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ref_spelc (
      spelc TEXT PRIMARY KEY,
      accord TEXT NOT NULL,
      academie TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ref_academie_scrutins (
      academie TEXT PRIMARY KEY,
      type_1d TEXT NOT NULL,
      type_2d TEXT NOT NULL
    );

    -- Plafond de crédits SMS par Spelc, réparti par la fédération au prorata
    -- du nombre d'adhérents à partir du volume total de crédits achetés en
    -- début de campagne (fichier Excel chargé par l'admin général, onglet
    -- Référentiels — voir services/reference.ts loadSmsQuotaWorkbook).
    CREATE TABLE IF NOT EXISTS ref_sms_quota (
      spelc TEXT PRIMARY KEY,
      credits INTEGER NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Plan de relance SMS par Spelc et par jour du scrutin (Oui/Non), saisi
    -- manuellement par la fédération (fichier Excel chargé par l'admin
    -- général, onglet Référentiels — voir services/reference.ts
    -- loadRelanceSmsPlanWorkbook). Utilisé par la simulation de relances
    -- (/brevo/campaigns/simulate) pour ne compter les SMS d'un Spelc, un
    -- jour donné, que si ce plan prévoit "Oui" ce jour-là. L'absence de
    -- ligne pour un couple Spelc/jour n'est pas restrictive (pas de plan
    -- saisi = pas de restriction).
    CREATE TABLE IF NOT EXISTS ref_relance_sms_plan (
      spelc TEXT NOT NULL,
      jour TEXT NOT NULL,
      planifie INTEGER NOT NULL,
      PRIMARY KEY (spelc, jour)
    );

    -- Taux de participation simulé par jour du scrutin (fichier Excel chargé
    -- par l'admin général, onglet Référentiels — voir services/reference.ts
    -- loadParticipationSimulWorkbook) : "taux de votants parmi les restants
    -- à voter" ce jour-là (taux de hasard, pas cumulatif), utilisé comme
    -- référence pour générer un scénario de test des relances (voir carte
    -- "Simulation taux de participation").
    CREATE TABLE IF NOT EXISTS ref_participation_simul (
      jour TEXT PRIMARY KEY,
      taux REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS imports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scope TEXT NOT NULL CHECK (scope IN ('national','academique')),
      academie TEXT,
      degre TEXT CHECK (degre IN ('1D','2D')),
      filename TEXT,
      imported_by INTEGER REFERENCES users(id),
      imported_at TEXT NOT NULL DEFAULT (datetime('now')),
      snapshot_date TEXT NOT NULL,
      row_count INTEGER NOT NULL DEFAULT 0,
      is_simulation INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS emargements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      import_id INTEGER NOT NULL REFERENCES imports(id) ON DELETE CASCADE,
      scope TEXT NOT NULL CHECK (scope IN ('national','academique')),
      academie TEXT,
      degre TEXT CHECK (degre IN ('1D','2D','INDETERMINE')),
      scrutin_type TEXT,
      nom TEXT NOT NULL,
      prenom TEXT NOT NULL,
      nom_norm TEXT NOT NULL,
      prenom_norm TEXT NOT NULL,
      date_emargement TEXT,
      corps TEXT,
      affectation TEXT,
      departement TEXT,
      spelc TEXT,
      reference_bulletin TEXT,
      votant INTEGER NOT NULL,
      snapshot_date TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_emargements_import ON emargements(import_id);
    CREATE INDEX IF NOT EXISTS idx_emargements_scope ON emargements(scope, academie, degre, snapshot_date);
    CREATE INDEX IF NOT EXISTS idx_emargements_spelc ON emargements(spelc, snapshot_date);
    -- scrutinsByEtablissement()/scrutinsTab() filtrent toujours par
    -- "import_id IN (...) AND spelc = ?" pour un admin Spelc : sans index
    -- dédié aux deux colonnes ensemble, le planificateur SQLite peut choisir
    -- de driver la requête par import_id (idx_emargements_import), donc
    -- scanner TOUTES les lignes de l'import académique (tous Spelcs
    -- confondus) avant de filtrer sur spelc, plutôt que de ne lire que les
    -- lignes de ce Spelc directement.
    CREATE INDEX IF NOT EXISTS idx_emargements_spelc_import ON emargements(spelc, import_id);
    CREATE INDEX IF NOT EXISTS idx_emargements_name ON emargements(nom_norm, prenom_norm);

    CREATE TABLE IF NOT EXISTS adherents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      spelc TEXT NOT NULL,
      nom TEXT NOT NULL,
      prenom TEXT NOT NULL,
      nom_norm TEXT NOT NULL,
      prenom_norm TEXT NOT NULL,
      mail TEXT,
      mobile TEXT,
      uploaded_by INTEGER REFERENCES users(id),
      uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_adherents_spelc ON adherents(spelc);
    CREATE INDEX IF NOT EXISTS idx_adherents_name ON adherents(nom_norm, prenom_norm);

    -- Suggestions de rapprochement approximatif (nom/prénom proches mais pas
    -- identiques) entre un adhérent et une identité rencontrée dans les
    -- émargements, pour les cas non retrouvés par correspondance exacte —
    -- voir services/fuzzyMatching.ts. Validée, une suggestion est traitée
    -- comme un rapprochement exact dans tous les calculs (adhérentExists,
    -- ciblage des relances). Une seule suggestion par couple
    -- (adhérent, identité candidate), quel que soit son statut.
    --
    -- Ancrée sur l'IDENTITÉ de l'adhérent (spelc + nom/prénom normalisés),
    -- PAS sur adherents.id : un réimport du fichier adhérents d'un Spelc
    -- supprime TOUS ses adhérents puis les réinsère avec de nouveaux id
    -- (voir routes/adherents.ts) — un id ne survit jamais à un réimport,
    -- alors que le nom/prénom de la personne, lui, survit tant qu'elle est
    -- toujours présente dans le nouveau fichier. (Avant ce correctif, la
    -- table référençait adherents(id) ON DELETE CASCADE : un réimport
    -- supprimait alors en cascade TOUS les rapprochements déjà validés.)
    CREATE TABLE IF NOT EXISTS adherent_fuzzy_matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      spelc TEXT NOT NULL,
      adherent_nom TEXT NOT NULL,
      adherent_prenom TEXT NOT NULL,
      adherent_nom_norm TEXT NOT NULL,
      adherent_prenom_norm TEXT NOT NULL,
      adherent_nom_naissance TEXT,
      adherent_nom_naissance_norm TEXT,
      candidate_nom TEXT NOT NULL,
      candidate_prenom TEXT NOT NULL,
      candidate_nom_norm TEXT NOT NULL,
      candidate_prenom_norm TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'en_attente' CHECK (status IN ('en_attente','valide','rejete')),
      reviewed_by INTEGER REFERENCES users(id),
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    -- Index créés après migrateFuzzyMatchesToIdentity() ci-dessous, PAS ici :
    -- sur une base déjà déployée avec l'ancien schéma (colonne adherent_id,
    -- pas encore "spelc"), CREATE TABLE IF NOT EXISTS ci-dessus est un no-op
    -- (la table existe déjà), et ces CREATE INDEX échoueraient aussitôt
    -- ("no such column: spelc") avant que la migration n'ait reconstruit la
    -- table.

    CREATE TABLE IF NOT EXISTS email_templates (
      spelc TEXT PRIMARY KEY,
      subject TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sms_templates (
      spelc TEXT PRIMARY KEY,
      body TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Réglages globaux (admin général) : mail/mobile de test utilisés
    -- partout où le mode test est actif.
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    -- Réglages propres à un Spelc pour ses campagnes de relance : logo
    -- (image encodée en base64, insérée en entête des mails), réseaux
    -- sociaux (JSON) insérés en pied de mail, et mail/mobile de test propres
    -- à ce Spelc (indépendants du mail/mobile de test global de l'admin
    -- général).
    CREATE TABLE IF NOT EXISTS spelc_settings (
      spelc TEXT PRIMARY KEY,
      logo_data_uri TEXT,
      social_links TEXT,
      test_email TEXT,
      test_mobile TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Suivi par personne d'un envoi de relance (mail ou SMS) : une ligne par
    -- destinataire, mise à jour au fil du temps par le sondage périodique de
    -- l'API Brevo (le statut de livraison final et les clics n'arrivent
    -- jamais au moment de l'envoi lui-même, seulement l'acceptation initiale
    -- par Brevo). owner_user_id identifie le compte (donc la clé API Brevo)
    -- à utiliser pour interroger le statut de cette ligne plus tard.
    CREATE TABLE IF NOT EXISTS relance_tracking (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      owner_user_id INTEGER NOT NULL REFERENCES users(id),
      type TEXT NOT NULL CHECK (type IN ('mail','sms')),
      scope TEXT NOT NULL,
      campagne_tag TEXT NOT NULL,
      nom TEXT NOT NULL,
      prenom TEXT NOT NULL,
      contact TEXT NOT NULL,
      test_mode INTEGER NOT NULL DEFAULT 0,
      send_ok INTEGER NOT NULL,
      message_id TEXT,
      delivery_status TEXT,
      clicked INTEGER NOT NULL DEFAULT 0,
      clicked_at TEXT,
      last_checked_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_relance_tracking_scope ON relance_tracking(scope, created_at);
    CREATE INDEX IF NOT EXISTS idx_relance_tracking_pending ON relance_tracking(owner_user_id, message_id);

    -- Désinscription des relances (mail et SMS gérés séparément : une même
    -- personne peut se désinscrire d'un seul canal) — voir lib/unsubscribeToken.ts
    -- (lien signé, sans jeton à stocker à l'avance) et services/optout.ts.
    -- contact = adresse mail en minuscules, ou mobile normalisé (lib/phone.ts).
    CREATE TABLE IF NOT EXISTS relance_optout (
      canal TEXT NOT NULL CHECK (canal IN ('mail','sms')),
      contact TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (canal, contact)
    );

    -- Centre de dépôt et de partage de documents — remplace l'ancien onglet
    -- "Documents" (dossiers libres, scope académique/Spelc/general, tables
    -- documents/document_folders, supprimées par dropLegacyDocumentsTables
    -- ci-dessous). Catégories fixes ("deposit", 2 au total : photos/listes
    -- CCMD-CCMI-CCML et CCMA-CCML, seeded ci-dessous, pas de CRUD) où chaque
    -- Spelc dépose lui-même ses fichiers (spelc NOT NULL), récupérables
    -- ensuite par l'admin général ; et catégories librement gérées par
    -- l'admin général ("readonly", ex. "Communication") où lui seul dépose,
    -- en ciblant soit tous les Spelcs (shared_with_all) soit des Spelcs
    -- précis (document_targets).
    CREATE TABLE IF NOT EXISTS document_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL CHECK (kind IN ('deposit','readonly')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL REFERENCES document_categories(id) ON DELETE CASCADE,
      spelc TEXT,
      shared_with_all INTEGER NOT NULL DEFAULT 0,
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT,
      size_bytes INTEGER NOT NULL,
      uploaded_by INTEGER REFERENCES users(id),
      uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_documents_category ON documents(category_id, spelc);
    CREATE TABLE IF NOT EXISTS document_targets (
      document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      spelc TEXT NOT NULL,
      PRIMARY KEY (document_id, spelc)
    );

    -- Liste des candidats d'un Spelc pour un scrutin donné (CCMD/CCMI/CCMA/
    -- CCML), saisie manuellement puis exportée au format Candelec (voir
    -- routes/candidats.ts). "college" est l'ancien champ provisoire (retiré
    -- de l'UI/export le 2026-12-19 — voir plus bas l'ajout de civilite/corps) :
    -- le vrai modèle Candelec (tableur SNALC "CandidatureListeCandidats",
    -- confirmé sur snalc.fr/faq-candelec) utilise Rang/Civilité/Nom/Prénom/
    -- Corps, pas de collège.
    CREATE TABLE IF NOT EXISTS candidats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      spelc TEXT NOT NULL,
      scrutin TEXT NOT NULL CHECK (scrutin IN ('CCMD','CCMI','CCMA','CCML')),
      rang INTEGER NOT NULL,
      nom TEXT NOT NULL,
      prenom TEXT NOT NULL,
      college TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_candidats_spelc_scrutin ON candidats(spelc, scrutin);

    -- Référentiel des disciplines d'enseignement et fonctions des
    -- personnels des Ogec, éditable (ajout/renommage/suppression) par
    -- l'admin général depuis l'onglet Paramètres — voir routes/disciplines.ts.
    -- Utilisé par le formulaire "Compléments carrière" (sélection multiple).
    CREATE TABLE IF NOT EXISTS ref_disciplines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Compléments de carrière d'un adhérent (échelon, indice, ancienneté,
    -- disciplines, notes, mouvement...) — voir routes/adherentCarriere.ts.
    -- Clé = (spelc, nom_norm, prenom_norm), JAMAIS adherent_id : un import
    -- d'adhérents (routes/adherents.ts) DELETE puis réinsère entièrement la
    -- liste d'un (spelc, catégorie) à chaque fois, donc adherent_id n'est pas
    -- stable d'un import à l'autre — une FK sur adherent_id perdrait toute
    -- la carrière saisie au prochain réimport. Le nom normalisé est la même
    -- clé de rapprochement déjà utilisée ailleurs dans l'appli (émargements,
    -- lib/normalize.ts) : stable tant que le nom ne change pas d'un import
    -- à l'autre, mais pas de FK formelle vers adherents (la ligne peut donc
    -- survivre même si l'adhérent est temporairement absent d'un import).
    -- Champs texte libres pour échelle/grade/strate/type d'accès au grade,
    -- faute de grille de référence transmise à ce jour (voir routes/).
    CREATE TABLE IF NOT EXISTS adherent_carriere (
      spelc TEXT NOT NULL,
      nom_norm TEXT NOT NULL,
      prenom_norm TEXT NOT NULL,
      echelle TEXT,
      grade TEXT,
      strate TEXT,
      indice_coefficient TEXT,
      derniere_promotion TEXT,
      report TEXT,
      anciennete_a_ajouter TEXT,
      taux_travail TEXT,
      genre_cas_carriere TEXT,
      decharge_syndicale TEXT,
      note_pedagogique TEXT,
      date_derniere_inspection TEXT,
      note_administrative TEXT,
      type_acces_grade TEXT,
      annee_acces_grade TEXT,
      mouvement TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (spelc, nom_norm, prenom_norm)
    );

    CREATE TABLE IF NOT EXISTS adherent_carriere_disciplines (
      spelc TEXT NOT NULL,
      nom_norm TEXT NOT NULL,
      prenom_norm TEXT NOT NULL,
      discipline_id INTEGER NOT NULL REFERENCES ref_disciplines(id) ON DELETE CASCADE,
      PRIMARY KEY (spelc, nom_norm, prenom_norm, discipline_id)
    );

    CREATE TABLE IF NOT EXISTS adherent_carriere_rentrees (
      spelc TEXT NOT NULL,
      nom_norm TEXT NOT NULL,
      prenom_norm TEXT NOT NULL,
      annee INTEGER NOT NULL,
      PRIMARY KEY (spelc, nom_norm, prenom_norm, annee)
    );

    -- Centre de messagerie : remplace l'ancien onglet "Communication"
    -- (tables communications/communication_targets, supprimées par
    -- dropCommunicationsTables ci-dessous) par une messagerie bidirectionnelle
    -- entre l'admin général ("Spelc fédéral"), les admins académique/Spelc,
    -- et les nouveaux rôles de terrain (animateur/référent élections/PSA/
    -- directeur de campagne).
    CREATE TABLE IF NOT EXISTS message_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    -- Un message racine (parent_message_id NULL) porte le sujet/la catégorie
    -- et les destinataires (voir message_user_links) ; une réponse
    -- (parent_message_id renseigné) n'a ni sujet ni catégorie propres, ni
    -- ses propres destinataires — elle appartient au fil de son message
    -- racine.
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER REFERENCES message_categories(id) ON DELETE SET NULL,
      parent_message_id INTEGER REFERENCES messages(id) ON DELETE CASCADE,
      subject TEXT,
      body TEXT NOT NULL,
      sender_user_id INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_messages_parent ON messages(parent_message_id);
    CREATE INDEX IF NOT EXISTS idx_messages_category ON messages(category_id);
    -- Un lien par (message RACINE, destinataire) : sert à la fois de liste
    -- de distribution (qui voit ce fil dans sa boîte de réception) et de
    -- statut lu/non lu par destinataire. Une réponse ne crée pas sa propre
    -- ligne : elle remet read_at à NULL pour tous les participants du fil
    -- sauf son auteur (voir services/messages.ts).
    CREATE TABLE IF NOT EXISTS message_user_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      read_at TEXT,
      UNIQUE (message_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_message_user_links_user ON message_user_links(user_id);
    -- Pièces jointes d'un message (racine ou réponse) — demande du
    -- 2026-12-20. Plusieurs par message (table séparée, pas une colonne),
    -- fichier stocké sur disque sous un nom aléatoire (voir
    -- lib/messageAttachmentStorage.ts, même principe que les documents
    -- déposés dans documentStorage.ts) : seuls le nom d'origine et le type
    -- sont conservés ici pour l'affichage/le téléchargement. ON DELETE
    -- CASCADE : supprimer un message (ex. cascade depuis messages.parent_
    -- message_id) supprime ses lignes de pièces jointes, mais PAS le fichier
    -- sur disque (jamais supprimé automatiquement, les messages ne le sont
    -- pas non plus aujourd'hui).
    CREATE TABLE IF NOT EXISTS message_attachments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_message_attachments_message ON message_attachments(message_id);
  `);
  dropCommunicationsTables();
  backfillSenderMessageLinks();

  addColumnIfMissing("users", "nom", "TEXT");
  addColumnIfMissing("users", "prenom", "TEXT");
  addColumnIfMissing("users", "must_change_password", "INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing("relance_tracking", "error_message", "TEXT");
  addColumnIfMissing("relance_tracking", "opened", "INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing("relance_tracking", "opened_at", "TEXT");
  addColumnIfMissing("spelc_settings", "sms_sender", "TEXT");
  addColumnIfMissing("adherents", "nom_naissance", "TEXT");
  addColumnIfMissing("adherents", "nom_naissance_norm", "TEXT");
  // "adherent" (par défaut, préserve le comportement des imports déjà en
  // place) ou "sympathisant" — deux listes distinctes au sein de la même
  // table (demande du 2026-12-19), pour cibler les relances séparément
  // (voir routes/brevo.ts) sans toucher aux statistiques "adhérents"
  // existantes ailleurs dans l'appli (adherentExistsClause() n'est pas
  // filtrée par catégorie : elle continue de représenter tous les contacts
  // déposés par le Spelc, sympathisants compris, comme avant cette colonne).
  addColumnIfMissing("adherents", "categorie", "TEXT NOT NULL DEFAULT 'adherent'");
  // Responsable local du suivi de cet adhérent (texte libre, saisi à
  // l'import) — demande du 2026-12-19, pour découper le suivi/les relances
  // par responsable dans les grandes académies (onglet Scrutins, filtre
  // "Responsable du suivi"). Facultatif, jamais imposé par un import qui
  // n'a pas cette colonne.
  addColumnIfMissing("adherents", "responsable", "TEXT");
  // Modèle Candelec confirmé (demande du 2026-12-19, voir commentaire sur la
  // table candidats) : Civilité et Corps remplacent l'ancien champ "college"
  // provisoire (conservé en base pour les lignes déjà saisies, mais plus
  // utilisé par l'UI/l'export/l'import).
  addColumnIfMissing("candidats", "civilite", "TEXT");
  addColumnIfMissing("candidats", "corps", "TEXT");
  // Symétrique côté émargements : certains fichiers électeurs distinguent un
  // nom d'usage (colonne "nom" existante) d'un nom de naissance — ex. nom
  // marital différent — nécessaire pour le rapprochement si l'adhérent est
  // déclaré par son Spelc sous l'autre nom (voir services/fuzzyMatching.ts).
  addColumnIfMissing("emargements", "nom_naissance", "TEXT");
  addColumnIfMissing("emargements", "nom_naissance_norm", "TEXT");
  // Nombre de crédits Brevo réellement consommés par CE message (1 pour un
  // mail, variable pour un SMS selon encodage/longueur — voir
  // lib/smsSegments.ts) : le plafond SMS par Spelc (services/smsQuota.ts)
  // sommait auparavant le nombre de SMS envoyés, pas les crédits réels,
  // sous-estimant la consommation dès qu'un message dépassait 1 crédit.
  addColumnIfMissing("relance_tracking", "credits", "INTEGER NOT NULL DEFAULT 1");
  // Crédits ESTIMÉS avant envoi (lib/smsSegments.ts, même calcul que le
  // contrôle de quota), conservés séparément de `credits` (qui mélange
  // valeur réelle Brevo et estimation de repli) — sert à comparer les deux
  // dans l'admin général (services/adminStats.ts), NULL pour un mail (pas de
  // notion de segment) ou pour un SMS envoyé avant l'ajout de cette colonne.
  addColumnIfMissing("relance_tracking", "estimated_credits", "INTEGER");
  // Détail du calcul du plafond (colonnes C/D du fichier "Crédits SMS par
  // Spelc", voir services/reference.ts loadSmsQuotaWorkbook) — affiché dans
  // la carte "Détails crédits SMS par Spelc" en plus du total (`credits`,
  // déjà existant). NULL pour un plafond chargé avant l'ajout de ces
  // colonnes (ex. via la carte "Relances SMS des Spelc").
  addColumnIfMissing("ref_sms_quota", "adherents_gratuits", "INTEGER");
  addColumnIfMissing("ref_sms_quota", "achats_supplementaires", "INTEGER");
  // Second prestataire SMS basculable (voir services/smsProvider.ts) : quel
  // prestataire a réellement traité cet envoi, pour savoir comment le
  // sonder ensuite (fetchSmsEvents pour Brevo par tag de campagne,
  // fetchSmsenvoiOrderStatus pour SMSenvoi par order_id individuel). "Brevo"
  // par défaut pour les lignes déjà existantes (mail y compris, resté
  // toujours Brevo).
  addColumnIfMissing("relance_tracking", "provider", "TEXT NOT NULL DEFAULT 'Brevo'");
  // Mobile du compte (admin académique/Spelc) — optionnel, renseigné par
  // l'admin général dans la gestion des utilisateurs, pour la notification
  // SMS de l'onglet "Communication" (voir routes/communications.ts). Jamais
  // utilisé ailleurs (pas de confusion avec le mobile d'un adhérent).
  addColumnIfMissing("users", "mobile", "TEXT");
  // Canal choisi par CE compte pour être alerté d'un nouveau message (Centre
  // de messagerie, services/messages.ts) — "email" par défaut pour tous les
  // comptes déjà existants. Pas de CHECK (ALTER TABLE ADD COLUMN ne permet
  // pas d'en poser un) : valeur validée côté route (routes/messages.ts).
  addColumnIfMissing("users", "notification_channel", "TEXT NOT NULL DEFAULT 'email'");

  migrateUsersRoleCheck();
  seedDocumentDepositCategories();
  migrateFuzzyMatchesToIdentity();
  // Après coup (pas dans le bloc CREATE TABLE principal) : à ce stade, la
  // table a forcément le nouveau schéma, qu'elle vienne d'être créée (base
  // neuve) ou reconstruite (base migrée) — voir migrateFuzzyMatchesToIdentity.
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_fuzzy_matches_identity ON adherent_fuzzy_matches(spelc, adherent_nom_norm, adherent_prenom_norm);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_fuzzy_matches_unique
      ON adherent_fuzzy_matches(spelc, adherent_nom_norm, adherent_prenom_norm, candidate_nom_norm, candidate_prenom_norm);
    -- adherentExistsClause()/adherentContactSelectFragment() (fuzzyMatching.ts)
    -- filtrent la branche "rapprochement validé" sur candidate_nom_norm/
    -- candidate_prenom_norm (l'identité de l'ÉLECTEUR), pas sur
    -- adherent_nom_norm/adherent_prenom_norm (l'identité de l'adhérent,
    -- déjà couverte par idx_fuzzy_matches_identity ci-dessus) : sans cet
    -- index dédié, cette branche ne profitait que du prefixe spelc.
    CREATE INDEX IF NOT EXISTS idx_fuzzy_matches_candidate ON adherent_fuzzy_matches(spelc, candidate_nom_norm, candidate_prenom_norm);
  `);
  dropPsaTables();
}

/**
 * Retire la fonctionnalité "Journée des PSA" (simulation + relances de test) :
 * supprime les tables dédiées, y compris sur une base déjà déployée où elles
 * ont été créées par une version antérieure. Idempotent (IF EXISTS).
 */
function dropPsaTables(): void {
  db.exec(`
    DROP TABLE IF EXISTS psa_emargements;
    DROP TABLE IF EXISTS psa_simulation_runs;
    DROP TABLE IF EXISTS psa_email_template;
    DROP TABLE IF EXISTS psa_sms_template;
    DROP TABLE IF EXISTS psa;
  `);
}

/**
 * Retire l'ancien onglet "Communication" (diffusion simple admin général ->
 * académies/Spelc), remplacé par le Centre de messagerie (messages /
 * message_categories / message_user_links, voir CREATE TABLE ci-dessus) —
 * supprime ses tables, y compris sur une base déjà déployée avec la version
 * précédente. Idempotent (IF EXISTS).
 */
function dropCommunicationsTables(): void {
  db.exec(`
    DROP TABLE IF EXISTS communication_targets;
    DROP TABLE IF EXISTS communications;
  `);
}

/**
 * Retire l'ancien onglet "Documents" (dossiers libres par académie/Spelc/
 * general, tables documents/document_folders à l'ancien schéma), remplacé
 * par le Centre de dépôt et de partage de documents (nouvelle table
 * documents à un schéma différent — category_id, shared_with_all — voir
 * CREATE TABLE ci-dessus). Doit s'exécuter AVANT le bloc CREATE TABLE IF NOT
 * EXISTS principal : sur une base déjà déployée avec l'ancien schéma, ce
 * dernier serait sinon un no-op (la table existe déjà) et la nouvelle
 * colonne category_id ne serait jamais créée. Détecté via l'absence de
 * category_id dans le SQL de la table existante, pour ne jamais supprimer
 * les lignes déjà migrées vers le nouveau schéma à chaque démarrage.
 */
function dropLegacyDocumentsTables(): void {
  const documentsSql = (
    db.prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='documents'`).get() as { sql: string } | undefined
  )?.sql;
  if (!documentsSql || documentsSql.includes("category_id")) return; // absente, ou déjà au nouveau schéma
  db.exec(`
    DROP TABLE IF EXISTS documents;
    DROP TABLE IF EXISTS document_folders;
  `);
}

/** Les 2 catégories de dépôt sont fixes (pas de CRUD) — les (re)créer si
 * absentes, sans jamais les dupliquer (name UNIQUE). */
function seedDocumentDepositCategories(): void {
  const insert = db.prepare(`INSERT OR IGNORE INTO document_categories (name, kind) VALUES (?, 'deposit')`);
  insert.run("Dépôt des photos et listes CCMD CCMI CCML");
  insert.run("Dépôt des photos et listes CCMA CCML");
}

/**
 * Corrige un bug initial du Centre de messagerie : seuls les destinataires
 * d'un message recevaient une ligne message_user_links, jamais son auteur —
 * qui ne pouvait donc jamais voir un fil repasser "non lu" après une
 * réponse (listInbox s'appuie uniquement sur cette table, voir
 * services/messages.ts). Ajoute, pour chaque message racine déjà existant,
 * la ligne manquante côté auteur (déjà lue, puisqu'il l'a écrit). Idempotent
 * (INSERT OR IGNORE + UNIQUE(message_id, user_id)) — s'exécute à chaque
 * démarrage sans effet une fois les lignes en place.
 */
function backfillSenderMessageLinks(): void {
  db.prepare(
    `INSERT OR IGNORE INTO message_user_links (message_id, user_id, read_at)
     SELECT id, sender_user_id, created_at FROM messages
     WHERE parent_message_id IS NULL AND sender_user_id IS NOT NULL`
  ).run();
}

/**
 * Ajoute 'general' aux valeurs autorisées de la colonne scope de documents et
 * document_folders — l'arborescence commune, déposée une seule fois par
 * l'admin général et visible en lecture seule par toutes les académies, sans
 * copie physique par académie (voir routes/documentFolders.ts et
 * documents.ts). SQLite ne permet pas de modifier une contrainte CHECK via
 * ALTER TABLE : il faut reconstruire la table (procédure recommandée par
 * SQLite — https://www.sqlite.org/lang_altertable.html#otheralter), en
 * conservant exactement les mêmes lignes et identifiants. Idempotent : ne
 * fait rien si la contrainte autorise déjà 'general'.
 */
function migrateScopeIncludesGeneral(): void {
  const documentsSql = (
    db.prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='documents'`).get() as
      | { sql: string }
      | undefined
  )?.sql;
  if (!documentsSql || documentsSql.includes("'general'")) return; // table absente (impossible ici) ou déjà migrée

  db.pragma("foreign_keys = OFF");
  try {
    const tx = db.transaction(() => {
      db.exec(`
        CREATE TABLE documents_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          scope TEXT NOT NULL CHECK (scope IN ('academique','spelc','general')),
          academie TEXT,
          spelc TEXT,
          filename TEXT NOT NULL,
          original_name TEXT NOT NULL,
          mime_type TEXT,
          size_bytes INTEGER NOT NULL,
          uploaded_by INTEGER REFERENCES users(id),
          uploaded_at TEXT NOT NULL DEFAULT (datetime('now')),
          extracted_text TEXT,
          extraction_status TEXT,
          folder_id INTEGER REFERENCES document_folders(id)
        );
        INSERT INTO documents_new (id, scope, academie, spelc, filename, original_name, mime_type, size_bytes, uploaded_by, uploaded_at, extracted_text, extraction_status, folder_id)
          SELECT id, scope, academie, spelc, filename, original_name, mime_type, size_bytes, uploaded_by, uploaded_at, extracted_text, extraction_status, folder_id FROM documents;
        DROP TABLE documents;
        ALTER TABLE documents_new RENAME TO documents;
        CREATE INDEX IF NOT EXISTS idx_documents_scope ON documents(scope, academie, spelc);

        CREATE TABLE document_folders_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          scope TEXT NOT NULL CHECK (scope IN ('academique','spelc','general')),
          academie TEXT,
          spelc TEXT,
          parent_id INTEGER REFERENCES document_folders(id),
          name TEXT NOT NULL,
          created_by INTEGER REFERENCES users(id),
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO document_folders_new (id, scope, academie, spelc, parent_id, name, created_by, created_at)
          SELECT id, scope, academie, spelc, parent_id, name, created_by, created_at FROM document_folders;
        DROP TABLE document_folders;
        ALTER TABLE document_folders_new RENAME TO document_folders;
        CREATE INDEX IF NOT EXISTS idx_document_folders_parent ON document_folders(parent_id);
        CREATE INDEX IF NOT EXISTS idx_document_folders_scope ON document_folders(scope, academie, spelc);
      `);
    });
    tx();
    const fkErrors = db.prepare("PRAGMA foreign_key_check").all();
    if (fkErrors.length > 0) {
      throw new Error(`Incohérences de clés étrangères après migration scope='general' : ${JSON.stringify(fkErrors)}`);
    }
  } finally {
    db.pragma("foreign_keys = ON");
  }
}

/**
 * Étend la contrainte CHECK sur users.role aux 4 nouveaux rôles du Centre de
 * messagerie (animateur/referent_elections/psa/directeur_campagne) — un
 * CHECK est posé une fois pour toutes à la création de la table, ALTER TABLE
 * ne permet pas de le modifier : il faut reconstruire la table (même
 * procédure que migrateFuzzyMatchesToIdentity ci-dessous). Idempotent
 * (détecté via la présence de la colonne notification_channel, ajoutée dans
 * la même version applicative que ce changement de CHECK).
 */
function migrateUsersRoleCheck(): void {
  const columns = db.prepare(`PRAGMA table_info(users)`).all() as { name: string }[];
  const sql = db.prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='users'`).get() as
    | { sql: string }
    | undefined;
  if (!columns.some((c) => c.name === "notification_channel") || sql?.sql.includes("animateur")) return;

  db.pragma("foreign_keys = OFF");
  try {
    const tx = db.transaction(() => {
      db.exec(`
        CREATE TABLE users_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN (
            'admin_general','admin_academique','admin_spelc',
            'animateur','referent_elections','psa','directeur_campagne'
          )),
          academie TEXT,
          spelc TEXT,
          brevo_api_key TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          nom TEXT,
          prenom TEXT,
          must_change_password INTEGER NOT NULL DEFAULT 0,
          mobile TEXT,
          notification_channel TEXT NOT NULL DEFAULT 'email'
        );
        INSERT INTO users_new (id, email, password_hash, role, academie, spelc, brevo_api_key, created_at, nom, prenom, must_change_password, mobile, notification_channel)
          SELECT id, email, password_hash, role, academie, spelc, brevo_api_key, created_at, nom, prenom, must_change_password, mobile, notification_channel FROM users;
        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
      `);
    });
    tx();
    const fkErrors = db.prepare("PRAGMA foreign_key_check").all();
    if (fkErrors.length > 0) {
      throw new Error(`Incohérences de clés étrangères après migration users.role : ${JSON.stringify(fkErrors)}`);
    }
  } finally {
    db.pragma("foreign_keys = ON");
  }
}

/**
 * Ancre adherent_fuzzy_matches sur l'identité de l'adhérent (spelc +
 * nom/prénom normalisés) plutôt que sur adherent_id — voir le commentaire
 * de la table dans le CREATE TABLE ci-dessus. ALTER TABLE ne permet ni de
 * retirer une contrainte NOT NULL/FK ni de changer un index UNIQUE : il faut
 * reconstruire la table (procédure recommandée par SQLite), en reprenant les
 * lignes existantes à partir de l'adherent_id encore valide à cet instant.
 * Idempotent (ne fait rien si déjà migrée). Un rapprochement déjà perdu par
 * un réimport antérieur à ce correctif (adherent_id déjà supprimé en
 * cascade) ne peut, lui, pas être récupéré rétroactivement.
 */
function migrateFuzzyMatchesToIdentity(): void {
  const columns = db.prepare(`PRAGMA table_info(adherent_fuzzy_matches)`).all() as { name: string }[];
  if (!columns.some((c) => c.name === "adherent_id")) return; // déjà migrée (ou table toute neuve)

  db.pragma("foreign_keys = OFF");
  try {
    const tx = db.transaction(() => {
      db.exec(`
        CREATE TABLE adherent_fuzzy_matches_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          spelc TEXT NOT NULL,
          adherent_nom TEXT NOT NULL,
          adherent_prenom TEXT NOT NULL,
          adherent_nom_norm TEXT NOT NULL,
          adherent_prenom_norm TEXT NOT NULL,
          adherent_nom_naissance TEXT,
          adherent_nom_naissance_norm TEXT,
          candidate_nom TEXT NOT NULL,
          candidate_prenom TEXT NOT NULL,
          candidate_nom_norm TEXT NOT NULL,
          candidate_prenom_norm TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'en_attente' CHECK (status IN ('en_attente','valide','rejete')),
          reviewed_by INTEGER REFERENCES users(id),
          reviewed_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO adherent_fuzzy_matches_new
          (id, spelc, adherent_nom, adherent_prenom, adherent_nom_norm, adherent_prenom_norm,
           adherent_nom_naissance, adherent_nom_naissance_norm,
           candidate_nom, candidate_prenom, candidate_nom_norm, candidate_prenom_norm,
           status, reviewed_by, reviewed_at, created_at)
        SELECT fm.id, a.spelc, a.nom, a.prenom, a.nom_norm, a.prenom_norm,
               a.nom_naissance, a.nom_naissance_norm,
               fm.candidate_nom, fm.candidate_prenom, fm.candidate_nom_norm, fm.candidate_prenom_norm,
               fm.status, fm.reviewed_by, fm.reviewed_at, fm.created_at
        FROM adherent_fuzzy_matches fm
        INNER JOIN adherents a ON a.id = fm.adherent_id;
        DROP TABLE adherent_fuzzy_matches;
        ALTER TABLE adherent_fuzzy_matches_new RENAME TO adherent_fuzzy_matches;
        CREATE INDEX IF NOT EXISTS idx_fuzzy_matches_identity ON adherent_fuzzy_matches(spelc, adherent_nom_norm, adherent_prenom_norm);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_fuzzy_matches_unique
          ON adherent_fuzzy_matches(spelc, adherent_nom_norm, adherent_prenom_norm, candidate_nom_norm, candidate_prenom_norm);
      `);
    });
    tx();
    const fkErrors = db.prepare("PRAGMA foreign_key_check").all();
    if (fkErrors.length > 0) {
      throw new Error(`Incohérences de clés étrangères après migration adherent_fuzzy_matches : ${JSON.stringify(fkErrors)}`);
    }
  } finally {
    db.pragma("foreign_keys = ON");
  }
}

/**
 * CREATE TABLE IF NOT EXISTS ne modifie jamais une table déjà créée par une
 * version antérieure : les nouvelles colonnes ajoutées après coup doivent
 * être migrées explicitement, de façon idempotente, pour les bases déjà
 * déployées.
 */
function addColumnIfMissing(table: string, column: string, definition: string): void {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!columns.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
