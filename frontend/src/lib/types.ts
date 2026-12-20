export type Role =
  | "admin_general"
  | "admin_academique"
  | "admin_spelc"
  | "animateur"
  | "referent_elections"
  | "psa"
  | "directeur_campagne";

export const MESSAGERIE_ROLES: Role[] = ["animateur", "referent_elections", "psa", "directeur_campagne"];

/** Parmi les rôles de terrain, ceux qui couvrent toutes les académies et
 * tous les Spelcs d'un coup, sans être rattachés à l'un ou l'autre (voir le
 * même constant côté backend, middleware/auth.ts). */
export const NATIONAL_MESSAGERIE_ROLES: Role[] = ["directeur_campagne"];

export const ROLE_LABELS: Record<Role, string> = {
  admin_general: "Administrateur général",
  admin_academique: "Administrateur académique",
  admin_spelc: "Administrateur Spelc",
  animateur: "Animateur",
  referent_elections: "Référent élections",
  psa: "PSA",
  directeur_campagne: "Directeur de campagne",
};

export interface AuthUser {
  id: number;
  email: string;
  role: Role;
  academie: string | null;
  spelc: string | null;
  mustChangePassword: boolean;
}

export interface ParticipationRow {
  label: string;
  inscrits: number;
  votants: number;
  taux: number;
  inscritsCcmi: number;
  votantsCcmi: number;
  tauxCcmi: number;
  inscritsCcma: number;
  votantsCcma: number;
  tauxCcma: number;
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

export interface CourbePoint {
  date: string;
  inscrits: number;
  votants: number;
  taux: number;
}

export interface ScrutinsRow {
  nom: string;
  prenom: string;
  scrutinType: string | null;
  votant: number;
  dateEmargement: string | null;
  affectation: string | null;
  spelc: string | null;
  academie: string | null;
  degre: string | null;
  /** Vue plate (scrutinsTab, admin général/académique) : présent uniquement
   * quand la requête est filtrée sur un Spelc précis. */
  isAdherent?: number;
  /** Vue par établissement (scrutinsByEtablissement, admin Spelc) : null si
   * aucune correspondance adhérents/sympathisants. */
  categorie?: "adherent" | "sympathisant" | "adherent_sympathisant" | null;
  /** Vue par établissement uniquement — responsable local assigné à
   * l'adhérent correspondant, s'il y en a un (voir adherents.responsable). */
  responsable?: string | null;
}

export interface ScrutinsResult {
  groups: { scrutinType: string; total: number; votants: number }[];
  rows: ScrutinsRow[];
  totalRows: number;
  etablissementOptions: string[];
  scrutinTypeOptions: string[];
}

export interface ScrutinsByEtablissementGroup {
  etablissement: string;
  rows: ScrutinsRow[];
}

export interface ScrutinsByEtablissementResult {
  groups: { scrutinType: string; total: number; votants: number }[];
  etablissementOptions: string[];
  scrutinTypeOptions: string[];
  responsableOptions: string[];
  etablissements: ScrutinsByEtablissementGroup[];
  totalRows: number;
}

export interface EtablissementRow {
  affectation: string;
  inscrits: number;
  votants: number;
  taux: number;
  adherentsInscrits: number;
  adherentsVotants: number;
  adherentsTaux: number;
}

export interface ImportRecord {
  id: number;
  scope: "national" | "academique";
  academie: string | null;
  degre: string | null;
  filename: string | null;
  imported_at: string;
  snapshot_date: string;
  row_count: number;
  votants: number | null;
}

export interface AcademieScrutin {
  academie: string;
  type1d: string;
  type2d: string;
}

export interface RelanceDailyPoint {
  date: string;
  spelc: string;
  mailEnvoyes: number;
  smsEnvoyes: number;
  mailErreurs: number;
  smsErreurs: number;
}

export interface DesinscriptionSpelcRow {
  spelc: string;
  mail: number;
  sms: number;
  total: number;
}

export interface CreditsSmsRow {
  spelc: string;
  reels: number;
  estimes: number;
  ecartPct: number | null;
}

export interface SpelcQuotaRow {
  spelc: string;
  quota: number;
  used: number;
  remaining: number;
  pctUsed: number;
  reached: boolean;
}

/** Un Spelc par ligne, y compris ceux sans plafond configuré (quota/remaining
 * alors null) — voir GET /admin/sms-quota-details, carte "Détails crédits
 * SMS par Spelc" (onglet Référentiels). */
export interface SmsQuotaDetailRow {
  spelc: string;
  quota: number | null;
  used: number;
  remaining: number | null;
  reached: boolean;
  /** Détail du calcul du plafond (colonnes C/D du fichier importé), null si
   * absent de ce fichier ou chargé via un autre fichier (ex. "Relances SMS
   * des Spelc", qui ne fournit que le total). */
  adherentsGratuits: number | null;
  achatsSupplementaires: number | null;
}

export interface EfficaciteRelanceRow {
  spelc: string;
  derniereCampagneDate: string;
  tauxAvant: number | null;
  tauxApres: number | null;
  progressionPoints: number | null;
  relances: number;
}

export interface SpelcSansEnvoiRow {
  spelc: string;
  nonVotants: number;
}

export interface QualiteRapprochementRow {
  spelc: string;
  totalAdherents: number;
  jamaisRetrouves: number;
  pctJamaisRetrouves: number;
}

export interface AdherentsImportStatusRow {
  spelc: string;
  nbAdherents: number;
  derniereMaj: string | null;
  rapproches: number;
  aRelancer: number;
}

export interface AdminStatsAvancees {
  desinscriptions: { rows: DesinscriptionSpelcRow[]; nonAttribuees: number };
  creditsSms: CreditsSmsRow[];
  plafondsSms: SpelcQuotaRow[];
  efficaciteRelances: EfficaciteRelanceRow[];
  spelcsSansEnvoi: SpelcSansEnvoiRow[];
  qualiteRapprochement: QualiteRapprochementRow[];
}

export interface ManagedUser {
  id: number;
  email: string;
  role: Role;
  academie: string | null;
  spelc: string | null;
  nom: string | null;
  prenom: string | null;
  mobile: string | null;
  notification_channel: "email" | "sms" | "none";
  must_change_password: number;
  created_at: string;
}

export const NOTIFICATION_CHANNEL_LABELS: Record<ManagedUser["notification_channel"], string> = {
  email: "E-mail",
  sms: "SMS",
  none: "Aucune",
};

export interface MessageCategory {
  id: number;
  name: string;
}

export interface MessageSummary {
  id: number;
  subject: string | null;
  categoryId: number | null;
  categoryName: string | null;
  senderEmail: string | null;
  senderNom: string | null;
  senderPrenom: string | null;
  createdAt: string;
  lastActivityAt: string;
  replyCount: number;
  unread: boolean;
  preview: string;
  attachmentCount: number;
}

export interface MessageAttachment {
  id: number;
  originalName: string;
  mimeType: string | null;
  sizeBytes: number;
}

export interface MessageDetail {
  id: number;
  subject: string | null;
  body: string;
  categoryId: number | null;
  senderId: number | null;
  senderEmail: string | null;
  createdAt: string;
  attachments: MessageAttachment[];
}

export interface MessageThread {
  root: MessageDetail;
  replies: MessageDetail[];
}

export interface ComposeCandidate {
  id: number;
  email: string;
  nom: string | null;
  prenom: string | null;
  role: Role;
}

export type ComposeOptions =
  | { mode: "broadcast"; roles: Role[]; academies: string[]; spelcs: string[] }
  | { mode: "candidates"; candidates: ComposeCandidate[] };

export interface DocumentCategory {
  id: number;
  name: string;
  kind: "deposit" | "readonly";
}

export interface DocumentItem {
  id: number;
  spelc: string | null;
  sharedWithAll: boolean;
  targets: string[];
  originalName: string;
  mimeType: string | null;
  sizeBytes: number;
  uploadedAt: string;
}

export type ScrutinType = "CCMD" | "CCMI" | "CCMA" | "CCML";

export interface CandidatRow {
  id: number;
  spelc: string;
  scrutin: ScrutinType;
  rang: number;
  civilite: string | null;
  nom: string;
  prenom: string;
  corps: string | null;
  /** Ancien champ provisoire (collège électoral), remplacé par civilite/corps. */
  college: string | null;
}
