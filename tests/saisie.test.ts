import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { lireNombre } from '../src/domaine/nombres.ts';
import { operationsPour } from '../src/domaine/operations.ts';
import { type Base, migrer, ouvrirBase } from '../src/donnees/base.ts';
import { enregistrer, supprimerFiche } from '../src/donnees/ecriture.ts';
import { lireVehicules } from '../src/donnees/lecture.ts';
import { MIGRATIONS } from '../src/donnees/migrations.ts';
import { cheminPiece, joindrePiece, supprimerPiece } from '../src/donnees/pieces.ts';
import { cheminBase, creerSauvegarde, restaurerSauvegarde } from '../src/donnees/sauvegarde.ts';
import type { Saisies } from '../src/partage/api.ts';

const JOUR = '2026-12-27';
const diesel = (base: Base, jour = JOUR) => lireVehicules(base, jour)[0]!;
const electrique = (base: Base, jour = JOUR) => lireVehicules(base, jour)[1]!;
const vidange = (sur: Partial<Saisies['intervention']> = {}): Saisies['intervention'] => ({
  vehiculeId: 1, date: '2026-12-20', km: 97_000, description: '', garage: 'Garage test', totalCentimes: 15_000, notes: '',
  operations: [{ type: 'vidange', piecesCentimes: null, mainOeuvreCentimes: null }], ...sur,
});

function dossierTemporaire(t: { after(f: () => void): void }): string {
  const d = mkdtempSync(join(tmpdir(), 'autocare-'));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  return d;
}

test('une vidange saisie met à jour alerte, dépenses et kilométrage', () => {
  const base = ouvrirBase(':memory:');
  assert.equal(diesel(base).regles[0]!.echeance.statut, 'a_renseigner');
  const id = enregistrer(base, 'intervention', null, vidange(), JOUR);
  let v = diesel(base);
  const e = v.regles[0]!.echeance;
  assert.ok(e.statut === 'a_jour');
  assert.deepEqual([e.dateLimite, e.kmLimite], ['2027-12-20', 112_000]);
  assert.deepEqual(v.depenses, [{ date: '2026-12-20', categorie: 'entretien', centimes: 15_000 }]);
  assert.equal(v.points.at(-1)!.km, 97_000);
  assert.equal(v.interventions[0]!.description, 'Vidange et filtre à huile');

  enregistrer(base, 'intervention', id, vidange({ km: 97_100, totalCentimes: 16_000 }), JOUR);
  v = diesel(base);
  assert.equal(v.points.at(-1)!.km, 97_100, 'le kilométrage corrigé remplace le précédent');
  assert.equal(v.depenses[0]!.centimes, 16_000);
  assert.equal(v.interventions.length, 2);

  supprimerFiche(base, 'intervention', id);
  assert.equal(diesel(base).regles[0]!.echeance.statut, 'a_renseigner');
});

test("détail de la facture : total déduit, dépassement refusé", () => {
  const base = ouvrirBase(':memory:');
  const operations: Saisies['intervention']['operations'] = [
    { type: 'vidange', piecesCentimes: 6_000, mainOeuvreCentimes: 4_000 },
    { type: 'filtre_air', piecesCentimes: 2_000, mainOeuvreCentimes: null },
  ];
  enregistrer(base, 'intervention', null, vidange({ operations, totalCentimes: null }), JOUR);
  assert.equal(diesel(base).interventions[0]!.totalCentimes, 12_000);
  assert.throws(() => enregistrer(base, 'intervention', null, vidange({ date: '2026-12-21', operations, totalCentimes: 11_999 }), JOUR), /dépassent/);
  assert.throws(() => enregistrer(base, 'intervention', null, vidange({ operations: [] }), JOUR), /au moins une/);
  assert.equal(diesel(base).interventions.length, 2, 'rien n’est enregistré à moitié');
});

test('relevés : incohérences refusées, correction possible', () => {
  const base = ouvrirBase(':memory:');
  const releve = (date: string, km: number) => ({ vehiculeId: 1, date, km, note: '' });
  const id = enregistrer(base, 'releve', null, releve('2026-12-27', 98_000), JOUR);
  assert.throws(() => enregistrer(base, 'releve', null, releve('2026-12-01', 99_000), JOUR), /postérieur/);
  assert.throws(() => enregistrer(base, 'releve', null, releve('2026-12-01', 95_000), JOUR), /antérieur/);
  assert.throws(() => enregistrer(base, 'releve', null, releve('2026-12-27', 98_000), JOUR), /existe déjà/);
  assert.throws(() => enregistrer(base, 'releve', null, releve('2026-12-28', 98_100), JOUR), /futur/);
  enregistrer(base, 'releve', id, releve('2026-12-27', 97_200), JOUR);
  assert.deepEqual(diesel(base).kmDuJour, { km: 97_200, estime: false });
});

test('pleins, recharges, dépenses et contrats', () => {
  const base = ouvrirBase(':memory:');
  enregistrer(base, 'energie', null, { vehiculeId: 1, date: '2026-12-26', quantiteMilliemes: 45_500, totalCentimes: 7_735, km: 97_300, lieu: null }, JOUR);
  enregistrer(base, 'energie', null, { vehiculeId: 2, date: '2026-12-27', quantiteMilliemes: 30_000, totalCentimes: 600, km: null, lieu: 'borne_publique' }, JOUR);
  enregistrer(base, 'depense', null, { vehiculeId: 2, date: '2026-12-27', categorie: 'autre', libelle: 'Tapis', montantCentimes: 5_000 }, JOUR);
  assert.equal(diesel(base).points.at(-1)!.km, 97_300);
  assert.deepEqual(electrique(base).depenses.map((d) => d.categorie).sort(), ['autre', 'energie']);
  const { id, ...loa } = electrique(base).recurrences[0]!;
  assert.throws(() => enregistrer(base, 'recurrence', id, { ...loa, vehiculeId: 2, fin: '2026-01-01' }, JOUR), /suivre/);
  enregistrer(base, 'recurrence', id, { ...loa, vehiculeId: 2, optionAchatCentimes: 1_500_000 }, JOUR);
  assert.equal(electrique(base).recurrences[0]!.optionAchatCentimes, 1_500_000);
});

test('règle modifiée, désactivée ; voiture précisée', () => {
  const base = ouvrirBase(':memory:');
  const { id, type: _t, libelle: _l, echeance: _e, derniere: _d, ...regle } = electrique(base).regles.find((r) => r.type === 'filtre_habitacle')!;
  enregistrer(base, 'regle', id, { ...regle, intervalleMois: 24, moisConfirme: true, kmConfirme: true }, JOUR);
  const modifiee = electrique(base).regles.find((r) => r.id === id)!;
  assert.equal(modifiee.echeance.statut, 'a_jour');
  assert.equal(modifiee.kmConfirme, false, "un intervalle vide n'est jamais confirmé");
  assert.throws(() => enregistrer(base, 'regle', id, { ...regle, intervalleKm: 0 }, JOUR), /supérieur à zéro/);
  assert.throws(() => enregistrer(base, 'regle', null, regle, JOUR), /ne peut pas être créée/);
  enregistrer(base, 'vehicule', 2, { version: 'Exemple', immatriculationDate: '2026-12-18', immatriculationPrecision: 'jour', kmAnnuelEstime: 9_000, financement: 'LOA' }, JOUR);
  assert.equal(electrique(base).garanties[0]!.fin, '2031-12-18');
});

test("aucune opération thermique proposée sur la voiture électrique, nombres français lus", () => {
  assert.ok(!operationsPour('electrique').includes('vidange'));
  assert.ok(operationsPour('diesel').includes('vidange'));
  assert.equal(lireNombre('1 234,56 €'), 1234.56);
  assert.equal(lireNombre(' '), null);
  assert.ok(Number.isNaN(lireNombre('12a')));
  assert.ok(Number.isNaN(lireNombre('-5')));
});

test('une base de la version 0.2.0 garde ses kilométrages', (t) => {
  const chemin = join(dossierTemporaire(t), 'autocare.db');
  const base = new DatabaseSync(chemin);
  migrer(base, null, MIGRATIONS.slice(0, 1));
  base.exec(`INSERT INTO vehicules VALUES (1, 'diesel', 'M', '', 'diesel', 2018, '2018-03-01', 'mois', 15000, '', 0);
    INSERT INTO interventions (id, vehicule_id, date, km, description, origine) VALUES (5, 1, '2026-11-16', 96000, 'CT', 'excel');
    INSERT INTO releves (vehicule_id, date, km, origine, intervention_id) VALUES (1, '2026-11-16', 96000, 'excel', 5), (1, '2025-08-01', 80000, 'excel', NULL)`);
  base.close();
  const mise = ouvrirBase(chemin);
  const v = diesel(mise);
  assert.deepEqual(v.points, [{ date: '2025-08-01', km: 80_000 }, { date: '2026-11-16', km: 96_000 }]);
  assert.equal(v.releves.length, 1);
  mise.close();
});

test('une sauvegarde restaurée redonne les mêmes données et pièces jointes', (t) => {
  const dossier = dossierTemporaire(t);
  const donnees = join(dossier, 'donnees');
  let base = ouvrirBase(cheminBase(donnees));
  const facture = join(dossier, 'Facture été.PDF');
  writeFileSync(facture, 'contenu de la facture');
  const id = enregistrer(base, 'intervention', null, vidange(), JOUR);
  joindrePiece(base, donnees, id, facture);
  const avant = lireVehicules(base, JOUR);
  const archive = creerSauvegarde(base, donnees);

  supprimerPiece(base, donnees, avant[0]!.interventions[0]!.pieces[0]!.id);
  supprimerFiche(base, 'intervention', id);
  assert.equal(readdirSync(join(donnees, 'pieces')).length, 0);

  assert.throws(() => restaurerSauvegarde(base, donnees, new Uint8Array([1, 2])), /sauvegarde AutoCare/);
  assert.equal(base.isOpen, true);
  base = restaurerSauvegarde(base, donnees, archive);
  assert.deepEqual(lireVehicules(base, JOUR), avant);
  const piece = avant[0]!.interventions[0]!.pieces[0]!;
  assert.equal(piece.nom, 'Facture été.PDF');
  assert.equal(readFileSync(cheminPiece(base, donnees, piece.id), 'utf8'), 'contenu de la facture');
  assert.equal(readdirSync(join(donnees, 'copies-avant-restauration')).length, 1);
  assert.equal(existsSync(`${cheminBase(donnees)}.ancien`), false);
  base.close();
});

test('seuls les photos et les PDF sont acceptés', (t) => {
  const dossier = dossierTemporaire(t);
  const base = ouvrirBase(':memory:');
  assert.throws(() => joindrePiece(base, dossier, 1, 'C:/x/virus.exe'), /ni une photo ni un PDF/);
});
