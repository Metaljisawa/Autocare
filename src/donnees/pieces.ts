import { randomUUID } from 'node:crypto';
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import type { Base } from './base.ts';

export const EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic'];
const MIME: Record<string, string> = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic',
};

export const dossierPieces = (donnees: string): string => join(donnees, 'pieces');

/** Copie un fichier dans le dossier de l'application ; l'original n'est pas touché. */
export function joindrePiece(base: Base, donnees: string, interventionId: number, source: string): void {
  const extension = extname(source).slice(1).toLowerCase();
  if (!EXTENSIONS.includes(extension)) throw new Error(`« ${basename(source)} » n'est ni une photo ni un PDF.`);
  const fichier = `${randomUUID()}.${extension}`;
  const cible = join(dossierPieces(donnees), fichier);
  mkdirSync(dossierPieces(donnees), { recursive: true });
  try {
    copyFileSync(source, cible);
    base.prepare('INSERT INTO pieces_jointes (intervention_id, nom, fichier, type_mime) VALUES (?, ?, ?, ?)')
      .run(interventionId, basename(source), fichier, MIME[extension]!);
  } catch (e) {
    rmSync(cible, { force: true });
    throw e;
  }
}

export function cheminPiece(base: Base, donnees: string, id: number): string {
  const p = base.prepare('SELECT fichier FROM pieces_jointes WHERE id = ?').get(id);
  if (!p) throw new Error("Cette pièce jointe n'existe plus.");
  return join(dossierPieces(donnees), basename(String(p.fichier)));
}

export function supprimerPiece(base: Base, donnees: string, id: number): void {
  const chemin = cheminPiece(base, donnees, id);
  base.prepare('DELETE FROM pieces_jointes WHERE id = ?').run(id);
  rmSync(chemin, { force: true });
}

export const piecesDe = (base: Base, interventionId: number): number[] =>
  base.prepare('SELECT id FROM pieces_jointes WHERE intervention_id = ?').all(interventionId).map((p) => Number(p.id));
