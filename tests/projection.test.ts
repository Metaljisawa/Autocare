import assert from 'node:assert/strict';
import { test } from 'node:test';
import { consommationReelle, prixMoyen } from '../src/domaine/energie.ts';
import { coutsAux100, estimerAnnee, type Poste, projeter, provisionMensuelle, totalPoste, totalPostes } from '../src/domaine/projection.ts';
import { type Base, ouvrirBase } from '../src/donnees/base.ts';
import { enregistrer } from '../src/donnees/ecriture.ts';
import { lireReserve, lireVehicules } from '../src/donnees/lecture.ts';
import type { Saisies } from '../src/partage/api.ts';
import { carnetHtml } from '../src/principal/carnet.ts';

const JOUR = '2027-01-01';
const lire = (base: Base, jour = JOUR) => {
  const [diesel, electrique] = lireVehicules(base, jour);
  return { diesel: diesel!, electrique: electrique! };
};
const poste = (postes: Poste[], libelle: RegExp) => postes.find((p) => libelle.test(p.libelle));
const intervention = (base: Base, date: string, km: number, types: Saisies['intervention']['operations'][number]['type'][], total: number | null) =>
  enregistrer(base, 'intervention', null, {
    vehiculeId: 1, date, km, description: '', garage: '', totalCentimes: total, notes: '',
    operations: types.map((type) => ({ type, piecesCentimes: null, mainOeuvreCentimes: null })),
  }, JOUR);
const regle = (base: Base, libelle: RegExp, sur: Partial<Saisies['regle']>, voiture: 'diesel' | 'electrique' = 'diesel') => {
  const r = lire(base)[voiture].regles.find((x) => libelle.test(x.libelle))!;
  enregistrer(base, 'regle', r.id, { ...r, ...sur }, JOUR);
};

test('consommation et prix réels tirés des pleins', () => {
  const plein = (date: string, km: number | null, litres: number, euros: number) =>
    ({ date, km, quantiteMilliemes: litres * 1000, totalCentimes: euros * 100 });
  const pleins = [plein('2027-01-01', 1000, 50, 90), plein('2027-01-15', 1800, 40, 76), plein('2027-02-01', null, 10, 20), plein('2027-02-10', 2000, 10, 18)];
  assert.equal(consommationReelle(pleins), 6_000, 'le premier plein ne compte pas, un plein sans km compte');
  assert.equal(consommationReelle(pleins.slice(0, 2)), null, 'deux pleins ne suffisent pas');
  assert.equal(consommationReelle([]), null);
  assert.equal(prixMoyen([plein('2027-01-01', null, 50, 100)]), 2_000);
  assert.equal(prixMoyen([]), null);
});

test("sans saisie, l'énergie est une hypothèse par défaut ; une valeur saisie la remplace", () => {
  const base = ouvrirBase(':memory:');
  let energie = poste(projeter(lire(base).electrique, JOUR, 12), /Recharge/)!;
  assert.equal(energie.origine, 'defaut');
  assert.equal(energie.montants.length, 12);
  assert.equal(totalPoste(energie), 12 * Math.round((10_000 / 1200) * 17 * 20));
  const hypotheses = { vehiculeId: 2, consommation: 16_000, prixEnergie: 250, decoteAnnuelle: null };
  enregistrer(base, 'hypotheses', null, hypotheses, JOUR);
  energie = poste(projeter(lire(base).electrique, JOUR, 12), /Recharge/)!;
  assert.equal(energie.origine, 'saisi');
  enregistrer(base, 'hypotheses', null, { ...hypotheses, prixEnergie: null }, JOUR);
  assert.equal(poste(projeter(lire(base).electrique, JOUR, 12), /Recharge/)!.origine, 'defaut', 'une des deux valeurs redevient une hypothèse');
});

test('une vidange saisie met à jour la projection', () => {
  const base = ouvrirBase(':memory:');
  assert.equal(poste(projeter(lire(base).diesel, JOUR, 12), /Vidange/), undefined, 'échéance inconnue, rien à projeter');
  intervention(base, '2026-02-15', 85_000, ['vidange', 'liquide_frein'], 19_550);
  const p = poste(projeter(lire(base).diesel, JOUR, 12), /Vidange/)!;
  assert.deepEqual(p.montants, [{ date: '2027-02-15', centimes: 19_550 }]);
  assert.equal(p.origine, 'historique');
  assert.match(p.detail, /autres opérations comprises/);
  regle(base, /Vidange/, { coutCentimes: 18_000 });
  const saisi = poste(projeter(lire(base).diesel, JOUR, 36), /Vidange/)!;
  assert.equal(saisi.origine, 'saisi');
  assert.ok(saisi.montants.length >= 3 && saisi.montants.every((m) => m.centimes === 18_000));
});

test('une facture commune à deux opérations ne compte qu’une fois', () => {
  const base = ouvrirBase(':memory:');
  intervention(base, '2026-02-15', 85_000, ['filtre_air', 'filtre_habitacle'], 6_000);
  regle(base, /Filtre à air/, { intervalleMois: 12 });
  regle(base, /Filtre habitacle/, { intervalleMois: 12 });
  const postes = projeter(lire(base).diesel, JOUR, 12).filter((p) => /Filtre/.test(p.libelle));
  assert.equal(postes.length, 2);
  assert.equal(totalPostes(postes), 6_000);
});

test('un entretien en retard compte dès le premier mois, un coût inconnu est signalé', () => {
  const base = ouvrirBase(':memory:');
  intervention(base, '2025-06-01', 80_000, ['vidange'], null);
  const p = poste(projeter(lire(base).diesel, JOUR, 12), /Vidange/)!;
  assert.equal(p.origine, null);
  assert.equal(p.montants[0]!.date, '2027-01-01');
  assert.equal(totalPoste(p), 0);
});

test('la LOA s’arrête en juin 2029, l’achat ne compte que s’il est choisi', () => {
  const base = ouvrirBase(':memory:');
  const loa = lire(base).electrique.recurrences[0]!;
  const montants = () => projeter(lire(base).electrique, JOUR, 36).filter((p) => p.categorie === 'financement');
  assert.equal(montants()[0]!.montants.length, 30);
  assert.equal(totalPostes(montants()), 30 * 30_000);
  enregistrer(base, 'recurrence', loa.id, { ...loa, vehiculeId: 2, optionAchatCentimes: 1_500_000 }, JOUR);
  assert.equal(montants().length, 1);
  enregistrer(base, 'recurrence', loa.id, { ...loa, vehiculeId: 2, optionAchatCentimes: 1_500_000, optionLevee: true }, JOUR);
  assert.equal(totalPostes(montants()), 30 * 30_000 + 1_500_000);
});

test('provision : courant, à mettre de côté et réserve', () => {
  const base = ouvrirBase(':memory:');
  assert.deepEqual([lireReserve(base).valeur, lireReserve(base).origine], [10, 'defaut']);
  enregistrer(base, 'reserve', null, { pourcent: 20 }, JOUR);
  assert.deepEqual([lireReserve(base).valeur, lireReserve(base).origine], [20, 'saisi']);
  assert.throws(() => enregistrer(base, 'reserve', null, { pourcent: 101 }, JOUR), /pourcentage/);
  const p = (courant: boolean, centimes: number) => ({ courant, montants: [{ date: JOUR, centimes }] }) as Poste;
  assert.deepEqual(provisionMensuelle([p(true, 120_000), p(false, 24_000)], 10), {
    courantes: 10_000, aMettreDeCote: 2_000, reserve: 1_200, total: 13_200,
  });
});

test('budget enregistré par année et par catégorie, puis remplacé', () => {
  const base = ouvrirBase(':memory:');
  enregistrer(base, 'budget', null, { vehiculeId: 1, annee: 2027, montants: { entretien: 50_000, energie: 130_000 } }, JOUR);
  enregistrer(base, 'budget', null, { vehiculeId: 1, annee: 2028, montants: { entretien: 60_000 } }, JOUR);
  enregistrer(base, 'budget', null, { vehiculeId: 1, annee: 2027, montants: { entretien: 40_000, energie: null } }, JOUR);
  assert.deepEqual(lire(base).diesel.budgets, [
    { annee: 2027, categorie: 'entretien', centimes: 40_000 }, { annee: 2028, categorie: 'entretien', centimes: 60_000 },
  ]);
  assert.throws(() => enregistrer(base, 'budget', null, { vehiculeId: 1, annee: 2027, montants: { entretien: -1 } }, JOUR), /budget/);
  assert.equal(lire(base).diesel.budgets.length, 2, 'une erreur ne modifie rien');
});

test("l'estimation d'une année additionne le réel passé et la projection", () => {
  const base = ouvrirBase(':memory:');
  const jour = '2027-04-10';
  assert.equal(estimerAnnee(lire(base, jour).electrique, 2027, jour).financement, 12 * 30_000, 'mars passé et avril prévu ne se recouvrent pas');
  assert.equal(estimerAnnee(lire(base, jour).electrique, 2028, jour).financement, 12 * 30_000);
  assert.equal(estimerAnnee(lire(base, jour).electrique, 2029, jour).financement, 6 * 30_000);
  assert.deepEqual(estimerAnnee(lire(base, jour).electrique, 2026, jour), {});
});

test('comparatif : base réelle ou prévue, et données manquantes signalées', () => {
  const base = ouvrirBase(':memory:');
  intervention(base, '2026-01-02', 84_000, ['freins'], 10_000);
  const { diesel, electrique } = lire(base);
  const m = coutsAux100(diesel, JOUR)!;
  const e = coutsAux100(electrique, JOUR)!;
  assert.equal(m.base, 'reel');
  assert.equal(m.total, null);
  assert.ok(m.manques.includes('Perte de valeur à saisir') && m.manques.includes('Assurance à saisir'));
  assert.ok(Math.abs(m.horsFinancement - m.energie - (10_000 / diesel.rythme.kmParAn) * 100) < 1);
  assert.equal(e.base, 'prevu');
  assert.ok(Math.abs(e.total! - e.horsFinancement - (12 * 30_000) / 100) < 0.01);
  enregistrer(base, 'hypotheses', null, { vehiculeId: 1, consommation: null, prixEnergie: null, decoteAnnuelle: 100_000 }, JOUR);
  assert.ok(coutsAux100(lire(base).diesel, JOUR)!.total! > m.horsFinancement);
});

test('carnet PDF : coûts masqués partout, texte protégé', () => {
  const base = ouvrirBase(':memory:');
  intervention(base, '2026-02-15', 85_000, ['vidange'], 19_550);
  enregistrer(base, 'intervention', null, {
    vehiculeId: 1, date: '2026-03-01', km: null, description: '<script>x</script>', garage: 'A & B', totalCentimes: 5_000, notes: '',
    operations: [{ type: 'autre', piecesCentimes: null, mainOeuvreCentimes: null }],
  }, JOUR);
  const avec = carnetHtml(lire(base).diesel, JOUR, false);
  assert.match(avec, /195,50/);
  assert.match(avec, /245,50/);
  assert.match(avec, /Payée comptant/);
  assert.ok(!avec.includes('<script>') && avec.includes('A &amp; B'));
  const sans = carnetHtml(lire(base).diesel, JOUR, true);
  assert.ok(!/€|Montant|comptant/.test(sans));
  assert.ok(sans.indexOf('16/11/2026') > sans.indexOf('15/02/2026'), 'ordre chronologique');
  assert.match(carnetHtml(lire(base).electrique, JOUR, true), /Aucune intervention enregistrée/);
});

test('une garantie proche de sa fin est signalée', () => {
  const base = ouvrirBase(':memory:');
  const statut = (jour: string) => lire(base, jour).electrique.garanties[0]!.echeance.statut;
  assert.equal(statut(JOUR), 'a_jour');
  assert.equal(statut('2031-09-15'), 'bientot');
  assert.equal(statut('2032-01-01'), 'en_retard');
});
