import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CamembertCard } from "../components/CamembertCard";
import { CATEGORICAL } from "../lib/colors";
import { Card } from "../components/Card";
import { Ccm2022ResultsTab } from "../components/Ccm2022ResultsTab";
import { Ccm2026ResultsTab } from "../components/Ccm2026ResultsTab";
import { CourbeCard } from "../components/CourbeCard";
import { DocumentCenter } from "../components/DocumentCenter";
import { EtablissementsTab } from "../components/EtablissementsTab";
import { FileUploadCard } from "../components/FileUploadCard";
import { MessagerieCenter } from "../components/MessagerieCenter";
import { ScopeToggle } from "../components/ScopeToggle";
import { ScrutinsTab } from "../components/ScrutinsTab";
import { SocialLinksEditor } from "../components/SocialLinksEditor";
import { api, qs } from "../lib/api";
import { parseSqliteUtc } from "../lib/date";
import { useAuth } from "../lib/auth";
import type { CourbePoint } from "../lib/types";
import type { SocialLinks } from "../lib/socialLinks";

const TABS = [
  "Vue Spelc",
  "Résultats CCM 2022",
  "Résultats CCM 2026",
  "Participation par établissement",
  "Scrutins",
  "Adhérents",
  "Relances adhérents",
  "Centre de dépôt et de partage de documents",
  "Centre de messagerie",
] as const;
type Tab = (typeof TABS)[number];

// Désactivation temporaire demandée le 2026-12-07 le temps de finaliser la
// config du compte SMSenvoi — à retirer (repasser à false) une fois réglé.
const SMS_SENDING_TEMPORARILY_DISABLED = true;
const SMS_SENDING_DISABLED_REASON = "Envoi SMS temporairement désactivé (configuration du prestataire en cours).";

export function AdminSpelcDashboard() {
  const { user } = useAuth();
  const spelc = user!.spelc!;
  const [tab, setTab] = useState<Tab>("Vue Spelc");
  const [scope, setScope] = useState<"national" | "academique">("academique");

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-md border border-slate-200 px-3 py-1.5 text-sm font-medium ${
                tab === t ? "bg-slate-900 text-white" : "bg-white text-slate-600 hover:bg-slate-100"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        {(tab === "Vue Spelc" || tab === "Scrutins" || tab === "Participation par établissement") && (
          <ScopeToggle scope={scope} onChange={setScope} />
        )}
      </div>

      {tab === "Vue Spelc" && <VueSpelc spelc={spelc} scope={scope} />}
      {tab === "Résultats CCM 2022" && <Ccm2022ResultsTab mode="spelc" value={spelc} />}
      {tab === "Résultats CCM 2026" && <Ccm2026ResultsTab mode="spelc" value={spelc} />}
      {tab === "Scrutins" && (
        <ScrutinsTab scope={scope} spelc={spelc} allowAdherentFilter={scope === "academique"} groupByEtablissement />
      )}
      {tab === "Participation par établissement" && <EtablissementsTab scope={scope} spelc={spelc} />}
      {tab === "Adhérents" && <AdherentsPanel spelc={spelc} />}
      {tab === "Relances adhérents" && <BrevoPanel spelc={spelc} />}
      {tab === "Centre de dépôt et de partage de documents" && <DocumentCenter />}
      {tab === "Centre de messagerie" && <MessagerieCenter />}
    </div>
  );
}

function VueSpelc({ spelc, scope }: { spelc: string; scope: "national" | "academique" }) {
  const [camembert, setCamembert] = useState({ votants: 0, nonVotants: 0, academie: null as string | null });
  const [camembertAdherents, setCamembertAdherents] = useState({ votants: 0, nonVotants: 0 });
  const [courbe, setCourbe] = useState<CourbePoint[]>([]);
  const [courbeAdherents, setCourbeAdherents] = useState<CourbePoint[]>([]);
  const [degre, setDegre] = useState<"" | "1D" | "2D">("");

  useEffect(() => {
    api
      .get<{ votants: number; nonVotants: number; academie: string | null }>(`/stats/camembert${qs({ scope, spelc, degre })}`)
      .then(setCamembert);
    api
      .get<{ votants: number; nonVotants: number }>(`/stats/camembert-adherents${qs({ scope, spelc, degre })}`)
      .then(setCamembertAdherents);
    api.get<{ points: CourbePoint[] }>(`/stats/courbe${qs({ scope, spelc, degre })}`).then((r) => setCourbe(r.points));
    api
      .get<{ points: CourbePoint[] }>(`/stats/courbe-adherents${qs({ scope, spelc, degre })}`)
      .then((r) => setCourbeAdherents(r.points));
  }, [scope, spelc, degre]);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <label className="text-xs font-medium text-slate-500">Degré :</label>
        <select
          className="rounded-md border border-slate-300 px-2 py-1 text-sm"
          value={degre}
          onChange={(e) => setDegre(e.target.value as "" | "1D" | "2D")}
        >
          <option value="">Tous les degrés</option>
          <option value="1D">1er degré</option>
          <option value="2D">2nd degré</option>
        </select>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <CamembertCard
          title={`Participation — ${camembert.academie ?? "—"}`}
          votants={camembert.votants}
          nonVotants={camembert.nonVotants}
        />
        <CourbeCard
          title={`Courbe de participation de l'académie ${camembert.academie ?? "—"}`}
          points={courbe}
          pointsSecondaire={courbeAdherents}
          labelPrincipale={camembert.academie ?? "Académie"}
          labelSecondaire="Adhérents"
        />
        <CamembertCard
          title={`Participation des adhérents — ${spelc}`}
          votants={camembertAdherents.votants}
          nonVotants={camembertAdherents.nonVotants}
        />
      </div>
    </div>
  );
}

type AdherentCategorie = "adherent" | "sympathisant";

const CATEGORIE_LABELS: Record<AdherentCategorie, string> = { adherent: "Adhérent", sympathisant: "Sympathisant" };

interface Adherent {
  id: number;
  nom: string;
  prenom: string;
  nom_naissance: string | null;
  mail: string | null;
  mobile: string | null;
  categorie: AdherentCategorie;
  responsable: string | null;
}

interface FuzzyMatch {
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

function AdherentsPanel({ spelc }: { spelc: string }) {
  const [adherents, setAdherents] = useState<Adherent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filtre, setFiltre] = useState<"all" | AdherentCategorie>("all");
  const [responsableFiltre, setResponsableFiltre] = useState<string>("");

  function refresh() {
    setError(null);
    api
      .get<{ adherents: Adherent[] }>(`/adherents${qs({ spelc })}`)
      .then((r) => setAdherents(r.adherents))
      .catch((err) => setError((err as Error).message));
  }
  useEffect(refresh, [spelc]);

  const responsableOptions = [
    ...new Set((adherents ?? []).map((a) => a.responsable).filter((r): r is string => Boolean(r))),
  ].sort((a, b) => a.localeCompare(b, "fr"));

  const visibles = (adherents ?? [])
    .filter((a) => filtre === "all" || a.categorie === filtre)
    .filter((a) => !responsableFiltre || a.responsable === responsableFiltre);
  const nbAdherents = (adherents ?? []).filter((a) => a.categorie === "adherent").length;
  const nbSympathisants = (adherents ?? []).filter((a) => a.categorie === "sympathisant").length;

  async function upload(file: File, categorie: AdherentCategorie) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("categorie", categorie);
    const res = await api.upload<{ count: number }>("/adherents/upload", fd);
    refresh();
    return `${res.count} ${CATEGORIE_LABELS[categorie].toLowerCase()}(s) importé(s).`;
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FileUploadCard
          title="Import des adhérents"
          subtitle="Fichier CSV ou Excel, 1re ligne = en-têtes. Remplace entièrement la liste « adhérents » précédente pour ce Spelc (sans toucher aux sympathisants). Le nom de naissance est facultatif : il sert uniquement au rapprochement approximatif si le nom actuel ne suffit pas à retrouver la personne dans les émargements (ex. nom d'épouse). La colonne « Responsable » est facultative : elle permet d'attribuer un responsable local du suivi, utilisable comme filtre dans l'onglet Scrutins."
          expectedColumns={["Nom", "Prénom", "Mail", "Numéro de mobile", "Nom de naissance", "Responsable"]}
          accept=".csv,.xlsx"
          onUpload={(file) => upload(file, "adherent")}
        />
        <FileUploadCard
          title="Import des sympathisants"
          subtitle="Même format que l'import des adhérents. Liste distincte : remplace uniquement la liste « sympathisants » précédente pour ce Spelc, sans toucher aux adhérents. Permet de cibler les relances séparément (onglet Relances adhérents)."
          expectedColumns={["Nom", "Prénom", "Mail", "Numéro de mobile", "Nom de naissance", "Responsable"]}
          accept=".csv,.xlsx"
          onUpload={(file) => upload(file, "sympathisant")}
        />
      </div>
      {error && <p className="text-sm text-red-600">Erreur lors du chargement des adhérents : {error}</p>}
      <Card title="Adhérents et sympathisants" subtitle={`${nbAdherents} adhérent(s) · ${nbSympathisants} sympathisant(s)`}>
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-1">
            {(["all", "adherent", "sympathisant"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFiltre(f)}
                className={`rounded px-3 py-1 text-sm font-medium ${
                  filtre === f ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {f === "all" ? "Tous" : CATEGORIE_LABELS[f] + "s"}
              </button>
            ))}
          </div>
          {responsableOptions.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-500">Responsable du suivi</label>
              <select
                className="mt-1 rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                value={responsableFiltre}
                onChange={(e) => setResponsableFiltre(e.target.value)}
              >
                <option value="">Tous</option>
                {responsableOptions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        <div className="max-h-96 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white">
              <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                <th className="py-2 pr-4">Nom</th>
                <th className="px-4 py-2">Nom de naissance</th>
                <th className="px-4 py-2">Prénom</th>
                <th className="px-4 py-2">Mail</th>
                <th className="px-4 py-2">Mobile</th>
                <th className="px-4 py-2">Catégorie</th>
                <th className="px-4 py-2">Responsable</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((a) => (
                <tr key={a.id} className="border-b border-slate-100">
                  <td className="py-1.5 pr-4">{a.nom}</td>
                  <td className="px-4 py-1.5 text-slate-500">{a.nom_naissance ?? "—"}</td>
                  <td className="px-4 py-1.5">{a.prenom}</td>
                  <td className="px-4 py-1.5 text-slate-500">{a.mail ?? "—"}</td>
                  <td className="px-4 py-1.5 text-slate-500">{a.mobile ?? "—"}</td>
                  <td className="px-4 py-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        a.categorie === "adherent" ? "bg-emerald-100 text-emerald-700" : "bg-sky-100 text-sky-700"
                      }`}
                    >
                      {CATEGORIE_LABELS[a.categorie]}
                    </span>
                  </td>
                  <td className="px-4 py-1.5 text-slate-500">{a.responsable ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <FuzzyMatchQueuePanel spelc={spelc} />
      <UnmatchedAdherentsPanel spelc={spelc} />
    </div>
  );
}

/**
 * File de validation des rapprochements approximatifs (nom/prénom proches
 * mais pas identiques) proposés entre un adhérent et une identité des
 * émargements — voir services/fuzzyMatching.ts côté serveur. Une suggestion
 * n'est jamais appliquée toute seule : il faut la valider ou la rejeter
 * explicitement ici.
 */
function FuzzyMatchQueuePanel({ spelc }: { spelc: string }) {
  const [matches, setMatches] = useState<FuzzyMatch[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  function refresh() {
    api.get<{ matches: FuzzyMatch[] }>(`/adherents/fuzzy-matches${qs({ spelc, status: "en_attente" })}`).then((r) => setMatches(r.matches));
  }
  useEffect(refresh, [spelc]);

  async function search() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await api.post<{ created: number; unmatchedExamined: number }>("/adherents/fuzzy-matches/refresh", { spelc });
      setMessage(
        res.created > 0
          ? `${res.created} nouvelle(s) suggestion(s) trouvée(s) (sur ${res.unmatchedExamined} adhérent(s) non retrouvé(s) examiné(s)).`
          : `Aucune nouvelle suggestion (sur ${res.unmatchedExamined} adhérent(s) non retrouvé(s) examiné(s)).`
      );
      refresh();
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function review(id: number, status: "valide" | "rejete") {
    await api.put(`/adherents/fuzzy-matches/${id}`, { status });
    refresh();
  }

  return (
    <Card
      title={`Rapprochements approximatifs à valider (${matches.length})`}
      subtitle="Adhérents non retrouvés par correspondance exacte, mais dont le nom (ou nom de naissance) et le prénom sont très proches d'une personne des émargements — à valider ou rejeter explicitement."
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-60"
          disabled={busy}
          onClick={search}
        >
          {busy ? "Recherche en cours…" : "Rechercher des rapprochements"}
        </button>
        {message && <span className="text-sm text-slate-600">{message}</span>}
      </div>
      <div className="max-h-96 overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-white">
            <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <th className="py-2 pr-4">Adhérent</th>
              <th className="px-4 py-2">Nom de naissance</th>
              <th className="px-4 py-2">Trouvé dans les émargements</th>
              <th className="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {matches.map((m) => (
              <tr key={m.id} className="border-b border-slate-100">
                <td className="py-1.5 pr-4">
                  {m.adherentPrenom} {m.adherentNom}
                </td>
                <td className="px-4 py-1.5 text-slate-500">{m.adherentNomNaissance ?? "—"}</td>
                <td className="px-4 py-1.5 font-medium text-amber-700">
                  {m.candidatePrenom} {m.candidateNom}
                </td>
                <td className="px-4 py-1.5 text-right">
                  <button
                    className="mr-2 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                    onClick={() => review(m.id, "valide")}
                  >
                    Valider
                  </button>
                  <button
                    className="rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100"
                    onClick={() => review(m.id, "rejete")}
                  >
                    Rejeter
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {matches.length === 0 && (
          <p className="py-4 text-sm text-slate-400">Aucun rapprochement en attente. Cliquez sur « Rechercher des rapprochements » pour en chercher.</p>
        )}
      </div>
    </Card>
  );
}

interface UnmatchedAdherent {
  id: number;
  nom: string;
  prenom: string;
  nomNaissance: string | null;
  status: "aucun_candidat" | "ambigu" | "a_rafraichir" | "en_attente" | "valide" | "rejete";
  candidats: string[];
}

const UNMATCHED_STATUS_LABELS: Record<UnmatchedAdherent["status"], string> = {
  aucun_candidat: "Aucun candidat proche",
  ambigu: "Ambigu (plusieurs candidats)",
  a_rafraichir: "Candidat unique (cliquez sur « Rechercher des rapprochements »)",
  en_attente: "En attente de validation",
  valide: "Validé",
  rejete: "Rejeté",
};

/**
 * Détail nommé des adhérents derrière le compteur "adhérent(s) non
 * retrouvé(s) examiné(s)" du panneau ci-dessus — la file de validation ne
 * montre que ceux qui ont exactement un candidat proche ; ce panneau montre
 * aussi pourquoi les autres n'y figurent pas (ambigu, ou aucun candidat).
 * Chargé à la demande (liste potentiellement longue).
 */
function UnmatchedAdherentsPanel({ spelc }: { spelc: string }) {
  const [adherents, setAdherents] = useState<UnmatchedAdherent[] | null>(null);
  const [electeurs, setElecteurs] = useState<{ nom: string; prenom: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"tous" | UnmatchedAdherent["status"]>("tous");
  const [selection, setSelection] = useState<Record<number, string>>({});
  const [associating, setAssociating] = useState<number | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [adherentsRes, electeursRes] = await Promise.all([
        api.get<{ adherents: UnmatchedAdherent[] }>(`/adherents/fuzzy-matches/unmatched${qs({ spelc })}`),
        api.get<{ electeurs: { nom: string; prenom: string }[] }>(`/adherents/electeurs${qs({ spelc })}`),
      ]);
      setAdherents(adherentsRes.adherents);
      setElecteurs(electeursRes.electeurs);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const electeurByLabel = useMemo(() => {
    const map = new Map<string, { nom: string; prenom: string }>();
    for (const e of electeurs) map.set(`${e.prenom} ${e.nom}`, e);
    return map;
  }, [electeurs]);

  async function associer(adherentId: number) {
    const electeur = electeurByLabel.get(selection[adherentId] ?? "");
    if (!electeur) return;
    setAssociating(adherentId);
    try {
      await api.post("/adherents/fuzzy-matches/manual", {
        adherentId,
        candidateNom: electeur.nom,
        candidatePrenom: electeur.prenom,
      });
      await load();
      setSelection((prev) => ({ ...prev, [adherentId]: "" }));
    } finally {
      setAssociating(null);
    }
  }

  const filtered = adherents?.filter((a) => filter === "tous" || a.status === filter) ?? [];

  return (
    <Card
      title="Détail des adhérents non retrouvés"
      subtitle="Qui sont les adhérents sans correspondance exacte dans les émargements, et pourquoi (le cas échéant) aucune suggestion ne leur a été proposée."
    >
      {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
      {adherents === null ? (
        <button
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-60"
          disabled={loading}
          onClick={load}
        >
          {loading ? "Chargement…" : "Afficher le détail"}
        </button>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="text-sm text-slate-600">
              {filtered.length} / {adherents.length} adhérent(s)
            </span>
            <select
              className="rounded-md border border-slate-300 px-2 py-1 text-sm"
              value={filter}
              onChange={(e) => setFilter(e.target.value as "tous" | UnmatchedAdherent["status"])}
            >
              <option value="tous">Tous les statuts</option>
              <option value="aucun_candidat">Aucun candidat proche</option>
              <option value="ambigu">Ambigu</option>
              <option value="a_rafraichir">Candidat unique (à rafraîchir)</option>
              <option value="en_attente">En attente de validation</option>
              <option value="valide">Validé</option>
              <option value="rejete">Rejeté</option>
            </select>
            <button
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-60"
              disabled={loading}
              onClick={load}
            >
              {loading ? "Chargement…" : "Rafraîchir"}
            </button>
          </div>
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                  <th className="py-2 pr-4">Adhérent</th>
                  <th className="px-4 py-2">Nom de naissance</th>
                  <th className="px-4 py-2">Statut</th>
                  <th className="px-4 py-2">Candidat(s) proche(s)</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((a) => (
                  <tr key={a.id} className="border-b border-slate-100">
                    <td className="py-1.5 pr-4">
                      {a.prenom} {a.nom}
                    </td>
                    <td className="px-4 py-1.5 text-slate-500">{a.nomNaissance ?? "—"}</td>
                    <td className="px-4 py-1.5">{UNMATCHED_STATUS_LABELS[a.status]}</td>
                    <td className="px-4 py-1.5">
                      <div className="text-slate-500">{a.candidats.join(", ") || "—"}</div>
                      <div className="mt-1 flex items-center gap-1.5">
                        <input
                          list="electeurs-datalist"
                          className="w-48 rounded-md border border-slate-300 px-2 py-1 text-xs"
                          placeholder="Rapprocher manuellement…"
                          value={selection[a.id] ?? ""}
                          onChange={(e) => setSelection((prev) => ({ ...prev, [a.id]: e.target.value }))}
                        />
                        <button
                          className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                          disabled={associating === a.id || !electeurByLabel.has(selection[a.id] ?? "")}
                          onClick={() => associer(a.id)}
                        >
                          {associating === a.id ? "…" : "Associer"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length === 0 && <p className="py-4 text-sm text-slate-400">Aucun adhérent pour ce filtre.</p>}
          </div>
          <datalist id="electeurs-datalist">
            {electeurs.map((e) => (
              <option key={`${e.nom}|${e.prenom}`} value={`${e.prenom} ${e.nom}`} />
            ))}
          </datalist>
        </>
      )}
    </Card>
  );
}

/** Point de la courbe de suivi des mails : agrégat quotidien calculé côté
 * serveur à partir du suivi par personne (relance_tracking). */
interface RelanceMail {
  date: string;
  total_envoye: number;
  erreurs_envoi: number;
  mails_lus: number;
  liens_clique: number;
}
/** Idem pour la courbe de suivi des SMS. */
interface RelanceSms {
  date: string;
  sms_envoyes: number;
  erreurs_envoi: number;
  sms_delivres: number;
  sms_rejetes: number;
}

interface RelanceTrackingRow {
  id: number;
  created_at: string;
  type: "mail" | "sms";
  campagne_tag: string;
  nom: string;
  prenom: string;
  contact: string;
  test_mode: number;
  clicked: number;
  last_checked_at: string | null;
  error_message: string | null;
  statusLabel: "ok" | "echec" | "en_attente";
}

export interface BrevoPlanEntry {
  type: string;
  credits: number;
  creditsType: string;
}

export function findSmsCredits(plan: BrevoPlanEntry[] | null): number | null {
  return plan?.find((p) => p.type.toLowerCase().includes("sms"))?.credits ?? null;
}

export function findMailCredits(plan: BrevoPlanEntry[] | null): number | null {
  return plan?.find((p) => !p.type.toLowerCase().includes("sms"))?.credits ?? null;
}

/**
 * Popup générique (fond semi-transparent, fermeture au clic dehors ou sur ✕)
 * — aperçu mail/SMS ci-dessous. `wide` pour l'aperçu mail : le corps du mail
 * (wrapEmailHtml) est volontairement en largeur FIXE de 600px (table HTML,
 * pas de CSS responsive — les clients mail comme Outlook l'ignorent), donc
 * la popup doit être assez large pour l'afficher sans ascenseur horizontal.
 */
function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4" onClick={onClose}>
      <div
        className={`max-h-[85vh] w-full overflow-auto rounded-lg bg-white p-6 shadow-lg ${wide ? "max-w-2xl" : "max-w-lg"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <button type="button" className="text-slate-400 hover:text-slate-600" onClick={onClose}>
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function BrevoPanel({ spelc, relanceOnly = false }: { spelc: string; relanceOnly?: boolean }) {
  const [emailTemplate, setEmailTemplate] = useState({ subject: "", body: "" });
  const [smsTemplate, setSmsTemplate] = useState({ body: "" });
  const [emailPreview, setEmailPreview] = useState<{ label: string; subject: string; html: string }[] | null>(null);
  const [emailPreviewIndex, setEmailPreviewIndex] = useState(0);
  const [emailPreviewBusy, setEmailPreviewBusy] = useState(false);
  const [emailPreviewError, setEmailPreviewError] = useState<string | null>(null);
  const [showLexique, setShowLexique] = useState(false);
  const [smsPreview, setSmsPreview] = useState<
    {
      label: string;
      content: string;
      length: number;
      credits: number;
      encoding: "GSM-7" | "UCS-2";
      maxCharsPerSegment: number;
      offendingChars: string[];
    }[]
    | null
  >(null);
  const [smsPreviewIndex, setSmsPreviewIndex] = useState(0);
  const [smsPreviewBusy, setSmsPreviewBusy] = useState(false);
  const [smsPreviewError, setSmsPreviewError] = useState<string | null>(null);
  const [mailRows, setMailRows] = useState<RelanceMail[]>([]);
  const [smsRows, setSmsRows] = useState<RelanceSms[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [plan, setPlan] = useState<BrevoPlanEntry[] | null>(null);
  const [spelcSettings, setSpelcSettings] = useState<{
    socialLinks: SocialLinks;
    testEmail: string | null;
    testMobile: string | null;
  }>({ socialLinks: {}, testEmail: null, testMobile: null });
  const [ownTestEmail, setOwnTestEmail] = useState("");
  const [ownTestMobile, setOwnTestMobile] = useState("");
  const [ownTestSaved, setOwnTestSaved] = useState<string | null>(null);
  const [testMailMsg, setTestMailMsg] = useState<string | null>(null);
  const [testSmsMsg, setTestSmsMsg] = useState<string | null>(null);
  const [emailTemplateMsg, setEmailTemplateMsg] = useState<string | null>(null);
  const [testMailBusy, setTestMailBusy] = useState(false);
  const [testSmsBusy, setTestSmsBusy] = useState(false);
  const [sendMailBusy, setSendMailBusy] = useState(false);
  const [sendSmsBusy, setSendSmsBusy] = useState(false);
  const [confirmSendMail, setConfirmSendMail] = useState(false);
  const [confirmSendSms, setConfirmSendSms] = useState(false);
  const [trackingRows, setTrackingRows] = useState<RelanceTrackingRow[]>([]);
  const [trackingLoadedAt, setTrackingLoadedAt] = useState<Date | null>(null);
  const [trackingChecking, setTrackingChecking] = useState(false);
  const [trackingTypeFilter, setTrackingTypeFilter] = useState<"all" | "mail" | "sms">("all");
  const [trackingClearMsg, setTrackingClearMsg] = useState<string | null>(null);
  // Cible de la campagne : tous les contacts du Spelc, ou une seule des deux
  // listes distinctes (adhérents/sympathisants, voir AdherentsPanel) —
  // demande du 2026-12-19.
  const [categorieCible, setCategorieCible] = useState<"all" | "adherent" | "sympathisant">("all");
  const [preview, setPreview] = useState<{ mailRecipients: number; smsRecipients: number; restantARelancer: number } | null>(
    null
  );
  const [lastImports, setLastImports] = useState<
    { academie: string; degre1D: string | null; degre2D: string | null }[]
  >([]);
  const [smsQuota, setSmsQuota] = useState<{
    quota: number | null;
    used: number;
    remaining: number | null;
    reached: boolean;
  } | null>(null);

  function refreshSmsQuota() {
    api
      .get<{ quota: number | null; used: number; remaining: number | null; reached: boolean }>(
        `/brevo/sms-quota${qs({ spelc })}`
      )
      .then(setSmsQuota)
      .catch(() => setSmsQuota(null));
  }
  useEffect(refreshSmsQuota, [spelc]);

  function reloadTracking() {
    api
      .get<{ rows: RelanceTrackingRow[] }>(`/brevo/relance-tracking${qs({ spelc })}`)
      .then((r) => {
        setTrackingRows(r.rows);
        setTrackingLoadedAt(new Date());
      });
    // Courbes de suivi mails/SMS masquées en mode démo relance-only (voir plus
    // bas) : inutile de les interroger toutes les 60s dans ce cas.
    if (!relanceOnly) {
      api.get<{ rows: RelanceMail[] }>(`/brevo/tracking/mail${qs({ spelc })}`).then((r) => setMailRows(r.rows));
      api.get<{ rows: RelanceSms[] }>(`/brevo/tracking/sms${qs({ spelc })}`).then((r) => setSmsRows(r.rows));
    }
  }
  // Le statut final et les clics n'arrivent jamais au moment de l'envoi
  // (sondage Brevo côté serveur toutes les 5 minutes) : on relit régulièrement
  // pour refléter la dernière valeur connue sans action de l'admin.
  useEffect(() => {
    reloadTracking();
    const id = setInterval(reloadTracking, 60_000);
    return () => clearInterval(id);
  }, [spelc]);

  const filteredTrackingRows =
    trackingTypeFilter === "all" ? trackingRows : trackingRows.filter((r) => r.type === trackingTypeFilter);

  // Une ligne par jour ayant au moins un envoi (mail ou SMS), la plus
  // récente en premier — même données que les deux courbes ci-dessus, en
  // comptages exacts plutôt qu'à lire sur un graphique.
  const dailyCounts = useMemo(() => {
    const byDate = new Map<string, { mail: RelanceMail | null; sms: RelanceSms | null }>();
    for (const m of mailRows) byDate.set(m.date, { mail: m, sms: byDate.get(m.date)?.sms ?? null });
    for (const s of smsRows) byDate.set(s.date, { mail: byDate.get(s.date)?.mail ?? null, sms: s });
    return [...byDate.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [mailRows, smsRows]);

  async function checkTrackingNow() {
    setTrackingChecking(true);
    try {
      await api.post("/brevo/relance-tracking/refresh", { spelc });
      reloadTracking();
    } finally {
      setTrackingChecking(false);
    }
  }

  // Clé API Brevo désormais unique et configurée par l'admin général (onglet
  // "Paramètres") : on se contente de tenter la lecture des crédits, et on
  // affiche simplement pas d'avertissement si elle n'est pas (encore)
  // configurée (réponse en erreur, traitée comme plan=null).
  function refreshCredits() {
    api
      .get<{ plan: BrevoPlanEntry[] }>("/brevo/account")
      .then((res) => setPlan(res.plan))
      .catch(() => setPlan(null));
  }

  function refreshAll() {
    refreshCredits();
    api
      .get<{ academies: { academie: string; degre1D: string | null; degre2D: string | null }[] }>("/brevo/last-imports")
      .then((r) => setLastImports(r.academies))
      .catch(() => setLastImports([]));
    api.get<{ subject: string; body: string }>(`/brevo/templates/email${qs({ spelc })}`).then(setEmailTemplate);
    api.get<{ body: string }>(`/brevo/templates/sms${qs({ spelc })}`).then(setSmsTemplate);
    api
      .get<{
        socialLinks: SocialLinks;
        testEmail: string | null;
        testMobile: string | null;
      }>(`/brevo/spelc-settings${qs({ spelc })}`)
      .then((r) => {
        setSpelcSettings(r);
        setOwnTestEmail(r.testEmail ?? "");
        setOwnTestMobile(r.testMobile ?? "");
      });
  }
  useEffect(refreshAll, [spelc]);

  // Nombre de destinataires réellement ciblés par la campagne — comparé aux
  // crédits Brevo restants pour avertir avant l'envoi plutôt qu'après.
  useEffect(() => {
    api
      .get<{ mailRecipients: number; smsRecipients: number; restantARelancer: number }>(
        `/brevo/campaigns/preview${qs({ categorie: categorieCible === "all" ? undefined : categorieCible })}`
      )
      .then(setPreview)
      .catch(() => setPreview(null));
  }, [spelc, categorieCible]);

  async function sendTestMail() {
    setTestMailBusy(true);
    setTestMailMsg(null);
    try {
      const res = await api.post<{ sent: number; errors: number; errorMessage: string | null }>(
        "/brevo/templates/email/test",
        { spelc, ...emailTemplate }
      );
      setTestMailMsg(res.sent > 0 ? "Mail de test envoyé." : `Échec de l'envoi : ${res.errorMessage ?? "raison inconnue."}`);
    } catch (err) {
      setTestMailMsg((err as Error).message);
    } finally {
      setTestMailBusy(false);
      reloadTracking();
      refreshCredits();
    }
  }

  async function sendTestSms() {
    setTestSmsBusy(true);
    setTestSmsMsg(null);
    try {
      const res = await api.post<{ sent: number; errors: number; errorMessage: string | null }>(
        "/brevo/templates/sms/test",
        { spelc, body: smsTemplate.body }
      );
      setTestSmsMsg(res.sent > 0 ? "SMS de test envoyé." : `Échec de l'envoi : ${res.errorMessage ?? "raison inconnue."}`);
    } catch (err) {
      setTestSmsMsg((err as Error).message);
    } finally {
      setTestSmsBusy(false);
      reloadTracking();
      refreshCredits();
      refreshSmsQuota();
    }
  }

  async function sendMailCampaign() {
    setSendMailBusy(true);
    try {
      // La campagne est envoyée avec le modèle enregistré en base (pas
      // avec le contenu affiché à l'écran) : on l'enregistre d'abord pour
      // que ce qui vient d'être saisi soit bien pris en compte.
      await api.put("/brevo/templates/email", { spelc, ...emailTemplate });
      const res = await api.post<{ sent: number; errors: number; alreadySent: number; total: number }>(
        "/brevo/campaigns/email",
        { categorie: categorieCible === "all" ? undefined : categorieCible }
      );
      setMessage(
        `Mails : ${res.sent}/${res.total} envoyés, ${res.errors} erreurs.` +
          (res.alreadySent > 0 ? ` ${res.alreadySent} déjà relancé(s) aujourd'hui, ignoré(s).` : "")
      );
      reloadTracking();
      refreshCredits();
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setSendMailBusy(false);
    }
  }

  async function sendSmsCampaign() {
    setSendSmsBusy(true);
    try {
      await api.put("/brevo/templates/sms", { spelc, body: smsTemplate.body });
      const res = await api.post<{ sent: number; errors: number; alreadySent: number; total: number; quotaReached: boolean }>(
        "/brevo/campaigns/sms",
        { categorie: categorieCible === "all" ? undefined : categorieCible }
      );
      setMessage(
        `SMS : ${res.sent}/${res.total} envoyés, ${res.errors} erreurs.` +
          (res.alreadySent > 0 ? ` ${res.alreadySent} déjà relancé(s) aujourd'hui, ignoré(s).` : "") +
          (res.quotaReached ? " Plafond de crédits SMS atteint en cours d'envoi : campagne interrompue." : "")
      );
      reloadTracking();
      refreshCredits();
      refreshSmsQuota();
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setSendSmsBusy(false);
    }
  }

  async function previewEmail() {
    setEmailPreviewBusy(true);
    setEmailPreviewError(null);
    try {
      const res = await api.post<{ cases: { label: string; subject: string; html: string }[] }>(
        "/brevo/templates/email/preview",
        { spelc, ...emailTemplate }
      );
      setEmailPreviewIndex(0);
      setEmailPreview(res.cases);
    } catch (err) {
      setEmailPreviewError((err as Error).message);
    } finally {
      setEmailPreviewBusy(false);
    }
  }

  async function previewSms() {
    setSmsPreviewBusy(true);
    setSmsPreviewError(null);
    try {
      const res = await api.post<{
        cases: {
          label: string;
          content: string;
          length: number;
          credits: number;
          encoding: "GSM-7" | "UCS-2";
          maxCharsPerSegment: number;
          offendingChars: string[];
        }[];
      }>("/brevo/templates/sms/preview", { spelc, body: smsTemplate.body });
      setSmsPreviewIndex(0);
      setSmsPreview(res.cases);
    } catch (err) {
      setSmsPreviewError((err as Error).message);
    } finally {
      setSmsPreviewBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card title="Cible de la relance">
        <p className="mb-3 text-sm text-slate-500">
          Choisissez qui est concerné par les compteurs et les campagnes ci-dessous : tous les contacts de ce Spelc,
          ou une seule des deux listes distinctes (voir onglet « Adhérents »).
        </p>
        <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-1">
          {(["all", "adherent", "sympathisant"] as const).map((c) => (
            <button
              key={c}
              onClick={() => setCategorieCible(c)}
              className={`rounded px-3 py-1 text-sm font-medium ${
                categorieCible === c ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {c === "all" ? "Tous" : c === "adherent" ? "Adhérents seuls" : "Sympathisants seuls"}
            </button>
          ))}
        </div>
      </Card>

      <Card title="Adhérents restants à relancer">
        <p className="text-2xl font-semibold text-slate-900">
          {preview ? preview.restantARelancer.toLocaleString("fr-FR") : "—"}
        </p>
        <p className="text-sm text-slate-500">
          {categorieCible === "all"
            ? "Adhérents et sympathisants"
            : categorieCible === "adherent"
              ? "Adhérents seuls"
              : "Sympathisants seuls"}{" "}
          de ce Spelc n'ayant pas encore voté (scrutin national et/ou local), quels que soient leurs coordonnées et
          les réglages d'envoi ci-dessous.
        </p>
        <div className="mt-3 space-y-3 border-t border-slate-100 pt-3 text-sm">
          {lastImports.length === 0 && <p className="text-slate-400">Académie introuvable dans le référentiel.</p>}
          {lastImports.map((a) => (
            <div key={a.academie} className="flex flex-wrap gap-6">
              {lastImports.length > 1 && <p className="w-full font-medium text-slate-600">{a.academie}</p>}
              <div>
                <p className="text-xs font-medium text-slate-500">Dernier import 1er degré</p>
                <p className="text-slate-700">
                  {a.degre1D ? parseSqliteUtc(a.degre1D).toLocaleString("fr-FR") : "Aucun import"}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Dernier import 2nd degré</p>
                <p className="text-slate-700">
                  {a.degre2D ? parseSqliteUtc(a.degre2D).toLocaleString("fr-FR") : "Aucun import"}
                </p>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <AdherentsARelancerCard spelc={spelc} categorie={categorieCible} />

      {!relanceOnly && (
        <SocialLinksEditor
          value={spelcSettings.socialLinks}
          onSave={async (links) => {
            await api.put("/brevo/spelc-settings", { spelc, socialLinks: links });
            setSpelcSettings((s) => ({ ...s, socialLinks: links }));
          }}
        />
      )}

      <Card
        title="Mail / mobile de test de ce Spelc"
        subtitle={relanceOnly ? undefined : "Mail/mobile de test prioritaires sur le réglage global de l'admin général (laisser vide pour l'utiliser)."}
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-500">Mail de test</label>
            <input
              type="email"
              placeholder="moi@exemple.fr"
              className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              value={ownTestEmail}
              onChange={(e) => setOwnTestEmail(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500">Mobile de test</label>
            <input
              type="tel"
              placeholder="06 00 00 00 00"
              className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              value={ownTestMobile}
              onChange={(e) => setOwnTestMobile(e.target.value)}
            />
          </div>
        </div>
        <button
          className="mt-2 rounded-md bg-slate-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-900"
          onClick={async () => {
            await api.put("/brevo/spelc-settings", { spelc, testEmail: ownTestEmail, testMobile: ownTestMobile });
            setSpelcSettings((s) => ({ ...s, testEmail: ownTestEmail, testMobile: ownTestMobile }));
            setOwnTestSaved("Enregistré.");
            setTimeout(() => setOwnTestSaved(null), 2000);
          }}
        >
          Enregistrer
        </button>
        {ownTestSaved && <span className="ml-2 text-sm text-emerald-600">{ownTestSaved}</span>}
      </Card>

      <p className="text-sm text-slate-600">
        {relanceOnly ? (
          <>
            Pour vos mails comme pour vos SMS de relance, vous pouvez recharger votre modèle enregistré (bouton
            « Charger le modèle »), et personnaliser le contenu avec des champs dynamiques ({"{{nom}}"},{" "}
            {"{{prenom}}"}) comme dans un publipostage.
          </>
        ) : (
          <>
            Pour vos mails comme pour vos SMS de relance, vous pouvez : recharger votre modèle enregistré (bouton
            « Charger le modèle »), et personnaliser le contenu avec des champs dynamiques ({"{{nom}}"},{" "}
            {"{{prenom}}"}, statut de vote, logos…) comme dans un publipostage.
          </>
        )}
      </p>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card
          title="Modèle de mail de relance"
          subtitle={
            relanceOnly
              ? "Champs : {{nom}} {{prenom}}"
              : "Champs : {{nom}} {{prenom}} {{scrutin_local}} · {{CCMMEP_non_votant}} {{scrutin_local_non_votant}} · " +
                "{{logo_spelc}} {{logo_rugby}} {{reseaux_sociaux}} · {{#if expr}}…{{else}}…{{/if}} avec expr combinant and/or/not(...), ex. " +
                "\"CCMMEP_non_votant and not(scrutin_local_non_votant)\""
          }
        >
          <div className="mb-2 flex gap-2">
            <button
              type="button"
              className="rounded-md border border-blue-300 px-3 py-1.5 text-sm text-blue-700 hover:bg-blue-50"
              onClick={() =>
                api.get<{ subject: string; body: string }>(`/brevo/templates/email${qs({ spelc })}`).then(setEmailTemplate)
              }
            >
              Charger le modèle
            </button>
            <button
              type="button"
              className="rounded-md border border-blue-300 px-3 py-1.5 text-sm text-blue-700 hover:bg-blue-50"
              onClick={async () => {
                setEmailTemplateMsg(null);
                try {
                  await api.put("/brevo/templates/email", { spelc, ...emailTemplate });
                  setEmailTemplateMsg("Modèle enregistré.");
                } catch (err) {
                  setEmailTemplateMsg((err as Error).message);
                }
              }}
            >
              Enregistrer comme modèle
            </button>
            <button
              type="button"
              className="rounded-md border border-blue-300 px-3 py-1.5 text-sm text-blue-700 hover:bg-blue-50 disabled:opacity-60"
              disabled={emailPreviewBusy}
              onClick={previewEmail}
            >
              {emailPreviewBusy ? "Aperçu…" : "Aperçu"}
            </button>
            <button
              type="button"
              className="rounded-md border border-blue-300 px-3 py-1.5 text-sm text-blue-700 hover:bg-blue-50"
              onClick={() => setShowLexique(true)}
            >
              Lexique des champs dynamiques
            </button>
            {emailTemplateMsg && <span className="self-center text-sm text-slate-600">{emailTemplateMsg}</span>}
          </div>
          <input
            className="mb-2 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            placeholder="Objet du mail"
            value={emailTemplate.subject}
            onChange={(e) => setEmailTemplate({ ...emailTemplate, subject: e.target.value })}
          />
          <textarea
            className="h-40 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            placeholder="Bonjour {{prenom}}, ..."
            value={emailTemplate.body}
            onChange={(e) => setEmailTemplate({ ...emailTemplate, body: e.target.value })}
          />
        </Card>
        <Card
          title="Modèle de SMS de relance"
          subtitle={relanceOnly ? "Mêmes champs que le mail : {{nom}} {{prenom}}" : "Mêmes champs que le mail : {{nom}} {{prenom}} {{scrutin_local}} · {{CCMMEP_non_votant}} {{scrutin_local_non_votant}}"}
        >
          <div className="mb-2 flex gap-2">
            <button
              type="button"
              className="rounded-md border border-blue-300 px-3 py-1.5 text-sm text-blue-700 hover:bg-blue-50 disabled:opacity-60"
              disabled={smsPreviewBusy}
              onClick={previewSms}
            >
              {smsPreviewBusy ? "Aperçu…" : "Aperçu"}
            </button>
          </div>
          <textarea
            className="h-40 w-full cursor-not-allowed rounded-md border border-slate-300 bg-slate-50 px-2 py-1.5 text-sm text-slate-600"
            placeholder="{{prenom}}, pensez à voter au {{scrutin}} avant le 10/12."
            value={smsTemplate.body}
            readOnly
          />
        </Card>
      </div>

      {emailPreview && (
        <Modal title="Aperçu du mail" onClose={() => setEmailPreview(null)} wide>
          {emailPreview.length > 1 && (
            <div className="mb-3 flex items-center justify-between gap-2 rounded-md bg-slate-50 px-2 py-1.5">
              <button
                type="button"
                className="rounded px-2 py-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                disabled={emailPreviewIndex === 0}
                onClick={() => setEmailPreviewIndex((i) => Math.max(0, i - 1))}
                aria-label="Cas précédent"
              >
                ←
              </button>
              <p className="text-center text-xs font-medium text-slate-600">{emailPreview[emailPreviewIndex].label}</p>
              <button
                type="button"
                className="rounded px-2 py-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                disabled={emailPreviewIndex === emailPreview.length - 1}
                onClick={() => setEmailPreviewIndex((i) => Math.min(emailPreview.length - 1, i + 1))}
                aria-label="Cas suivant"
              >
                →
              </button>
            </div>
          )}
          <p className="mb-2 text-sm font-medium text-slate-700">Objet : {emailPreview[emailPreviewIndex].subject}</p>
          <div
            className="rounded-md border border-slate-200"
            dangerouslySetInnerHTML={{ __html: emailPreview[emailPreviewIndex].html }}
          />
        </Modal>
      )}
      {emailPreviewError && (
        <Modal title="Aperçu du mail" onClose={() => setEmailPreviewError(null)}>
          <p className="text-sm text-red-600">{emailPreviewError}</p>
        </Modal>
      )}
      {smsPreview && (
        <Modal title="Aperçu du SMS (pire cas de facturation)" onClose={() => setSmsPreview(null)}>
          {smsPreview.length > 1 && (
            <div className="mb-3 flex items-center justify-between gap-2 rounded-md bg-slate-50 px-2 py-1.5">
              <button
                type="button"
                className="rounded px-2 py-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                disabled={smsPreviewIndex === 0}
                onClick={() => setSmsPreviewIndex((i) => Math.max(0, i - 1))}
                aria-label="Cas précédent"
              >
                ←
              </button>
              <p className="text-center text-xs font-medium text-slate-600">{smsPreview[smsPreviewIndex].label}</p>
              <button
                type="button"
                className="rounded px-2 py-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                disabled={smsPreviewIndex === smsPreview.length - 1}
                onClick={() => setSmsPreviewIndex((i) => Math.min(smsPreview.length - 1, i + 1))}
                aria-label="Cas suivant"
              >
                →
              </button>
            </div>
          )}
          <p className="whitespace-pre-line rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
            {smsPreview[smsPreviewIndex].content}
          </p>
          <p className="mt-3 text-sm text-slate-600">
            Longueur : {smsPreview[smsPreviewIndex].length} / {smsPreview[smsPreviewIndex].maxCharsPerSegment} caractères
            (encodage {smsPreview[smsPreviewIndex].encoding})
            <br />
            Crédits SMS Brevo estimés : {smsPreview[smsPreviewIndex].credits}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Estimation d'après le nombre de segments (GSM-7/UCS-2) — Brevo peut facturer davantage selon le pays de
            destination ou le type d'expéditeur (alphanumérique vs numérique), des règles qu'il ne documente pas
            publiquement. Après un envoi réel ou un « SMS de test », le nombre de crédits effectivement facturé par
            Brevo est utilisé à la place de cette estimation (plafond SMS du Spelc, historique des relances).
          </p>
          {smsPreview[smsPreviewIndex].encoding === "UCS-2" && (
            <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
              Ce message est encodé en UCS-2 (70 caractères par SMS au lieu de 160 en encodage standard GSM-7), à cause
              {smsPreview[smsPreviewIndex].offendingChars.length > 1 ? " des caractères " : " du caractère "}
              {smsPreview[smsPreviewIndex].offendingChars.map((c, i) => (
                <code key={i} className="mx-0.5 rounded bg-amber-100 px-1 font-mono">
                  {c === " " ? "␣" : c}
                </code>
              ))}
              — souvent une apostrophe ou un guillemet typographique (’ “ ”) au lieu d'une apostrophe droite ('), ou un
              tiret cadratin (—) au lieu d'un tiret simple (-). Un message plus court mais en UCS-2 peut ainsi coûter
              plus de crédits qu'un message plus long resté en GSM-7.
            </p>
          )}
        </Modal>
      )}
      {smsPreviewError && (
        <Modal title="Aperçu du SMS" onClose={() => setSmsPreviewError(null)}>
          <p className="text-sm text-red-600">{smsPreviewError}</p>
        </Modal>
      )}
      {showLexique && (
        <Modal title="Lexique des champs dynamiques" onClose={() => setShowLexique(false)} wide>
          <dl className="space-y-3 text-sm">
            {(relanceOnly
              ? [
                  { field: "{{nom}}", desc: "Nom de famille de l'adhérent." },
                  { field: "{{prenom}}", desc: "Prénom de l'adhérent." },
                ]
              : [
                  { field: "{{nom}}", desc: "Nom de famille de l'adhérent." },
                  { field: "{{prenom}}", desc: "Prénom de l'adhérent." },
                  { field: "{{scrutin_local}}", desc: "Type du scrutin local de l'électeur (CCMI, CCMA, CCMD, CCML1D, CCML2D…), tel qu'indiqué dans le fichier d'émargement de son académie." },
                  {
                    field: "{{CCMMEP_non_votant}}",
                    desc: "Vrai si l'électeur est inscrit au scrutin national CCMMEP et n'y a pas encore voté. À utiliser dans une condition {{#if ...}} (voir plus bas) — n'affiche rien par lui-même.",
                  },
                  {
                    field: "{{scrutin_local_non_votant}}",
                    desc: "Vrai si l'électeur est inscrit au scrutin local de son académie et n'y a pas encore voté. Même usage que ci-dessus.",
                  },
                  { field: "{{logo_spelc}}", desc: "Insère le logo du Spelc (image fixe, 250×250), centré en haut du mail." },
                  { field: "{{logo_rugby}}", desc: "Insère la bannière de campagne nationale (image fixe, pleine largeur)." },
                  {
                    field: "{{reseaux_sociaux}}",
                    desc: "Insère les icônes des réseaux sociaux configurés pour ce Spelc (ceux cochés avec une adresse renseignée), en pied de mail.",
                  },
                  {
                    field: "{{lien_desinscription}}",
                    desc: "Insère le lien de désinscription : un clic désinscrit définitivement ce contact des relances, mail ET SMS (voir la carte Désinscriptions).",
                  },
                  {
                    field: "{{#if expression}}…{{else}}…{{/if}}",
                    desc: "Affiche un contenu différent selon une condition. L'expression peut combiner CCMMEP_non_votant et scrutin_local_non_votant avec and / or / not(...), ex. \"CCMMEP_non_votant and not(scrutin_local_non_votant)\". Le bloc {{else}} est facultatif.",
                  },
                ]
            ).map((item) => (
              <div key={item.field}>
                <dt className="font-mono text-xs font-semibold text-slate-800">{item.field}</dt>
                <dd className="mt-0.5 text-slate-600">{item.desc}</dd>
              </div>
            ))}
          </dl>
          {!relanceOnly && (
            <p className="mt-3 text-xs text-slate-400">Le modèle de SMS utilise les mêmes champs (hors logos et réseaux sociaux, sans effet en SMS) ; il est en lecture seule.</p>
          )}
        </Modal>
      )}

      {confirmSendMail && (
        <Modal title="Confirmer l'envoi des mails" onClose={() => setConfirmSendMail(false)}>
          <p className="text-sm text-slate-700">
            Vous vous apprêtez à envoyer {preview?.mailRecipients ?? "?"} mail(s). Confirmez-vous l'envoi ?
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              onClick={() => setConfirmSendMail(false)}
            >
              Non
            </button>
            <button
              className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
              onClick={() => {
                setConfirmSendMail(false);
                sendMailCampaign();
              }}
            >
              Oui
            </button>
          </div>
        </Modal>
      )}

      {confirmSendSms && (
        <Modal title="Confirmer l'envoi des SMS" onClose={() => setConfirmSendSms(false)}>
          <p className="text-sm text-slate-700">
            Vous vous apprêtez à envoyer {preview?.smsRecipients ?? "?"} SMS. Confirmez-vous l'envoi ?
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              onClick={() => setConfirmSendSms(false)}
            >
              Non
            </button>
            <button
              className="rounded-md bg-slate-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-900"
              onClick={() => {
                setConfirmSendSms(false);
                sendSmsCampaign();
              }}
            >
              Oui
            </button>
          </div>
        </Modal>
      )}

      <Card
        title="Envoyer une campagne de relance"
        subtitle="Ciblage : adhérents non-votants au scrutin local. Le tag de campagne est généré automatiquement (relance-mail-AAAA-MM-JJ-<Spelc> / relance-SMS-AAAA-MM-JJ-<Spelc>)."
      >
        {(() => {
          // Masqué pendant qu'un résultat de mail/SMS de test est affiché :
          // ce bandeau concerne les crédits nécessaires à la VRAIE campagne
          // (tous les adhérents non-votants), sans rapport avec l'envoi d'un
          // simple mail/SMS de test — mais son rafraîchissement des crédits
          // (voir sendTestMail/sendTestSms) pouvait le faire apparaître au
          // même moment, laissant croire qu'il parlait du test.
          if (testMailMsg || testSmsMsg) return null;
          if (!preview || !plan) return null;
          const mailCredits = findMailCredits(plan);
          const smsCredits = findSmsCredits(plan);
          const warnings: string[] = [];
          if (mailCredits !== null && preview.mailRecipients > mailCredits) {
            warnings.push(
              `Mail : ${preview.mailRecipients} destinataire(s) ciblé(s) avec les réglages actuels, mais seulement ${mailCredits.toLocaleString("fr-FR")} crédit(s) mail restant(s).`
            );
          }
          if (smsCredits !== null && preview.smsRecipients > smsCredits) {
            warnings.push(
              `SMS : ${preview.smsRecipients} destinataire(s) ciblé(s) avec les réglages actuels, mais seulement ${smsCredits.toLocaleString("fr-FR")} crédit(s) SMS restant(s).`
            );
          }
          if (warnings.length === 0) return null;
          return (
            <div className="mt-2 space-y-1 rounded-md border border-red-200 bg-red-50 px-3 py-2">
              {warnings.map((w) => (
                <p key={w} className="text-sm text-red-700">
                  Crédit insuffisant — {w} Rachetez des crédits avant l'envoi.
                </p>
              ))}
            </div>
          );
        })()}

        {smsQuota?.quota != null && (
          <div
            className={`mt-2 rounded-md border px-3 py-2 text-sm ${
              smsQuota.reached ? "border-red-200 bg-red-50 text-red-700" : "border-slate-200 bg-slate-50 text-slate-600"
            }`}
          >
            Plafond de crédits SMS de ce Spelc : {smsQuota.used.toLocaleString("fr-FR")} /{" "}
            {smsQuota.quota.toLocaleString("fr-FR")} crédits utilisés
            {smsQuota.reached
              ? " — plafond atteint, plus aucun envoi SMS possible pour ce Spelc."
              : ` (${smsQuota.remaining!.toLocaleString("fr-FR")} restant(s)).`}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
            disabled={sendMailBusy}
            onClick={() => setConfirmSendMail(true)}
          >
            {sendMailBusy ? "Envoi…" : "Envoyer les mails"}
          </button>
          <button
            className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            disabled={testMailBusy}
            onClick={sendTestMail}
          >
            {testMailBusy ? "Envoi…" : "Mail de test"}
          </button>
          <button
            className="rounded-md bg-slate-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-900 disabled:opacity-60"
            disabled={SMS_SENDING_TEMPORARILY_DISABLED || sendSmsBusy || Boolean(smsQuota?.reached)}
            title={SMS_SENDING_TEMPORARILY_DISABLED ? SMS_SENDING_DISABLED_REASON : undefined}
            onClick={() => setConfirmSendSms(true)}
          >
            {sendSmsBusy ? "Envoi…" : "Envoyer les SMS"}
          </button>
          <button
            className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            disabled={SMS_SENDING_TEMPORARILY_DISABLED || testSmsBusy || Boolean(smsQuota?.reached)}
            title={SMS_SENDING_TEMPORARILY_DISABLED ? SMS_SENDING_DISABLED_REASON : undefined}
            onClick={sendTestSms}
          >
            {testSmsBusy ? "Envoi…" : "SMS de test"}
          </button>
        </div>
        {message && <p className="mt-2 text-sm text-slate-600">{message}</p>}
        {testMailMsg && <p className="mt-1 text-sm text-slate-600">{testMailMsg}</p>}
        {testSmsMsg && <p className="mt-1 text-sm text-slate-600">{testSmsMsg}</p>}
      </Card>

      {!relanceOnly && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card title="Courbe de suivi des mails">
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={mailRows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="total_envoye" name="Envoyés" stroke={CATEGORICAL[0]} strokeWidth={2} />
                  <Line type="monotone" dataKey="mails_lus" name="Lus" stroke={CATEGORICAL[4]} strokeWidth={2} />
                  <Line type="monotone" dataKey="liens_clique" name="Cliqués" stroke={CATEGORICAL[2]} strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card title="Courbe de suivi des SMS">
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={smsRows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="sms_envoyes" name="Envoyés" stroke={CATEGORICAL[0]} strokeWidth={2} />
                  <Line type="monotone" dataKey="sms_delivres" name="Délivrés" stroke={CATEGORICAL[4]} strokeWidth={2} />
                  <Line type="monotone" dataKey="sms_rejetes" name="Rejetés" stroke={CATEGORICAL[3]} strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}

      {!relanceOnly && dailyCounts.length > 0 && (
        <Card title="Comptages par journée">
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                  <th className="py-1.5 pr-2">Date</th>
                  <th className="px-2 text-right">Mails envoyés</th>
                  <th className="px-2 text-right">Mails erreurs</th>
                  <th className="px-2 text-right">Mails lus</th>
                  <th className="px-2 text-right">Mails cliqués</th>
                  <th className="px-2 text-right">SMS envoyés</th>
                  <th className="px-2 text-right">SMS erreurs</th>
                  <th className="px-2 text-right">SMS délivrés</th>
                  <th className="px-2 text-right">SMS rejetés</th>
                </tr>
              </thead>
              <tbody>
                {dailyCounts.map(([date, { mail, sms }]) => (
                  <tr key={date} className="border-b border-slate-100">
                    <td className="py-1.5 pr-2 font-medium text-slate-700">{date}</td>
                    <td className="px-2 text-right">{mail?.total_envoye ?? "–"}</td>
                    <td className="px-2 text-right">{mail?.erreurs_envoi ?? "–"}</td>
                    <td className="px-2 text-right">{mail?.mails_lus ?? "–"}</td>
                    <td className="px-2 text-right">{mail?.liens_clique ?? "–"}</td>
                    <td className="px-2 text-right">{sms?.sms_envoyes ?? "–"}</td>
                    <td className="px-2 text-right">{sms?.erreurs_envoi ?? "–"}</td>
                    <td className="px-2 text-right">{sms?.sms_delivres ?? "–"}</td>
                    <td className="px-2 text-right">{sms?.sms_rejetes ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card
        title="Suivi détaillé des relances, par personne"
        subtitle={`${filteredTrackingRows.length} envois récents${
          trackingLoadedAt ? ` · dernière mise à jour ${trackingLoadedAt.toLocaleTimeString("fr-FR")}` : ""
        }`}
      >
        <div className="mb-2 flex flex-wrap items-center gap-2">
          {(["all", "mail", "sms"] as const).map((type) => (
            <button
              key={type}
              type="button"
              className={`rounded-md border px-3 py-1.5 text-sm ${
                trackingTypeFilter === type
                  ? "border-slate-800 bg-slate-800 text-white"
                  : "border-slate-300 text-slate-600 hover:bg-slate-100"
              }`}
              onClick={() => setTrackingTypeFilter(type)}
            >
              {type === "all" ? "Tous" : type === "mail" ? "Mail" : "SMS"}
            </button>
          ))}
          <button
            type="button"
            className="rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50"
            onClick={async () => {
              if (!window.confirm("Effacer tout le suivi détaillé des relances de ce Spelc ? Cette action est irréversible.")) return;
              setTrackingClearMsg(null);
              try {
                const res = await api.delete<{ deleted: number }>(`/brevo/relance-tracking${qs({ spelc })}`);
                setTrackingClearMsg(`Suivi effacé (${res.deleted} ligne(s) supprimée(s)).`);
                reloadTracking();
              } catch (err) {
                setTrackingClearMsg((err as Error).message);
              }
            }}
          >
            Effacer le suivi
          </button>
          {trackingClearMsg && <span className="text-sm text-slate-600">{trackingClearMsg}</span>}
        </div>
        {!relanceOnly && (
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100"
              onClick={reloadTracking}
            >
              Actualiser
            </button>
            <button
              type="button"
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-60"
              disabled={trackingChecking}
              onClick={checkTrackingNow}
              title="Interroge Brevo maintenant pour les statuts et clics en attente, au lieu d'attendre le prochain sondage automatique (toutes les 5 minutes)."
            >
              {trackingChecking ? "Vérification…" : "Vérifier les statuts Brevo"}
            </button>
            <span className="text-xs text-slate-400">
              Le statut final et les clics ne sont jamais immédiats : mis à jour automatiquement toutes les 5 minutes.
            </span>
          </div>
        )}
        <div className="max-h-96 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white">
              <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                <th className="py-2 pr-4">Horodatage</th>
                <th className="px-4 py-2">Type</th>
                <th className="px-4 py-2">Campagne</th>
                <th className="px-4 py-2">Nom</th>
                <th className="px-4 py-2">Prénom</th>
                <th className="px-4 py-2">Contact</th>
                <th className="px-4 py-2">Statut</th>
                <th className="px-4 py-2">Clic</th>
              </tr>
            </thead>
            <tbody>
              {filteredTrackingRows.map((r) => (
                <tr key={r.id} className="border-b border-slate-100">
                  <td className="py-1.5 pr-4 text-slate-500">{parseSqliteUtc(r.created_at).toLocaleString("fr-FR")}</td>
                  <td className="px-4 py-1.5">
                    {r.type === "mail" ? "Mail" : "SMS"}
                    {Boolean(r.test_mode) && (
                      <span className="ml-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-xs text-amber-700">test</span>
                    )}
                  </td>
                  <td className="px-4 py-1.5 text-slate-500">{r.campagne_tag}</td>
                  <td className="px-4 py-1.5">{r.nom}</td>
                  <td className="px-4 py-1.5">{r.prenom}</td>
                  <td className="px-4 py-1.5 text-slate-500">{r.contact}</td>
                  <td className="px-4 py-1.5">
                    {r.statusLabel === "ok" ? (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-700">OK</span>
                    ) : (
                      <span
                        className="cursor-help rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-700"
                        title={r.error_message ?? "Échec de l'envoi (raison non disponible)."}
                      >
                        Échec
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-1.5">
                    {r.type === "sms" ? (
                      <span className="text-xs text-slate-300">—</span>
                    ) : r.clicked ? (
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs text-indigo-700">Oui</span>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">Non</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filteredTrackingRows.length === 0 && (
            <p className="py-4 text-sm text-slate-400">
              {trackingRows.length === 0 ? "Aucune relance envoyée pour le moment." : "Aucune relance de ce type."}
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}

interface RelanceRecipient {
  nom: string;
  prenom: string;
  etablissement: string | null;
  mail: string | null;
  mobile: string | null;
  ccmmepNonVotant: boolean;
  localNonVotant: boolean;
  degreLocal: "1D" | "2D" | null;
  responsable: string | null;
}

type RelanceSortKey = "nom" | "etablissement";
type ScrutinFilter = "ccmmep" | "1D" | "2D";
const SCRUTIN_FILTER_LABELS: Record<ScrutinFilter, string> = {
  ccmmep: "CCMMEP",
  "1D": "1er degré",
  "2D": "2ème degré",
};

/**
 * Détail nommé, triable et filtrable des adhérents restant à relancer (même
 * périmètre que le compteur de la carte "Adhérents restants à relancer"
 * ci-dessus — voir needsRelance côté serveur) : pour retrouver une personne
 * précise dans la liste plutôt qu'un simple total.
 */
function AdherentsARelancerCard({ spelc, categorie }: { spelc: string; categorie: "all" | "adherent" | "sympathisant" }) {
  const [recipients, setRecipients] = useState<RelanceRecipient[]>([]);
  const [search, setSearch] = useState("");
  const [responsableFiltre, setResponsableFiltre] = useState("");
  const [scrutinFilters, setScrutinFilters] = useState<Set<ScrutinFilter>>(new Set(["ccmmep", "1D", "2D"]));
  const [sortKey, setSortKey] = useState<RelanceSortKey>("nom");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [exporting, setExporting] = useState(false);

  function toggleScrutinFilter(f: ScrutinFilter) {
    setScrutinFilters((prev) => {
      const next = new Set(prev);
      if (next.has(f)) next.delete(f);
      else next.add(f);
      return next;
    });
  }

  function matchesScrutinFilters(r: RelanceRecipient): boolean {
    return (
      (scrutinFilters.has("ccmmep") && r.ccmmepNonVotant) ||
      (scrutinFilters.has("1D") && r.localNonVotant && r.degreLocal === "1D") ||
      (scrutinFilters.has("2D") && r.localNonVotant && r.degreLocal === "2D")
    );
  }

  useEffect(() => {
    api
      .get<{ recipients: RelanceRecipient[] }>(
        `/brevo/campaigns/recipients${qs({ spelc, categorie: categorie === "all" ? undefined : categorie })}`
      )
      .then((r) => setRecipients(r.recipients));
  }, [spelc, categorie]);

  function toggleSort(key: RelanceSortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  const responsableOptions = [
    ...new Set(recipients.map((r) => r.responsable).filter((r): r is string => Boolean(r))),
  ].sort((a, b) => a.localeCompare(b, "fr"));

  const searchLower = search.trim().toLowerCase();
  const filtered = recipients
    .filter(matchesScrutinFilters)
    .filter((r) => !responsableFiltre || r.responsable === responsableFiltre)
    .filter((r) => !searchLower || `${r.nom} ${r.prenom}`.toLowerCase().includes(searchLower))
    .sort((a, b) => {
      const dir = sortDir === "asc" ? 1 : -1;
      if (sortKey === "nom") return a.nom.localeCompare(b.nom, "fr") * dir;
      return (a.etablissement ?? "").localeCompare(b.etablissement ?? "", "fr") * dir;
    });

  async function handleExport() {
    setExporting(true);
    try {
      const filename = `adherents-a-relancer-${spelc.replace(/[^a-zA-Z0-9]+/g, "-")}.xlsx`;
      await api.download("/stats/table-export", filename, {
        filename,
        sheetName: "Adhérents à relancer",
        headers: ["Nom", "Prénom", "Établissement", "Email", "Mobile", "Responsable"],
        rows: filtered.map((r) => [r.nom, r.prenom, r.etablissement ?? "", r.mail ?? "", r.mobile ?? "", r.responsable ?? ""]),
      });
    } finally {
      setExporting(false);
    }
  }

  function SortableHeader({ k, label, className }: { k: RelanceSortKey; label: string; className?: string }) {
    return (
      <th className={`cursor-pointer select-none py-2 hover:text-slate-700 ${className ?? "px-4"}`} onClick={() => toggleSort(k)}>
        {label}
        <span className={`ml-1 ${sortKey === k ? "text-slate-400" : "text-slate-300"}`}>
          {sortKey === k ? (sortDir === "asc" ? "▲" : "▼") : "⇅"}
        </span>
      </th>
    );
  }

  return (
    <Card title="Adhérents à relancer" subtitle={`${filtered.length} / ${recipients.length} adhérent(s)`}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="text"
          placeholder="Rechercher un adhérent (nom, prénom)…"
          className="w-full max-w-sm rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-1">
          {(["ccmmep", "1D", "2D"] as ScrutinFilter[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => toggleScrutinFilter(f)}
              className={`rounded px-3 py-1 text-sm font-medium ${
                scrutinFilters.has(f) ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {SCRUTIN_FILTER_LABELS[f]}
            </button>
          ))}
        </div>
        {responsableOptions.length > 0 && (
          <select
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            value={responsableFiltre}
            onChange={(e) => setResponsableFiltre(e.target.value)}
          >
            <option value="">Tous les responsables</option>
            {responsableOptions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          disabled={exporting || filtered.length === 0}
          onClick={handleExport}
          className="ml-auto rounded-md border border-blue-300 px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {exporting ? "Export…" : "Export Excel"}
        </button>
      </div>
      <div className="max-h-96 overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-white">
            <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <SortableHeader k="nom" label="Nom" className="pr-4" />
              <th className="px-4 py-2">Prénom</th>
              <SortableHeader k="etablissement" label="Établissement" />
              <th className="px-4 py-2">Email</th>
              <th className="px-4 py-2">Mobile</th>
              <th className="px-4 py-2">Responsable</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r, i) => (
              <tr key={`${r.nom}|${r.prenom}|${i}`} className="border-b border-slate-100">
                <td className="py-1.5 pr-4">{r.nom}</td>
                <td className="px-4 py-1.5">{r.prenom}</td>
                <td className="px-4 py-1.5 text-slate-500">{r.etablissement ?? "—"}</td>
                <td className="px-4 py-1.5 text-slate-500">{r.mail ?? "—"}</td>
                <td className="px-4 py-1.5 text-slate-500">{r.mobile ?? "—"}</td>
                <td className="px-4 py-1.5 text-slate-500">{r.responsable ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {recipients.length === 0 && <p className="py-4 text-sm text-slate-400">Aucun adhérent à relancer.</p>}
        {recipients.length > 0 && filtered.length === 0 && <p className="py-4 text-sm text-slate-400">Aucun résultat.</p>}
      </div>
    </Card>
  );
}
