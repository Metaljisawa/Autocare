import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { strFromU8, strToU8, type Unzipped, unzipSync, type Zippable, zipSync } from 'fflate';
import { type Base, ouvrirBase } from './base.ts';
import { dossierPieces } from './pieces.ts';

const FORMAT = 1;
const NOM_BASE = 'autocare.db';
const NOM_PIECE = /^pieces\/([\w-]+\.[a-z]+)$/;

export const cheminBase = (donnees: string): string => join(donnees, NOM_BASE);

function dansUnDossierTemporaire<T>(action: (dossier: string) => T): T {
  const dossier = mkdtempSync(join(tmpdir(), 'autocare-'));
  try {
    return action(dossier);
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
}

/** Archive la base et les pièces jointes dans un seul fichier. */
export function creerSauvegarde(base: Base, donnees: string): Uint8Array {
  return dansUnDossierTemporaire((dossier) => {
    const copie = join(dossier, NOM_BASE);
    base.prepare('VACUUM INTO ?').run(copie);
    const archive: Zippable = {
      'autocare.json': strToU8(JSON.stringify({ application: 'AutoCare', format: FORMAT, creeLe: new Date().toISOString() })),
      [NOM_BASE]: readFileSync(copie),
    };
    for (const { fichier } of base.prepare('SELECT fichier FROM pieces_jointes').all()) {
      const chemin = join(dossierPieces(donnees), String(fichier));
      if (!existsSync(chemin)) throw new Error(`Pièce jointe introuvable sur le disque : ${chemin}`);
      // Photos et PDF sont déjà compressés.
      archive[`pieces/${fichier}`] = [readFileSync(chemin), { level: 0 }];
    }
    return zipSync(archive);
  });
}

function verifier(octets: Uint8Array): { baseOctets: Uint8Array; pieces: Map<string, Uint8Array> } {
  let contenu: Unzipped;
  let format: unknown;
  try {
    contenu = unzipSync(octets);
    format = JSON.parse(strFromU8(contenu['autocare.json']!)).format;
  } catch {
    throw new Error("Ce fichier n'est pas une sauvegarde AutoCare lisible.");
  }
  const baseOctets = contenu[NOM_BASE];
  if (format !== FORMAT || !baseOctets) throw new Error('Cette sauvegarde est incomplète ou trop récente.');
  const pieces = new Map<string, Uint8Array>();
  for (const [nom, donnees] of Object.entries(contenu)) {
    const m = NOM_PIECE.exec(nom);
    if (m) pieces.set(m[1]!, donnees);
  }
  dansUnDossierTemporaire((dossier) => {
    const chemin = join(dossier, NOM_BASE);
    writeFileSync(chemin, baseOctets);
    const essai = new DatabaseSync(chemin);
    try {
      if (essai.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok') throw new Error();
      for (const { fichier } of essai.prepare('SELECT fichier FROM pieces_jointes').all()) {
        if (!pieces.has(String(fichier))) throw new Error();
      }
    } catch {
      throw new Error('Cette sauvegarde est endommagée. Tes données actuelles sont intactes.');
    } finally {
      essai.close();
    }
    ouvrirBase(chemin).close(); // Refuse une base plus récente que l'application.
  });
  return { baseOctets, pieces };
}

/**
 * Remplace toutes les données par celles de la sauvegarde. Les données actuelles sont d'abord archivées,
 * puis remises en place si le remplacement échoue. Renvoie la nouvelle base ouverte.
 */
export function restaurerSauvegarde(base: Base, donnees: string, octets: Uint8Array): Base {
  const { baseOctets, pieces } = verifier(octets);
  const secours = join(donnees, 'copies-avant-restauration');
  mkdirSync(secours, { recursive: true });
  writeFileSync(join(secours, `autocare-${new Date().toISOString().replace(/[:.]/g, '-')}.zip`), creerSauvegarde(base, donnees));
  base.close();

  const dossier = dossierPieces(donnees);
  const anciens = { base: `${cheminBase(donnees)}.ancien`, pieces: `${dossier}.ancien` };
  rmSync(anciens.base, { force: true });
  rmSync(anciens.pieces, { recursive: true, force: true });
  renameSync(cheminBase(donnees), anciens.base);
  const avaitPieces = existsSync(dossier);
  try {
    if (avaitPieces) renameSync(dossier, anciens.pieces);
    mkdirSync(dossier, { recursive: true });
    for (const [nom, contenu] of pieces) writeFileSync(join(dossier, nom), contenu);
    writeFileSync(cheminBase(donnees), baseOctets);
    const nouvelle = ouvrirBase(cheminBase(donnees));
    rmSync(anciens.base, { force: true });
    rmSync(anciens.pieces, { recursive: true, force: true });
    return nouvelle;
  } catch (e) {
    rmSync(cheminBase(donnees), { force: true });
    renameSync(anciens.base, cheminBase(donnees));
    if (existsSync(anciens.pieces)) {
      rmSync(dossier, { recursive: true, force: true });
      renameSync(anciens.pieces, dossier);
    }
    throw new Error(`La restauration a échoué. Tes données actuelles sont conservées. ${e instanceof Error ? e.message : ''}`);
  }
}

