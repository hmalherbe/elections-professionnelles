import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { requiredSecret } from "../lib/secrets.js";

export type Role =
  | "admin_general"
  | "admin_academique"
  | "admin_spelc"
  | "animateur"
  | "referent_elections"
  | "psa"
  | "directeur_campagne";

/** Rôles "terrain" du Centre de messagerie (services/messages.ts) — chacun
 * rattaché à une académie OU un Spelc (comme admin_academique/admin_spelc),
 * au choix de l'admin qui crée le compte... sauf les rôles "nationaux"
 * ci-dessous (NATIONAL_MESSAGERIE_ROLES), qui n'en ont besoin d'aucun. */
export const MESSAGERIE_ROLES: Role[] = ["animateur", "referent_elections", "psa", "directeur_campagne"];

/** Parmi les rôles de terrain, ceux qui couvrent TOUTES les académies et
 * tous les Spelcs d'un coup (demande du 2026-12-20) plutôt que d'être
 * rattachés à une académie/un Spelc précis — ni l'un ni l'autre n'est
 * demandé ou stocké à la création de ces comptes, et ils sont de facto
 * destinataires/émetteurs potentiels de tout message ciblant ce rôle,
 * quelle que soit l'académie/le Spelc sélectionné (voir services/messages.ts
 * et routes/messages.ts). */
export const NATIONAL_MESSAGERIE_ROLES: Role[] = ["directeur_campagne"];

export interface AuthUser {
  id: number;
  email: string;
  role: Role;
  academie: string | null;
  spelc: string | null;
  mustChangePassword: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const JWT_SECRET = requiredSecret(["JWT_SECRET"], "dev-secret-change-me");

export function signToken(user: AuthUser): string {
  return jwt.sign(user, JWT_SECRET, { expiresIn: "12h" });
}

/**
 * Même vérification que requireAuth, mais sans jamais écrire de réponse ni
 * appeler next() — pour un usage hors pipeline de routage normal (le
 * middleware global de mode maintenance, index.ts, a besoin de savoir si la
 * requête vient de l'admin général avant même que le routeur concerné,
 * et son éventuel requireAuth, ne s'exécute).
 */
export function tryVerifyToken(authorizationHeader: string | undefined): AuthUser | null {
  if (!authorizationHeader?.startsWith("Bearer ")) return null;
  try {
    return jwt.verify(authorizationHeader.slice(7), JWT_SECRET) as AuthUser;
  } catch {
    return null;
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentification requise." });
    return;
  }
  try {
    const payload = jwt.verify(header.slice(7), JWT_SECRET) as AuthUser;
    req.user = payload;
    next();
  } catch {
    res.status(401).json({ error: "Session invalide ou expirée." });
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ error: "Accès non autorisé pour ce rôle." });
      return;
    }
    next();
  };
}

export function canAccessAcademie(user: AuthUser, academie: string): boolean {
  if (user.role === "admin_general") return true;
  if (user.role === "admin_academique") return user.academie === academie;
  return false;
}

/**
 * spelcAcademies : la ou les académies de ce Spelc (voir
 * services/reference.ts spelcAcademies()) — un Spelc peut être à cheval sur
 * plusieurs académies (ses départements ne pointent pas tous vers la même),
 * auquel cas l'admin académique de N'IMPORTE LAQUELLE de ces académies peut y
 * accéder.
 */
export function canAccessSpelc(user: AuthUser, spelcAcademies: string[], spelc: string): boolean {
  if (user.role === "admin_general") return true;
  if (user.role === "admin_academique") return user.academie !== null && spelcAcademies.includes(user.academie);
  if (user.role === "admin_spelc") return user.spelc === spelc;
  return false;
}
