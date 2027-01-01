import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ajouterMois, aujourdhui, depuisSerieExcel, estDateValide, formaterDate, joursEntre } from '../src/domaine/dates.ts';
import { incoherence, interpoler } from '../src/domaine/kilometrage.ts';
import { formaterKm, formaterMontant, versCentimes } from '../src/domaine/nombres.ts';
import { reconnaitreOperations } from '../src/domaine/operations.ts';

const espaces = (s: string) => s.replace(/\s/g, ' ');

test('dates : années bissextiles, fins de mois et dates impossibles', () => {
  assert.equal(ajouterMois('2024-02-29', 12), '2025-02-28');
  assert.equal(ajouterMois('2026-01-31', 1), '2026-02-28');
  assert.equal(ajouterMois('2026-02-15', 12), '2027-02-15');
  assert.equal(joursEntre('2024-02-28', '2024-03-01'), 2);
  assert.equal(estDateValide('2026-02-29'), false);
  assert.equal(estDateValide('2028-02-29'), true);
  assert.equal(depuisSerieExcel(46068), '2026-02-15');
  assert.equal(formaterDate('2026-12-27'), '27/12/2026');
  assert.equal(aujourdhui(new Date(2026, 0, 1, 0, 5)), '2026-01-01');
});

test('montants en centimes et formats français', () => {
  assert.equal(versCentimes(195.5), 19_550);
  assert.equal(versCentimes(1.005), 101);
  assert.equal(espaces(formaterMontant(123_456)), '1 234,56 €');
  assert.equal(espaces(formaterKm(96_000)), '96 000 km');
});

test('un relevé incohérent est expliqué', () => {
  const releves = [{ date: '2025-01-01', km: 1000 }, { date: '2026-01-01', km: 5000 }];
  assert.equal(incoherence(releves, { date: '2025-06-01', km: 3000 }), null);
  assert.match(incoherence(releves, { date: '2025-06-01', km: 900 })!, /antérieur/);
  assert.match(incoherence(releves, { date: '2025-06-01', km: 5001 })!, /postérieur/);
  assert.equal(incoherence(releves, { date: '2025-01-01', km: 1200 }), null, 'deux valeurs le même jour sont possibles');
  assert.match(incoherence(releves, { date: '2025-01-01', km: 5001 })!, /postérieur/);
  assert.match(incoherence([], { date: '2025-01-01', km: -1 })!, /positif/);
});

test('interpolation entre deux relevés seulement', () => {
  const releves = [{ date: '2026-01-11', km: 2000 }, { date: '2026-01-01', km: 1000 }];
  assert.equal(interpoler(releves, '2026-01-06'), 1500);
  assert.equal(interpoler(releves, '2026-01-01'), 1000);
  assert.equal(interpoler(releves, '2026-02-01'), null);
  assert.equal(interpoler([], '2026-02-01'), null);
});

test('les libellés du tableur sont reconnus', () => {
  assert.deepEqual(reconnaitreOperations('Vidange et liquide de frein'), ['vidange', 'liquide_frein']);
  assert.deepEqual(reconnaitreOperations('4 Filtres'), ['filtre_huile', 'filtre_air', 'filtre_habitacle', 'filtre_gazole']);
  assert.deepEqual(reconnaitreOperations('Disques et plaquettes'), ['freins']);
  assert.deepEqual(reconnaitreOperations('Pneus av'), ['pneus']);
  assert.deepEqual(reconnaitreOperations('Divers'), ['autre']);
});
