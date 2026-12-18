import express from "express";
import cors from "cors";
import path from "node:path";
import dns from "node:dns";
import { fileURLToPath } from "node:url";
import { migrate } from "./db/index.js";

/**
 * Certains réseaux Docker annoncent une route IPv6 non fonctionnelle : sans
 * ceci, une requête vers un hôte externe (ex. api.brevo.com) tente d'abord
 * IPv6, attend l'expiration de cette tentative avant de retomber sur IPv4 —
 * plusieurs dizaines de secondes de délai fixe et reproductible avant que la
 * requête ne réussisse enfin. On force donc l'ordre de résolution DNS.
 */
dns.setDefaultResultOrder("ipv4first");
import { refreshPendingRelanceTracking } from "./services/relanceTracking.js";
import authRoutes from "./routes/auth.js";
import adminRoutes from "./routes/admin.js";
import importsRoutes from "./routes/imports.js";
import adherentsRoutes from "./routes/adherents.js";
import statsRoutes from "./routes/stats.js";
import brevoRoutes from "./routes/brevo.js";
import documentsRoutes from "./routes/documents.js";
import documentFoldersRoutes from "./routes/documentFolders.js";
import communicationsRoutes from "./routes/communications.js";
import unsubscribeRoutes from "./routes/unsubscribe.js";
import { APP_MODE } from "./lib/appMode.js";
import { isSiteDisabled } from "./services/settings.js";
import { tryVerifyToken } from "./middleware/auth.js";

migrate();

const app = express();
app.use(cors());
app.use(express.json({ limit: "5mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true }));

// Public — aucune donnée sensible, juste un nom de mode (et l'état du mode maintenance, voir ci-dessous).
app.get("/api/config", (_req, res) => res.json({ mode: APP_MODE, siteDisabled: isSiteDisabled() }));

/**
 * Mode maintenance (bouton "Disponibilité du site", admin général) : une
 * fois activé, toute requête est refusée (503) sauf pour l'admin général
 * (seul à pouvoir le réactiver) et les quelques routes qui doivent rester
 * joignables même site coupé : santé, config (pour que l'interface sache
 * afficher l'écran de maintenance), authentification (pour que l'admin
 * général puisse se connecter), et la désinscription des relances — un lien
 * déjà envoyé par mail/SMS doit continuer à fonctionner, obligation légale
 * jamais suspendue par une maintenance technique.
 */
const MAINTENANCE_ALLOWED_PREFIXES = ["/api/health", "/api/config", "/api/auth", "/api/u"];
app.use((req, res, next) => {
  if (!isSiteDisabled()) {
    next();
    return;
  }
  const allowed = MAINTENANCE_ALLOWED_PREFIXES.some((p) => req.path === p || req.path.startsWith(`${p}/`));
  if (allowed) {
    next();
    return;
  }
  const user = tryVerifyToken(req.headers.authorization);
  if (user?.role === "admin_general") {
    next();
    return;
  }
  res.status(503).json({ error: "Le site est actuellement indisponible (maintenance en cours).", maintenance: true });
});

/**
 * Verrou côté serveur du mode "relance-only" : au-delà du masquage des
 * onglets côté interface, on refuse ici toute route qui ne sert pas
 * strictement la démonstration de la relance des adhérents — même avec des
 * identifiants valides d'un autre rôle. Placé avant l'enregistrement des
 * routes pour s'appliquer uniformément à toutes.
 */
if (APP_MODE === "relance-only") {
  const RELANCE_ONLY_ALLOWED = ["/api/health", "/api/config", "/api/auth/demo-login", "/api/auth/me", "/api/brevo", "/api/uploads/logos", "/api/assets", "/api/u"];
  app.use((req, res, next) => {
    const allowed = RELANCE_ONLY_ALLOWED.some((p) => req.path === p || req.path.startsWith(`${p}/`));
    if (!allowed) {
      res.status(404).json({ error: "Route indisponible sur cet environnement de démonstration." });
      return;
    }
    next();
  });
}

// Pictogrammes réseaux sociaux des mails de relance : servis en fichiers
// réels à une URL publique absolue (voir lib/socialLinks.ts) plutôt qu'en
// data URI, que de nombreux clients mail (Gmail, Outlook.com...) bloquent.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use("/api/assets", express.static(path.resolve(__dirname, "../assets")));

// Public (jamais authentifié) — monté avant les routeurs ci-dessous, qui
// exigent tous une authentification. Chemin volontairement très court
// (/api/u) : chaque caractère compte dans un lien inséré en SMS.
app.use("/api/u", unsubscribeRoutes);

app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/imports", importsRoutes);
app.use("/api/adherents", adherentsRoutes);
app.use("/api/stats", statsRoutes);
app.use("/api/brevo", brevoRoutes);
// Monté avant documentsRoutes : /folders, /zip et /zip-import sont des chemins
// littéraux plus spécifiques que /:id de documentsRoutes, mais on garde cet
// ordre pour lever toute ambiguïté de résolution de route.
app.use("/api/documents", documentFoldersRoutes);
app.use("/api/documents", documentsRoutes);
app.use("/api/communications", communicationsRoutes);

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Erreur interne du serveur." });
});

const port = Number(process.env.PORT) || 4000;
app.listen(port, () => {
  console.log(`API élections professionnelles démarrée sur le port ${port}`);
});

/**
 * Statut de livraison et clics des relances : jamais connus au moment de
 * l'envoi (Brevo les publie de façon asynchrone), donc sondés en arrière-plan
 * à intervalle régulier plutôt qu'une seule fois. Ne bloque jamais le serveur
 * ni ne le fait planter en cas d'erreur réseau (ex. clé API invalide).
 */
const RELANCE_POLL_INTERVAL_MS = 5 * 60 * 1000;
setInterval(() => {
  refreshPendingRelanceTracking().catch((err) => {
    console.error("Échec du sondage périodique des statuts de relance:", err);
  });
}, RELANCE_POLL_INTERVAL_MS);
