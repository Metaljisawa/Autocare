import assert from 'node:assert/strict';
import { test } from 'node:test';
import { essieuxDuLibelle, kmLimiteMesure, marqueDuLibelle, suivreMontages, vieMoyenne } from '../src/domaine/pneus.ts';
import { projeter, totalPoste } from '../src/domaine/projection.ts';
import { simulerRemplacement } from '../src/domaine/remplacement.ts';
import { type Base, ouvrirBase } from '../src/donnees/base.ts';
import { enregistrer, supprimerFiche } from '../src/donnees/ecriture.ts';
import { lireVehicules } from '../src/donnees/lecture.ts';
import type { Saisies } from '../src/partage/api.ts';

const JOUR = '2027-01-01';
const lire = (base: Base) => {
  const [diesel, electrique] = lireVehicules(base, JOUR);
  return { diesel: diesel!, electrique: electrique! };
};
const facture = (base: Base, date: string, km: number, type: Saisies['intervention']['operations'][number]['type'], total: number | null = null) =>
  enregistrer(base, 'intervention', null, {
    vehiculeId: 1, date, km, description: '', garage: '', totalCentimes: total, notes: '', operations: [{ type, piecesCentimes: null, mainOeuvreCentimes: null }],
  }, JOUR);
const poser = (base: Base, essieu: 'avant' | 'arriere', pose: string, sur: Partial<Saisies['pneus']> = {}) =>
  enregistrer(base, 'pneus', null, {
    vehiculeId: 1, essieu, marque: 'Essai', dimension: '', saison: null, pose, profondeurNeuve: null, prixCentimes: null, interventionId: null, note: '', ...sur,
  }, JOUR);
const mesurer = (base: Base, pneusId: number, date: string, dixiemes: number) =>
  enregistrer(base, 'mesures', null, { date, valeurs: [{ pneusId, dixiemes }] }, JOUR);
const AVENIR: Saisies['avenir'] = {
  vehiculeId: 1, valeur: null, location: false, prixAchat: null, decotePourcent: null, mensualite: null, apport: null, energieAux100: null,
  assuranceAnnuelle: null, entretienAnnuel: null,
};

test('poses et permutations donnent la position actuelle', () => {
  const m = suivreMontages(
    [{ id: 1, essieu: 'avant', pose: '2024-01-01' }, { id: 2, essieu: 'arriere', pose: '2024-01-01' }, { id: 3, essieu: 'arriere', pose: '2025-06-01' }],
    ['2025-01-01', '2025-06-01'],
  );
  // Première permutation : 1 à l'arrière, 2 à l'avant. Seconde : 1 revient à l'avant, 2 à l'arrière, puis 3 remplace 2.
  assert.deepEqual(m.get(1), { essieu: 'avant', fin: null });
  assert.deepEqual(m.get(2), { essieu: null, fin: '2025-06-01' });
  assert.deepEqual(m.get(3), { essieu: 'arriere', fin: null });
});

test("l'usure mesurée donne le kilométrage de remplacement", () => {
  assert.equal(kmLimiteMesure(10_000, 80, [{ km: 20_000, dixiemes: 64 }]), 50_000);
  assert.equal(kmLimiteMesure(null, null, [{ km: 20_000, dixiemes: 64 }, { km: 30_000, dixiemes: 48 }]), 50_000);
  assert.equal(kmLimiteMesure(10_000, null, [{ km: 20_000, dixiemes: 64 }]), null, 'une seule mesure');
  assert.equal(kmLimiteMesure(10_000, 80, [{ km: 10_500, dixiemes: 78 }]), null, 'trop peu de route');
  assert.equal(kmLimiteMesure(null, null, [{ km: 20_000, dixiemes: 15 }]), 19_999, 'sous le minimum légal');
});

test('durée de vie tirée des paires précédentes, libellés de facture', () => {
  const r = [{ essieu: 'avant' as const, parcourus: 30_000 }, { essieu: 'arriere' as const, parcourus: 40_000 }, { essieu: 'avant' as const, parcourus: 800 }];
  assert.equal(vieMoyenne(r, 'avant')!.km, 30_000);
  assert.equal(vieMoyenne(r.slice(0, 1), 'arriere')!.memeEssieu, false);
  assert.equal(vieMoyenne([], 'avant'), null);
  assert.deepEqual(essieuxDuLibelle('Pneus av'), ['avant']);
  assert.deepEqual(essieuxDuLibelle('Pneus ar'), ['arriere']);
  assert.deepEqual(essieuxDuLibelle('Pneus arrière'), ['arriere']);
  assert.deepEqual(essieuxDuLibelle('4 Pneus Michelin'), ['avant', 'arriere']);
  assert.equal(marqueDuLibelle('4 pneus MICHELIN'), 'Michelin');
});

test('les pneus suivis alimentent alerte et projection, sans affirmer « à jour » pour un essieu inconnu', () => {
  const base = ouvrirBase(':memory:');
  const quatre = facture(base, '2023-01-01', 20_000, 'pneus', 40_000);
  const deux = facture(base, '2025-10-01', 80_000, 'pneus', 22_000);
  poser(base, 'avant', '2023-01-01', { interventionId: quatre });
  poser(base, 'arriere', '2023-01-01', { interventionId: quatre });
  const regle = () => lire(base).diesel.regles.find((r) => r.type === 'pneus')!;
  assert.equal(regle().echeance.statut, 'a_renseigner', 'aucune durée de vie connue');
  poser(base, 'avant', '2025-10-01', { interventionId: deux });
  const avant = lire(base).diesel.pneus.find((p) => p.essieuActuel === 'avant')!;
  assert.equal(avant.estimation!.vieKm, 60_000);
  assert.equal(avant.prix!.valeur, 22_000);
  const arriere = lire(base).diesel.pneus.find((p) => p.essieuActuel === 'arriere')!;
  assert.equal(arriere.prix!.valeur, 20_000, 'une facture de quatre pneus se partage en deux paires');
  assert.match(arriere.estimation!.detail, /autre essieu/);
  assert.equal(arriere.echeance.statut, 'en_retard', 'plus de 76 000 km pour une durée de vie de 60 000 km');
  assert.equal(regle().echeance.statut, 'en_retard');
  const postes = projeter(lire(base).diesel, JOUR, 12).filter((p) => p.cle.startsWith('pneus-'));
  assert.equal(totalPoste(postes.find((p) => p.libelle === 'Pneus arrière')!), 20_000);
  supprimerFiche(base, 'pneus', arriere.id);
  assert.equal(lire(base).diesel.pneus.filter((p) => p.essieuActuel !== null).length, 1);
  assert.notEqual(regle().echeance.statut, 'a_jour', 'un essieu inconnu');
});

test("une mesure incohérente est refusée, une mesure faible déclenche l'alerte", () => {
  const base = ouvrirBase(':memory:');
  facture(base, '2026-01-01', 80_000, 'vidange');
  const id = poser(base, 'avant', '2026-01-01', { profondeurNeuve: 80 });
  assert.throws(() => mesurer(base, id, '2026-06-01', 90), /pneus neufs, 8 mm/);
  assert.throws(() => mesurer(base, id, '2025-06-01', 70), /précéder la pose/);
  mesurer(base, id, '2026-06-01', 60);
  assert.throws(() => mesurer(base, id, '2026-12-31', 65), /plus ancienne, 6 mm/);
  mesurer(base, id, '2026-12-31', 29);
  const p = lire(base).diesel.pneus[0]!;
  assert.equal(p.mesures.length, 2);
  assert.equal(p.echeance.statut, 'bientot');
  mesurer(base, id, '2026-12-31', 12);
  assert.equal(lire(base).diesel.pneus[0]!.mesures.length, 2, 'la même date remplace la mesure');
  assert.equal(lire(base).diesel.pneus[0]!.echeance.statut, 'en_retard');
  assert.throws(() => poser(base, 'avant', '2026-01-01'), /déjà notés/);
  supprimerFiche(base, 'mesure', p.mesures[0]!.id);
  assert.equal(lire(base).diesel.pneus[0]!.mesures.length, 1);
});

test("les pneus d'origine d'une voiture neuve partent de zéro", () => {
  const base = ouvrirBase(':memory:');
  poser(base, 'avant', lire(base).electrique.immatriculationDate, { vehiculeId: 2 });
  const p = lire(base).electrique.pneus[0]!;
  assert.equal(p.kmPose, 0);
  assert.equal(p.echeance.statut, 'a_renseigner', 'aucune durée de vie inventée');
});

test('garder ou remplacer : seuil de réparations', () => {
  const base = ouvrirBase(':memory:');
  facture(base, '2022-01-01', 20_000, 'freins', 50_000);
  facture(base, '2024-01-01', 50_000, 'direction', 100_000);
  const simuler = (n = 3) => simulerRemplacement(lire(base).diesel, JOUR, n);
  let s = simuler();
  assert.equal(s.totalRemplacer - s.totalGarder, s.seuil);
  // Sans valeur connue, tout est identique sauf la perte de valeur de la remplaçante : 19 990 € à -10 % par an pendant 3 ans.
  assert.equal(s.seuil, Math.round(1_999_000 * (1 - 0.9 ** 3)));
  assert.match(s.manques[0]!, /valeur actuelle/);
  assert.equal(s.reparationsParAn!.valeur, Math.round((100_000 * 365) / 1826));
  assert.equal(s.marge, s.seuil - 3 * s.reparationsParAn!.valeur);

  enregistrer(base, 'avenir', null, { ...AVENIR, valeur: 600_000, prixAchat: 1_000_000, decotePourcent: 0 }, JOUR);
  s = simuler();
  assert.equal(s.seuil, -90_000, 'une remplaçante sans perte de valeur est déjà préférable');
  enregistrer(base, 'avenir', null, { ...AVENIR, valeur: 20_000, prixAchat: 1_000_000, decotePourcent: 10 }, JOUR);
  enregistrer(base, 'hypotheses', null, { vehiculeId: 1, consommation: null, prixEnergie: null, decoteAnnuelle: 50_000 }, JOUR);
  assert.equal(simuler().garder.find((l) => l.libelle === 'Perte de valeur')!.centimes, 20_000, 'pas plus que sa valeur');

  enregistrer(base, 'avenir', null, { ...AVENIR, location: true, mensualite: 30_000, apport: 100_000 }, JOUR);
  assert.equal(simuler(2).remplacer[0]!.centimes, 100_000 + 24 * 30_000);
  assert.throws(() => enregistrer(base, 'avenir', null, { ...AVENIR, location: true }, JOUR), /mensualité/);
});
