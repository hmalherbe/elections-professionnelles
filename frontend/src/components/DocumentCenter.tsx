import { useEffect, useRef, useState } from "react";
import { Card } from "./Card";
import { api, qs } from "../lib/api";
import { parseSqliteUtc } from "../lib/date";
import { useAuth } from "../lib/auth";
import type { CandidatRow, ComposeOptions, DocumentCategory, DocumentItem, ScrutinType } from "../lib/types";

const SCRUTINS: ScrutinType[] = ["CCMD", "CCMI", "CCMA", "CCML"];

/** Corps électoraux (feuille "Corps2026" du modèle Candelec officiel SNALC,
 * https://www.snalc.fr/faq-candelec/ — ACADEMIE_SCRUTIN.xlsx). Utilisé comme
 * suggestions (datalist) ; le champ reste un texte libre. */
const CORPS_OPTIONS = [
  "AAE", "ADJAENES", "ADJOINT D'ENSEIGNEMENT (AE)", "ADMINISTRATEUR CIVIL", "AED", "AESH", "ASSAE",
  "ASSISTANT INGÉNIEUR (AI)", "ASSISTANT LANGUE VIVANTE", "ATEE", "ATRF", "BIBLIOTHÉCAIRE",
  "BIBLIOTHECAIRE ASS SPE", "CE-EPS", "CONSERVATEUR BIBLIOTHÈQUES", "CONSERVATEUR GÉNÉRAL",
  "CONTRACTUEL ADMINISTRATIF", "CONTRACTUEL BOE - DÉCRET 1995", "CONTRACTUEL CPE",
  "CONTRACTUEL DE SANTÉ", "CONTRACTUEL DE SERVICE SOCIAL", "CONTRACTUEL ENSEIGNANT",
  "CONTRACTUEL PSY-EN", "CONTRACTUEL TECHNIQUE", "CPE", "CTSSAE",
  "ECR (PRIVÉ) ADJOINT D'ENS", "ECR (PRIVÉ) AGRÉGÉ", "ECR (PRIVÉ) CE D'EPS",
  "ECR (PRIVÉ) CHAIRE SUPÉRIEURE", "ECR (PRIVÉ) INSTITUTEUR", "ECR (PRIVÉ) MAÎTRE AUXILIAIRE",
  "ECR (PRIVÉ) PEGC", "ECR (PRIVÉ) PLP", "ECR (PRIVÉ) PROFESSEUR CERTIFIÉ",
  "ECR (PRIVÉ) PROFESSEUR D'EPS", "ECR (PRIVÉ) PROFESSEUR DES ÉCOLES",
  "IA-IPR", "IEN", "IGAENR", "IGEN", "INFEN (cat. B)", "INFENES (cat. A)",
  "INGÉNIEUR DE RECHERCHE", "INGÉNIEUR D'ÉTUDES", "INSTITUTEUR", "MAGASINIER DES BIBLIOTHÈQUES",
  "MAÎTRE AUXILIAIRE", "MÉDECIN DE L'E.N.", "PEGC", "PERSONNEL DE DIRECTION", "PROFESSEUR AGRÉGÉ",
  "PROFESSEUR CERTIFIÉ", "PROFESSEUR DE CHAIRES SUP", "PROFESSEUR D'EPS", "PROFESSEUR DES ÉCOLES",
  "PROFESSEUR LYCÉE PRO", "PSYCHOLOGUE DE L'EN", "SAENES", "TECHNICIEN DE L'EN", "TRF",
];

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

function formatDate(value: string): string {
  return parseSqliteUtc(value).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

/** Gestion des catégories en lecture seule (admin général uniquement) — les
 * 2 catégories de dépôt sont fixes, jamais listées ici (voir
 * db/index.ts#seedDocumentDepositCategories). */
function CategoriesManager({ categories, onChange }: { categories: DocumentCategory[]; onChange: () => void }) {
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const readonlyCategories = categories.filter((c) => c.kind === "readonly");

  async function add() {
    if (!newName.trim()) return;
    setError(null);
    try {
      await api.post("/documents/categories", { name: newName.trim() });
      setNewName("");
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function rename(cat: DocumentCategory) {
    const name = window.prompt("Nouveau nom de la catégorie :", cat.name);
    if (!name || !name.trim() || name.trim() === cat.name) return;
    try {
      await api.put(`/documents/categories/${cat.id}`, { name: name.trim() });
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function remove(cat: DocumentCategory) {
    if (!confirm(`Supprimer la catégorie « ${cat.name} » et tous ses documents ?`)) return;
    try {
      await api.delete(`/documents/categories/${cat.id}`);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Card title="Catégories en lecture seule" subtitle="Gestion libre par l'admin général (ex. « Communication », « Informations réglementaires »).">
      <div className="space-y-1">
        {readonlyCategories.map((cat) => (
          <div key={cat.id} className="flex items-center justify-between gap-2 rounded border border-slate-100 px-2 py-1 text-sm">
            <span>{cat.name}</span>
            <div className="flex gap-2 text-xs">
              <button type="button" onClick={() => rename(cat)} className="text-emerald-700 hover:underline">
                Renommer
              </button>
              <button type="button" onClick={() => remove(cat)} className="text-red-600 hover:underline">
                Supprimer
              </button>
            </div>
          </div>
        ))}
        {readonlyCategories.length === 0 && <p className="text-sm text-slate-400">Aucune catégorie pour l'instant.</p>}
      </div>
      <div className="mt-3 flex gap-2">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Nouvelle catégorie"
          className="flex-1 rounded-md border border-slate-300 px-2 py-1 text-sm"
        />
        <button
          type="button"
          disabled={!newName.trim()}
          onClick={add}
          className="rounded-md bg-emerald-600 px-3 py-1 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          Ajouter
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </Card>
  );
}

function DocumentTable({
  documents,
  showSpelc,
  canDelete,
  onDownload,
  onDelete,
}: {
  documents: DocumentItem[];
  showSpelc: boolean;
  canDelete: boolean;
  onDownload: (doc: DocumentItem) => void;
  onDelete: (doc: DocumentItem) => void;
}) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
          {showSpelc && <th className="py-2 pr-4">Spelc</th>}
          <th className="py-2 pr-4">Nom</th>
          <th className="px-4 py-2">Taille</th>
          <th className="px-4 py-2">Déposé le</th>
          <th className="px-4 py-2"></th>
        </tr>
      </thead>
      <tbody>
        {documents.map((doc) => (
          <tr key={doc.id} className="border-b border-slate-100">
            {showSpelc && <td className="py-1.5 pr-4 text-slate-500">{doc.spelc ?? (doc.sharedWithAll ? "Tous" : doc.targets.join(", "))}</td>}
            <td className="py-1.5 pr-4">
              <button type="button" onClick={() => onDownload(doc)} className="text-left text-emerald-700 hover:underline">
                {doc.originalName}
              </button>
            </td>
            <td className="px-4 py-1.5 text-slate-500">{formatSize(doc.sizeBytes)}</td>
            <td className="px-4 py-1.5 text-slate-500">{formatDate(doc.uploadedAt)}</td>
            <td className="px-4 py-1.5 text-right">
              {canDelete && (
                <button type="button" onClick={() => onDelete(doc)} className="text-xs text-red-600 hover:underline">
                  Supprimer
                </button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
      {documents.length === 0 && (
        <tbody>
          <tr>
            <td colSpan={showSpelc ? 5 : 4} className="py-4 text-center text-sm text-slate-400">
              Aucun document.
            </td>
          </tr>
        </tbody>
      )}
    </table>
  );
}

/** Catégorie de dépôt ("deposit") : le Spelc connecté dépose ses propres
 * fichiers ; l'admin général récupère ceux de tous les Spelcs. Jamais rendu
 * pour un admin académique (voir DocumentCenter — filtré en amont). */
function DepositCategoryView({ category, spelcs }: { category: DocumentCategory; spelcs: string[] }) {
  const { user } = useAuth();
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [spelcFilter, setSpelcFilter] = useState("");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function refresh() {
    api
      .get<{ documents: DocumentItem[] }>(`/documents/categories/${category.id}/documents${qs({ spelc: spelcFilter || undefined })}`)
      .then((r) => setDocuments(r.documents));
  }
  useEffect(refresh, [category.id, spelcFilter]);

  async function handleUpload(file: File | null) {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      await api.upload(`/documents/categories/${category.id}/documents`, fd);
      refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(doc: DocumentItem) {
    await api.download(`/documents/documents/${doc.id}/download`, doc.originalName);
  }

  async function handleDelete(doc: DocumentItem) {
    if (!confirm(`Supprimer « ${doc.originalName} » ?`)) return;
    await api.delete(`/documents/documents/${doc.id}`);
    refresh();
  }

  const isAdminGeneral = user?.role === "admin_general";

  return (
    <div className="space-y-4">
      {!isAdminGeneral && (
        <Card title="Déposer un fichier" subtitle="Photos et listes pour ce scrutin — visibles par vous-même et par la fédération.">
          <label
            className={`inline-block cursor-pointer rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 ${uploading ? "pointer-events-none opacity-60" : ""}`}
          >
            {uploading ? "Envoi…" : "Choisir un fichier"}
            <input type="file" className="hidden" disabled={uploading} onChange={(e) => handleUpload(e.target.files?.[0] ?? null)} />
          </label>
          {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
        </Card>
      )}
      <Card
        title={isAdminGeneral ? "Documents déposés par les Spelcs" : "Mes documents déposés"}
        action={
          isAdminGeneral ? (
            <select value={spelcFilter} onChange={(e) => setSpelcFilter(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1 text-sm">
              <option value="">Tous les Spelcs</option>
              {spelcs.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          ) : undefined
        }
      >
        <DocumentTable documents={documents} showSpelc={isAdminGeneral} canDelete onDownload={handleDownload} onDelete={handleDelete} />
      </Card>
    </div>
  );
}

/** Catégorie en lecture seule ("readonly") : seul l'admin général dépose, en
 * ciblant tous les Spelcs ou certains en particulier ; chacun ne voit que ce
 * qui lui est destiné (filtré côté serveur). */
function ReadonlyCategoryView({ category, spelcs }: { category: DocumentCategory; spelcs: string[] }) {
  const { user } = useAuth();
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [shareWithAll, setShareWithAll] = useState(true);
  const [targets, setTargets] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  function refresh() {
    api.get<{ documents: DocumentItem[] }>(`/documents/categories/${category.id}/documents`).then((r) => setDocuments(r.documents));
  }
  useEffect(refresh, [category.id]);

  async function handleUpload(file: File | null) {
    if (!file) return;
    if (!shareWithAll && targets.size === 0) {
      setError("Sélectionnez au moins un Spelc, ou diffusez à tous.");
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("sharedWithAll", shareWithAll ? "true" : "false");
      if (!shareWithAll) fd.append("spelcs", JSON.stringify([...targets]));
      await api.upload(`/documents/categories/${category.id}/documents`, fd);
      refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(doc: DocumentItem) {
    await api.download(`/documents/documents/${doc.id}/download`, doc.originalName);
  }

  async function handleDelete(doc: DocumentItem) {
    if (!confirm(`Supprimer « ${doc.originalName} » ?`)) return;
    await api.delete(`/documents/documents/${doc.id}`);
    refresh();
  }

  const isAdminGeneral = user?.role === "admin_general";

  return (
    <div className="space-y-4">
      {isAdminGeneral && (
        <Card title="Déposer un document">
          <div className="space-y-2">
            <label className="flex items-center gap-1 text-sm">
              <input type="checkbox" checked={shareWithAll} onChange={(e) => setShareWithAll(e.target.checked)} />
              Diffuser à tous les Spelcs
            </label>
            {!shareWithAll && (
              <div className="grid max-h-32 grid-cols-2 gap-x-2 overflow-y-auto rounded border border-slate-100 p-2 sm:grid-cols-3">
                {spelcs.map((s) => (
                  <label key={s} className="flex items-center gap-1 truncate text-xs">
                    <input
                      type="checkbox"
                      checked={targets.has(s)}
                      onChange={() =>
                        setTargets((prev) => {
                          const next = new Set(prev);
                          if (next.has(s)) next.delete(s);
                          else next.add(s);
                          return next;
                        })
                      }
                    />
                    {s}
                  </label>
                ))}
              </div>
            )}
            <label
              className={`inline-block cursor-pointer rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 ${uploading ? "pointer-events-none opacity-60" : ""}`}
            >
              {uploading ? "Envoi…" : "Choisir un fichier"}
              <input type="file" className="hidden" disabled={uploading} onChange={(e) => handleUpload(e.target.files?.[0] ?? null)} />
            </label>
            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>
        </Card>
      )}
      <Card title={category.name}>
        <DocumentTable
          documents={documents}
          showSpelc={isAdminGeneral}
          canDelete={isAdminGeneral}
          onDownload={handleDownload}
          onDelete={handleDelete}
        />
      </Card>
    </div>
  );
}

/** Saisie (admin Spelc) et consultation/export (admin général + Spelc) des
 * listes de candidats par scrutin, colonnes Rang/Civilité/Nom/Prénom/Corps
 * conformes au modèle de liste de candidats Candelec (SNALC). */
function CandidatsView({ spelcs }: { spelcs: string[] }) {
  const { user } = useAuth();
  const isAdminGeneral = user?.role === "admin_general";
  const [spelc, setSpelc] = useState(isAdminGeneral ? spelcs[0] ?? "" : "");
  const [scrutin, setScrutin] = useState<ScrutinType>("CCMI");
  const [rows, setRows] = useState<CandidatRow[]>([]);
  const [form, setForm] = useState({ rang: "", civilite: "M.", nom: "", prenom: "", corps: "" });
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<{ type: "ok" | "error"; message: string } | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  function refresh() {
    // Pour un admin Spelc, le Spelc est dérivé côté serveur du token (voir
    // GET /candidats) : l'état local spelc, jamais renseigné dans ce cas,
    // ne doit pas bloquer le chargement. Seul l'admin général doit attendre
    // d'avoir choisi un Spelc dans le menu déroulant.
    if (isAdminGeneral && !spelc) {
      setRows([]);
      return;
    }
    api
      .get<{ candidats: CandidatRow[] }>(`/candidats${qs({ spelc: isAdminGeneral ? spelc : undefined, scrutin })}`)
      .then((r) => setRows(r.candidats));
  }
  useEffect(refresh, [spelc, scrutin, isAdminGeneral]);

  async function addCandidat(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.post("/candidats", {
        scrutin,
        rang: Number(form.rang),
        civilite: form.civilite,
        nom: form.nom,
        prenom: form.prenom,
        corps: form.corps,
      });
      setForm({ rang: "", civilite: "M.", nom: "", prenom: "", corps: "" });
      refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function removeCandidat(id: number) {
    if (!confirm("Supprimer ce candidat ?")) return;
    await api.delete(`/candidats/${id}`);
    refresh();
  }

  async function moveCandidat(id: number, direction: "up" | "down") {
    await api.post(`/candidats/${id}/move`, { direction });
    refresh();
  }

  async function exportList() {
    setExporting(true);
    try {
      await api.download("/stats/table-export", `candidats-${scrutin}-${spelc || "export"}.xlsx`, {
        filename: `candidats-${scrutin}-${spelc || "export"}.xlsx`,
        sheetName: scrutin,
        headers: ["Rang", "Civilité", "Nom", "Prénom", "Corps"],
        rows: rows.map((r) => [r.rang, r.civilite ?? "", r.nom, r.prenom, r.corps ?? ""]),
      });
    } finally {
      setExporting(false);
    }
  }

  async function importList(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("scrutin", scrutin);
    const res = await api.upload<{ count: number; errors: { row: number; message: string }[] }>("/candidats/import", fd);
    refresh();
    return (
      `${res.count} candidat(s) importé(s) pour ${scrutin} (liste précédente remplacée).` +
      (res.errors.length > 0
        ? ` ${res.errors.length} ligne(s) ignorée(s) : ${res.errors.map((e) => `ligne ${e.row} (${e.message})`).join(", ")}`
        : "")
    );
  }

  async function handleQuickImport(file: File) {
    if (!confirm(`Importer ce fichier remplacera ENTIÈREMENT la liste de candidats "${scrutin}" déjà saisie pour ce Spelc. Continuer ?`)) {
      if (importInputRef.current) importInputRef.current.value = "";
      return;
    }
    setImporting(true);
    setImportStatus(null);
    try {
      const message = await importList(file);
      setImportStatus({ type: "ok", message });
    } catch (err) {
      setImportStatus({ type: "error", message: (err as Error).message });
    } finally {
      setImporting(false);
      if (importInputRef.current) importInputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-4">
      <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        Colonnes Rang/Civilité/Nom/Prénom/Corps, conformes au modèle de liste de candidats Candelec (feuille « Candidature
        Liste Candidats » du fichier SNALC ACADEMIE_SCRUTIN.xlsx).
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {isAdminGeneral && (
          <select value={spelc} onChange={(e) => setSpelc(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1 text-sm">
            <option value="">Choisir un Spelc…</option>
            {spelcs.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        )}
        {SCRUTINS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setScrutin(s)}
            className={`rounded-md border px-3 py-1 text-sm font-medium ${scrutin === s ? "bg-slate-900 text-white" : "bg-white text-slate-600 hover:bg-slate-100"}`}
          >
            {s}
          </button>
        ))}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {!isAdminGeneral && (
            <>
              <input
                ref={importInputRef}
                type="file"
                accept=".csv,.xlsx"
                disabled={importing}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleQuickImport(file);
                }}
                className="hidden"
              />
              <button
                type="button"
                disabled={importing}
                onClick={() => importInputRef.current?.click()}
                title={`Fichier CSV ou Excel, 1re ligne = en-têtes. Remplace ENTIÈREMENT la liste de candidats "${scrutin}" déjà saisie pour ce Spelc (les autres scrutins ne sont pas touchés).`}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-60"
              >
                {importing ? "Import…" : "Importer candidats Candelec"}
              </button>
              <span className="text-xs text-slate-500">
                Colonnes attendues :{" "}
                {["Rang", "Civilité", "Nom", "Prénom", "Corps"].map((col, i) => (
                  <span key={col}>
                    {i > 0 && <span className="text-slate-300"> · </span>}
                    <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-700">{col}</code>
                  </span>
                ))}
              </span>
            </>
          )}
          <button
            type="button"
            disabled={exporting || rows.length === 0}
            onClick={exportList}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-60"
          >
            {exporting ? "Export…" : "Exporter (Candelec)"}
          </button>
        </div>
      </div>
      {importStatus && (
        <p className={`whitespace-pre-line text-xs ${importStatus.type === "ok" ? "text-emerald-600" : "text-red-600"}`}>
          {importStatus.message}
        </p>
      )}

      {!isAdminGeneral && (
        <Card title={`Ajouter un candidat — ${scrutin}`}>
          <form onSubmit={addCandidat} className="grid grid-cols-2 gap-2 sm:grid-cols-6">
            <input
              required
              type="number"
              min={1}
              placeholder="Rang"
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              value={form.rang}
              onChange={(e) => setForm({ ...form, rang: e.target.value })}
            />
            <select
              required
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              value={form.civilite}
              onChange={(e) => setForm({ ...form, civilite: e.target.value })}
            >
              <option value="M.">M.</option>
              <option value="Mme">Mme</option>
            </select>
            <input
              required
              placeholder="Nom"
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              value={form.nom}
              onChange={(e) => setForm({ ...form, nom: e.target.value })}
            />
            <input
              required
              placeholder="Prénom"
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              value={form.prenom}
              onChange={(e) => setForm({ ...form, prenom: e.target.value })}
            />
            <input
              required
              list="corps-options"
              placeholder="Corps"
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              value={form.corps}
              onChange={(e) => setForm({ ...form, corps: e.target.value })}
            />
            <datalist id="corps-options">
              {CORPS_OPTIONS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <button className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700">Ajouter</button>
          </form>
          {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
        </Card>
      )}

      <Card title={`Candidats — ${scrutin}`}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <th className="py-2 pr-4">Rang</th>
              <th className="px-4 py-2">Civilité</th>
              <th className="px-4 py-2">Nom</th>
              <th className="px-4 py-2">Prénom</th>
              <th className="px-4 py-2">Corps</th>
              {!isAdminGeneral && <th className="px-4 py-2"></th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className="border-b border-slate-100">
                <td className="py-1.5 pr-4">{r.rang}</td>
                <td className="px-4 py-1.5 text-slate-500">{r.civilite ?? "—"}</td>
                <td className="px-4 py-1.5">{r.nom}</td>
                <td className="px-4 py-1.5">{r.prenom}</td>
                <td className="px-4 py-1.5 text-slate-500">{r.corps ?? "—"}</td>
                {!isAdminGeneral && (
                  <td className="px-4 py-1.5">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={i === 0}
                        onClick={() => moveCandidat(r.id, "up")}
                        title="Permuter le rang avec le candidat précédent"
                        className="rounded border border-slate-300 px-1.5 py-0.5 text-xs text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={i === rows.length - 1}
                        onClick={() => moveCandidat(r.id, "down")}
                        title="Permuter le rang avec le candidat suivant"
                        className="rounded border border-slate-300 px-1.5 py-0.5 text-xs text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        ↓
                      </button>
                      <button type="button" onClick={() => removeCandidat(r.id)} className="text-xs text-red-600 hover:underline">
                        Supprimer
                      </button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="py-4 text-center text-sm text-slate-400">
                  Aucun candidat.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

/** Centre de dépôt et de partage de documents — remplace l'ancien onglet
 * "Documents". Voir backend/src/routes/documents.ts pour le modèle
 * (catégories de dépôt fixes par Spelc, catégories en lecture seule gérées
 * par l'admin général avec ciblage) et routes/candidats.ts pour les listes
 * de candidats. */
export function DocumentCenter() {
  const { user } = useAuth();
  const [categories, setCategories] = useState<DocumentCategory[]>([]);
  const [spelcs, setSpelcs] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<number | "candidats" | null>(null);

  function refreshCategories() {
    api.get<{ categories: DocumentCategory[] }>("/documents/categories").then((r) => setCategories(r.categories));
  }
  useEffect(refreshCategories, []);

  useEffect(() => {
    if (user?.role !== "admin_general") return;
    api.get<ComposeOptions>("/messages/compose-options").then((r) => {
      if (r.mode === "broadcast") setSpelcs(r.spelcs);
    });
  }, [user]);

  const visibleCategories = user?.role === "admin_academique" ? categories.filter((c) => c.kind === "readonly") : categories;
  const depositCategories = visibleCategories.filter((c) => c.kind === "deposit");
  const readonlyCategories = visibleCategories.filter((c) => c.kind === "readonly");
  const showCandidats = user?.role === "admin_spelc" || user?.role === "admin_general";

  useEffect(() => {
    if (selectedId !== null) return;
    if (depositCategories.length > 0) setSelectedId(depositCategories[0].id);
    else if (readonlyCategories.length > 0) setSelectedId(readonlyCategories[0].id);
    else if (showCandidats) setSelectedId("candidats");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories]);

  const selectedCategory = typeof selectedId === "number" ? categories.find((c) => c.id === selectedId) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {depositCategories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setSelectedId(c.id)}
            className={`rounded-md border px-3 py-1.5 text-sm font-medium ${selectedId === c.id ? "bg-slate-900 text-white" : "bg-white text-slate-600 hover:bg-slate-100"}`}
          >
            {c.name}
          </button>
        ))}
        {readonlyCategories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setSelectedId(c.id)}
            className={`rounded-md border px-3 py-1.5 text-sm font-medium ${selectedId === c.id ? "bg-slate-900 text-white" : "bg-white text-slate-600 hover:bg-slate-100"}`}
          >
            {c.name}
          </button>
        ))}
        {showCandidats && (
          <button
            type="button"
            onClick={() => setSelectedId("candidats")}
            className={`rounded-md border px-3 py-1.5 text-sm font-medium ${selectedId === "candidats" ? "bg-slate-900 text-white" : "bg-white text-slate-600 hover:bg-slate-100"}`}
          >
            Candidats
          </button>
        )}
      </div>

      {selectedId === "candidats" && <CandidatsView spelcs={spelcs} />}
      {selectedCategory?.kind === "deposit" && <DepositCategoryView category={selectedCategory} spelcs={spelcs} />}
      {selectedCategory?.kind === "readonly" && <ReadonlyCategoryView category={selectedCategory} spelcs={spelcs} />}

      {user?.role === "admin_general" && (
        <div className="border-t border-slate-200 pt-4">
          <CategoriesManager categories={categories} onChange={refreshCategories} />
        </div>
      )}
    </div>
  );
}
