import { useEffect, useMemo, useState } from "react";
import { CARRIERE_GRADES, echelonsFor, indiceFor } from "../data/carriereGrades";
import { api, qs } from "../lib/api";
import { Modal } from "./Modal";

interface Discipline {
  id: number;
  name: string;
}

interface CarriereData {
  echelle: string | null;
  grade: string | null;
  strate: string | null;
  indice_coefficient: string | null;
  derniere_promotion: string | null;
  report: string | null;
  anciennete_a_ajouter: string | null;
  taux_travail: string | null;
  genre_cas_carriere: string | null;
  decharge_syndicale: string | null;
  note_pedagogique: string | null;
  date_derniere_inspection: string | null;
  note_administrative: string | null;
  type_acces_grade: string | null;
  annee_acces_grade: string | null;
  mouvement: string | null;
}

const EMPTY_FORM = {
  grade: "",
  echelon: "",
  strate: "",
  report: "",
  anciennete_a_ajouter: "",
  taux_travail: "",
  genre_cas_carriere: "",
  decharge_syndicale: "",
  note_pedagogique: "",
  date_derniere_inspection: "",
  note_administrative: "",
  type_acces_grade: "",
  annee_acces_grade: "",
  mouvement: "",
  derniere_promotion: "",
};

const RENTREE_ANNEES = [2026, 2027, 2028, 2029, 2030];

/**
 * Compléments de carrière d'un adhérent — grade/échelle/échelon avec indice
 * dérivé automatiquement (voir data/carriereGrades.ts, extrait du fichier de
 * suivi de carrière transmis le 2026-03-18 : ne couvre que les enseignants,
 * pas les personnels des Ogec). Strate et type d'accès au grade, qui
 * concernent aussi le personnel des Ogec, restent en saisie libre faute de
 * grille de référence pour ce second cas.
 */
export function CarriereModal({
  spelc,
  nom,
  prenom,
  onClose,
}: {
  spelc: string;
  nom: string;
  prenom: string;
  onClose: () => void;
}) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [disciplineIds, setDisciplineIds] = useState<number[]>([]);
  const [rentrees, setRentrees] = useState<number[]>([]);
  const [disciplines, setDisciplines] = useState<Discipline[]>([]);
  const [disciplineFilter, setDisciplineFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      api.get<{ carriere: CarriereData | null; disciplineIds: number[]; rentrees: number[] }>(
        `/adherent-carriere${qs({ spelc, nom, prenom })}`
      ),
      api.get<{ disciplines: Discipline[] }>("/disciplines"),
    ])
      .then(([r, d]) => {
        setDisciplines(d.disciplines);
        setDisciplineIds(r.disciplineIds);
        setRentrees(r.rentrees);
        const c = r.carriere;
        setForm({
          grade: c?.grade ?? "",
          echelon: "",
          strate: c?.strate ?? "",
          report: c?.report ?? "",
          anciennete_a_ajouter: c?.anciennete_a_ajouter ?? "",
          taux_travail: c?.taux_travail ?? "",
          genre_cas_carriere: c?.genre_cas_carriere ?? "",
          decharge_syndicale: c?.decharge_syndicale ?? "",
          note_pedagogique: c?.note_pedagogique ?? "",
          date_derniere_inspection: c?.date_derniere_inspection ?? "",
          note_administrative: c?.note_administrative ?? "",
          type_acces_grade: c?.type_acces_grade ?? "",
          annee_acces_grade: c?.annee_acces_grade ?? "",
          mouvement: c?.mouvement ?? "",
          derniere_promotion: c?.derniere_promotion ?? "",
        });
        // L'échelon est stocké indirectement via indice_coefficient (qui vaut
        // l'indice calculé) : on retrouve l'échelon d'origine en cherchant,
        // dans la grille du grade enregistré, l'échelon dont l'indice
        // correspond — au cas (rare) d'ambiguïté, on garde le premier trouvé.
        if (c?.grade && c?.indice_coefficient) {
          const gradeInfo = CARRIERE_GRADES.find((g) => g.grade === c.grade);
          if (gradeInfo) {
            const match = echelonsFor(gradeInfo.echelle).find((e) => String(e.indice) === c.indice_coefficient);
            if (match) setForm((f) => ({ ...f, echelon: match.echelon }));
          }
        }
      })
      // eslint-disable-next-line react-hooks/exhaustive-deps
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spelc, nom, prenom]);

  const gradeInfo = useMemo(() => CARRIERE_GRADES.find((g) => g.grade === form.grade), [form.grade]);
  const echelons = useMemo(() => (gradeInfo ? echelonsFor(gradeInfo.echelle) : []), [gradeInfo]);
  const indice = useMemo(
    () => (gradeInfo && form.echelon ? indiceFor(gradeInfo.echelle, form.echelon) : null),
    [gradeInfo, form.echelon]
  );

  const disciplinesFiltrees = disciplines.filter((d) => d.name.toLowerCase().includes(disciplineFilter.toLowerCase()));

  function toggleDiscipline(id: number) {
    setDisciplineIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }
  function toggleRentree(annee: number) {
    setRentrees((prev) => (prev.includes(annee) ? prev.filter((x) => x !== annee) : [...prev, annee]));
  }

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await api.put("/adherent-carriere", {
        spelc,
        nom,
        prenom,
        grade: form.grade,
        echelle: gradeInfo?.echelle ?? "",
        indice_coefficient: indice !== null ? String(indice) : "",
        strate: form.strate,
        derniere_promotion: form.derniere_promotion,
        report: form.report,
        anciennete_a_ajouter: form.anciennete_a_ajouter,
        taux_travail: form.taux_travail,
        genre_cas_carriere: form.genre_cas_carriere,
        decharge_syndicale: form.decharge_syndicale,
        note_pedagogique: form.note_pedagogique,
        date_derniere_inspection: form.date_derniere_inspection,
        note_administrative: form.note_administrative,
        type_acces_grade: form.type_acces_grade,
        annee_acces_grade: form.annee_acces_grade,
        mouvement: form.mouvement,
        disciplineIds,
        rentrees,
      });
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={`Compléments carrière — ${prenom} ${nom}`} onClose={onClose} wide>
      {loading ? (
        <p className="text-sm text-slate-400">Chargement…</p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-500">Grade (enseignants)</label>
              <select
                className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                value={form.grade}
                onChange={(e) => setForm({ ...form, grade: e.target.value, echelon: "" })}
              >
                <option value="">— Non renseigné (personnel Ogec ?) —</option>
                {CARRIERE_GRADES.map((g) => (
                  <option key={g.grade} value={g.grade}>
                    {g.grade}
                  </option>
                ))}
              </select>
              {gradeInfo && (
                <p className="mt-1 text-xs text-slate-400">
                  Échelle {gradeInfo.echelle} · Degré {gradeInfo.degre}
                  {gradeInfo.accesHorsClasse && " · Accès hors classe possible"}
                  {gradeInfo.accesClasseExceptionnelle && " · Accès classe exceptionnelle possible"}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500">Échelon</label>
              <select
                disabled={!gradeInfo}
                className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm disabled:bg-slate-50 disabled:text-slate-400"
                value={form.echelon}
                onChange={(e) => setForm({ ...form, echelon: e.target.value })}
              >
                <option value="">{gradeInfo ? "— Choisir —" : "Choisissez d'abord un grade"}</option>
                {echelons.map((e) => (
                  <option key={e.echelon} value={e.echelon}>
                    {e.echelon} (indice {e.indice})
                  </option>
                ))}
              </select>
              {indice !== null && <p className="mt-1 text-xs text-slate-400">Indice {indice} (calculé automatiquement)</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500">Strate (personnel Ogec)</label>
              <input
                placeholder="Saisie libre — pas de grille de référence pour l'instant"
                className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                value={form.strate}
                onChange={(e) => setForm({ ...form, strate: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500">Type d'accès au grade</label>
              <input
                placeholder="Saisie libre — pas de grille de référence pour l'instant"
                className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                value={form.type_acces_grade}
                onChange={(e) => setForm({ ...form, type_acces_grade: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500">Dernière promotion</label>
              <input
                type="date"
                className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                value={form.derniere_promotion}
                onChange={(e) => setForm({ ...form, derniere_promotion: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500">Report d'ancienneté</label>
              <input
                className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                value={form.report}
                onChange={(e) => setForm({ ...form, report: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500">Ancienneté à ajouter</label>
              <input
                placeholder="ex. renouvellement de stage"
                className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                value={form.anciennete_a_ajouter}
                onChange={(e) => setForm({ ...form, anciennete_a_ajouter: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500">Taux de travail</label>
              <input
                placeholder="ex. 18/18"
                className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                value={form.taux_travail}
                onChange={(e) => setForm({ ...form, taux_travail: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500">Note pédagogique</label>
              <input
                placeholder="/20 (1D) ou /60 (2D)"
                className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                value={form.note_pedagogique}
                onChange={(e) => setForm({ ...form, note_pedagogique: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500">Date dernière inspection</label>
              <input
                type="date"
                className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                value={form.date_derniere_inspection}
                onChange={(e) => setForm({ ...form, date_derniere_inspection: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500">Note administrative</label>
              <input
                placeholder="/40"
                className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                value={form.note_administrative}
                onChange={(e) => setForm({ ...form, note_administrative: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500">Décharge syndicale</label>
              <input
                placeholder="ex. 70%"
                className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                value={form.decharge_syndicale}
                onChange={(e) => setForm({ ...form, decharge_syndicale: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500">Année d'accès au grade</label>
              <input
                placeholder="ex. 2021"
                className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                value={form.annee_acces_grade}
                onChange={(e) => setForm({ ...form, annee_acces_grade: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500">Mouvement</label>
              <input
                placeholder="ex. 2024"
                className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                value={form.mouvement}
                onChange={(e) => setForm({ ...form, mouvement: e.target.value })}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500">
              Genre de cas de carrière <span className="text-slate-400">(explication libre)</span>
            </label>
            <textarea
              rows={2}
              className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              value={form.genre_cas_carriere}
              onChange={(e) => setForm({ ...form, genre_cas_carriere: e.target.value })}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500">
              Rentrée <span className="text-slate-400">(années concernées par ce suivi)</span>
            </label>
            <div className="mt-1 flex flex-wrap gap-3">
              {RENTREE_ANNEES.map((annee) => (
                <label key={annee} className="flex items-center gap-1.5 text-sm text-slate-700">
                  <input type="checkbox" checked={rentrees.includes(annee)} onChange={() => toggleRentree(annee)} />
                  {annee}
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500">
              Disciplines / fonctions <span className="text-slate-400">({disciplineIds.length} sélectionnée(s))</span>
            </label>
            <input
              placeholder="Filtrer…"
              className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              value={disciplineFilter}
              onChange={(e) => setDisciplineFilter(e.target.value)}
            />
            <div className="mt-1 max-h-40 overflow-auto rounded-md border border-slate-200 p-2">
              {disciplinesFiltrees.map((d) => (
                <label key={d.id} className="flex items-center gap-1.5 py-0.5 text-sm text-slate-700">
                  <input type="checkbox" checked={disciplineIds.includes(d.id)} onChange={() => toggleDiscipline(d.id)} />
                  {d.name}
                </label>
              ))}
              {disciplinesFiltrees.length === 0 && <p className="text-xs text-slate-400">Aucune discipline trouvée.</p>}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-3">
            {error && <p className="mr-auto text-sm text-red-600">{error}</p>}
            {saved && !error && <p className="mr-auto text-sm text-emerald-600">Enregistré.</p>}
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              Fermer
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={save}
              className="rounded-md bg-emerald-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {saving ? "Enregistrement…" : "Enregistrer"}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
