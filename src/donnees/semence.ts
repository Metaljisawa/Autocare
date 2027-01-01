import type { DatabaseSync } from 'node:sqlite';
import { OPERATIONS, type TypeOperation } from '../domaine/operations.ts';

const CARNET = 'À confirmer dans le carnet constructeur';
const EXEMPLE = 'Exemple, à remplacer par la valeur du carnet constructeur';

interface Regle {
  type: TypeOperation;
  libelle?: string;
  km?: number;
  mois?: number;
  moisConfirme?: boolean;
  premiereMois?: number;
  premiereFenetreMois?: number;
  source?: string;
}

const REGLES_DIESEL: Regle[] = [
  { type: 'vidange', km: 15_000, mois: 12, source: EXEMPLE },
  {
    type: 'controle_technique',
    mois: 24,
    moisConfirme: true,
    source: 'Réglementation française : tous les 2 ans',
  },
  { type: 'distribution' },
  { type: 'filtre_air' },
  { type: 'filtre_habitacle' },
  { type: 'filtre_gazole' },
  { type: 'liquide_frein' },
  { type: 'liquide_refroidissement' },
  { type: 'freins' },
  { type: 'pneus' },
  { type: 'batterie_12v' },
  { type: 'courroie_accessoires' },
  { type: 'fap_egr' },
];

const REGLES_ELECTRIQUE: Regle[] = [
  {
    type: 'revision',
    km: 30_000,
    mois: 24,
    source: EXEMPLE,
  },
  {
    type: 'controle_technique',
    mois: 24,
    moisConfirme: true,
    premiereMois: 48,
    premiereFenetreMois: 6,
    source: 'Réglementation française : premier contrôle dans les 6 mois avant les 4 ans, puis tous les 2 ans',
  },
  { type: 'filtre_habitacle' },
  { type: 'liquide_frein' },
  { type: 'refroidissement_batterie' },
  { type: 'pneus' },
  { type: 'permutation_pneus' },
  { type: 'freins' },
  { type: 'batterie_12v' },
  { type: 'soh_batterie' },
  { type: 'essuie_glaces', source: 'Consommable, sans intervalle' },
  { type: 'lave_glace', source: 'Consommable, sans intervalle' },
];

/** Données d'exemple du premier lancement, entièrement fictives. */
export function semer(base: DatabaseSync): void {
  const vehicule = base.prepare(
    `INSERT INTO vehicules (code, nom, version, energie, annee, immatriculation_date, immatriculation_precision,
       km_annuel_estime, financement, historique_complet) VALUES (?, ?, ?, ?, ?, ?, 'mois', ?, ?, ?)`,
  );
  const diesel = Number(
    vehicule.run('diesel', 'Voiture diesel', 'Exemple', 'diesel', 2018, '2018-03-01', 12_000,
      'Payée comptant', 0).lastInsertRowid,
  );
  const electrique = Number(
    vehicule.run('electrique', 'Voiture électrique', 'Exemple', 'electrique', 2026, '2026-10-01', 10_000, 'LOA', 1).lastInsertRowid,
  );

  const regle = base.prepare(
    `INSERT INTO regles (vehicule_id, type_operation, libelle, intervalle_km, intervalle_mois, mois_confirme,
       premiere_echeance_mois, premiere_fenetre_mois, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const [id, regles] of [[diesel, REGLES_DIESEL], [electrique, REGLES_ELECTRIQUE]] as const) {
    for (const r of regles) {
      regle.run(id, r.type, r.libelle ?? OPERATIONS[r.type][0], r.km ?? null, r.mois ?? null, r.moisConfirme ? 1 : 0,
        r.premiereMois ?? null, r.premiereFenetreMois ?? null, r.source ?? CARNET);
    }
  }

  const garantie = base.prepare(
    'INSERT INTO garanties (vehicule_id, nom, duree_mois, limite_km, note) VALUES (?, ?, ?, ?, ?)',
  );
  garantie.run(electrique, 'Garantie véhicule', 60, 100_000, '');
  garantie.run(electrique, 'Batterie haute tension', 96, 160_000, 'État de santé (SOH) supérieur à 70 %');

  base.prepare(
    `INSERT INTO recurrences (vehicule_id, categorie, libelle, montant_centimes, debut, fin, km_contrat, note)
     VALUES (?, 'financement', 'LOA', 30000, '2027-01-01', '2029-06-30', 40000, ?)`,
  ).run(electrique, "30 mensualités. Option d'achat : montant à saisir");

  const ct = Number(
    base.prepare(
      `INSERT INTO interventions (vehicule_id, date, km, description, notes, origine)
       VALUES (?, '2026-11-16', 96000, 'Contrôle technique', 'Rien à signaler', 'initiale')`,
    ).run(diesel).lastInsertRowid,
  );
  base.prepare(
    "INSERT INTO operations (intervention_id, type, categorie) VALUES (?, 'controle_technique', 'controle_technique')",
  ).run(ct);
  const releve = base.prepare(
    "INSERT INTO releves (vehicule_id, date, km, origine) VALUES (?, ?, ?, 'initiale')",
  );
  releve.run(electrique, '2026-12-27', 500);
}
