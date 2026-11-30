import { useAuth } from "../lib/auth";

/** Plein écran affiché à tout utilisateur connecté qui n'est pas admin
 * général pendant que le mode maintenance est actif (voir App.tsx) — leurs
 * appels API échoueraient de toute façon (503, voir backend/src/index.ts). */
export function SiteIndisponible() {
  const { logout } = useAuth();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 px-4 text-center">
      <h1 className="text-lg font-semibold text-slate-900">Site temporairement indisponible</h1>
      <p className="max-w-sm text-sm text-slate-500">
        Une maintenance est en cours. Merci de réessayer un peu plus tard.
      </p>
      <button
        onClick={logout}
        className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
      >
        Se déconnecter
      </button>
    </div>
  );
}
