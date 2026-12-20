/**
 * multer/busboy décodent toujours les en-têtes multipart en latin1 (héritage
 * HTTP/RFC 7578), même quand le navigateur envoie le nom de fichier en UTF-8
 * (le cas normal aujourd'hui) : un caractère accentué comme "é" (UTF-8 :
 * octets 0xC3 0xA9) est alors lu comme deux caractères latin1 distincts
 * ("Ã©"), ce qui se retrouve tel quel dans tout nom de fichier stocké ou
 * affiché (ex. "Capture d'Ã©cran...png" constaté en conditions réelles sur
 * un document déposé). Réinterpréter les octets reçus comme de l'UTF-8 est
 * le correctif standard pour ce problème connu de multer/busboy — sans
 * effet sur un nom déjà purement ASCII.
 */
export function fixUploadFilename(name: string): string {
  return Buffer.from(name, "latin1").toString("utf8");
}
