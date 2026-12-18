import { MessagerieCenter } from "../components/MessagerieCenter";

/** Tableau de bord minimal pour les 4 rôles de terrain du Centre de
 * messagerie (animateur, référent élections, PSA, directeur de campagne) :
 * ces comptes n'ont accès à aucune des données de participation/adhérents
 * des autres tableaux de bord, seulement à la messagerie. */
export function TerrainDashboard() {
  return <MessagerieCenter />;
}
