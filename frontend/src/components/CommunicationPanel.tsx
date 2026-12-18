import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { Card } from "./Card";
import { parseSqliteUtc } from "../lib/date";
import type { CommunicationSummary } from "../lib/types";

/**
 * Onglet "Communication" (admin général) : dépose un message texte à
 * destination des gestionnaires académiques et/ou Spelc choisis (cases à
 * cocher, "toutes les académies"/"tous les Spelcs" compris) — notifie par
 * mail (toujours tenté) et par SMS (comptes avec un mobile renseigné,
 * uniquement si le prestataire SMS actif est configuré) au moment du dépôt.
 * Les comptes concernés le retrouvent dans leur propre onglet
 * "Communication" (voir MesCommunicationsPanel).
 */
export function CommunicationPanel() {
  const [academies, setAcademies] = useState<string[]>([]);
  const [spelcs, setSpelcs] = useState<string[]>([]);
  const [selectedAcademies, setSelectedAcademies] = useState<Set<string>>(new Set());
  const [selectedSpelcs, setSelectedSpelcs] = useState<Set<string>>(new Set());
  const [allAcademies, setAllAcademies] = useState(false);
  const [allSpelcs, setAllSpelcs] = useState(false);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<CommunicationSummary[]>([]);

  function refreshHistory() {
    api.get<{ communications: CommunicationSummary[] }>("/communications/sent").then((r) => setHistory(r.communications));
  }

  useEffect(() => {
    api.get<{ academies: string[] }>("/admin/reference/academies").then((r) => setAcademies(r.academies));
    api.get<{ spelcs: { spelc: string }[] }>("/admin/reference/spelcs").then((r) => setSpelcs(r.spelcs.map((s) => s.spelc)));
    refreshHistory();
  }, []);

  function toggleAcademie(a: string) {
    setSelectedAcademies((prev) => {
      const next = new Set(prev);
      if (next.has(a)) next.delete(a);
      else next.add(a);
      return next;
    });
  }

  function toggleSpelc(s: string) {
    setSelectedSpelcs((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setSending(true);
    try {
      const summary = await api.post<CommunicationSummary>("/communications", {
        message,
        academies: [...selectedAcademies],
        allAcademies,
        spelcs: [...selectedSpelcs],
        allSpelcs,
      });
      setResult(
        `Communication déposée — mail : ${summary.mailSent} envoyé(s), ${summary.mailErrors} erreur(s) · ` +
          `SMS : ${summary.smsSent} envoyé(s), ${summary.smsErrors} erreur(s).`
      );
      setMessage("");
      setSelectedAcademies(new Set());
      setSelectedSpelcs(new Set());
      setAllAcademies(false);
      setAllSpelcs(false);
      refreshHistory();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card
        title="Nouvelle communication"
        subtitle="Déposée dans l'onglet « Communication » des académies/Spelc ciblés, avec notification mail (toujours) et SMS (comptes avec un mobile renseigné)."
      >
        <form onSubmit={send} className="space-y-4">
          <textarea
            required
            rows={5}
            placeholder="Votre message…"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 flex items-center gap-2 text-sm font-medium text-slate-700">
                <input type="checkbox" checked={allAcademies} onChange={(e) => setAllAcademies(e.target.checked)} />
                Toutes les académies
              </label>
              <div className="max-h-48 overflow-y-auto rounded-md border border-slate-200 p-2">
                {academies.map((a) => (
                  <label key={a} className={`flex items-center gap-2 py-0.5 text-sm ${allAcademies ? "text-slate-400" : "text-slate-700"}`}>
                    <input
                      type="checkbox"
                      disabled={allAcademies}
                      checked={selectedAcademies.has(a)}
                      onChange={() => toggleAcademie(a)}
                    />
                    {a}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="mb-1 flex items-center gap-2 text-sm font-medium text-slate-700">
                <input type="checkbox" checked={allSpelcs} onChange={(e) => setAllSpelcs(e.target.checked)} />
                Tous les Spelcs
              </label>
              <div className="max-h-48 overflow-y-auto rounded-md border border-slate-200 p-2">
                {spelcs.map((s) => (
                  <label key={s} className={`flex items-center gap-2 py-0.5 text-sm ${allSpelcs ? "text-slate-400" : "text-slate-700"}`}>
                    <input type="checkbox" disabled={allSpelcs} checked={selectedSpelcs.has(s)} onChange={() => toggleSpelc(s)} />
                    {s}
                  </label>
                ))}
              </div>
            </div>
          </div>
          <button
            type="submit"
            disabled={sending || !message.trim() || (!allAcademies && selectedAcademies.size === 0 && !allSpelcs && selectedSpelcs.size === 0)}
            className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {sending ? "Envoi…" : "Déposer et notifier"}
          </button>
          {result && <p className="text-sm text-slate-600">{result}</p>}
          {error && <p className="text-sm text-red-600">{error}</p>}
        </form>
      </Card>

      <Card title="Historique des communications" subtitle={`${history.length} communication(s)`}>
        <div className="max-h-96 space-y-3 overflow-y-auto">
          {history.map((c) => (
            <div key={c.id} className="rounded-md border border-slate-200 p-3 text-sm">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  {parseSqliteUtc(c.createdAt).toLocaleString("fr-FR")}
                  {c.createdByEmail ? ` — ${c.createdByEmail}` : ""}
                </span>
                <span>
                  Mail : {c.mailSent}/{c.mailSent + c.mailErrors} · SMS : {c.smsSent}/{c.smsSent + c.smsErrors}
                </span>
              </div>
              <p className="mb-1 whitespace-pre-wrap text-slate-800">{c.message}</p>
              <p className="text-xs text-slate-400">
                {[...c.academies, ...c.spelcs].length > 0 ? [...c.academies, ...c.spelcs].join(", ") : "(aucune cible)"}
              </p>
            </div>
          ))}
          {history.length === 0 && <p className="py-4 text-sm text-slate-400">Aucune communication envoyée.</p>}
        </div>
      </Card>
    </div>
  );
}
