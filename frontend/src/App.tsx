import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { AdminAcademiqueDashboard } from "./pages/AdminAcademiqueDashboard";
import { AdminGeneralDashboard } from "./pages/AdminGeneralDashboard";
import { AdminSpelcDashboard } from "./pages/AdminSpelcDashboard";
import { ForcedPasswordChange } from "./pages/ForcedPasswordChange";
import { ForgotPassword } from "./pages/ForgotPassword";
import { Login } from "./pages/Login";
import { RelanceOnlyDemo } from "./pages/RelanceOnlyDemo";
import { ResetPassword } from "./pages/ResetPassword";
import { TerrainDashboard } from "./pages/TerrainDashboard";
import { MaintenanceBanner } from "./components/MaintenanceBanner";
import { SiteIndisponible } from "./components/SiteIndisponible";
import { api } from "./lib/api";
import { useAuth } from "./lib/auth";
import { MESSAGERIE_ROLES } from "./lib/types";

function LoadingScreen() {
  return <div className="flex min-h-screen items-center justify-center text-slate-400">Chargement…</div>;
}

interface AppStatus {
  mode: "full" | "relance-only";
  siteDisabled: boolean;
}

/**
 * Mode d'affichage de ce déploiement (voir backend/src/index.ts, APP_MODE) :
 * "full" (par défaut) ou "relance-only", un environnement de démonstration
 * qui saute entièrement l'écran de connexion — voir RelanceOnlyDemo. Porte
 * aussi siteDisabled (bouton "Disponibilité du site", onglet Paramètres de
 * l'admin général) : le blocage effectif se fait côté backend (toute requête
 * renvoie 503 sauf pour l'admin général, voir index.ts) — ici on l'utilise
 * seulement pour afficher le bon écran plutôt que de laisser l'interface
 * échouer silencieusement. Chargé une seule fois avant tout le reste, y
 * compris avant que useAuth() ne détermine s'il existe une session normale.
 */
function useAppStatus(): AppStatus | null {
  const [status, setStatus] = useState<AppStatus | null>(null);
  useEffect(() => {
    api
      .get<AppStatus>("/config")
      .then(setStatus)
      .catch(() => setStatus({ mode: "full", siteDisabled: false }));
  }, []);
  return status;
}

export default function App() {
  const appStatus = useAppStatus();
  const { user, loading } = useAuth();

  if (appStatus === null) return <LoadingScreen />;
  if (appStatus.mode === "relance-only") return <RelanceOnlyDemo />;
  const siteDisabled = appStatus.siteDisabled;

  if (loading) return <LoadingScreen />;

  if (!user) {
    return (
      <>
        {siteDisabled && <MaintenanceBanner />}
        <Routes>
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="*" element={<Login />} />
        </Routes>
      </>
    );
  }

  if (user.mustChangePassword) return <ForcedPasswordChange />;

  if (siteDisabled && user.role !== "admin_general") return <SiteIndisponible />;

  if (user.role === "admin_general") {
    return (
      <>
        {siteDisabled && <MaintenanceBanner />}
        <Routes>
          <Route element={<Layout navItems={[{ to: "/", label: "Tableau de bord" }]} />}>
            <Route path="*" element={<AdminGeneralDashboard />} />
          </Route>
        </Routes>
      </>
    );
  }

  if (user.role === "admin_academique") {
    return (
      <Routes>
        <Route element={<Layout navItems={[{ to: "/", label: "Tableau de bord" }]} />}>
          <Route path="*" element={<AdminAcademiqueDashboard />} />
        </Route>
      </Routes>
    );
  }

  if (MESSAGERIE_ROLES.includes(user.role)) {
    return (
      <Routes>
        <Route element={<Layout navItems={[{ to: "/", label: "Centre de messagerie" }]} />}>
          <Route path="*" element={<TerrainDashboard />} />
        </Route>
      </Routes>
    );
  }

  return (
    <Routes>
      <Route element={<Layout navItems={[{ to: "/", label: "Tableau de bord" }]} />}>
        <Route path="*" element={<AdminSpelcDashboard />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
