import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { Card } from "./Card";
import { parseSqliteUtc } from "../lib/date";
import type { CommunicationSummary } from "../lib/types";

/** Onglet "Communication" (admin académique/Spelc) : communications reçues
 * de l'admin général, les plus récentes en premier — voir CommunicationPanel
 * pour le dépôt côté admin général. */
export function MesCommunicationsPanel() {
  const [communications, setCommunications] = useState<CommunicationSummary[]>([]);

  useEffect(() => {
    api.get<{ communications: CommunicationSummary[] }>("/communications/mine").then((r) => setCommunications(r.communications));
  }, []);

  return (
    <Card title="Communication" subtitle={`${communications.length} communication(s) reçue(s)`}>
      <div className="space-y-3">
        {communications.map((c) => (
          <div key={c.id} className="rounded-md border border-slate-200 p-3 text-sm">
            <p className="mb-1 text-xs text-slate-500">{parseSqliteUtc(c.createdAt).toLocaleString("fr-FR")}</p>
            <p className="whitespace-pre-wrap text-slate-800">{c.message}</p>
          </div>
        ))}
        {communications.length === 0 && <p className="py-4 text-sm text-slate-400">Aucune communication reçue.</p>}
      </div>
    </Card>
  );
}
