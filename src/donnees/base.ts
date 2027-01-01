import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from './migrations.ts';
import { semer } from './semence.ts';

export type Base = DatabaseSync;

export function transaction<T>(base: Base, action: () => T): T {
  base.exec('BEGIN IMMEDIATE');
  try {
    const resultat = action();
    base.exec('COMMIT');
    return resultat;
  } catch (e) {
    if (base.isTransaction) base.exec('ROLLBACK');
    throw e;
  }
}

export const versionBase = (base: Base): number =>
  Number(base.prepare('PRAGMA user_version').get()?.user_version ?? 0);

function copierAvantMigration(base: Base, chemin: string, version: number): void {
  const dossier = join(dirname(chemin), 'copies-avant-migration');
  mkdirSync(dossier, { recursive: true });
  const horodatage = new Date().toISOString().replace(/[:.]/g, '-');
  base.prepare('VACUUM INTO ?').run(join(dossier, `autocare-v${version}-${horodatage}.db`));
}

export function migrer(base: Base, chemin: string | null, migrations: readonly string[] = MIGRATIONS): void {
  const version = versionBase(base);
  if (version > migrations.length) {
    throw new Error(
      'Ces données viennent d’une version plus récente d’AutoCare. Installe la dernière version pour les ouvrir.',
    );
  }
  if (version === migrations.length) return;
  if (version > 0 && chemin) copierAvantMigration(base, chemin, version);
  for (let v = version; v < migrations.length; v++) {
    transaction(base, () => {
      base.exec(migrations[v]!);
      base.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
}

/** Ouvre la base, la met à jour et y place les deux voitures si elle est vide. */
export function ouvrirBase(chemin: string): Base {
  if (chemin !== ':memory:' && !existsSync(dirname(chemin))) mkdirSync(dirname(chemin), { recursive: true });
  const base = new DatabaseSync(chemin);
  try {
    base.exec('PRAGMA foreign_keys = ON');
    migrer(base, chemin === ':memory:' ? null : chemin);
    if (base.prepare('SELECT count(*) AS n FROM vehicules').get()?.n === 0) transaction(base, () => semer(base));
    return base;
  } catch (e) {
    base.close();
    throw e;
  }
}
