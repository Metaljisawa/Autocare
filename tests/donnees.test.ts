import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { migrer, ouvrirBase, versionBase } from '../src/donnees/base.ts';
import { importerExcel, importFait } from '../src/donnees/import-excel.ts';
import { lireVehicules } from '../src/donnees/lecture.ts';
import { MIGRATIONS } from '../src/donnees/migrations.ts';
import { classeur, classeurExemple } from './outils.ts';

function dossierTemporaire(t: { after(f: () => void): void }): string {
  const d = mkdtempSync(join(tmpdir(), 'autocare-'));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  return d;
}

test('au premier lancement, les deux voitures et leurs règles sont présentes', () => {
  const base = ouvrirBase(':memory:');
  const [diesel, electrique] = lireVehicules(base);
  assert.equal(diesel!.regles.length, 13);
  assert.equal(electrique!.regles.length, 12);
  assert.deepEqual(diesel!.points, [{ date: '2026-11-16', km: 96_000 }], 'le contrôle technique sert de relevé');
  assert.deepEqual(electrique!.points, [{ date: '2026-12-27', km: 500 }]);
  assert.equal(electrique!.garanties.length, 2);
  const types = base.prepare("SELECT type_operation AS t FROM regles WHERE vehicule_id = ?").all(electrique!.id).map((r) => r.t);
  for (const thermique of ['vidange', 'filtre_air', 'filtre_gazole', 'distribution', 'fap_egr']) {
    assert.ok(!types.includes(thermique), `${thermique} n'a pas de sens sur la voiture électrique`);
  }
  assert.deepEqual([diesel!.historiqueComplet, electrique!.historiqueComplet], [false, true]);
  const loa = base.prepare('SELECT * FROM recurrences').get()!;
  assert.equal(loa.montant_centimes, 30_000);
  assert.equal(loa.fin, '2029-06-30');
});

test("aucun intervalle n'est inventé", () => {
  const avecIntervalle = lireVehicules(ouvrirBase(':memory:')).flatMap((v) =>
    v.regles.filter((r) => r.intervalleKm !== null || r.intervalleMois !== null).map((r) => `${v.code} ${r.libelle}`),
  );
  assert.deepEqual(avecIntervalle, [
    'diesel Vidange et filtre à huile', 'diesel Contrôle technique', 'electrique Révision', 'electrique Contrôle technique',
  ]);
});

test('rouvrir la base ne duplique rien', (t) => {
  const chemin = join(dossierTemporaire(t), 'sous-dossier', 'autocare.db');
  ouvrirBase(chemin).close();
  const base = ouvrirBase(chemin);
  assert.equal(lireVehicules(base).length, 2);
  assert.equal(versionBase(base), MIGRATIONS.length);
  base.close();
});

test('une migration conserve les données et laisse une copie', (t) => {
  const dossier = dossierTemporaire(t);
  const chemin = join(dossier, 'autocare.db');
  const base = ouvrirBase(chemin);
  migrer(base, chemin, [...MIGRATIONS, 'ALTER TABLE vehicules ADD COLUMN plaque TEXT']);
  assert.equal(versionBase(base), MIGRATIONS.length + 1);
  assert.equal(lireVehicules(base).length, 2);
  base.close();
  const copies = readdirSync(join(dossier, 'copies-avant-migration'));
  assert.equal(copies.length, 1);
  const copie = new DatabaseSync(join(dossier, 'copies-avant-migration', copies[0]!));
  assert.equal(copie.prepare('SELECT count(*) AS n FROM vehicules').get()!.n, 2);
  copie.close();
});

test('une migration en échec ne laisse rien à moitié, une base trop récente est refusée', () => {
  const base = ouvrirBase(':memory:');
  assert.throws(() => migrer(base, null, [...MIGRATIONS, 'CREATE TABLE essai (x); SELECT * FROM absente']));
  assert.equal(versionBase(base), MIGRATIONS.length);
  assert.equal(base.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name = 'essai'").get()!.n, 0);
  base.exec('PRAGMA user_version = 999');
  assert.throws(() => migrer(base, null), /plus récente/);
});

test("reprise de l'Excel", () => {
  const base = ouvrirBase(':memory:');
  const bilan = importerExcel(base, classeurExemple());
  assert.deepEqual(bilan, {
    interventions: 5,
    releves: 4,
    totalCentimes: 30_050 + 19_550 + 7_500,
    lignesVides: 2,
    feuillesIgnorees: ['Autres notes'],
    avertissements: [],
  });
  const diesel = lireVehicules(base)[0]!;
  assert.equal(diesel.interventions.length, 5, 'le contrôle préchargé est complété, pas dupliqué');
  assert.equal(diesel.depenses.reduce((s, d) => s + d.centimes, 0), bilan.totalCentimes);
  const controle = diesel.interventions[0]!;
  assert.equal(controle.notes, 'Rien à signaler');
  assert.equal(controle.totalCentimes, 7_500);
  assert.equal(diesel.interventions.find((i) => i.date === '2024-01-10')!.notes, 'Défauts majeurs : Choc & fissure\nDéfauts mineurs : Éclairage');

  const filtres = diesel.interventions.find((i) => i.date === '2023-01-10')!;
  assert.equal(filtres.kmEstime, true);
  assert.equal(filtres.kmAffiche, 35_000);

  const derniere = (libelle: string) => diesel.regles.find((r) => r.libelle === libelle)!.derniere;
  assert.deepEqual(derniere('Vidange et filtre à huile'), { date: '2026-02-15', km: 85_000, kmEstime: false });
  assert.equal(derniere('Filtre à air')!.date, '2023-01-10');
  assert.equal(derniere('Liquide de refroidissement'), null);
  assert.equal(lireVehicules(base)[1]!.interventions.length, 0);
});

test("l'import n'a lieu qu'une fois, et un fichier étranger ne change rien", () => {
  const base = ouvrirBase(':memory:');
  assert.throws(() => importerExcel(base, new Uint8Array([1, 2, 3])), /Excel/);
  assert.throws(() => importerExcel(base, classeur({ Autre: [['Date']] })), /introuvable/);
  assert.equal(importFait(base), false);
  importerExcel(base, classeurExemple());
  assert.throws(() => importerExcel(base, classeurExemple()), /déjà/);
});

test('un relevé incohérent du tableur est signalé sans perdre la facture', () => {
  const base = ouvrirBase(':memory:');
  const bilan = importerExcel(base, classeur({
    'Contrôles techniques': [['Date', 'Kilométrage']],
    'Entretiens': [['Date', 'Nature', 'Prix', 'Kilométrage'], [45_000, 'Vidange', 'offert', 999_999]],
  }));
  assert.equal(bilan.interventions, 1);
  assert.equal(bilan.releves, 0);
  assert.equal(bilan.avertissements.length, 2);
  assert.equal(lireVehicules(base)[0]!.interventions.find((i) => i.description === 'Vidange')!.km, null);
});
