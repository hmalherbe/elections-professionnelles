import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CamembertCard } from "../components/CamembertCard";
import { Card } from "../components/Card";
import { Ccm2022MapPanel } from "../components/Ccm2022MapPanel";
import { Ccm2026MapPanel } from "../components/Ccm2026MapPanel";
import { Ccm2022vs2026ComparisonPanel } from "../components/Ccm2022vs2026ComparisonPanel";
import { MessagerieCenter } from "../components/MessagerieCenter";
import { CourbeCard } from "../components/CourbeCard";
import { DocumentCenter } from "../components/DocumentCenter";
import { FileUploadCard } from "../components/FileUploadCard";
import { ParticipationMapPanel } from "../components/ParticipationMapPanel";
import { PivotTree } from "../components/PivotTree";
import { ScrutinsTab } from "../components/ScrutinsTab";
import { findMailCredits, findSmsCredits, type BrevoPlanEntry } from "./AdminSpelcDashboard";
import { api, qs } from "../lib/api";
import { CATEGORICAL, COLOR_NON_VOTANT, COLOR_VOTANT } from "../lib/colors";
import { CCM_2022_ACADEMIE_MAP } from "../data/ccm2022AcademieMap";
import { totalVotesNational2022 } from "../lib/ccm2022";
import { parseSqliteUtc } from "../lib/date";
import { MESSAGERIE_ROLES, NATIONAL_MESSAGERIE_ROLES, NOTIFICATION_CHANNEL_LABELS, ROLE_LABELS } from "../lib/types";
import type {
  AcademieNode,
  AcademieScrutin,
  AdherentsImportStatusRow,
  AdminStatsAvancees,
  CourbePoint,
  ImportRecord,
  ManagedUser,
  RelanceDailyPoint,
  Role,
  SmsQuotaDetailRow,
} from "../lib/types";

const TABS = [
  "Descriptif applicatif",
  "Vue générale",
  "Vue nationale",
  "Résultats CCM 2022",
  "Résultats CCM 2026",
  "Comparaison 2022-2026",
  "Scrutins",
  "Imports",
  "Electeurs académiques",
  "Statistiques relances",
  "Statistiques avancées",
  "Utilisateurs",
  "Adhérents",
  "Référentiels",
  "Centre de dépôt et de partage de documents",
  "Centre de messagerie",
  "Paramètres",
] as const;
type Tab = (typeof TABS)[number];

export function AdminGeneralDashboard() {
  const [tab, setTab] = useState<Tab>("Vue nationale");

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${
              tab === t ? "bg-slate-900 text-white" : "bg-white text-slate-600 hover:bg-slate-100"
            } border border-slate-200`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "Descriptif applicatif" && <DescriptifApplicatifTab />}
      {tab === "Vue générale" && <VueGenerale />}
      {tab === "Vue nationale" && <VueNationale />}
      {tab === "Résultats CCM 2022" && <Ccm2022MapPanel />}
      {tab === "Résultats CCM 2026" && <Ccm2026MapPanel />}
      {tab === "Comparaison 2022-2026" && <Ccm2022vs2026ComparisonPanel />}
      {tab === "Scrutins" && <ScrutinsTab scope="national" />}
      {tab === "Imports" && <ImportsPanel />}
      {tab === "Electeurs académiques" && <ElecteursAcademiquesPanel />}
      {tab === "Statistiques relances" && <StatistiquesRelancesPanel />}
      {tab === "Statistiques avancées" && <StatistiquesAvanceesPanel />}
      {tab === "Utilisateurs" && <UsersPanel />}
      {tab === "Adhérents" && <AdherentsAdminPanel />}
      {tab === "Référentiels" && <ReferentielsPanel />}
      {tab === "Centre de dépôt et de partage de documents" && <DocumentCenter />}
      {tab === "Centre de messagerie" && <MessagerieCenter />}
      {tab === "Paramètres" && <ParametresPanel />}
    </div>
  );
}

/**
 * Clé API Brevo unique, partagée par tous les syndicats adhérents pour
 * leurs campagnes de relance mail/SMS (voir services/brevo.ts côté
 * backend) — remplace l'ancienne clé configurée individuellement par
 * chaque admin Spelc.
 */
function ParametresPanel() {
  const [configured, setConfigured] = useState(false);
  const [maskedKey, setMaskedKey] = useState<string | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [threshold, setThreshold] = useState(1);
  const [thresholdMsg, setThresholdMsg] = useState<string | null>(null);
  const [smsSender, setSmsSender] = useState<string | null>(null);
  const [smsSenderInput, setSmsSenderInput] = useState("");
  const [smsSenderMsg, setSmsSenderMsg] = useState<string | null>(null);

  function refresh() {
    api
      .get<{ configured: boolean; maskedKey: string | null; smsSender: string | null }>("/admin/brevo-settings")
      .then((r) => {
        setConfigured(r.configured);
        setMaskedKey(r.maskedKey);
        setSmsSender(r.smsSender);
        setSmsSenderInput(r.smsSender ?? "");
      });
    api.get<{ threshold: number }>("/admin/fuzzy-threshold").then((r) => setThreshold(r.threshold));
  }
  useEffect(refresh, []);

  async function save() {
    setMessage(null);
    try {
      await api.put<{ configured: boolean; maskedKey: string | null }>("/admin/brevo-settings", { apiKey });
      setApiKey("");
      setMessage("Clé enregistrée.");
      refresh();
    } catch (err) {
      setMessage((err as Error).message);
    }
  }

  async function saveSmsSender() {
    setSmsSenderMsg(null);
    try {
      const r = await api.put<{ smsSender: string | null }>("/admin/brevo-settings", {
        smsSender: smsSenderInput.replace(/[^A-Za-z0-9]/g, "").slice(0, 11),
      });
      setSmsSender(r.smsSender);
      setSmsSenderInput(r.smsSender ?? "");
      setSmsSenderMsg("Sender ID enregistré.");
    } catch (err) {
      setSmsSenderMsg((err as Error).message);
    }
  }

  async function saveThreshold() {
    setThresholdMsg(null);
    try {
      const res = await api.put<{ threshold: number }>("/admin/fuzzy-threshold", { threshold });
      setThreshold(res.threshold);
      setThresholdMsg("Seuil enregistré.");
    } catch (err) {
      setThresholdMsg((err as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <Card
        title="Clé API Brevo"
        subtitle={
          (configured ? `Configurée (${maskedKey}). ` : "Non configurée. ") +
          "Clé unique, utilisée pour les campagnes de relance mail/SMS de tous les syndicats adhérents."
        }
      >
        <div className="flex gap-2">
          <input
            type="password"
            placeholder="Clé API Brevo"
            className="flex-1 rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
          <button
            disabled={!apiKey}
            className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
            onClick={save}
          >
            Enregistrer
          </button>
        </div>
        {message && <p className="mt-2 text-sm text-slate-600">{message}</p>}
      </Card>

      <Card
        title="Expéditeur SMS (sender ID)"
        subtitle={
          (smsSender ? `Configuré ("${smsSender}"). ` : "Non configuré — aucune campagne SMS ne peut partir. ") +
          "Unique, partagé par tous les Spelcs. Doit correspondre EXACTEMENT à un sender ID alphanumérique préenregistré et validé dans les réglages « SMS Sender ID » du compte Brevo (exigence de conformité pour la France) — sans quoi les envois sont bloqués."
        }
      >
        <div className="flex gap-2">
          <input
            type="text"
            maxLength={11}
            placeholder="Ex. SpelcFrance"
            className="flex-1 rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            value={smsSenderInput}
            onChange={(e) => setSmsSenderInput(e.target.value.replace(/[^A-Za-z0-9]/g, "").slice(0, 11))}
          />
          <button
            disabled={!smsSenderInput}
            className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
            onClick={saveSmsSender}
          >
            Enregistrer
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-400">11 caractères max, lettres et chiffres uniquement, au moins une lettre.</p>
        {smsSenderMsg && <p className="mt-2 text-sm text-slate-600">{smsSenderMsg}</p>}
      </Card>

      <PrestataireSmsPanel />

      <Card
        title="Rapprochement approximatif adhérents"
        subtitle="Nombre de caractères de différence toléré (nom ET prénom, nom de naissance inclus) pour suggérer un rapprochement entre un adhérent et une personne des émargements, lorsque la correspondance exacte échoue. Un seuil plus élevé retrouve davantage de cas mais augmente le risque de rapprochement ambigu (donc jamais appliqué automatiquement)."
      >
        <div className="flex items-center gap-2">
          <select
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
          >
            <option value={0}>0 — correspondance exacte uniquement</option>
            <option value={1}>1 caractère (recommandé)</option>
            <option value={2}>2 caractères</option>
            <option value={3}>3 caractères</option>
          </select>
          <button
            className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
            onClick={saveThreshold}
          >
            Enregistrer
          </button>
        </div>
        {thresholdMsg && <p className="mt-2 text-sm text-slate-600">{thresholdMsg}</p>}
      </Card>

      <ModeleRelanceGlobalPanel />
      <DesinscriptionsPanel />
      <ReinitialiserRelancesPanel />
      <ReinitialiserPanel />
      <DisponibiliteSitePanel />
      <DisciplinesPanel />
    </div>
  );
}

/**
 * Référentiel des disciplines d'enseignement et fonctions des personnels
 * des Ogec (voir backend/src/routes/disciplines.ts) — utilisé par le
 * formulaire "Compléments carrière" de chaque adhérent (sélection
 * multiple, components/CarriereModal.tsx). Ajout/renommage/suppression
 * réservés à l'admin général ; la liste elle-même est aussi lue par
 * l'admin Spelc (lecture seule depuis cette page-ci, qui lui est propre).
 */
function DisciplinesPanel() {
  const [disciplines, setDisciplines] = useState<{ id: number; name: string }[]>([]);
  const [filter, setFilter] = useState("");
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  function refresh() {
    api.get<{ disciplines: { id: number; name: string }[] }>("/disciplines").then((r) => setDisciplines(r.disciplines));
  }
  useEffect(refresh, []);

  async function addDiscipline(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setMessage(null);
    try {
      await api.post("/disciplines", { name: newName.trim() });
      setNewName("");
      refresh();
    } catch (err) {
      setMessage((err as Error).message);
    }
  }

  async function saveRename() {
    if (!editing) return;
    setMessage(null);
    try {
      await api.put(`/disciplines/${editing.id}`, { name: editing.name.trim() });
      setEditing(null);
      refresh();
    } catch (err) {
      setMessage((err as Error).message);
    }
  }

  async function removeDiscipline(id: number, name: string) {
    if (!confirm(`Supprimer la discipline « ${name} » ? Elle sera retirée des fiches "Compléments carrière" qui l'utilisaient.`)) return;
    await api.delete(`/disciplines/${id}`);
    refresh();
  }

  const filtered = disciplines.filter((d) => d.name.toLowerCase().includes(filter.toLowerCase()));

  return (
    <Card
      title="Disciplines et fonctions (Ogec)"
      subtitle={`${disciplines.length} discipline(s)/fonction(s) référencée(s) — utilisées dans le formulaire "Compléments carrière" de chaque adhérent.`}
    >
      <form onSubmit={addDiscipline} className="mb-3 flex gap-2">
        <input
          placeholder="Nouvelle discipline ou fonction"
          className="flex-1 rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <button className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700">Ajouter</button>
      </form>
      <input
        placeholder="Filtrer la liste…"
        className="mb-2 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {message && <p className="mb-2 text-sm text-red-600">{message}</p>}
      <div className="max-h-80 overflow-auto rounded-md border border-slate-200">
        <table className="w-full text-sm">
          <tbody>
            {filtered.map((d) => (
              <tr key={d.id} className="border-b border-slate-100 last:border-0">
                <td className="py-1.5 pl-3 pr-2">
                  {editing?.id === d.id ? (
                    <input
                      autoFocus
                      className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm"
                      value={editing.name}
                      onChange={(e) => setEditing({ id: d.id, name: e.target.value })}
                      onKeyDown={(e) => e.key === "Enter" && saveRename()}
                    />
                  ) : (
                    d.name
                  )}
                </td>
                <td className="w-32 py-1.5 pr-3 text-right">
                  {editing?.id === d.id ? (
                    <>
                      <button type="button" onClick={saveRename} className="text-xs text-emerald-600 hover:underline">
                        Valider
                      </button>{" "}
                      <button type="button" onClick={() => setEditing(null)} className="text-xs text-slate-500 hover:underline">
                        Annuler
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setEditing({ id: d.id, name: d.name })}
                        className="text-xs text-blue-700 hover:underline"
                      >
                        Renommer
                      </button>{" "}
                      <button
                        type="button"
                        onClick={() => removeDiscipline(d.id, d.name)}
                        className="text-xs text-red-600 hover:underline"
                      >
                        Supprimer
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td className="py-4 text-center text-sm text-slate-400">Aucune discipline trouvée.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/**
 * Choix du prestataire SMS actif (Brevo ou SMSenvoi, voir services/smsProvider.ts
 * côté backend) et identifiants SMSenvoi — le mail reste toujours sur Brevo,
 * seul l'envoi SMS est basculable. La clé API Brevo et le sender ID restent
 * configurés plus haut, communs aux deux prestataires (le sender SMSenvoi
 * réutilise le même sender ID alphanumérique).
 */
function PrestataireSmsPanel() {
  const [activeProvider, setActiveProvider] = useState<"Brevo" | "SMSenvoi">("Brevo");
  const [smsenvoiConfigured, setSmsenvoiConfigured] = useState(false);
  const [smsenvoiEmail, setSmsenvoiEmail] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function refresh() {
    api
      .get<{ activeProvider: "Brevo" | "SMSenvoi"; smsenvoiConfigured: boolean; smsenvoiEmail: string | null }>(
        "/admin/sms-provider-settings",
      )
      .then((r) => {
        setActiveProvider(r.activeProvider);
        setSmsenvoiConfigured(r.smsenvoiConfigured);
        setSmsenvoiEmail(r.smsenvoiEmail);
      });
  }
  useEffect(refresh, []);

  async function changeProvider(next: "Brevo" | "SMSenvoi") {
    setBusy(true);
    setMessage(null);
    try {
      const r = await api.put<{ activeProvider: "Brevo" | "SMSenvoi" }>("/admin/sms-provider-settings", {
        activeProvider: next,
      });
      setActiveProvider(r.activeProvider);
      setMessage(`Prestataire SMS actif : ${r.activeProvider}.`);
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveCredentials() {
    setMessage(null);
    try {
      const r = await api.put<{ smsenvoiConfigured: boolean; smsenvoiEmail: string | null }>(
        "/admin/sms-provider-settings",
        { smsenvoiEmail: emailInput, smsenvoiPassword: passwordInput },
      );
      setSmsenvoiConfigured(r.smsenvoiConfigured);
      setSmsenvoiEmail(r.smsenvoiEmail);
      setEmailInput("");
      setPasswordInput("");
      setMessage("Identifiants SMSenvoi enregistrés.");
    } catch (err) {
      setMessage((err as Error).message);
    }
  }

  return (
    <Card
      title="Prestataire SMS"
      subtitle="Le mail reste toujours envoyé via Brevo. Seul l'envoi SMS peut être basculé entre Brevo et SMSenvoi (smsenvoi.com) — par exemple pour comparer les taux de délivrabilité."
    >
      <div className="flex items-center gap-2">
        <select
          className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          value={activeProvider}
          disabled={busy}
          onChange={(e) => changeProvider(e.target.value as "Brevo" | "SMSenvoi")}
        >
          <option value="Brevo">Brevo</option>
          <option value="SMSenvoi">SMSenvoi</option>
        </select>
        <span className="text-sm text-slate-500">
          Prestataire SMS actuellement utilisé pour l'envoi des campagnes et tests SMS.
        </span>
      </div>

      <div className="mt-4 border-t border-slate-200 pt-4">
        <p className="mb-2 text-sm font-medium text-slate-700">Identifiants SMSenvoi</p>
        <p className="mb-2 text-xs text-slate-500">
          {smsenvoiConfigured
            ? `Configurés (compte "${smsenvoiEmail}"). `
            : "Non configurés — SMSenvoi ne peut pas être sélectionné comme prestataire actif sans identifiants valides. "}
          Email et mot de passe du compte SMSenvoi (identiques à ceux utilisés sur smsenvoi.com).
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            type="email"
            placeholder="Email SMSenvoi"
            className="flex-1 rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
          />
          <input
            type="password"
            placeholder="Mot de passe SMSenvoi"
            className="flex-1 rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            value={passwordInput}
            onChange={(e) => setPasswordInput(e.target.value)}
          />
          <button
            disabled={!emailInput || !passwordInput}
            className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
            onClick={saveCredentials}
          >
            Enregistrer
          </button>
        </div>
      </div>
      {message && <p className="mt-2 text-sm text-slate-600">{message}</p>}
    </Card>
  );
}

/**
 * Bascule le mode maintenance (voir backend/src/index.ts) : une fois activé,
 * toute requête API échoue (503) pour tous les rôles sauf l'admin général —
 * qui reste seul à pouvoir le désactiver, y compris si l'activation a été
 * faite depuis un autre poste/session.
 */
function DisponibiliteSitePanel() {
  const [disabled, setDisabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  function refresh() {
    api.get<{ disabled: boolean }>("/admin/site-status").then((r) => setDisabled(r.disabled));
  }
  useEffect(refresh, []);

  async function toggle() {
    const next = !disabled;
    if (next && !confirm("Rendre le site indisponible pour tous les rôles sauf l'admin général ?")) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await api.post<{ disabled: boolean }>("/admin/site-status", { disabled: next });
      setDisabled(res.disabled);
      setMessage(res.disabled ? "Site rendu indisponible." : "Site de nouveau disponible pour tous les rôles.");
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card
      title="Disponibilité du site"
      subtitle="Coupe l'accès à tous les rôles (académique, Spelc) pendant une intervention, sans jamais bloquer l'admin général ni le lien de désinscription des relances déjà envoyées."
    >
      <div className="flex items-center gap-3">
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
            disabled ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700"
          }`}
        >
          {disabled ? "Indisponible pour les autres rôles" : "Disponible pour tous"}
        </span>
        <button
          disabled={busy}
          onClick={toggle}
          className={`rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-60 ${
            disabled ? "bg-emerald-600 hover:bg-emerald-700" : "bg-red-600 hover:bg-red-700"
          }`}
        >
          {busy ? "…" : disabled ? "Rendre le site disponible" : "Rendre le site indisponible"}
        </button>
      </div>
      {message && <p className="mt-2 text-sm text-slate-600">{message}</p>}
    </Card>
  );
}

interface OptOutRow {
  canal: "mail" | "sms";
  contact: string;
  createdAt: string;
}

/**
 * Liste des adhérents désinscrits (lien de désinscription dans un mail/SMS
 * de relance, voir routes/unsubscribe.ts) — jamais relancés tant qu'ils y
 * figurent (filtré dans tous les envois réels et la simulation, voir
 * routes/brevo.ts). "Réinscrire" permet de corriger une désinscription faite
 * par erreur.
 */
function DesinscriptionsPanel() {
  const [rows, setRows] = useState<OptOutRow[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  function refresh() {
    api.get<{ optouts: OptOutRow[] }>("/brevo/optout").then((r) => setRows(r.optouts));
  }
  useEffect(refresh, []);

  async function reinscrire(row: OptOutRow) {
    setMessage(null);
    try {
      await api.delete(`/brevo/optout${qs({ canal: row.canal, contact: row.contact })}`);
      setMessage(`${row.contact} réinscrit(e).`);
      refresh();
    } catch (err) {
      setMessage((err as Error).message);
    }
  }

  return (
    <Card
      title="Désinscriptions des relances"
      subtitle="Adhérents ayant cliqué sur le lien de désinscription d'un mail ou d'un SMS de relance — jamais relancés sur ce canal tant qu'ils figurent ici."
    >
      {rows.length === 0 ? (
        <p className="text-sm text-slate-400">Aucune désinscription pour le moment.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <th className="py-1.5 pr-4">Canal</th>
              <th className="py-1.5 pr-4">Contact</th>
              <th className="py-1.5 pr-4">Désinscrit le</th>
              <th className="py-1.5"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.canal}|${r.contact}`} className="border-b border-slate-100">
                <td className="py-1.5 pr-4 text-slate-700">{r.canal === "mail" ? "Mail" : "SMS"}</td>
                <td className="py-1.5 pr-4 text-slate-700">{r.contact}</td>
                <td className="py-1.5 pr-4 text-slate-500">{r.createdAt}</td>
                <td className="py-1.5">
                  <button
                    onClick={() => reinscrire(r)}
                    className="rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Réinscrire
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {message && <p className="mt-2 text-sm text-slate-600">{message}</p>}
    </Card>
  );
}

/**
 * Remet à zéro le suivi des relances mail/SMS (tous les Spelc confondus) —
 * utile avant un nouveau test grandeur nature (ex. sur la sandbox), sans
 * supprimer les émargements/adhérents/imports eux-mêmes (voir
 * ReinitialiserPanel pour ceux-ci). Remet aussi à zéro la protection
 * anti-double-envoi du jour et le plafond de crédits SMS par Spelc.
 */
function ReinitialiserRelancesPanel() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function reset() {
    if (
      !window.confirm(
        "Effacer tout l'historique des relances mail/SMS, pour TOUS les Spelc ? Cette action est irréversible (les émargements/adhérents ne sont pas touchés)."
      )
    )
      return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await api.delete<{ deleted: number }>("/brevo/relance-tracking/all");
      setMessage(`${res.deleted} ligne(s) de suivi supprimée(s).`);
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Zone de danger — Réinitialiser les relances mail/SMS">
      <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
        Efface tout l'historique de suivi des relances mail/SMS (tous les Spelc), dont la protection anti-double-envoi
        du jour et le plafond de crédits SMS consommés par Spelc. Les émargements, adhérents et imports ne sont pas
        touchés. Action irréversible.
      </div>
      <div className="mt-3">
        <button
          disabled={busy}
          onClick={reset}
          className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-40"
        >
          {busy ? "Réinitialisation en cours…" : "Réinitialiser les relances (tous les Spelc)"}
        </button>
      </div>
      {message && <p className="mt-2 text-sm text-slate-600">{message}</p>}
    </Card>
  );
}

/**
 * Chaque Spelc n'a qu'un modèle de mail/SMS propre à son propre compte
 * (tables email_templates/sms_templates, une ligne par Spelc) : rien ne
 * permettait jusqu'ici de propager un modèle "officiel" à tous les comptes
 * admin Spelc d'un coup, sans se connecter un par un à chacun. Charge le
 * modèle actuel d'un Spelc choisi (pour partir d'un contenu déjà en place),
 * ou saisie libre, puis applique à tous les Spelc d'un clic.
 */
function ModeleRelanceGlobalPanel() {
  const [spelcs, setSpelcs] = useState<string[]>([]);
  const [sourceSpelc, setSourceSpelc] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [smsBody, setSmsBody] = useState("");
  const [loadMsg, setLoadMsg] = useState<string | null>(null);
  const [applyEmailMsg, setApplyEmailMsg] = useState<string | null>(null);
  const [applySmsMsg, setApplySmsMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<{ spelcs: { spelc: string }[] }>("/admin/reference/spelcs").then((r) => {
      const names = r.spelcs.map((s) => s.spelc);
      setSpelcs(names);
      if (names.length > 0) setSourceSpelc((prev) => prev || names[0]);
    });
  }, []);

  async function loadFromSpelc() {
    if (!sourceSpelc) return;
    setBusy(true);
    setLoadMsg(null);
    try {
      const [mail, sms] = await Promise.all([
        api.get<{ subject: string; body: string }>(`/brevo/templates/email${qs({ spelc: sourceSpelc })}`),
        api.get<{ body: string }>(`/brevo/templates/sms${qs({ spelc: sourceSpelc })}`),
      ]);
      setEmailSubject(mail.subject);
      setEmailBody(mail.body);
      setSmsBody(sms.body);
      setLoadMsg(`Modèle de « ${sourceSpelc} » chargé dans les champs ci-dessous.`);
    } catch (err) {
      setLoadMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function applyEmailToAll() {
    if (!window.confirm(`Écraser le modèle de mail actuel de TOUS les Spelc (${spelcs.length}) par ce contenu ?`)) return;
    setBusy(true);
    setApplyEmailMsg(null);
    try {
      const res = await api.put<{ applied: number }>("/brevo/templates/email/apply-to-all", {
        subject: emailSubject,
        body: emailBody,
      });
      setApplyEmailMsg(`Modèle de mail appliqué à ${res.applied} Spelc.`);
    } catch (err) {
      setApplyEmailMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function applySmsToAll() {
    if (!window.confirm(`Écraser le modèle de SMS actuel de TOUS les Spelc (${spelcs.length}) par ce contenu ?`)) return;
    setBusy(true);
    setApplySmsMsg(null);
    try {
      const res = await api.put<{ applied: number }>("/brevo/templates/sms/apply-to-all", { body: smsBody });
      setApplySmsMsg(`Modèle de SMS appliqué à ${res.applied} Spelc.`);
    } catch (err) {
      setApplySmsMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card
      title="Modèle de relance — appliquer à tous les Spelc"
      subtitle="Chaque Spelc a son propre modèle de mail/SMS de relance (onglet « Relances adhérents » de son compte). Pour diffuser un modèle commun à tous d'un coup, chargez-en un existant ci-dessous (ou saisissez-le directement), puis appliquez-le à tous les Spelc. Écrase, sans possibilité d'annulation, le modèle déjà en place de chaque Spelc."
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="text-xs font-medium text-slate-500">Charger le modèle actuel de :</label>
        <select
          className="rounded-md border border-slate-300 px-2 py-1 text-sm"
          value={sourceSpelc}
          onChange={(e) => setSourceSpelc(e.target.value)}
        >
          {spelcs.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <button
          disabled={busy || !sourceSpelc}
          onClick={loadFromSpelc}
          className="rounded-md border border-blue-300 px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
        >
          Charger
        </button>
      </div>
      {loadMsg && <p className="mb-3 text-sm text-slate-600">{loadMsg}</p>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div>
          <h4 className="mb-2 text-sm font-semibold text-slate-800">Mail</h4>
          <input
            className="mb-2 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            placeholder="Objet du mail"
            value={emailSubject}
            onChange={(e) => setEmailSubject(e.target.value)}
          />
          <textarea
            className="h-40 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            placeholder="Corps du mail"
            value={emailBody}
            onChange={(e) => setEmailBody(e.target.value)}
          />
          <button
            disabled={busy || spelcs.length === 0}
            onClick={applyEmailToAll}
            className="mt-2 rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Appliquer à tous les Spelc
          </button>
          {applyEmailMsg && <p className="mt-2 text-sm text-slate-600">{applyEmailMsg}</p>}
        </div>

        <div>
          <h4 className="mb-2 text-sm font-semibold text-slate-800">SMS</h4>
          <textarea
            className="h-40 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            placeholder="Contenu du SMS"
            value={smsBody}
            onChange={(e) => setSmsBody(e.target.value)}
          />
          <button
            disabled={busy || spelcs.length === 0}
            onClick={applySmsToAll}
            className="mt-2 rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Appliquer à tous les Spelc
          </button>
          {applySmsMsg && <p className="mt-2 text-sm text-slate-600">{applySmsMsg}</p>}
        </div>
      </div>
    </Card>
  );
}

const RESET_CONFIRM_WORD = "RÉINITIALISER";

/**
 * Remet l'application à zéro avant le début des élections (ou pour repartir
 * d'un test propre) : supprime le fichier national CCMMEP, tous les
 * fichiers académiques et tous les fichiers d'adhérents. Conserve les 3
 * référentiels (départements/Spelc/académies, scrutins académiques, crédits
 * SMS) et les résultats 2022 (données statiques, non stockées en base) —
 * donc jamais touchés par ce bouton.
 */
function ReinitialiserPanel() {
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function reset() {
    if (!window.confirm("Dernière confirmation : supprimer toutes les données importées ? Cette action est irréversible.")) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await api.post<{ importsDeleted: number; emargementsDeleted: number; adherentsDeleted: number }>(
        "/admin/reset-imported-data",
        {}
      );
      setMessage(
        `Réinitialisation effectuée : ${res.importsDeleted} import(s) (${res.emargementsDeleted} émargement(s)) et ${res.adherentsDeleted} adhérent(s) supprimés.`
      );
      setConfirmText("");
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Zone de danger — Réinitialiser l'application">
      <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
        Supprime <strong>le fichier national CCMMEP</strong>, <strong>tous les fichiers académiques</strong> (1er et
        2nd degré, toutes académies) et <strong>tous les fichiers d'adhérents</strong> (tous les Spelcs). Conserve les
        3 référentiels (départements/Spelc/académies, scrutins académiques, crédits SMS) et les résultats 2022.
        Action irréversible.
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="text-xs font-medium text-slate-500">
          Tapez « {RESET_CONFIRM_WORD} » pour activer le bouton :
        </label>
        <input
          className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
        />
        <button
          disabled={confirmText !== RESET_CONFIRM_WORD || busy}
          onClick={reset}
          className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-40"
        >
          {busy ? "Réinitialisation en cours…" : "Réinitialiser l'application"}
        </button>
      </div>
      {message && <p className="mt-2 text-sm text-slate-600">{message}</p>}
    </Card>
  );
}

/** Note de synthèse de l'application (fonctionnalités par profil, stack technique,
 * schéma de base de données) — page HTML statique servie telle quelle, éditée en
 * dehors du code source de l'application. */
function DescriptifApplicatifTab() {
  return (
    <iframe
      src="/descriptif-applicatif.html"
      title="Descriptif applicatif"
      className="h-[calc(100vh-180px)] w-full rounded-md border border-slate-200"
    />
  );
}

interface ParticipationCroiseeNationale {
  ccmi: { inscrits: number; votants: number };
  ccma: { inscrits: number; votants: number };
  ccmepOnly: number;
  localOnly: number;
  both: number;
  neither: number;
  totalAdherents: number;
}

/** Donnée historique figée, calculée une fois au chargement du module (voir
 * lib/ccm2022.ts#totalVotesNational2022) — pas besoin d'état ni d'appel API. */
const VOIX_SPELC_CCMMEP_2022 = totalVotesNational2022(CCM_2022_ACADEMIE_MAP, "SPELC");

/**
 * Objectif fixe : total national des voix obtenues par le Spelc au CCM 2022
 * (donnée historique, voir VOIX_SPELC_CCMMEP_2022) — une seule barre, posée
 * en référence à côté de VoixSpelcVsObjectif2022Card (progression 2026 vers
 * ce même objectif).
 */
function VoixSpelc2022Card({ voixSpelc2022 }: { voixSpelc2022: number }) {
  const data = [{ label: "Voix Spelc (CCM 2022)", value: voixSpelc2022 }];
  return (
    <Card
      title="Voix Spelc CCM 2022"
      subtitle="Référence historique fixe, sans lien direct avec le scrutin 2026 en cours — objectif de mobilisation."
    >
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 24, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={0} />
            <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
            <Tooltip formatter={(value) => Number(value).toLocaleString("fr-FR")} />
            <Bar
              dataKey="value"
              name="Effectif"
              fill={CATEGORICAL[0]}
              label={{ position: "top", fontSize: 12, formatter: (v: unknown) => Number(v).toLocaleString("fr-FR") }}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

/**
 * Progression de mobilisation des adhérents Spelc (rapprochés) en 2026 :
 * déjà votants (CCMMEP et/ou scrutin local) empilés sous ceux pas encore
 * votants (à relancer), avec l'objectif voix Spelc 2022 en ligne de
 * référence — permet de visualiser d'un coup d'œil l'effort de mobilisation
 * restant face à ce repère historique.
 */
function VoixSpelcVsObjectif2022Card({
  dejaVote,
  pasEncoreVote,
  objectif2022,
}: {
  dejaVote: number;
  pasEncoreVote: number;
  objectif2022: number;
}) {
  const data = [{ label: "Adhérents Spelc (2026, rapprochés)", dejaVote, pasEncoreVote }];
  const manquant = Math.max(0, objectif2022 - dejaVote);
  return (
    <Card
      title="Adhérents Spelc 2026 — progression vers l'objectif 2022"
      subtitle={`Adhérents rapprochés ayant déjà voté (CCMMEP et/ou scrutin local) vs restant à faire voter, face à l'objectif voix Spelc 2022 (${objectif2022.toLocaleString("fr-FR")}) — ${
        manquant > 0 ? `il manque ${manquant.toLocaleString("fr-FR")} vote(s) pour l'atteindre.` : "objectif déjà atteint."
      }`}
    >
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 24, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={0} />
            <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
            <Tooltip formatter={(value) => Number(value).toLocaleString("fr-FR")} />
            <Legend />
            <ReferenceLine
              y={objectif2022}
              stroke={CATEGORICAL[3]}
              strokeDasharray="6 3"
              strokeWidth={2}
              label={{
                value:
                  manquant > 0
                    ? `Objectif 2022 : ${objectif2022.toLocaleString("fr-FR")} (manque ${manquant.toLocaleString("fr-FR")})`
                    : `Objectif 2022 : ${objectif2022.toLocaleString("fr-FR")} (atteint)`,
                position: "insideTopRight",
                fontSize: 11,
                fill: CATEGORICAL[3],
              }}
            />
            <Bar dataKey="dejaVote" name="Déjà voté" stackId="a" fill={COLOR_VOTANT} />
            <Bar dataKey="pasEncoreVote" name="Pas encore voté" stackId="a" fill={COLOR_NON_VOTANT} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

interface TauxPair {
  generale: { votants: number; nonVotants: number };
  adherents: { votants: number; nonVotants: number };
}

function sommeNationale(
  tree: AcademieNode[],
  votantsKey: "votantsCcmi" | "votantsCcma" | "adherentsVotantsCcmi" | "adherentsVotantsCcma",
  inscritsKey: "inscritsCcmi" | "inscritsCcma" | "adherentsInscritsCcmi" | "adherentsInscritsCcma"
): { votants: number; nonVotants: number } {
  const votants = tree.reduce((sum, n) => sum + n[votantsKey], 0);
  const inscrits = tree.reduce((sum, n) => sum + n[inscritsKey], 0);
  return { votants, nonVotants: inscrits - votants };
}

/**
 * Nouvel onglet dédié (demande du 2026-12-19) : les 3 niveaux de scrutin
 * suivis au national (CCMMEP, CCMI local, CCMA local) affichés directement
 * côte à côte, chacun avec sa participation générale (tous les électeurs du
 * territoire) à gauche et sa participation des seuls adhérents/sympathisants
 * à droite — plus besoin de naviguer entre plusieurs filtres pour comparer
 * les 3. CCMI/CCMA "local" et leurs totaux "générale" nationaux sont
 * obtenus en sommant /stats/participation-tree (déjà calculé académie par
 * académie pour la Vue nationale) plutôt que par un nouvel endpoint dédié.
 */
function VueGenerale() {
  const [tree, setTree] = useState<AcademieNode[]>([]);
  const [camembertCcmmep, setCamembertCcmmep] = useState({ votants: 0, nonVotants: 0 });
  const [camembertCcmmepAdherents, setCamembertCcmmepAdherents] = useState({ votants: 0, nonVotants: 0 });

  useEffect(() => {
    api.get<{ tree: AcademieNode[] }>("/stats/participation-tree").then((r) => setTree(r.tree));
    api.get<{ votants: number; nonVotants: number }>("/stats/camembert?scope=national").then(setCamembertCcmmep);
    api
      .get<{ votants: number; nonVotants: number }>("/stats/camembert-adherents?scope=national")
      .then(setCamembertCcmmepAdherents);
  }, []);

  const sections: { key: string; label: string; taux: TauxPair }[] = [
    {
      key: "ccmmep",
      label: "CCMMEP local",
      taux: { generale: camembertCcmmep, adherents: camembertCcmmepAdherents },
    },
    {
      key: "ccmi",
      label: "CCMI local (1er degré)",
      taux: {
        generale: sommeNationale(tree, "votantsCcmi", "inscritsCcmi"),
        adherents: sommeNationale(tree, "adherentsVotantsCcmi", "adherentsInscritsCcmi"),
      },
    },
    {
      key: "ccma",
      label: "CCMA local (2nd degré)",
      taux: {
        generale: sommeNationale(tree, "votantsCcma", "inscritsCcma"),
        adherents: sommeNationale(tree, "adherentsVotantsCcma", "adherentsInscritsCcma"),
      },
    },
  ];

  return (
    <div className="space-y-6">
      {sections.map(({ key, label, taux }) => (
        <div key={key} className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-800">{label}</h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <CamembertCard
              title="Taux de participation générale"
              votants={taux.generale.votants}
              nonVotants={taux.generale.nonVotants}
            />
            <CamembertCard
              title="Taux de vote des adhérents / sympathisants"
              votants={taux.adherents.votants}
              nonVotants={taux.adherents.nonVotants}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

const PARTICIPATION_CROISEE_VIDE: ParticipationCroiseeNationale = {
  ccmi: { inscrits: 0, votants: 0 },
  ccma: { inscrits: 0, votants: 0 },
  ccmepOnly: 0,
  localOnly: 0,
  both: 0,
  neither: 0,
  totalAdherents: 0,
};

function VueNationale() {
  const [tree, setTree] = useState<AcademieNode[]>([]);
  const [camembert, setCamembert] = useState({ votants: 0, nonVotants: 0 });
  const [camembertAdherentsCcmep, setCamembertAdherentsCcmep] = useState({ votants: 0, nonVotants: 0 });
  const [croisee, setCroisee] = useState<ParticipationCroiseeNationale>(PARTICIPATION_CROISEE_VIDE);
  const [courbe, setCourbe] = useState<CourbePoint[]>([]);

  useEffect(() => {
    api.get<{ tree: AcademieNode[] }>("/stats/participation-tree").then((r) => setTree(r.tree));
    api.get<{ votants: number; nonVotants: number }>("/stats/camembert?scope=national").then(setCamembert);
    api
      .get<{ votants: number; nonVotants: number }>("/stats/camembert-adherents?scope=national")
      .then(setCamembertAdherentsCcmep);
    api.get<ParticipationCroiseeNationale>("/admin/participation-croisee-nationale").then(setCroisee);
    api.get<{ points: CourbePoint[] }>("/stats/courbe?scope=national").then((r) => setCourbe(r.points));
  }, []);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <CamembertCard title="Participation CCMMEP (national)" votants={camembert.votants} nonVotants={camembert.nonVotants} />
        <CourbeCard title="Courbe de participation cumulée — CCMMEP" points={courbe} />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <CamembertCard
          title="Adhérents ayant voté au CCMMEP (national)"
          votants={camembertAdherentsCcmep.votants}
          nonVotants={camembertAdherentsCcmep.nonVotants}
        />
        <CamembertCard
          title="Adhérents ayant voté — scrutin local CCMI (1er degré)"
          votants={croisee.ccmi.votants}
          nonVotants={croisee.ccmi.inscrits - croisee.ccmi.votants}
        />
        <CamembertCard
          title="Adhérents ayant voté — scrutin local CCMA (2nd degré)"
          votants={croisee.ccma.votants}
          nonVotants={croisee.ccma.inscrits - croisee.ccma.votants}
        />
        <CamembertCard
          title="Adhérents ayant voté au CCMMEP mais pas au scrutin local (CCMI/CCMA)"
          subtitle={`Parmi les adhérents ayant voté au CCMMEP (${(croisee.ccmepOnly + croisee.both).toLocaleString("fr-FR")}).`}
          votants={croisee.ccmepOnly}
          nonVotants={croisee.both}
          labelVotants="CCMMEP uniquement"
          labelNonVotants="CCMMEP + scrutin local"
        />
        <CamembertCard
          title="Adhérents ayant voté au scrutin local (CCMI/CCMA) mais pas au CCMMEP"
          subtitle={`Parmi les adhérents ayant voté au scrutin local (${(croisee.localOnly + croisee.both).toLocaleString("fr-FR")}).`}
          votants={croisee.localOnly}
          nonVotants={croisee.both}
          labelVotants="Scrutin local uniquement"
          labelNonVotants="Scrutin local + CCMMEP"
        />
        <CamembertCard
          title="Adhérents n'ayant voté ni au CCMMEP ni au scrutin local"
          subtitle={`Parmi tous les adhérents (${croisee.totalAdherents.toLocaleString("fr-FR")}).`}
          votants={croisee.neither}
          nonVotants={croisee.totalAdherents - croisee.neither}
          labelVotants="N'a voté nulle part"
          labelNonVotants="A voté au moins une fois"
        />
        <VoixSpelc2022Card voixSpelc2022={VOIX_SPELC_CCMMEP_2022} />
        <VoixSpelcVsObjectif2022Card
          dejaVote={croisee.ccmepOnly + croisee.localOnly + croisee.both}
          pasEncoreVote={croisee.neither}
          objectif2022={VOIX_SPELC_CCMMEP_2022}
        />
      </div>
      <ParticipationMapPanel tree={tree} />
      <PivotTree tree={tree} />
    </div>
  );
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function ImportsPanel() {
  const [imports, setImports] = useState<ImportRecord[]>([]);
  const [snapshotDate, setSnapshotDate] = useState(todayIso());

  function refresh() {
    api.get<{ imports: ImportRecord[] }>("/imports").then((r) => setImports(r.imports));
  }
  useEffect(refresh, []);

  async function handleDelete(id: number) {
    if (!confirm("Supprimer cet import et tous les émargements associés ?")) return;
    await api.delete(`/imports/${id}`);
    refresh();
  }

  return (
    <div className="space-y-4">
      <FileUploadCard
        title="Import quotidien CCMMEP"
        subtitle="Fichier JSON des émargements du scrutin national (champs : nom, prenom, dateEmargement, corps, affectation, referenceBulletin)."
        accept="application/json"
        extraFields={
          <div>
            <label className="mr-2 text-xs font-medium text-slate-500">Journée du scrutin représentée :</label>
            <input
              type="date"
              className="rounded-md border border-slate-300 px-2 py-1 text-sm"
              value={snapshotDate}
              onChange={(e) => setSnapshotDate(e.target.value)}
            />
          </div>
        }
        onUpload={async (file) => {
          const fd = new FormData();
          fd.append("file", file);
          fd.append("snapshotDate", snapshotDate);
          const res = await api.upload<{ rowCount: number; votants: number }>("/imports/ccmmep", fd);
          refresh();
          return `${res.rowCount} lignes importées, ${res.votants} votants.`;
        }}
      />
      <FileUploadCard
        title="Import académique (fichier zip)"
        subtitle={
          'Fichier zip contenant un fichier Excel d\'émargement par académie et par degré, nommé "<Académie>__<Degré>.xlsx" ' +
          "(ex. \"Côte d'Azur__1D.xlsx\"), avec les colonnes nomUsage, nomFamille, prenom, nomCol, nomEtab, codePostal, " +
          "dateEmargement, referenceBulletin."
        }
        accept="application/zip,.zip"
        extraFields={
          <div>
            <label className="mr-2 text-xs font-medium text-slate-500">Journée du scrutin représentée :</label>
            <input
              type="date"
              className="rounded-md border border-slate-300 px-2 py-1 text-sm"
              value={snapshotDate}
              onChange={(e) => setSnapshotDate(e.target.value)}
            />
          </div>
        }
        onUpload={async (file) => {
          const fd = new FormData();
          fd.append("file", file);
          fd.append("snapshotDate", snapshotDate);
          const res = await api.upload<{
            filesImported: number;
            filesFailed: number;
            totalRowCount: number;
            totalVotants: number;
            errors: { filename: string; error: string }[];
          }>("/imports/academique-zip", fd);
          refresh();
          let message = `${res.filesImported} fichier(s) importé(s), ${res.totalRowCount} lignes, ${res.totalVotants} votants.`;
          if (res.filesFailed > 0) {
            message += ` ${res.filesFailed} fichier(s) en échec : ${res.errors.map((e) => `${e.filename} (${e.error})`).join(" ; ")}`;
          }
          return message;
        }}
      />
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
        Les fichiers JSON <strong>1er et 2nd degré des scrutins académiques</strong> se déposent normalement depuis le
        tableau de bord de l'admin académique concerné, onglet « Imports ». Le tableau ci-dessous permet de le faire
        ici aussi, académie par académie, en cas de besoin (admin académique indisponible, dépôt centralisé...).
        L'historique plus bas liste tous les imports, nationaux et académiques confondus.
      </div>
      <AcademiqueImportsPanel />
      <Card title="Historique des imports">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <th className="py-2 pr-4">Date</th>
              <th className="px-4 py-2">Périmètre</th>
              <th className="px-4 py-2">Académie</th>
              <th className="px-4 py-2">Degré</th>
              <th className="px-4 py-2">Fichier</th>
              <th className="px-4 py-2">Lignes</th>
              <th className="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {imports.map((imp) => (
              <tr key={imp.id} className="border-b border-slate-100">
                <td className="py-1.5 pr-4">{imp.snapshot_date}</td>
                <td className="px-4 py-1.5">{imp.scope === "national" ? "National" : "Académique"}</td>
                <td className="px-4 py-1.5">{imp.academie ?? "—"}</td>
                <td className="px-4 py-1.5">{imp.degre ?? "—"}</td>
                <td className="px-4 py-1.5 text-slate-500">{imp.filename ?? "—"}</td>
                <td className="px-4 py-1.5 text-slate-500">{imp.row_count}</td>
                <td className="px-4 py-1.5 text-right">
                  {imp.scope === "academique" && (
                    <button className="text-xs text-red-600 hover:underline" onClick={() => handleDelete(imp.id)}>
                      Supprimer
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

interface LastImportByAcademie {
  academie: string;
  imported1D: string | null;
  imported2D: string | null;
}

type ImportStatus = { type: "ok" | "error"; message: string };

/** Un scrutin dont le dernier import est à moins de cette durée du plus
 * récent (toutes académies et tous degrés confondus) est considéré à jour. */
const FRESHNESS_THRESHOLD_MS = 60 * 60 * 1000;

/** Le plus récent des horodatages d'import de toutes les académies et des
 * deux degrés (1er/2nd) — référence pour juger la fraîcheur de chaque
 * scrutin de la carte "Import académique, académie par académie". */
function mostRecentImportAt(lastImports: Record<string, LastImportByAcademie>): Date | null {
  let max: Date | null = null;
  for (const entry of Object.values(lastImports)) {
    for (const importedAt of [entry.imported1D, entry.imported2D]) {
      if (!importedAt) continue;
      const d = parseSqliteUtc(importedAt);
      if (!max || d > max) max = d;
    }
  }
  return max;
}

/** Un scrutin est "à jour" si son dernier import est à moins d'une heure du
 * plus récent import toutes académies confondues (voir mostRecentImportAt)
 * — colore le bouton "choisir un fichier" en vert (à jour) ou orange (à
 * rafraîchir), y compris quand il n'y a encore aucun import du tout. */
function isFresh(importedAt: string | null | undefined, mostRecent: Date | null): boolean {
  if (!importedAt || !mostRecent) return false;
  return Math.abs(mostRecent.getTime() - parseSqliteUtc(importedAt).getTime()) < FRESHNESS_THRESHOLD_MS;
}

/**
 * Permet à l'admin général de déposer, pour n'importe quelle académie, les
 * fichiers JSON d'émargements académiques (1er/2nd degré), sans passer par
 * le compte de l'admin académique concerné. Les boutons sont étiquetés avec
 * le vrai nom du scrutin (CCMA/CCMI/CCMD...) de chaque académie — voir
 * ref_academie_scrutins.
 */
function AcademiqueImportsPanel() {
  const [rows, setRows] = useState<AcademieScrutin[]>([]);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [status, setStatus] = useState<Record<string, ImportStatus>>({});
  const [lastImports, setLastImports] = useState<Record<string, LastImportByAcademie>>({});

  function refreshLastImports() {
    api
      .get<{ academies: LastImportByAcademie[] }>("/imports/last-by-academie")
      .then((r) => setLastImports(Object.fromEntries(r.academies.map((a) => [a.academie, a]))));
  }

  useEffect(() => {
    api.get<{ academieScrutins: AcademieScrutin[] }>("/admin/reference/academie-scrutins").then((r) => setRows(r.academieScrutins));
    refreshLastImports();
  }, []);

  /** Nom du scrutin, avec la date/heure du dernier import entre parenthèses
   * quand il y en a un (voir /imports/last-by-academie) — ex. "CCMI (21/11/2026 14:32:00)". */
  function labelWithTimestamp(label: string, importedAt: string | null | undefined): string {
    return importedAt ? `${label} (${parseSqliteUtc(importedAt).toLocaleString("fr-FR")})` : label;
  }

  async function handleUpload(academie: string, degre: "1D" | "2D", file: File) {
    const key = `${academie}-${degre}`;
    setBusy((b) => ({ ...b, [key]: true }));
    setStatus((s) => {
      const next = { ...s };
      delete next[key];
      return next;
    });
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("degre", degre);
      fd.append("academie", academie);
      const res = await api.upload<{
        rowCount: number;
        votants: number;
        crossDegreDuplicates?: { nom: string; prenom: string }[];
      }>("/imports/academique", fd);
      let message = `${res.rowCount} lignes importées, ${res.votants} votants.`;
      if (res.crossDegreDuplicates?.length) {
        message += ` Attention : ${res.crossDegreDuplicates.length} doublon(s) 1er/2nd degré.`;
      }
      setStatus((s) => ({ ...s, [key]: { type: "ok", message } }));
      refreshLastImports();
    } catch (err) {
      setStatus((s) => ({ ...s, [key]: { type: "error", message: (err as Error).message } }));
    } finally {
      setBusy((b) => ({ ...b, [key]: false }));
    }
  }

  if (rows.length === 0) return null;

  const mostRecent = mostRecentImportAt(lastImports);

  return (
    <Card
      title="Import académique, académie par académie"
      subtitle="Fichier JSON des émargements du scrutin 1er ou 2nd degré (mêmes champs que le fichier CCMMEP), journée du jour. Date et heure du dernier import entre parenthèses. Bouton vert : import à jour (moins d'une heure d'écart avec le plus récent import) ; orange : à rafraîchir."
    >
      <div className="max-h-96 overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-white">
            <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <th className="py-2 pr-4">Académie</th>
              <th className="px-4 py-2">1er degré</th>
              <th className="px-4 py-2">2nd degré</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.academie} className="border-b border-slate-100 align-top">
                <td className="py-2 pr-4 font-medium text-slate-700">{r.academie}</td>
                <td className="px-4 py-2">
                  <ImportCell
                    label={labelWithTimestamp(r.type1d || "1er degré", lastImports[r.academie]?.imported1D)}
                    busy={!!busy[`${r.academie}-1D`]}
                    status={status[`${r.academie}-1D`]}
                    fresh={isFresh(lastImports[r.academie]?.imported1D, mostRecent)}
                    onFile={(file) => handleUpload(r.academie, "1D", file)}
                  />
                </td>
                <td className="px-4 py-2">
                  <ImportCell
                    label={labelWithTimestamp(r.type2d || "2nd degré", lastImports[r.academie]?.imported2D)}
                    busy={!!busy[`${r.academie}-2D`]}
                    status={status[`${r.academie}-2D`]}
                    fresh={isFresh(lastImports[r.academie]?.imported2D, mostRecent)}
                    onFile={(file) => handleUpload(r.academie, "2D", file)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function ImportCell({
  label,
  busy,
  status,
  fresh,
  onFile,
}: {
  label: string;
  busy: boolean;
  status?: ImportStatus;
  /** À jour (moins d'une heure d'écart avec le plus récent import, voir
   * isFresh) : bouton vert, sinon orange. */
  fresh: boolean;
  onFile: (file: File) => void;
}) {
  const fileButtonClass = fresh ? "file:bg-emerald-600 hover:file:bg-emerald-700" : "file:bg-orange-500 hover:file:bg-orange-600";
  return (
    <div className="min-w-[180px] space-y-1">
      <label className="block text-xs font-medium text-slate-500">{label}</label>
      <input
        type="file"
        accept="application/json"
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(file);
          e.target.value = "";
        }}
        className={`block w-full text-xs text-slate-600 file:mr-2 file:rounded-md file:border-0 file:px-2 file:py-1 file:text-xs file:font-medium file:text-white ${fileButtonClass}`}
      />
      {busy && <p className="text-xs text-slate-400">Import en cours…</p>}
      {status && (
        <p className={`whitespace-pre-line text-xs ${status.type === "ok" ? "text-emerald-600" : "text-red-600"}`}>
          {status.message}
        </p>
      )}
    </div>
  );
}

interface ElecteursAcademiquesResponse {
  academies: { academie: string; degre1D: number; degre2D: number }[];
  skippedSansAcademie: number;
}

function ElecteursAcademiquesPanel() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [result, setResult] = useState<ElecteursAcademiquesResponse | null>(null);

  async function charger() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await api.post<ElecteursAcademiquesResponse>("/imports/electeurs-academiques", {});
      setResult(res);
      const total = res.academies.reduce((sum, a) => sum + a.degre1D + a.degre2D, 0);
      let summary = `${total} électeur(s) répartis sur ${res.academies.length} académie(s).`;
      if (res.skippedSansAcademie > 0) {
        summary += ` ${res.skippedSansAcademie} électeur(s) du fichier national ignoré(s) (académie non identifiable à partir de leur adresse).`;
      }
      setMessage(summary);
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function supprimer() {
    if (!confirm("Supprimer les électeurs académiques générés à partir du fichier national ? Cette action est irréversible.")) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await api.delete<{ importsDeleted: number; emargementsDeleted: number }>("/imports/electeurs-academiques");
      setResult(null);
      setMessage(`${res.emargementsDeleted} électeur(s) supprimé(s) (${res.importsDeleted} import(s)).`);
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
        Solution provisoire en attendant l'ouverture des vrais portails académiques (décembre) : répartit les
        électeurs du fichier national CCMMEP déjà importé dans leur académie (via leur département) et leur
        attribue un degré (1er ou 2nd) d'après le nom de leur établissement (« COLLEGE »/« LYCEE » → 2nd degré,
        « ECOLE » → 1er degré, sinon tirage aléatoire faute de règle plus précise). Chaque chargement remplace
        entièrement le jeu précédent.
      </div>
      <Card title="Électeurs académiques">
        <div className="flex flex-wrap items-center gap-3">
          <button
            disabled={busy}
            onClick={charger}
            className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {busy ? "Chargement en cours…" : "Charger les électeurs des académies"}
          </button>
          <button
            disabled={busy}
            onClick={supprimer}
            className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
          >
            Supprimer les électeurs académiques
          </button>
        </div>
        {message && <p className="mt-3 text-sm text-slate-600">{message}</p>}
        {result && result.academies.length > 0 && (
          <div className="mt-4 max-h-96 overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                  <th className="py-2 pr-4">Académie</th>
                  <th className="px-4 py-2">1er degré</th>
                  <th className="px-4 py-2">2nd degré</th>
                  <th className="px-4 py-2">Total</th>
                </tr>
              </thead>
              <tbody>
                {result.academies.map((a) => (
                  <tr key={a.academie} className="border-b border-slate-100">
                    <td className="py-1.5 pr-4">{a.academie}</td>
                    <td className="px-4 py-1.5 text-slate-500">{a.degre1D}</td>
                    <td className="px-4 py-1.5 text-slate-500">{a.degre2D}</td>
                    <td className="px-4 py-1.5 font-medium text-slate-700">{a.degre1D + a.degre2D}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

interface DaySpelcRow extends RelanceDailyPoint {
  total: number;
}

interface DayGroup {
  date: string;
  mailEnvoyes: number;
  smsEnvoyes: number;
  mailErreurs: number;
  smsErreurs: number;
  total: number;
  spelcs: DaySpelcRow[];
}

interface RelanceCumulPoint {
  date: string;
  mailCumul: number;
  smsCumul: number;
}

function formatJour(date: string): string {
  return date.slice(8, 10) + "/" + date.slice(5, 7);
}

const TOUS_SPELC = "__tous__";

interface SimulateSpelcDayResult {
  spelc: string;
  mailCount: number;
  smsTargeted: number;
  smsSent: number;
  smsBlocked: number;
  creditsThisDay: number;
  creditsCumulative: number;
  smsQuota: number | null;
  quotaExceeded: boolean;
}

interface SimulateZipDayResult {
  jour: string;
  perSpelc: SimulateSpelcDayResult[];
  totalMail: number;
  totalSmsSent: number;
  totalSmsBlocked: number;
  totalCredits: number;
}

interface SimulateZipResponse {
  days: SimulateZipDayResult[];
  errors: { filename: string; error: string }[];
}

/**
 * Importe un scénario de test multi-jours (zip : "national/*.json" un
 * fichier par jour, "academique/<jour>/<Académie>__<Degré>.xlsx") et
 * calcule, jour par jour, les relances mail/SMS qui seraient effectuées —
 * sans jamais rien envoyer réellement. Les imports eux-mêmes sont réels
 * (remplacent l'état national/académique courant, jour après jour) ;
 * seuls les envois mail/SMS restent simulés. Le plafond de crédits SMS est
 * cumulé sur tout le scénario : un Spelc qui l'atteindrait en cours de
 * route voit ses SMS suivants comptés comme bloqués (jamais envoyés), à
 * l'image d'une vraie campagne.
 */
function SimulationRelancesPanel({ onResult }: { onResult: (r: SimulateZipResponse | null) => void }) {
  const [response, setResponse] = useState<SimulateZipResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File) {
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api.upload<SimulateZipResponse>("/brevo/campaigns/simulate-zip", fd);
      setResponse(res);
      onResult(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const days = response?.days ?? [];

  const spelcsInResults = Array.from(new Set(days.flatMap((d) => d.perSpelc.map((s) => s.spelc)))).sort((a, b) =>
    a.localeCompare(b, "fr")
  );

  function cellFor(jour: string, spelc: string): SimulateSpelcDayResult | undefined {
    return days.find((d) => d.jour === jour)?.perSpelc.find((s) => s.spelc === spelc);
  }

  function totalForSpelc(spelc: string): { mail: number; sms: number; blocked: number; credits: number } {
    return days.reduce(
      (acc, d) => {
        const c = d.perSpelc.find((s) => s.spelc === spelc);
        return {
          mail: acc.mail + (c?.mailCount ?? 0),
          sms: acc.sms + (c?.smsSent ?? 0),
          blocked: acc.blocked + (c?.smsBlocked ?? 0),
          credits: acc.credits + (c?.creditsThisDay ?? 0),
        };
      },
      { mail: 0, sms: 0, blocked: 0, credits: 0 }
    );
  }

  const grandTotalMail = days.reduce((s, d) => s + d.totalMail, 0);
  const grandTotalSms = days.reduce((s, d) => s + d.totalSmsSent, 0);
  const grandTotalBlocked = days.reduce((s, d) => s + d.totalSmsBlocked, 0);
  const grandTotalCredits = days.reduce((s, d) => s + d.totalCredits, 0);

  return (
    <div className="mb-4">
      <p className="mb-2 text-xs text-slate-500">
        Importe un scénario de test multi-jours (zip : un fichier CCMMEP national par jour sous "national/", et les
        fichiers académiques 1er/2nd degré sous "academique/&lt;jour&gt;/") et calcule, jour par jour, les relances
        mail/SMS qui seraient effectuées — sans aucun envoi réel. Les imports eux-mêmes sont réels (remplacent l'état
        national/académique courant à chaque jour traité). Un Spelc marqué "Non" un jour donné dans le plan de
        relance SMS (onglet Référentiels, carte "Relances SMS des Spelc") n'est pas compté pour les SMS ce jour-là.
        Le plafond de crédits SMS est cumulé sur tout le scénario : au-delà, les SMS suivants sont comptés comme
        bloqués (en rouge), jamais envoyés — peut prendre plusieurs minutes selon la taille du scénario.
      </p>
      <label
        className={`inline-flex cursor-pointer items-center rounded-md border px-3 py-1.5 text-sm font-medium ${
          busy ? "cursor-not-allowed border-slate-300 text-slate-400" : "border-blue-300 text-blue-700 hover:bg-blue-50"
        }`}
      >
        {busy ? "Import et calcul en cours…" : "Importer le scénario de test (zip)"}
        <input
          type="file"
          accept=".zip"
          disabled={busy}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
            e.target.value = "";
          }}
        />
      </label>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      {response && response.errors.length > 0 && (
        <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          <p className="font-medium">{response.errors.length} fichier(s) du zip en erreur (ignoré(s)) :</p>
          <ul className="mt-1 list-inside list-disc">
            {response.errors.map((e, i) => (
              <li key={i}>
                {e.filename} : {e.error}
              </li>
            ))}
          </ul>
        </div>
      )}

      {days.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                <th className="py-2 pr-4">Spelc</th>
                {days.map((d) => (
                  <th key={d.jour} className="px-3 py-2 text-right">
                    {formatJour(d.jour)}
                  </th>
                ))}
                <th className="px-3 py-2 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody>
              {spelcsInResults.map((spelc) => {
                const total = totalForSpelc(spelc);
                return (
                  <tr key={spelc} className="border-b border-slate-100">
                    <td className="py-1.5 pr-4 text-slate-700">{spelc}</td>
                    {days.map((d) => {
                      const c = cellFor(d.jour, spelc);
                      return (
                        <td
                          key={d.jour}
                          title={
                            c?.quotaExceeded
                              ? `Plafond SMS atteint : ${c.smsBlocked} SMS bloqué(s) ce jour (cumul ${c.creditsCumulative}/${c.smsQuota} crédits)`
                              : undefined
                          }
                          className={`px-3 py-1.5 text-right tabular-nums ${
                            c?.quotaExceeded ? "font-medium text-red-600" : "text-slate-500"
                          }`}
                        >
                          {c
                            ? `${c.mailCount} mail / ${c.smsSent} SMS (${c.creditsThisDay} crédits)${
                                c.smsBlocked > 0 ? ` +${c.smsBlocked} bloqué(s)` : ""
                              }`
                            : "—"}
                        </td>
                      );
                    })}
                    <td className="px-3 py-1.5 text-right font-medium tabular-nums text-slate-700">
                      {total.mail} mail / {total.sms} SMS ({total.credits} crédits)
                      {total.blocked > 0 && <span className="text-red-600"> +{total.blocked} bloqué(s)</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 bg-slate-50 font-medium text-slate-700">
                <td className="py-1.5 pr-4">Total</td>
                {days.map((d) => (
                  <td key={d.jour} className="px-3 py-1.5 text-right tabular-nums">
                    {d.totalMail} mail / {d.totalSmsSent} SMS ({d.totalCredits} crédits)
                    {d.totalSmsBlocked > 0 && <span className="text-red-600"> +{d.totalSmsBlocked} bloqué(s)</span>}
                  </td>
                ))}
                <td className="px-3 py-1.5 text-right tabular-nums">
                  {grandTotalMail} mail / {grandTotalSms} SMS ({grandTotalCredits} crédits)
                  {grandTotalBlocked > 0 && <span className="text-red-600"> +{grandTotalBlocked} bloqué(s)</span>}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

/**
 * Nombre de relances mail/SMS envoyées par jour et par Spelc (relances
 * réelles uniquement, hors envois de test — voir
 * services/relanceTracking.ts getRelanceDailyStatsAll). Le tableau est
 * hiérarchique (jour -> détail par Spelc, cliquer pour déplier) ; les deux
 * graphiques affichent soit le cumul national, soit un Spelc choisi dans le
 * sélecteur — un histogramme avec une série par Spelc (40+) ne serait pas
 * lisible.
 */
/** Masquée à la demande — code conservé tel quel pour une réactivation
 * éventuelle, repasser à true. */
const AFFICHER_SCENARIO_TEST = false;

function StatistiquesRelancesPanel() {
  const [rows, setRows] = useState<RelanceDailyPoint[]>([]);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [selectedSpelc, setSelectedSpelc] = useState(TOUS_SPELC);
  const [smsQuotas, setSmsQuotas] = useState<{ spelc: string; credits: number }[]>([]);
  const [plan, setPlan] = useState<BrevoPlanEntry[] | null>(null);
  const [simulation, setSimulation] = useState<SimulateZipResponse | null>(null);
  const [viewMode, setViewMode] = useState<"reel" | "simulation">("reel");

  useEffect(() => {
    api.get<{ rows: RelanceDailyPoint[] }>("/admin/relance-stats").then((r) => setRows(r.rows));
    api.get<{ rows: { spelc: string; credits: number }[] }>("/admin/sms-quotas").then((r) => setSmsQuotas(r.rows));
    api
      .get<{ plan: BrevoPlanEntry[] }>("/brevo/account")
      .then((r) => setPlan(r.plan))
      .catch(() => setPlan(null));
  }, []);

  function toggle(date: string) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
  }

  const spelcs = Array.from(
    new Set([...rows.map((r) => r.spelc), ...(simulation?.days.flatMap((d) => d.perSpelc.map((s) => s.spelc)) ?? [])])
  ).sort((a, b) => a.localeCompare(b));

  const dayGroups: DayGroup[] = (() => {
    const byDate = new Map<string, DaySpelcRow[]>();
    for (const r of rows) {
      const list = byDate.get(r.date) ?? [];
      list.push({ ...r, total: r.mailEnvoyes + r.smsEnvoyes });
      byDate.set(r.date, list);
    }
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, spelcRows]) => {
        const sorted = [...spelcRows].sort((a, b) => a.spelc.localeCompare(b.spelc));
        const mailEnvoyes = sorted.reduce((s, r) => s + r.mailEnvoyes, 0);
        const smsEnvoyes = sorted.reduce((s, r) => s + r.smsEnvoyes, 0);
        const mailErreurs = sorted.reduce((s, r) => s + r.mailErreurs, 0);
        const smsErreurs = sorted.reduce((s, r) => s + r.smsErreurs, 0);
        return { date, mailEnvoyes, smsEnvoyes, mailErreurs, smsErreurs, total: mailEnvoyes + smsEnvoyes, spelcs: sorted };
      });
  })();

  const totalMail = dayGroups.reduce((s, d) => s + d.mailEnvoyes, 0);
  const totalSms = dayGroups.reduce((s, d) => s + d.smsEnvoyes, 0);
  const totalMailErreurs = dayGroups.reduce((s, d) => s + d.mailErreurs, 0);
  const totalSmsErreurs = dayGroups.reduce((s, d) => s + d.smsErreurs, 0);

  // Série quotidienne pour les graphiques : agrégée nationalement, ou
  // filtrée sur le Spelc sélectionné — depuis les relances réelles, ou
  // depuis le dernier résultat de simulation importé (voir toggle
  // réel/simulation ci-dessous).
  const realChartData =
    selectedSpelc === TOUS_SPELC
      ? dayGroups.map((d) => ({ date: d.date, mailEnvoyes: d.mailEnvoyes, smsEnvoyes: d.smsEnvoyes }))
      : rows
          .filter((r) => r.spelc === selectedSpelc)
          .map((r) => ({ date: r.date, mailEnvoyes: r.mailEnvoyes, smsEnvoyes: r.smsEnvoyes }))
          .sort((a, b) => a.date.localeCompare(b.date));

  const simulationDays = simulation?.days ?? [];
  const simulationChartData =
    selectedSpelc === TOUS_SPELC
      ? simulationDays.map((d) => ({ date: d.jour, mailEnvoyes: d.totalMail, smsEnvoyes: d.totalSmsSent }))
      : simulationDays.map((d) => {
          const c = d.perSpelc.find((s) => s.spelc === selectedSpelc);
          return { date: d.jour, mailEnvoyes: c?.mailCount ?? 0, smsEnvoyes: c?.smsSent ?? 0 };
        });

  const chartData = viewMode === "reel" ? realChartData : simulationChartData;

  const cumulData: RelanceCumulPoint[] = chartData.reduce<RelanceCumulPoint[]>((acc, r) => {
    const prev = acc[acc.length - 1];
    acc.push({
      date: r.date,
      mailCumul: (prev?.mailCumul ?? 0) + r.mailEnvoyes,
      smsCumul: (prev?.smsCumul ?? 0) + r.smsEnvoyes,
    });
    return acc;
  }, []);

  const chartSubtitle =
    (selectedSpelc === TOUS_SPELC ? "Tous les Spelc" : selectedSpelc) +
    (viewMode === "simulation" ? " — simulation" : "");

  // Plafond de crédits SMS à afficher en ligne de référence sur l'histogramme
  // cumulatif : celui du Spelc sélectionné, ou la somme de tous les plafonds
  // configurés pour "Tous les Spelc" (quota national réparti). null si aucun
  // plafond n'est configuré pour la sélection courante — pas de ligne alors.
  const smsQuotaLine =
    selectedSpelc === TOUS_SPELC
      ? smsQuotas.length > 0
        ? smsQuotas.reduce((s, q) => s + q.credits, 0)
        : null
      : (smsQuotas.find((q) => q.spelc === selectedSpelc)?.credits ?? null);

  const mailCredits = findMailCredits(plan);
  const smsCredits = findSmsCredits(plan);

  return (
    <div className="space-y-4">
      <Card title="Crédits Brevo restants">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <p className="text-xs font-medium text-slate-500">Crédits mail restants</p>
            <p className="text-lg font-semibold text-slate-900">
              {mailCredits !== null ? mailCredits.toLocaleString("fr-FR") : "—"}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Crédits SMS restants</p>
            <p className="text-lg font-semibold text-slate-900">
              {smsCredits !== null ? smsCredits.toLocaleString("fr-FR") : "—"}
            </p>
          </div>
          <a
            href="https://app.brevo.com/billing/account/customize/message-credits?headerContent=false"
            target="_blank"
            rel="noreferrer"
            className="ml-auto rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
          >
            Acheter des crédits SMS
          </a>
        </div>
        {plan === null && (
          <p className="mt-2 text-xs text-slate-400">
            Crédits indisponibles (clé API Brevo non configurée, ou injoignable).
          </p>
        )}
      </Card>

      {AFFICHER_SCENARIO_TEST && (
        <Card title="Scénario de test (simulation de relances)">
          <SimulationRelancesPanel onResult={setSimulation} />
        </Card>
      )}

      <Card
        title="Relances par jour et par Spelc"
        subtitle="Relances réelles uniquement (hors envois de test). Erreurs = hard/soft bounce détecté après coup par le sondage Brevo (déjà compté dans envoyés). Cliquez sur un jour pour voir le détail par Spelc."
      >
        {dayGroups.length === 0 ? (
          <p className="text-sm text-slate-400">Aucune relance envoyée pour le moment.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                  <th className="py-2 pr-4">Jour / Spelc</th>
                  <th className="px-4 py-2">Mails envoyés</th>
                  <th className="px-4 py-2">Mails erreurs</th>
                  <th className="px-4 py-2">SMS envoyés</th>
                  <th className="px-4 py-2">SMS erreurs</th>
                  <th className="px-4 py-2">Total</th>
                </tr>
              </thead>
              <tbody>
                {dayGroups.map((d) => (
                  <Fragment key={d.date}>
                    <tr
                      className="cursor-pointer border-b border-slate-100 hover:bg-slate-50"
                      onClick={() => toggle(d.date)}
                    >
                      <td className="py-1.5 pr-4 font-medium text-slate-800">
                        <span className="mr-1 inline-block w-3 text-slate-400">{open.has(d.date) ? "▾" : "▸"}</span>
                        {formatJour(d.date)}
                      </td>
                      <td className="px-4 py-1.5">{d.mailEnvoyes.toLocaleString("fr-FR")}</td>
                      <td className="px-4 py-1.5 text-red-600">{d.mailErreurs.toLocaleString("fr-FR")}</td>
                      <td className="px-4 py-1.5">{d.smsEnvoyes.toLocaleString("fr-FR")}</td>
                      <td className="px-4 py-1.5 text-red-600">{d.smsErreurs.toLocaleString("fr-FR")}</td>
                      <td className="px-4 py-1.5 font-medium text-slate-700">{d.total.toLocaleString("fr-FR")}</td>
                    </tr>
                    {open.has(d.date) &&
                      d.spelcs.map((s) => (
                        <tr key={d.date + s.spelc} className="border-b border-slate-50 bg-slate-50/60">
                          <td className="py-1 pl-8 pr-4 text-slate-600">{s.spelc}</td>
                          <td className="px-4 py-1 text-slate-500">{s.mailEnvoyes.toLocaleString("fr-FR")}</td>
                          <td className="px-4 py-1 text-red-500">{s.mailErreurs.toLocaleString("fr-FR")}</td>
                          <td className="px-4 py-1 text-slate-500">{s.smsEnvoyes.toLocaleString("fr-FR")}</td>
                          <td className="px-4 py-1 text-red-500">{s.smsErreurs.toLocaleString("fr-FR")}</td>
                          <td className="px-4 py-1 text-slate-500">{s.total.toLocaleString("fr-FR")}</td>
                        </tr>
                      ))}
                  </Fragment>
                ))}
                <tr className="border-t border-slate-200 bg-slate-50 font-medium text-slate-700">
                  <td className="py-1.5 pr-4">Total</td>
                  <td className="px-4 py-1.5">{totalMail.toLocaleString("fr-FR")}</td>
                  <td className="px-4 py-1.5 text-red-600">{totalMailErreurs.toLocaleString("fr-FR")}</td>
                  <td className="px-4 py-1.5">{totalSms.toLocaleString("fr-FR")}</td>
                  <td className="px-4 py-1.5 text-red-600">{totalSmsErreurs.toLocaleString("fr-FR")}</td>
                  <td className="px-4 py-1.5">{(totalMail + totalSms).toLocaleString("fr-FR")}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-center gap-4">
        <div>
          <label className="text-xs font-medium text-slate-500">Graphiques pour :</label>
          <select
            className="ml-2 rounded-md border border-slate-300 px-2 py-1 text-sm"
            value={selectedSpelc}
            onChange={(e) => setSelectedSpelc(e.target.value)}
          >
            <option value={TOUS_SPELC}>Tous les Spelc</option>
            {spelcs.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        {AFFICHER_SCENARIO_TEST && (
          <div className="inline-flex rounded-md border border-slate-300 text-sm">
            <button
              type="button"
              onClick={() => setViewMode("reel")}
              className={`rounded-l-md px-3 py-1 ${
                viewMode === "reel" ? "bg-blue-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              Réel
            </button>
            <button
              type="button"
              onClick={() => setViewMode("simulation")}
              disabled={!simulation}
              title={!simulation ? "Importez d'abord un scénario de test ci-dessus" : undefined}
              className={`rounded-r-md border-l border-slate-300 px-3 py-1 ${
                viewMode === "simulation"
                  ? "bg-blue-600 text-white"
                  : simulation
                    ? "bg-white text-slate-600 hover:bg-slate-50"
                    : "cursor-not-allowed bg-slate-50 text-slate-400"
              }`}
            >
              Simulation
            </button>
          </div>
        )}
      </div>

      <Card title="Histogramme des relances par jour" subtitle={chartSubtitle}>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tickFormatter={formatJour} tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
              <Tooltip labelFormatter={(label) => `Jour du ${formatJour(String(label))}`} />
              <Legend />
              <Bar dataKey="mailEnvoyes" name="Mails" fill={CATEGORICAL[0]} />
              <Bar dataKey="smsEnvoyes" name="SMS" fill={CATEGORICAL[2]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        {chartData.length === 0 && (
          <p className="text-sm text-slate-400">
            {viewMode === "simulation"
              ? "Aucun résultat de simulation pour le moment — importez un scénario de test ci-dessus."
              : "Aucune relance envoyée pour le moment."}
          </p>
        )}
      </Card>

      <Card title="Histogramme cumulatif des relances" subtitle={chartSubtitle}>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={cumulData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tickFormatter={formatJour} tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
              <Tooltip labelFormatter={(label) => `Jour du ${formatJour(String(label))}`} />
              <Legend />
              <Bar dataKey="mailCumul" name="Mails (cumul)" fill={CATEGORICAL[0]} />
              <Bar dataKey="smsCumul" name="SMS (cumul)" fill={CATEGORICAL[2]} />
              {smsQuotaLine !== null && (
                <ReferenceLine
                  y={smsQuotaLine}
                  stroke={CATEGORICAL[3]}
                  strokeDasharray="6 3"
                  strokeWidth={2}
                  label={{
                    value: `Quota SMS : ${smsQuotaLine.toLocaleString("fr-FR")}`,
                    position: "insideTopRight",
                    fontSize: 11,
                    fill: CATEGORICAL[3],
                  }}
                />
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>
        {cumulData.length === 0 && (
          <p className="text-sm text-slate-400">
            {viewMode === "simulation"
              ? "Aucun résultat de simulation pour le moment — importez un scénario de test ci-dessus."
              : "Aucune relance envoyée pour le moment."}
          </p>
        )}
      </Card>
    </div>
  );
}

function EmptyRow({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="py-2 text-sm text-slate-400">
        {children}
      </td>
    </tr>
  );
}

/**
 * Six indicateurs transversaux (tous Spelc) pour piloter la campagne de
 * relance au niveau national — voir backend/services/adminStats.ts pour le
 * détail de chaque calcul. Un seul appel au chargement : ce sont des
 * agrégats coûteux (rapprochement adhérents/émargements par Spelc), pas
 * des données qui changent en cours de consultation de l'onglet.
 */
function StatistiquesAvanceesPanel() {
  const [data, setData] = useState<AdminStatsAvancees | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<AdminStatsAvancees>("/admin/stats-avancees")
      .then(setData)
      .catch((err) => setError((err as Error).message));
  }, []);

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!data) return <p className="text-sm text-slate-400">Chargement…</p>;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card
        title="Désinscriptions par Spelc et par canal"
        subtitle="Relances optées hors mail/SMS (lien de désinscription cliqué), attribuées au Spelc via le fichier adhérents."
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <th className="py-1.5 pr-4">Spelc</th>
              <th className="py-1.5 pr-4 text-right">Mail</th>
              <th className="py-1.5 pr-4 text-right">SMS</th>
              <th className="py-1.5 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {data.desinscriptions.rows.length === 0 ? (
              <EmptyRow colSpan={4}>Aucune désinscription pour le moment.</EmptyRow>
            ) : (
              data.desinscriptions.rows.map((r) => (
                <tr key={r.spelc} className="border-b border-slate-100">
                  <td className="py-1.5 pr-4 text-slate-700">{r.spelc}</td>
                  <td className="py-1.5 pr-4 text-right text-slate-700">{r.mail}</td>
                  <td className="py-1.5 pr-4 text-right text-slate-700">{r.sms}</td>
                  <td className="py-1.5 text-right font-medium text-slate-900">{r.total}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        {data.desinscriptions.nonAttribuees > 0 && (
          <p className="mt-2 text-xs text-slate-400">
            + {data.desinscriptions.nonAttribuees} désinscription(s) dont le contact n'est retrouvé dans aucun fichier adhérents.
          </p>
        )}
      </Card>

      <Card
        title="Crédits SMS réels vs estimés"
        subtitle="Crédits Brevo réellement facturés comparés à l'estimation faite avant envoi (lib/smsSegments.ts) — un écart important signale des messages plus longs ou en UCS-2 qu'anticipé."
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <th className="py-1.5 pr-4">Spelc</th>
              <th className="py-1.5 pr-4 text-right">Réels</th>
              <th className="py-1.5 pr-4 text-right">Estimés</th>
              <th className="py-1.5 text-right">Écart</th>
            </tr>
          </thead>
          <tbody>
            {data.creditsSms.length === 0 ? (
              <EmptyRow colSpan={4}>Aucun SMS réel envoyé depuis l'ajout de cette estimation.</EmptyRow>
            ) : (
              data.creditsSms.map((r) => (
                <tr key={r.spelc} className="border-b border-slate-100">
                  <td className="py-1.5 pr-4 text-slate-700">{r.spelc}</td>
                  <td className="py-1.5 pr-4 text-right text-slate-700">{r.reels.toLocaleString("fr-FR")}</td>
                  <td className="py-1.5 pr-4 text-right text-slate-700">{r.estimes.toLocaleString("fr-FR")}</td>
                  <td
                    className={`py-1.5 text-right font-medium ${
                      r.ecartPct === null ? "text-slate-400" : r.ecartPct > 0 ? "text-orange-600" : "text-slate-700"
                    }`}
                  >
                    {r.ecartPct === null ? "—" : `${r.ecartPct > 0 ? "+" : ""}${r.ecartPct}%`}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>

      <Card
        title="Spelc proches ou au plafond SMS"
        subtitle="Spelc ayant consommé 80% ou plus de leur plafond de crédits SMS (services/smsQuota.ts)."
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <th className="py-1.5 pr-4">Spelc</th>
              <th className="py-1.5 pr-4 text-right">Utilisés</th>
              <th className="py-1.5 pr-4 text-right">Plafond</th>
              <th className="py-1.5 text-right">%</th>
            </tr>
          </thead>
          <tbody>
            {data.plafondsSms.length === 0 ? (
              <EmptyRow colSpan={4}>Aucun Spelc proche de son plafond.</EmptyRow>
            ) : (
              data.plafondsSms.map((r) => (
                <tr key={r.spelc} className="border-b border-slate-100">
                  <td className="py-1.5 pr-4 text-slate-700">{r.spelc}</td>
                  <td className="py-1.5 pr-4 text-right text-slate-700">{r.used.toLocaleString("fr-FR")}</td>
                  <td className="py-1.5 pr-4 text-right text-slate-700">{r.quota.toLocaleString("fr-FR")}</td>
                  <td className={`py-1.5 text-right font-medium ${r.reached ? "text-red-600" : "text-orange-600"}`}>
                    {r.pctUsed}%{r.reached && " (atteint)"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>

      <Card
        title="Efficacité de la dernière campagne"
        subtitle="Taux de participation des adhérents retrouvés, juste avant puis depuis la dernière campagne réelle (mail ou SMS) de chaque Spelc."
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <th className="py-1.5 pr-4">Spelc</th>
              <th className="py-1.5 pr-4">Dernière campagne</th>
              <th className="py-1.5 pr-4 text-right">Avant</th>
              <th className="py-1.5 pr-4 text-right">Après</th>
              <th className="py-1.5 text-right">Progression</th>
            </tr>
          </thead>
          <tbody>
            {data.efficaciteRelances.length === 0 ? (
              <EmptyRow colSpan={5}>Aucune campagne réelle envoyée pour le moment.</EmptyRow>
            ) : (
              data.efficaciteRelances.map((r) => (
                <tr key={r.spelc} className="border-b border-slate-100">
                  <td className="py-1.5 pr-4 text-slate-700">{r.spelc}</td>
                  <td className="py-1.5 pr-4 text-slate-500">{r.derniereCampagneDate}</td>
                  <td className="py-1.5 pr-4 text-right text-slate-700">{r.tauxAvant === null ? "—" : `${r.tauxAvant}%`}</td>
                  <td className="py-1.5 pr-4 text-right text-slate-700">{r.tauxApres === null ? "—" : `${r.tauxApres}%`}</td>
                  <td
                    className={`py-1.5 text-right font-medium ${
                      r.progressionPoints === null
                        ? "text-slate-400"
                        : r.progressionPoints > 0
                          ? "text-green-700"
                          : r.progressionPoints < 0
                            ? "text-red-600"
                            : "text-slate-700"
                    }`}
                  >
                    {r.progressionPoints === null ? "—" : `${r.progressionPoints > 0 ? "+" : ""}${r.progressionPoints} pts`}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>

      <Card
        title="Spelc n'ayant encore rien envoyé"
        subtitle="Spelc avec des adhérents non-votants retrouvés, mais sans la moindre relance réelle (mail ou SMS) envoyée à ce jour."
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <th className="py-1.5 pr-4">Spelc</th>
              <th className="py-1.5 text-right">Non-votants</th>
            </tr>
          </thead>
          <tbody>
            {data.spelcsSansEnvoi.length === 0 ? (
              <EmptyRow colSpan={2}>Tous les Spelc ont lancé au moins une relance.</EmptyRow>
            ) : (
              data.spelcsSansEnvoi.map((r) => (
                <tr key={r.spelc} className="border-b border-slate-100">
                  <td className="py-1.5 pr-4 text-slate-700">{r.spelc}</td>
                  <td className="py-1.5 text-right font-medium text-orange-600">{r.nonVotants}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>

      <Card
        title="Qualité du rapprochement"
        subtitle="Part des adhérents jamais retrouvés dans les émargements (ni au scrutin local, ni au national) — un taux élevé signale un fichier adhérents à nettoyer (orthographe, nom de naissance...)."
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <th className="py-1.5 pr-4">Spelc</th>
              <th className="py-1.5 pr-4 text-right">Adhérents</th>
              <th className="py-1.5 pr-4 text-right">Jamais retrouvés</th>
              <th className="py-1.5 text-right">%</th>
            </tr>
          </thead>
          <tbody>
            {data.qualiteRapprochement.length === 0 ? (
              <EmptyRow colSpan={4}>Aucun adhérent importé pour le moment.</EmptyRow>
            ) : (
              data.qualiteRapprochement.map((r) => (
                <tr key={r.spelc} className="border-b border-slate-100">
                  <td className="py-1.5 pr-4 text-slate-700">{r.spelc}</td>
                  <td className="py-1.5 pr-4 text-right text-slate-700">{r.totalAdherents}</td>
                  <td className="py-1.5 pr-4 text-right text-slate-700">{r.jamaisRetrouves}</td>
                  <td className={`py-1.5 text-right font-medium ${r.pctJamaisRetrouves >= 20 ? "text-orange-600" : "text-slate-700"}`}>
                    {r.pctJamaisRetrouves}%
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function UsersPanel() {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [academies, setAcademies] = useState<string[]>([]);
  const [spelcs, setSpelcs] = useState<string[]>([]);
  const [form, setForm] = useState<{
    email: string;
    password: string;
    role: Role;
    academie: string;
    spelc: string;
    nom: string;
    prenom: string;
    mobile: string;
    notificationChannel: ManagedUser["notification_channel"];
  }>({
    email: "",
    password: "",
    role: "admin_academique",
    academie: "",
    spelc: "",
    nom: "",
    prenom: "",
    mobile: "",
    notificationChannel: "email",
  });
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editEmail, setEditEmail] = useState("");
  const [editMobile, setEditMobile] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  function refresh() {
    api.get<{ users: ManagedUser[] }>("/admin/users").then((r) => setUsers(r.users));
  }

  function startEditEmail(u: ManagedUser) {
    setEditingId(u.id);
    setEditEmail(u.email);
    setEditMobile(u.mobile ?? "");
    setEditError(null);
  }

  async function saveEmail(id: number) {
    setEditError(null);
    try {
      await api.put(`/admin/users/${id}`, { email: editEmail, mobile: editMobile });
      setEditingId(null);
      refresh();
    } catch (err) {
      setEditError((err as Error).message);
    }
  }

  /** Changement direct, sans passer par le mode édition (bouton "Modifier") —
   * on renvoie l'email et le mobile actuels tels quels pour ne pas les
   * écraser (PUT /admin/users/:id attend toujours ces deux champs). */
  async function changeNotificationChannel(u: ManagedUser, channel: ManagedUser["notification_channel"]) {
    setError(null);
    try {
      await api.put(`/admin/users/${u.id}`, { email: u.email, mobile: u.mobile ?? undefined, notificationChannel: channel });
      refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    refresh();
    api.get<{ academies: string[] }>("/admin/reference/academies").then((r) => setAcademies(r.academies));
    api.get<{ spelcs: { spelc: string }[] }>("/admin/reference/spelcs").then((r) => setSpelcs(r.spelcs.map((s) => s.spelc)));
  }, []);

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.post("/admin/users", {
        email: form.email,
        password: form.password,
        role: form.role,
        academie:
          form.role === "admin_academique" || (MESSAGERIE_ROLES.includes(form.role) && !NATIONAL_MESSAGERIE_ROLES.includes(form.role))
            ? form.academie || undefined
            : undefined,
        spelc:
          form.role === "admin_spelc" || (MESSAGERIE_ROLES.includes(form.role) && !NATIONAL_MESSAGERIE_ROLES.includes(form.role))
            ? form.spelc || undefined
            : undefined,
        nom: form.nom || undefined,
        prenom: form.prenom || undefined,
        mobile: form.mobile || undefined,
        notificationChannel: form.notificationChannel,
      });
      setForm({
        email: "",
        password: "",
        role: "admin_academique",
        academie: "",
        spelc: "",
        nom: "",
        prenom: "",
        mobile: "",
        notificationChannel: "email",
      });
      refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <Card title="Créer un compte administrateur">
        <form onSubmit={createUser} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input
            placeholder="Nom"
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            value={form.nom}
            onChange={(e) => setForm({ ...form, nom: e.target.value })}
          />
          <input
            placeholder="Prénom"
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            value={form.prenom}
            onChange={(e) => setForm({ ...form, prenom: e.target.value })}
          />
          <input
            required
            type="email"
            placeholder="Email"
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <input
            required
            type="password"
            placeholder="Mot de passe"
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
          <input
            type="tel"
            placeholder="Mobile (optionnel, pour SMS)"
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            value={form.mobile}
            onChange={(e) => setForm({ ...form, mobile: e.target.value })}
          />
          <select
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            value={form.notificationChannel}
            onChange={(e) => setForm({ ...form, notificationChannel: e.target.value as ManagedUser["notification_channel"] })}
          >
            <option value="email">Notification par e-mail</option>
            <option value="sms">Notification par SMS</option>
            <option value="none">Aucune notification</option>
          </select>
          <select
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value as Role })}
          >
            <option value="admin_academique">{ROLE_LABELS.admin_academique}</option>
            <option value="admin_spelc">{ROLE_LABELS.admin_spelc}</option>
            <option value="admin_general">{ROLE_LABELS.admin_general}</option>
            {MESSAGERIE_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
          {(form.role === "admin_academique" ||
            (MESSAGERIE_ROLES.includes(form.role) && !NATIONAL_MESSAGERIE_ROLES.includes(form.role))) && (
            <select
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              value={form.academie}
              onChange={(e) => setForm({ ...form, academie: e.target.value })}
            >
              <option value="">Académie…</option>
              {academies.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          )}
          {(form.role === "admin_spelc" ||
            (MESSAGERIE_ROLES.includes(form.role) && !NATIONAL_MESSAGERIE_ROLES.includes(form.role))) && (
            <select
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              value={form.spelc}
              onChange={(e) => setForm({ ...form, spelc: e.target.value })}
            >
              <option value="">Spelc…</option>
              {spelcs.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}
          {MESSAGERIE_ROLES.includes(form.role) && !NATIONAL_MESSAGERIE_ROLES.includes(form.role) && (
            <p className="col-span-full text-xs text-slate-400 sm:col-span-2 lg:col-span-5">
              Renseignez une académie OU un Spelc (pas forcément les deux) pour ce rôle.
            </p>
          )}
          {NATIONAL_MESSAGERIE_ROLES.includes(form.role) && (
            <p className="col-span-full text-xs text-slate-400 sm:col-span-2 lg:col-span-5">
              Ce rôle couvre toutes les académies et tous les Spelcs : aucune académie ni Spelc à renseigner.
            </p>
          )}
          <button className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700">
            Créer
          </button>
        </form>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </Card>

      <Card title="Comptes existants">
        {error && <p className="mb-2 text-sm text-red-600">{error}</p>}
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
              <th className="py-2 pr-4">Nom</th>
              <th className="px-4 py-2">Prénom</th>
              <th className="px-4 py-2">Email</th>
              <th className="px-4 py-2">Mobile</th>
              <th className="px-4 py-2">Notification</th>
              <th className="px-4 py-2">Rôle</th>
              <th className="px-4 py-2">Périmètre</th>
              <th className="px-4 py-2">Mot de passe</th>
              <th className="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-slate-100">
                <td className="py-1.5 pr-4">{u.nom ?? "—"}</td>
                <td className="px-4 py-1.5">{u.prenom ?? "—"}</td>
                <td className="px-4 py-1.5">
                  {editingId === u.id ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="email"
                        autoFocus
                        className="w-48 rounded-md border border-slate-300 px-1.5 py-1 text-sm"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") saveEmail(u.id);
                          if (e.key === "Escape") setEditingId(null);
                        }}
                      />
                      <button
                        className="rounded-md bg-emerald-600 px-2 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                        onClick={() => saveEmail(u.id)}
                      >
                        Enregistrer
                      </button>
                      <button
                        className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
                        onClick={() => setEditingId(null)}
                      >
                        Annuler
                      </button>
                      {editError && <span className="text-xs text-red-600">{editError}</span>}
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-2">
                      {u.email}
                      <button
                        className="text-xs text-slate-400 hover:text-slate-600 hover:underline"
                        onClick={() => startEditEmail(u)}
                      >
                        Modifier
                      </button>
                    </span>
                  )}
                </td>
                <td className="px-4 py-1.5 text-slate-500">
                  {editingId === u.id ? (
                    <input
                      type="tel"
                      placeholder="Mobile"
                      className="w-32 rounded-md border border-slate-300 px-1.5 py-1 text-sm"
                      value={editMobile}
                      onChange={(e) => setEditMobile(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") saveEmail(u.id);
                        if (e.key === "Escape") setEditingId(null);
                      }}
                    />
                  ) : (
                    <span className="inline-flex items-center gap-2">
                      {u.mobile ?? "—"}
                      <button
                        className="text-xs text-slate-400 hover:text-slate-600 hover:underline"
                        onClick={() => startEditEmail(u)}
                      >
                        Modifier
                      </button>
                    </span>
                  )}
                </td>
                <td className="px-4 py-1.5 text-slate-500">
                  <select
                    className="rounded-md border border-slate-300 px-1.5 py-1 text-sm"
                    value={u.notification_channel}
                    onChange={(e) => changeNotificationChannel(u, e.target.value as ManagedUser["notification_channel"])}
                  >
                    <option value="email">{NOTIFICATION_CHANNEL_LABELS.email}</option>
                    <option value="sms">{NOTIFICATION_CHANNEL_LABELS.sms}</option>
                    <option value="none">{NOTIFICATION_CHANNEL_LABELS.none}</option>
                  </select>
                </td>
                <td className="px-4 py-1.5">{ROLE_LABELS[u.role]}</td>
                <td className="px-4 py-1.5 text-slate-500">
                  {u.academie ?? u.spelc ?? "—"}
                  {u.academie && u.spelc ? ` / ${u.spelc}` : ""}
                </td>
                <td className="px-4 py-1.5">
                  {u.must_change_password ? (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-700">
                      À changer
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">—</span>
                  )}
                </td>
                <td className="px-4 py-1.5 text-right">
                  {u.role !== "admin_general" && (
                    <button
                      className="text-xs text-red-600 hover:underline"
                      onClick={async () => {
                        if (!confirm(`Supprimer le compte "${u.email}" ?`)) return;
                        setError(null);
                        try {
                          await api.delete(`/admin/users/${u.id}`);
                          refresh();
                        } catch (err) {
                          setError((err as Error).message);
                        }
                      }}
                    >
                      Supprimer
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <FileUploadCard
        title="Importer des admins général / Spelc / académiques (CSV ou Excel)"
        subtitle={
          "Mot de passe attribué à chaque compte créé : \"ElectionsCCM2026\" (à changer à la première connexion). " +
          "Les Spelc/académies doivent déjà exister dans les référentiels (onglet Référentiels). " +
          "Spelc/academie non requis pour type_admin=general."
        }
        expectedColumns={["type_admin (general|spelc|academique)", "nom", "prenom", "email", "spelc", "academie"]}
        accept=".csv,.xlsx"
        onUpload={async (file) => {
          const fd = new FormData();
          fd.append("file", file);
          const res = await api.upload<{ created: number; errors: { row: number; message: string }[] }>(
            "/admin/users/import",
            fd
          );
          refresh();
          const summary = `${res.created} compte(s) créé(s).`;
          if (res.errors.length > 0) {
            const errorLines = res.errors.map((e) => `Ligne ${e.row} : ${e.message}`);
            throw new Error(`${summary}\n${errorLines.join("\n")}`);
          }
          return summary;
        }}
      />
    </div>
  );
}

function AdherentsImportStatusPanel() {
  const [rows, setRows] = useState<AdherentsImportStatusRow[] | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    api.get<{ rows: AdherentsImportStatusRow[] }>("/admin/adherents-import-status").then((r) => setRows(r.rows));
  }, []);

  if (!rows) return <Card title="Fichier adhérents importé ?"><p className="text-sm text-slate-400">Chargement…</p></Card>;

  const sansImport = rows.filter((r) => r.nbAdherents === 0);
  const avecImport = rows.filter((r) => r.nbAdherents > 0);
  const totalAdherents = rows.reduce((s, r) => s + r.nbAdherents, 0);
  const totalRapproches = rows.reduce((s, r) => s + r.rapproches, 0);
  const totalARelancer = rows.reduce((s, r) => s + r.aRelancer, 0);

  async function exportExcel() {
    setExporting(true);
    try {
      await api.download("/stats/table-export", "fichier-adherents-importe.xlsx", {
        filename: "fichier-adherents-importe.xlsx",
        sheetName: "Fichier adhérents importé",
        headers: ["Spelc", "Adhérents importés", "Adhérents rapprochés", "Adhérents à relancer", "Dernier import", "Statut"],
        rows: [...avecImport, ...sansImport].map((r) => [
          r.spelc,
          r.nbAdherents,
          r.rapproches,
          r.aRelancer,
          r.derniereMaj ?? "",
          r.nbAdherents > 0 ? "Importé" : "Pas importé",
        ]),
      });
    } finally {
      setExporting(false);
    }
  }

  return (
    <Card
      title="Fichier adhérents importé ?"
      subtitle="Par Spelc, nombre d'adhérents actuellement chargés, adhérents rapprochés des émargements, adhérents à relancer et date du dernier import."
      action={
        <button
          type="button"
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-60"
          disabled={exporting}
          onClick={exportExcel}
        >
          {exporting ? "Export…" : "Export Excel"}
        </button>
      }
    >
      {sansImport.length > 0 && (
        <p className="mb-3 text-sm text-orange-600">
          {sansImport.length} Spelc n'ont encore importé aucun fichier adhérents : {sansImport.map((r) => r.spelc).join(", ")}.
        </p>
      )}
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
            <th className="py-1.5 pr-4">Spelc</th>
            <th className="py-1.5 pr-4 text-right">Adhérents importés</th>
            <th className="py-1.5 pr-4 text-right">Adhérents rapprochés</th>
            <th className="py-1.5 pr-4 text-right">Adhérents à relancer</th>
            <th className="py-1.5 pr-4">Dernier import</th>
            <th className="py-1.5"></th>
          </tr>
        </thead>
        <tbody>
          {[...avecImport, ...sansImport].map((r) => (
            <tr key={r.spelc} className="border-b border-slate-100">
              <td className="py-1.5 pr-4 text-slate-700">{r.spelc}</td>
              <td className="py-1.5 pr-4 text-right text-slate-700">{r.nbAdherents}</td>
              <td className="py-1.5 pr-4 text-right text-slate-700">{r.rapproches}</td>
              <td className="py-1.5 pr-4 text-right text-slate-700">{r.aRelancer}</td>
              <td className="py-1.5 pr-4 text-slate-500">{r.derniereMaj ?? "—"}</td>
              <td className="py-1.5">
                {r.nbAdherents > 0 ? (
                  <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">Importé</span>
                ) : (
                  <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-medium text-orange-700">Pas importé</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-slate-200 font-medium text-slate-700">
            <td className="py-1.5 pr-4">Total</td>
            <td className="py-1.5 pr-4 text-right">{totalAdherents.toLocaleString("fr-FR")}</td>
            <td className="py-1.5 pr-4 text-right">{totalRapproches.toLocaleString("fr-FR")}</td>
            <td className="py-1.5 pr-4 text-right">{totalARelancer.toLocaleString("fr-FR")}</td>
            <td className="py-1.5 pr-4"></td>
            <td className="py-1.5"></td>
          </tr>
        </tfoot>
      </table>
    </Card>
  );
}

function AdherentsAdminPanel() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <FileUploadCard
        title="Importer tous les adhérents (tous les Spelcs)"
        subtitle="Remplace entièrement la liste de chaque Spelc mentionné dans le fichier (les Spelcs absents du fichier ne sont pas touchés). Le nom de naissance est facultatif (sert uniquement au rapprochement approximatif)."
        expectedColumns={["spelc", "nom", "prenom", "mail", "mobile", "nom de naissance (facultatif)"]}
        accept=".csv,.xlsx"
        onUpload={async (file) => {
          const fd = new FormData();
          fd.append("file", file);
          const res = await api.upload<{ spelcsProcessed: number; totalAdherents: number; errors: { row: number; message: string }[] }>(
            "/adherents/import-all",
            fd
          );
          const summary = `${res.spelcsProcessed} Spelc(s) mis à jour, ${res.totalAdherents} adhérent(s) importé(s).`;
          if (res.errors.length > 0) {
            const errorLines = res.errors.map((e) => `Ligne ${e.row} : ${e.message}`);
            throw new Error(`${summary}\n${errorLines.join("\n")}`);
          }
          return summary;
        }}
      />
      <Card title="Supprimer tous les adhérents">
        <p className="mb-3 text-sm text-slate-500">
          Supprime la liste d'adhérents de tous les Spelcs, sans exception. Action irréversible.
        </p>
        <button
          disabled={busy}
          onClick={async () => {
            if (!confirm("Supprimer tous les adhérents de tous les Spelcs ? Cette action est irréversible.")) return;
            setBusy(true);
            setMessage(null);
            try {
              const res = await api.delete<{ deleted: number }>("/adherents/all");
              setMessage(`${res.deleted} adhérent(s) supprimé(s).`);
            } catch (err) {
              setMessage((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
          className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
        >
          {busy ? "Suppression en cours…" : "Supprimer tous les adhérents"}
        </button>
        {message && <p className="mt-2 text-sm text-slate-600">{message}</p>}
      </Card>
      <AdherentsImportStatusPanel />
    </div>
  );
}

/**
 * Détail du plafond de crédits SMS par Spelc (plafond/consommé/restant),
 * pour tous les Spelc du référentiel — y compris ceux sans plafond
 * configuré (ex. absents du dernier fichier "Crédits SMS par Spelc"
 * importé), contrairement à la carte "Spelc proches ou au plafond SMS" de
 * l'onglet Statistiques relances qui ne liste que ceux déjà à 80% ou plus.
 */
// Exclus de cette carte à la demande de l'admin général (non pertinents
// pour le suivi des crédits SMS) — reste par ailleurs dans le référentiel,
// inchangé partout ailleurs dans l'application.
const SPELC_EXCLUS_CREDITS_SMS = new Set(["Haute-Savoie"]);

function SmsQuotaDetailsCard() {
  const [rows, setRows] = useState<SmsQuotaDetailRow[] | null>(null);

  useEffect(() => {
    api.get<{ rows: SmsQuotaDetailRow[] }>("/admin/sms-quota-details").then((r) => setRows(r.rows));
  }, []);

  const rowsAffichees = rows?.filter((r) => !SPELC_EXCLUS_CREDITS_SMS.has(r.spelc)) ?? null;

  return (
    <Card
      title="Détails crédits SMS par Spelc"
      subtitle="Plafond, crédits déjà consommés et restants pour chaque Spelc du référentiel."
    >
      {!rowsAffichees ? (
        <p className="text-sm text-slate-400">Chargement…</p>
      ) : (
        <div className="max-h-96 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white">
              <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                <th className="py-1.5 pr-4">Spelc</th>
                <th className="py-1.5 pr-4 text-right">Adhérents déclarés gratuits</th>
                <th className="py-1.5 pr-4 text-right">Achats SMS supplémentaires</th>
                <th className="py-1.5 pr-4 text-right">Plafond</th>
                <th className="py-1.5 pr-4 text-right">Consommé</th>
                <th className="py-1.5 text-right">Restant</th>
              </tr>
            </thead>
            <tbody>
              {rowsAffichees.map((r) => (
                <tr key={r.spelc} className="border-b border-slate-100">
                  <td className="py-1.5 pr-4 text-slate-700">{r.spelc}</td>
                  <td className="py-1.5 pr-4 text-right text-slate-500">
                    {r.adherentsGratuits === null ? "—" : r.adherentsGratuits.toLocaleString("fr-FR")}
                  </td>
                  <td className="py-1.5 pr-4 text-right text-slate-500">
                    {r.achatsSupplementaires === null ? "—" : r.achatsSupplementaires.toLocaleString("fr-FR")}
                  </td>
                  <td className="py-1.5 pr-4 text-right text-slate-700">
                    {r.quota === null ? (
                      <span className="text-slate-400">(non configuré)</span>
                    ) : (
                      r.quota.toLocaleString("fr-FR")
                    )}
                  </td>
                  <td className="py-1.5 pr-4 text-right text-slate-700">{r.used.toLocaleString("fr-FR")}</td>
                  <td
                    className={`py-1.5 text-right font-medium ${r.reached ? "text-red-600" : "text-slate-700"}`}
                  >
                    {r.remaining === null ? "—" : r.remaining.toLocaleString("fr-FR")}
                    {r.reached && " (atteint)"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function ReferentielsPanel() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <FileUploadCard
        title="Départements / Spelc / Académies"
        subtitle="Fichier Excel de correspondance. 1re ligne = en-têtes (peu importe leur libellé, seul l'ordre des colonnes compte). Département sur 2 chiffres (971/972/973/974/976/978 pour les DOM)."
        expectedColumns={["Département", "Spelc de rattachement", "Académie"]}
        accept=".xlsx"
        onUpload={async (file) => {
          const fd = new FormData();
          fd.append("file", file);
          const res = await api.upload<{ departements: number; spelcs: number }>("/admin/reference/departements", fd);
          return `${res.departements} départements, ${res.spelcs} Spelcs chargés.`;
        }}
      />
      <FileUploadCard
        title="Scrutins académiques"
        subtitle="Types CCMI/CCMA/CCMD/CCML par académie. 1re ligne = en-têtes, une seule feuille prise en compte."
        expectedColumns={["Académie", "Type scrutin 1er degré", "Type scrutin 2nd degré"]}
        accept=".xlsx"
        onUpload={async (file) => {
          const fd = new FormData();
          fd.append("file", file);
          const res = await api.upload<{ count: number }>("/admin/reference/academie-scrutins", fd);
          return `${res.count} académies chargées.`;
        }}
      />
      <FileUploadCard
        title="Crédits SMS par Spelc"
        subtitle="Plafond de crédits SMS réparti par Spelc (colonne B = nom du Spelc, colonne E = total crédits alloués). Une fois le plafond atteint (crédits cumulés utilisés par le Spelc), ses campagnes SMS sont bloquées."
        expectedColumns={["(A) Départements", "(B) Syndicats adhérents", "(C) Adhérents déclarés gratuits", "(D) Achats SMS supplémentaires", "(E) Total crédits SMS"]}
        accept=".xlsx"
        onUpload={async (file) => {
          const fd = new FormData();
          fd.append("file", file);
          const res = await api.upload<{ count: number }>("/admin/reference/sms-quota", fd);
          return `${res.count} Spelc(s) chargé(s).`;
        }}
      />
      <div className="md:col-span-2">
        <SmsQuotaDetailsCard />
      </div>
      <FileUploadCard
        title="Relances SMS des Spelc"
        subtitle={
          'Plan de relance SMS par Spelc et par jour du scrutin (feuille "Relances SMS" du fichier : colonne Spelc, ' +
          'une colonne "Oui"/"Non" par jour (03/12 à 10/12), puis en colonne "Crédits SMS" le plafond de crédits SMS ' +
          "alloué à ce Spelc — remplace alors la carte « Crédits SMS par Spelc » pour ce chargement). Utilisé par la " +
          "simulation de relances (onglet Statistiques relances) : un Spelc marqué \"Non\" un jour n'est pas compté " +
          "ce jour-là pour les SMS. Aucune ligne pour un couple Spelc/jour = non restrictif."
        }
        expectedColumns={["Spelc", "03/12", "04/12", "…", "10/12", "Nb adhérents", "Crédits SMS"]}
        accept=".xlsx"
        onUpload={async (file) => {
          const fd = new FormData();
          fd.append("file", file);
          const res = await api.upload<{ count: number; quotasUpdated: number }>(
            "/admin/reference/relance-sms-plan",
            fd
          );
          let message = `${res.count} case(s) Oui/Non chargée(s).`;
          if (res.quotasUpdated > 0) {
            message += ` Plafond de crédits SMS mis à jour pour ${res.quotasUpdated} Spelc (colonne "Crédits SMS").`;
          }
          return message;
        }}
      />
      <FileUploadCard
        title="Simulation taux de participation"
        subtitle={
          'Taux de participation au CCMMEP par jour de vote (colonnes "Date" et "participation"), ' +
          '"taux de votants parmi les restants à voter" ce jour-là (pas un taux cumulé). Sert de référence pour ' +
          "générer un scénario de test des relances (zip national + académique, voir onglet Statistiques relances)."
        }
        expectedColumns={["Date", "participation"]}
        accept=".xlsx"
        onUpload={async (file) => {
          const fd = new FormData();
          fd.append("file", file);
          const res = await api.upload<{ count: number }>("/admin/reference/participation-simul", fd);
          return `${res.count} jour(s) chargé(s).`;
        }}
      />
    </div>
  );
}
