/** Bannière discrète affichée tant que le mode maintenance est actif (voir
 * App.tsx) — sur l'écran de connexion (le site reste joignable pour l'admin
 * général) et en haut du tableau de bord admin général lui-même. */
export function MaintenanceBanner() {
  return (
    <div className="bg-amber-500 px-4 py-2 text-center text-sm font-medium text-amber-950">
      Mode maintenance activé : le site est actuellement indisponible pour les autres rôles.
    </div>
  );
}
