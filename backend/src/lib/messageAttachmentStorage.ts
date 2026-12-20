import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Même principe que DOCUMENTS_DIR (lib/documentStorage.ts) : répertoire
// dédié dans le volume persistant (backend_data:/app/data en production),
// fixé par le Dockerfile — jamais le même dossier que les documents déposés,
// pour garder les deux familles de fichiers séparées sur disque.
export const MESSAGE_ATTACHMENTS_DIR =
  process.env.MESSAGE_ATTACHMENTS_DIR ?? path.resolve(__dirname, "../../data/uploads/message-attachments");

/**
 * Écrit une pièce jointe de message sur disque sous un nom de fichier
 * aléatoire — jamais dérivé du nom d'origine (évite collision/traversée de
 * chemin). Le nom d'origine et le type sont conservés en base
 * (message_attachments) pour l'affichage et le téléchargement.
 */
export function saveMessageAttachment(buffer: Buffer, originalName: string): string {
  fs.mkdirSync(MESSAGE_ATTACHMENTS_DIR, { recursive: true });
  const ext = path.extname(originalName).slice(0, 20);
  const filename = `${crypto.randomUUID()}${ext}`;
  fs.writeFileSync(path.join(MESSAGE_ATTACHMENTS_DIR, filename), buffer);
  return filename;
}
