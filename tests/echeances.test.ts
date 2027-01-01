import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculerEcheance, type ContexteEcheance, prelevements, type RegleEcheance } from '../src/domaine/echeances.ts';
import { kmALaDate, rythmeAnnuel } from '../src/domaine/kilometrage.ts';
import { ouvrirBase } from '../src/donnees/base.ts';
import { importerExcel } from '../src/donnees/import-excel.ts';
import { lireVehicules } from '../src/donnees/lecture.ts';
import { classeurExemple } from './outils.ts';

const vidange: RegleEcheance = {
  intervalleKm: 15_000, intervalleMois: 12, premiereEcheanceMois: null, premiereFenetreMois: null, seuilKm: 1500, seuilJours: 30,
};
const contexte: ContexteEcheance = {
  aujourdhui: '2026-12-27', km: 97_000, kmParAn: 13_000, immatriculation: '2018-03-01', immatriculationAuJour: false,
  historiqueComplet: false,
};
const faite = { date: '2026-02-15', km: 85_000 };
const calcul = (r: Partial<RegleEcheance>, d: typeof faite | { date: string; km: null } | null, c: Partial<ContexteEcheance> = {}) =>
  calculerEcheance({ ...vidange, ...r }, d, { ...contexte, ...c });

test('le premier des deux seuils atteint fixe la date', () => {
  const e = calcul({}, faite);
  assert.ok(e.statut === 'a_jour');
  assert.deepEqual([e.datePrevue, e.limitant, e.joursRestants, e.kmLimite], ['2027-02-15', 'date', 50, 100_000]);
  const rapide = calcul({}, faite, { kmParAn: 60_000 });
  assert.ok(rapide.statut === 'a_jour');
  assert.equal(rapide.limitant, 'km');
  assert.equal(rapide.datePrevue, '2027-01-14');
});

test('bientôt et en retard, aux bornes exactes', () => {
  const statut = (c: Partial<ContexteEcheance>) => calcul({}, faite, c).statut;
  assert.equal(statut({ aujourdhui: '2027-01-15' }), 'a_jour');
  assert.equal(statut({ aujourdhui: '2027-01-16' }), 'bientot');
  assert.equal(statut({ aujourdhui: '2027-02-15' }), 'bientot');
  assert.equal(statut({ aujourdhui: '2027-02-16' }), 'en_retard');
  assert.equal(statut({ km: 98_499 }), 'a_jour');
  assert.equal(statut({ km: 98_500 }), 'bientot');
  assert.equal(statut({ km: 100_001 }), 'en_retard');
});

test("jamais « à jour » sans intervalle ni historique", () => {
  assert.deepEqual(calcul({}, null), { statut: 'a_renseigner', manque: 'historique' });
  assert.deepEqual(calcul({ intervalleKm: null, intervalleMois: null }, faite), { statut: 'a_renseigner', manque: 'intervalle' });
  assert.deepEqual(calcul({ intervalleMois: null }, { date: '2023-01-01', km: null }), { statut: 'a_renseigner', manque: 'historique' });
});

test('voiture neuve : on compte depuis la mise en circulation', () => {
  const neuve = { immatriculation: '2026-10-01', historiqueComplet: true, km: 500, kmParAn: 10_000 };
  const revision = calcul({ intervalleKm: 30_000, intervalleMois: 24 }, null, neuve);
  assert.ok(revision.statut === 'a_jour');
  assert.equal(revision.datePrevue, '2028-10-01');
  assert.equal(revision.auJour, false);
  const ct = { intervalleKm: null, intervalleMois: 24, premiereEcheanceMois: 48, premiereFenetreMois: 6 };
  const statut = (aujourdhui: string) => calcul(ct, null, { ...neuve, aujourdhui }).statut;
  assert.equal(statut('2030-03-31'), 'a_jour');
  assert.equal(statut('2030-04-01'), 'bientot');
  assert.equal(statut('2030-10-02'), 'en_retard');
});

test('un report repousse la limite, puis s’efface après la réalisation', () => {
  const e = calcul({ reportDate: '2027-03-15', reportKm: 101_000 }, faite, { aujourdhui: '2027-02-20', km: 98_000 });
  assert.ok(e.statut !== 'a_renseigner');
  assert.deepEqual([e.dateLimite, e.kmLimite, e.reportee, e.statut], ['2027-03-15', 101_000, true, 'bientot']);
  const apres = calcul({ reportDate: '2027-03-15', reportKm: 101_000 }, { date: '2027-03-10', km: 100_000 }, { aujourdhui: '2027-03-11' });
  assert.ok(apres.statut === 'a_jour');
  assert.equal(apres.reportee, false);
});

test('échéance posée un 29 février', () => {
  const e = calcul({ intervalleKm: null }, { date: '2028-02-29', km: 0 }, { aujourdhui: '2028-03-01' });
  assert.ok(e.statut === 'a_jour');
  assert.equal(e.datePrevue, '2029-02-28');
});

test('rythme : estimation sous 90 jours, puis moyenne des 12 derniers mois', () => {
  const r = (date: string, km: number) => ({ date, km });
  assert.deepEqual(rythmeAnnuel([], 10_000), { kmParAn: 10_000, origine: 'estimation' });
  assert.equal(rythmeAnnuel([r('2026-01-01', 0), r('2026-03-31', 9000)], 10_000).origine, 'estimation');
  assert.deepEqual(rythmeAnnuel([r('2026-01-01', 0), r('2026-04-01', 900)], 10_000), { kmParAn: 3650, origine: 'releves' });
  assert.equal(rythmeAnnuel([r('2020-01-01', 0), r('2025-01-01', 90_000), r('2026-01-01', 100_000)], 1).kmParAn, 10_000);
});

test('kilométrage du jour : relevé, puis estimation signalée', () => {
  const releves = [{ date: '2026-01-01', km: 1000 }];
  assert.deepEqual(kmALaDate(releves, '2026-01-01', 3650), { km: 1000, estime: false });
  assert.deepEqual(kmALaDate(releves, '2026-01-11', 3650), { km: 1100, estime: true });
  assert.equal(kmALaDate(releves, '2025-12-31', 3650), null);
  assert.equal(kmALaDate([], '2026-01-01', 3650), null);
});

test('prélèvements récurrents entre début et fin', () => {
  const loa = { debut: '2027-01-01', fin: '2029-06-30', periodiciteMois: 1 };
  assert.equal(prelevements(loa, '2026-12-31').length, 0);
  assert.equal(prelevements(loa, '2027-01-01').length, 1);
  assert.equal(prelevements(loa, '2035-01-01').length, 30);
});

test('tableau de bord calculé depuis la base', () => {
  const base = ouvrirBase(':memory:');
  const avant = lireVehicules(base, '2026-12-27')[0]!;
  assert.equal(avant.regles[0]!.echeance.statut, 'a_renseigner');
  importerExcel(base, classeurExemple());
  const [diesel, electrique] = lireVehicules(base, '2027-02-20');
  assert.equal(diesel!.kmDuJour!.estime, true);
  assert.equal(diesel!.regles[0]!.echeance.statut, 'en_retard');
  assert.deepEqual(diesel!.depenses.filter((d) => d.date >= '2026'), [
    { date: '2026-02-15', categorie: 'entretien', centimes: 19_550 },
    { date: '2026-11-16', categorie: 'controle_technique', centimes: 7_500 },
  ]);
  assert.equal(electrique!.depenses.reduce((s, d) => s + d.centimes, 0), 60_000);
  assert.ok(electrique!.location!.kmProjete! < electrique!.location!.kmContrat!);
});
