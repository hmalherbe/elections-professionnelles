import { Router, type Request, type Response } from "express";
import multer from "multer";
import path from "node:path";
import { db } from "../db/index.js";
import { requireAuth, requireRole, canAccessAcademie, canAccessSpelc, type AuthUser } from "../middleware/auth.js";
import { spelcAcademies } from "../services/reference.js";
import { saveDocumentUpload, deleteDocumentFile, DOCUMENTS_DIR } from "../lib/documentStorage.js";
import { fixUploadFilename } from "../lib/filename.js";

/**
 * Centre de dépôt et de partage de documents — remplace l'ancien onglet
 * "Documents" (voir db/index.ts#dropLegacyDocumentsTables). Deux familles de
 * catégories (document_categories.kind) :
 *  - "deposit" (2 catégories fixes, voir seedDocumentDepositCategories) :
 *    chaque Spelc y dépose lui-même ses fichiers (photos/listes), l'admin
 *    général peut tout récupérer/télécharger, tous Spelcs confondus.
 *  - "readonly" (librement gérées par l'admin général, ex. "Communication") :
 *    seul l'admin général y dépose, en ciblant soit tous les Spelcs
 *    (shared_with_all), soit des Spelcs précis (document_targets) — un
 *    admin académique voit un document s'il est partagé à tous ou à un
 *    Spelc de sa propre académie (même logique que canAccessSpelc ailleurs
 *    dans l'appli) ; un admin Spelc le voit s'il est partagé à tous ou à son
 *    propre Spelc.
 */

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });
router.use(requireAuth, requireRole("admin_general", "admin_academique", "admin_spelc"));

interface CategoryRow {
  id: number;
  name: string;
  kind: "deposit" | "readonly";
}

interface DocumentRow {
  id: number;
  category_id: number;
  spelc: string | null;
  shared_with_all: number;
  filename: string;
  original_name: string;
  mime_type: string | null;
  size_bytes: number;
  uploaded_by: number | null;
  uploaded_at: string;
}

function getCategoryOr404(id: string, res: Response): CategoryRow | null {
  const row = db.prepare("SELECT id, name, kind FROM document_categories WHERE id = ?").get(id) as CategoryRow | undefined;
  if (!row) {
    res.status(404).json({ error: "Catégorie introuvable." });
    return null;
  }
  return row;
}

/** Un admin académique voit un document ciblé à un Spelc dès que ce Spelc
 * appartient à sa propre académie (spelcAcademies — un Spelc peut être à
 * cheval sur plusieurs académies, voir middleware/auth.ts). */
function academiqueCanSeeSpelc(user: AuthUser, spelc: string): boolean {
  return canAccessSpelc(user, spelcAcademies(spelc), spelc);
}

function canReadReadonlyDocument(user: AuthUser, doc: { shared_with_all: number }, targets: string[]): boolean {
  if (user.role === "admin_general") return true;
  if (doc.shared_with_all) return true;
  if (user.role === "admin_spelc") return user.spelc !== null && targets.includes(user.spelc);
  if (user.role === "admin_academique") return targets.some((s) => academiqueCanSeeSpelc(user, s));
  return false;
}

router.get("/categories", (_req, res) => {
  const categories = db.prepare("SELECT id, name, kind FROM document_categories ORDER BY kind, name").all() as CategoryRow[];
  res.json({ categories });
});

router.post("/categories", requireRole("admin_general"), (req, res) => {
  const { name } = req.body ?? {};
  if (typeof name !== "string" || !name.trim()) {
    res.status(400).json({ error: "Nom de catégorie requis." });
    return;
  }
  try {
    const info = db.prepare("INSERT INTO document_categories (name, kind) VALUES (?, 'readonly')").run(name.trim());
    res.status(201).json({ id: info.lastInsertRowid, name: name.trim(), kind: "readonly" });
  } catch {
    res.status(409).json({ error: "Une catégorie porte déjà ce nom." });
  }
});

function requireReadonlyCategory(req: Request, res: Response): CategoryRow | null {
  const category = getCategoryOr404(req.params.id, res);
  if (!category) return null;
  if (category.kind !== "readonly") {
    res.status(400).json({ error: "Les catégories de dépôt ne sont pas modifiables." });
    return null;
  }
  return category;
}

router.put("/categories/:id", requireRole("admin_general"), (req, res) => {
  if (!requireReadonlyCategory(req, res)) return;
  const { name } = req.body ?? {};
  if (typeof name !== "string" || !name.trim()) {
    res.status(400).json({ error: "Nom de catégorie requis." });
    return;
  }
  try {
    db.prepare("UPDATE document_categories SET name = ? WHERE id = ?").run(name.trim(), req.params.id);
    res.json({ ok: true });
  } catch {
    res.status(409).json({ error: "Une catégorie porte déjà ce nom." });
  }
});

router.delete("/categories/:id", requireRole("admin_general"), (req, res) => {
  if (!requireReadonlyCategory(req, res)) return;
  const docs = db.prepare("SELECT filename FROM documents WHERE category_id = ?").all(req.params.id) as { filename: string }[];
  for (const d of docs) deleteDocumentFile(d.filename);
  db.prepare("DELETE FROM document_categories WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

router.get("/categories/:id/documents", (req, res) => {
  const category = getCategoryOr404(req.params.id, res);
  if (!category) return;
  const user = req.user!;

  if (category.kind === "deposit") {
    const spelcFilter = user.role === "admin_spelc" ? user.spelc : (req.query.spelc as string | undefined);
    if (user.role === "admin_academique") {
      // Non prévu par la demande initiale ("fédéral" récupère, "Spelc local"
      // dépose) — un admin académique n'a accès à aucune catégorie de dépôt.
      res.json({ documents: [] });
      return;
    }
    const rows = spelcFilter
      ? (db.prepare(`SELECT * FROM documents WHERE category_id = ? AND spelc = ? ORDER BY uploaded_at DESC`).all(category.id, spelcFilter) as DocumentRow[])
      : (db.prepare(`SELECT * FROM documents WHERE category_id = ? ORDER BY spelc, uploaded_at DESC`).all(category.id) as DocumentRow[]);
    res.json({ documents: rows.map((r) => toJson(r, [])) });
    return;
  }

  const rows = db.prepare(`SELECT * FROM documents WHERE category_id = ? ORDER BY uploaded_at DESC`).all(category.id) as DocumentRow[];
  const visible = rows
    .map((r) => ({ row: r, targets: getTargets(r.id) }))
    .filter(({ row, targets }) => canReadReadonlyDocument(user, row, targets))
    .map(({ row, targets }) => toJson(row, targets));
  res.json({ documents: visible });
});

function getTargets(documentId: number): string[] {
  return (db.prepare("SELECT spelc FROM document_targets WHERE document_id = ?").all(documentId) as { spelc: string }[]).map(
    (r) => r.spelc
  );
}

function toJson(row: DocumentRow, targets: string[]) {
  return {
    id: row.id,
    spelc: row.spelc,
    sharedWithAll: Boolean(row.shared_with_all),
    targets,
    originalName: row.original_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    uploadedAt: row.uploaded_at,
  };
}

router.post("/categories/:id/documents", upload.single("file"), (req, res) => {
  const category = getCategoryOr404(req.params.id, res);
  if (!category) return;
  if (!req.file) {
    res.status(400).json({ error: "Fichier requis." });
    return;
  }
  const user = req.user!;
  const originalName = fixUploadFilename(req.file.originalname);

  if (category.kind === "deposit") {
    if (user.role !== "admin_spelc" || !user.spelc) {
      res.status(403).json({ error: "Seul un admin Spelc peut déposer dans cette catégorie." });
      return;
    }
    const filename = saveDocumentUpload(req.file.buffer, originalName);
    db.prepare(
      `INSERT INTO documents (category_id, spelc, filename, original_name, mime_type, size_bytes, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(category.id, user.spelc, filename, originalName, req.file.mimetype, req.file.size, user.id);
    res.status(201).json({ ok: true });
    return;
  }

  if (user.role !== "admin_general") {
    res.status(403).json({ error: "Seul l'admin général peut déposer dans une catégorie en lecture seule." });
    return;
  }
  const sharedWithAll = req.body?.sharedWithAll === "true" || req.body?.sharedWithAll === true;
  const targetSpelcs: string[] = (() => {
    try {
      const parsed = JSON.parse(req.body?.spelcs ?? "[]");
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  })();
  if (!sharedWithAll && targetSpelcs.length === 0) {
    res.status(400).json({ error: "Sélectionnez au moins un Spelc, ou diffusez à tous." });
    return;
  }
  const filename = saveDocumentUpload(req.file.buffer, originalName);
  const info = db
    .prepare(
      `INSERT INTO documents (category_id, shared_with_all, filename, original_name, mime_type, size_bytes, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(category.id, sharedWithAll ? 1 : 0, filename, originalName, req.file.mimetype, req.file.size, user.id);
  if (!sharedWithAll) {
    const insertTarget = db.prepare("INSERT INTO document_targets (document_id, spelc) VALUES (?, ?)");
    const tx = db.transaction(() => {
      for (const s of targetSpelcs) insertTarget.run(info.lastInsertRowid, s);
    });
    tx();
  }
  res.status(201).json({ ok: true });
});

function getDocumentOr404(id: string, res: Response): DocumentRow | null {
  const row = db.prepare("SELECT * FROM documents WHERE id = ?").get(id) as DocumentRow | undefined;
  if (!row) {
    res.status(404).json({ error: "Document introuvable." });
    return null;
  }
  return row;
}

function assertDocumentAccess(req: Request, res: Response, row: DocumentRow): boolean {
  const user = req.user!;
  const category = db.prepare("SELECT kind FROM document_categories WHERE id = ?").get(row.category_id) as
    | { kind: "deposit" | "readonly" }
    | undefined;
  const ok =
    category?.kind === "deposit"
      ? user.role === "admin_general" || (user.role === "admin_spelc" && user.spelc === row.spelc)
      : canReadReadonlyDocument(user, row, getTargets(row.id));
  if (!ok) res.status(403).json({ error: "Accès non autorisé à ce document." });
  return ok;
}

router.get("/documents/:id/download", (req, res) => {
  const row = getDocumentOr404(req.params.id, res);
  if (!row) return;
  if (!assertDocumentAccess(req, res, row)) return;
  res.download(path.join(DOCUMENTS_DIR, row.filename), row.original_name);
});

router.delete("/documents/:id", (req, res) => {
  const row = getDocumentOr404(req.params.id, res);
  if (!row) return;
  const user = req.user!;
  const category = db.prepare("SELECT kind FROM document_categories WHERE id = ?").get(row.category_id) as {
    kind: "deposit" | "readonly";
  };
  const canDelete =
    user.role === "admin_general" || (category.kind === "deposit" && user.role === "admin_spelc" && user.spelc === row.spelc);
  if (!canDelete) {
    res.status(403).json({ error: "Suppression non autorisée." });
    return;
  }
  deleteDocumentFile(row.filename);
  db.prepare("DELETE FROM documents WHERE id = ?").run(row.id);
  res.status(204).end();
});

export default router;
