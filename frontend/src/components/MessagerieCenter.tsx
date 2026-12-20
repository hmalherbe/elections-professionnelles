import { useEffect, useMemo, useState } from "react";
import { Card } from "./Card";
import { api, qs } from "../lib/api";
import { parseSqliteUtc } from "../lib/date";
import { useAuth } from "../lib/auth";
import { MESSAGERIE_ROLES, ROLE_LABELS } from "../lib/types";
import type { ComposeCandidate, ComposeOptions, MessageCategory, MessageSummary, MessageThread, Role } from "../lib/types";

const ALL_CATEGORIES = "__all__";

function formatDate(value: string): string {
  return parseSqliteUtc(value).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

function senderLabel(m: { senderEmail: string | null; senderNom?: string | null; senderPrenom?: string | null }): string {
  if (m.senderNom || m.senderPrenom) return [m.senderPrenom, m.senderNom].filter(Boolean).join(" ");
  return m.senderEmail ?? "Expéditeur inconnu";
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

const MAX_ATTACHMENTS = 5;

/** Sélecteur de pièces jointes (0 à 5 fichiers, 10 Mo chacun — mêmes limites
 * que le serveur, voir routes/messages.ts) utilisé par le formulaire de
 * nouveau message et par la réponse dans un fil. */
function AttachmentPicker({ files, onChange }: { files: File[]; onChange: (files: File[]) => void }) {
  function addFiles(selected: FileList | null) {
    if (!selected) return;
    const next = [...files, ...Array.from(selected)].slice(0, MAX_ATTACHMENTS);
    onChange(next);
  }
  function remove(index: number) {
    onChange(files.filter((_, i) => i !== index));
  }
  return (
    <div className="space-y-1">
      {files.length < MAX_ATTACHMENTS && (
        <label className="inline-block cursor-pointer rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100">
          Joindre un fichier…
          <input type="file" multiple className="hidden" onChange={(e) => addFiles(e.target.files)} />
        </label>
      )}
      {files.length > 0 && (
        <ul className="space-y-1">
          {files.map((f, i) => (
            <li key={`${f.name}-${f.size}-${i}`} className="flex items-center gap-2 rounded bg-slate-50 px-2 py-1 text-xs text-slate-600">
              <span className="truncate">{f.name}</span>
              <span className="text-slate-400">({formatFileSize(f.size)})</span>
              <button type="button" onClick={() => remove(i)} className="ml-auto text-red-600 hover:underline">
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Gestion des catégories (admin général uniquement) — liste "plate", pas de
 * hiérarchie, voir message_categories en base. */
function CategoriesManager({ categories, onChange }: { categories: MessageCategory[]; onChange: () => void }) {
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    if (!newName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api.post("/messages/categories", { name: newName.trim() });
      setNewName("");
      onChange();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function rename(cat: MessageCategory) {
    const name = window.prompt("Nouveau nom de la catégorie :", cat.name);
    if (!name || !name.trim() || name.trim() === cat.name) return;
    try {
      await api.put(`/messages/categories/${cat.id}`, { name: name.trim() });
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function remove(cat: MessageCategory) {
    if (!confirm(`Supprimer la catégorie « ${cat.name} » ? Les messages déjà classés dedans resteront mais perdront cette catégorie.`))
      return;
    try {
      await api.delete(`/messages/categories/${cat.id}`);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Card title="Catégories de messages" subtitle="Gestion libre des catégories proposées à tous les comptes (ex. « Infos ministère », « Infos fédérales »).">
      <div className="space-y-1">
        {categories.map((cat) => (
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
        {categories.length === 0 && <p className="text-sm text-slate-400">Aucune catégorie pour l'instant.</p>}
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
          disabled={busy || !newName.trim()}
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

function ComposeForm({
  categories,
  options,
  onSent,
  onCancel,
}: {
  categories: MessageCategory[];
  options: ComposeOptions;
  onSent: () => void;
  onCancel: () => void;
}) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [categoryId, setCategoryId] = useState<string>("");
  const [roles, setRoles] = useState<Set<Role>>(new Set());
  const [allAcademies, setAllAcademies] = useState(false);
  const [academies, setAcademies] = useState<Set<string>>(new Set());
  const [allSpelcs, setAllSpelcs] = useState(false);
  const [spelcs, setSpelcs] = useState<Set<string>>(new Set());
  const [recipientIds, setRecipientIds] = useState<Set<number>>(new Set());
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle<T>(set: Set<T>, value: T, setter: (s: Set<T>) => void) {
    const next = new Set(set);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    setter(next);
  }

  async function send() {
    if (!body.trim()) {
      setError("Le message est requis.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      const fd = new FormData();
      if (subject.trim()) fd.append("subject", subject.trim());
      fd.append("body", body.trim());
      if (categoryId) fd.append("categoryId", categoryId);
      if (options.mode === "broadcast") {
        fd.append("roles", JSON.stringify([...roles]));
        fd.append("allAcademies", String(allAcademies));
        fd.append("academies", JSON.stringify(allAcademies ? [] : [...academies]));
        fd.append("allSpelcs", String(allSpelcs));
        fd.append("spelcs", JSON.stringify(allSpelcs ? [] : [...spelcs]));
      } else {
        fd.append("recipientIds", JSON.stringify([...recipientIds]));
      }
      for (const f of files) fd.append("files", f);
      await api.upload("/messages", fd);
      onSent();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  const candidatesByRole = useMemo(() => {
    if (options.mode !== "candidates") return new Map<Role, ComposeCandidate[]>();
    const map = new Map<Role, ComposeCandidate[]>();
    for (const c of options.candidates) {
      const list = map.get(c.role) ?? [];
      list.push(c);
      map.set(c.role, list);
    }
    return map;
  }, [options]);

  return (
    <Card title="Nouveau message">
      <div className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Objet (optionnel)</label>
          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Catégorie (optionnel)</label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm"
          >
            <option value="">Aucune</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {options.mode === "broadcast" && (
          <div className="space-y-3 rounded-md border border-slate-200 p-3">
            <div>
              <p className="mb-1 text-xs font-medium text-slate-600">Rôles destinataires</p>
              <div className="flex flex-wrap gap-2">
                {options.roles.map((r) => (
                  <label key={r} className="flex items-center gap-1 text-sm">
                    <input type="checkbox" checked={roles.has(r)} onChange={() => toggle(roles, r, setRoles)} />
                    {ROLE_LABELS[r]}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="flex items-center gap-1 text-sm font-medium text-slate-600">
                <input type="checkbox" checked={allAcademies} onChange={(e) => setAllAcademies(e.target.checked)} />
                Toutes les académies
              </label>
              {!allAcademies && (
                <div className="mt-1 grid max-h-32 grid-cols-2 gap-x-2 overflow-y-auto rounded border border-slate-100 p-2 sm:grid-cols-3">
                  {options.academies.map((a) => (
                    <label key={a} className="flex items-center gap-1 truncate text-xs">
                      <input type="checkbox" checked={academies.has(a)} onChange={() => toggle(academies, a, setAcademies)} />
                      {a}
                    </label>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label className="flex items-center gap-1 text-sm font-medium text-slate-600">
                <input type="checkbox" checked={allSpelcs} onChange={(e) => setAllSpelcs(e.target.checked)} />
                Tous les Spelcs
              </label>
              {!allSpelcs && (
                <div className="mt-1 grid max-h-32 grid-cols-2 gap-x-2 overflow-y-auto rounded border border-slate-100 p-2 sm:grid-cols-3">
                  {options.spelcs.map((s) => (
                    <label key={s} className="flex items-center gap-1 truncate text-xs">
                      <input type="checkbox" checked={spelcs.has(s)} onChange={() => toggle(spelcs, s, setSpelcs)} />
                      {s}
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {options.mode === "candidates" && (
          <div className="rounded-md border border-slate-200 p-3">
            <p className="mb-1 text-xs font-medium text-slate-600">Destinataires</p>
            {options.candidates.length === 0 && (
              <p className="text-sm text-slate-400">Aucun destinataire disponible pour votre compte.</p>
            )}
            {MESSAGERIE_ROLES.concat(["admin_general", "admin_academique", "admin_spelc"]).map((role) => {
              const list = candidatesByRole.get(role);
              if (!list || list.length === 0) return null;
              return (
                <div key={role} className="mb-2">
                  <p className="text-xs font-semibold text-slate-500">{ROLE_LABELS[role]}</p>
                  {list.map((c) => (
                    <label key={c.id} className="flex items-center gap-1 text-sm">
                      <input
                        type="checkbox"
                        checked={recipientIds.has(c.id)}
                        onChange={() => toggle(recipientIds, c.id, setRecipientIds)}
                      />
                      {[c.prenom, c.nom].filter(Boolean).join(" ") || c.email} <span className="text-slate-400">({c.email})</span>
                    </label>
                  ))}
                </div>
              );
            })}
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Message</label>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={6}
            className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">
            Pièces jointes (optionnel, {MAX_ATTACHMENTS} maximum, 10 Mo chacune)
          </label>
          <AttachmentPicker files={files} onChange={setFiles} />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex gap-2">
          <button
            type="button"
            disabled={sending}
            onClick={send}
            className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {sending ? "Envoi…" : "Envoyer"}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            Annuler
          </button>
        </div>
      </div>
    </Card>
  );
}

function ThreadView({ messageId, onReplied }: { messageId: number; onReplied: () => void }) {
  const [thread, setThread] = useState<MessageThread | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [replyFiles, setReplyFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function refresh() {
    api
      .get<MessageThread>(`/messages/${messageId}`)
      .then(setThread)
      .catch((err) => setError((err as Error).message));
  }

  useEffect(() => {
    setThread(null);
    setReplyBody("");
    setReplyFiles([]);
    setError(null);
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messageId]);

  async function sendReply() {
    if (!replyBody.trim()) return;
    setSending(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("body", replyBody.trim());
      for (const f of replyFiles) fd.append("files", f);
      await api.upload(`/messages/${messageId}/reply`, fd);
      setReplyBody("");
      setReplyFiles([]);
      refresh();
      onReplied();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  async function downloadAttachment(attachmentId: number, originalName: string) {
    await api.download(`/messages/attachments/${attachmentId}/download`, originalName);
  }

  if (!thread) return <Card title="…">{error ? <p className="text-sm text-red-600">{error}</p> : <p className="text-sm text-slate-400">Chargement…</p>}</Card>;

  const all = [thread.root, ...thread.replies];

  return (
    <Card title={thread.root.subject || "(sans objet)"}>
      <div className="max-h-[50vh] space-y-3 overflow-y-auto">
        {all.map((m) => (
          <div key={m.id} className="rounded-md border border-slate-100 p-2">
            <p className="text-xs text-slate-500">
              <span className="font-medium text-slate-700">{m.senderEmail ?? "Expéditeur inconnu"}</span> · {formatDate(m.createdAt)}
            </p>
            <p className="mt-1 whitespace-pre-line text-sm text-slate-800">{m.body}</p>
            {m.attachments.length > 0 && (
              <ul className="mt-2 space-y-1">
                {m.attachments.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => downloadAttachment(a.id, a.originalName)}
                      className="flex items-center gap-1 text-xs text-emerald-700 hover:underline"
                    >
                      📎 {a.originalName} <span className="text-slate-400">({formatFileSize(a.sizeBytes)})</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      <div className="mt-3 space-y-2">
        <textarea
          value={replyBody}
          onChange={(e) => setReplyBody(e.target.value)}
          placeholder="Répondre…"
          rows={3}
          className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm"
        />
        <AttachmentPicker files={replyFiles} onChange={setReplyFiles} />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          type="button"
          disabled={sending || !replyBody.trim()}
          onClick={sendReply}
          className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {sending ? "Envoi…" : "Répondre"}
        </button>
      </div>
    </Card>
  );
}

/** Centre de messagerie — boîte de réception bidirectionnelle commune aux 3
 * tableaux de bord existants et aux 4 nouveaux rôles de terrain. Remplace
 * l'ancien onglet "Communication" (diffusion simple, admin général
 * uniquement). Voir backend/src/services/messages.ts pour le modèle de
 * données (fils = message racine + réponses) et la résolution des
 * destinataires selon le rôle. */
export function MessagerieCenter() {
  const { user } = useAuth();
  const [categories, setCategories] = useState<MessageCategory[]>([]);
  const [categoryFilter, setCategoryFilter] = useState(ALL_CATEGORIES);
  const [messages, setMessages] = useState<MessageSummary[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [composing, setComposing] = useState(false);
  const [composeOptions, setComposeOptions] = useState<ComposeOptions | null>(null);
  const [error, setError] = useState<string | null>(null);

  function refreshCategories() {
    api.get<{ categories: MessageCategory[] }>("/messages/categories").then((r) => setCategories(r.categories));
  }

  function refreshInbox() {
    api
      .get<{ messages: MessageSummary[] }>(`/messages${qs({ categoryId: categoryFilter === ALL_CATEGORIES ? undefined : categoryFilter })}`)
      .then((r) => setMessages(r.messages))
      .catch((err) => setError((err as Error).message));
  }

  useEffect(refreshCategories, []);
  useEffect(refreshInbox, [categoryFilter]);

  function openCompose() {
    setSelectedId(null);
    setComposing(true);
    if (!composeOptions) {
      api.get<ComposeOptions>("/messages/compose-options").then(setComposeOptions);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-md border border-slate-300 px-2 py-1 text-sm"
        >
          <option value={ALL_CATEGORIES}>Toutes les catégories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={openCompose}
          className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
        >
          Nouveau message
        </button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex gap-4">
        <div className="w-80 flex-none">
          <Card title="Messages">
            <div className="max-h-[60vh] space-y-1 overflow-y-auto">
              {messages.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setComposing(false);
                    setSelectedId(m.id);
                  }}
                  className={`block w-full rounded-md border px-2 py-1.5 text-left text-sm ${
                    selectedId === m.id ? "border-emerald-400 bg-emerald-50" : "border-slate-100 hover:bg-slate-50"
                  }`}
                >
                  <p className={`truncate ${m.unread ? "font-semibold text-slate-900" : "text-slate-700"}`}>
                    {m.attachmentCount > 0 ? "📎 " : ""}
                    {m.subject || "(sans objet)"}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {senderLabel(m)}
                    {m.categoryName ? ` · ${m.categoryName}` : ""} · {formatDate(m.lastActivityAt)}
                  </p>
                  <p className="truncate text-xs text-slate-400">
                    {m.preview}
                    {m.replyCount > 0 ? ` (${m.replyCount} réponse${m.replyCount > 1 ? "s" : ""})` : ""}
                  </p>
                </button>
              ))}
              {messages.length === 0 && <p className="py-4 text-center text-sm text-slate-400">Aucun message.</p>}
            </div>
          </Card>
          {user?.role === "admin_general" && (
            <div className="mt-3">
              <CategoriesManager categories={categories} onChange={refreshCategories} />
            </div>
          )}
        </div>

        <div className="flex-1">
          {composing && composeOptions && (
            <ComposeForm
              categories={categories}
              options={composeOptions}
              onCancel={() => setComposing(false)}
              onSent={() => {
                setComposing(false);
                refreshInbox();
              }}
            />
          )}
          {composing && !composeOptions && <Card title="…">Chargement…</Card>}
          {!composing && selectedId !== null && <ThreadView messageId={selectedId} onReplied={refreshInbox} />}
          {!composing && selectedId === null && (
            <Card title="Centre de messagerie">
              <p className="text-sm text-slate-400">Sélectionnez un message à gauche, ou composez-en un nouveau.</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
