import type { DateISO } from './dates.ts';

export type Origine = 'saisi' | 'historique' | 'defaut';

/** Une valeur utilisée dans un calcul, avec sa provenance toujours affichée. */
export interface Estimation {
  valeur: number;
  origine: Origine;
  detail: string;
}

export interface PriseEnergie {
  date: DateISO;
  quantiteMilliemes: number;
  totalCentimes: number;
  km: number | null;
}

/**
 * Hypothèses de départ, en millièmes : consommation aux 100 km (litres ou kWh) et prix de l'unité en euros.
 * Sources relevées le 01/01/2027.
 */
export const DEFAUTS = {
  diesel: {
    consommation: { valeur: 5_500, detail: 'Exemple d’ordre de grandeur, à remplacer par ta consommation' },
    prix: { valeur: 1_925, detail: 'Gazole, moyenne nationale du 18/12/2026 (prix-carburant.eu)' },
  },
  electrique: {
    consommation: { valeur: 17_000, detail: 'Exemple d’ordre de grandeur, à remplacer par ta consommation' },
    prix: { valeur: 200, detail: 'Recharge à domicile, Tarif Bleu option Base du 01/08/2026 (selectra.info)' },
  },
} as const;

const DISTANCE_MINIMALE = 500;

/** Consommation en millièmes aux 100 km, ou null tant que les pleins couvrent trop peu de route. */
export function consommationReelle(prises: readonly PriseEnergie[]): number | null {
  const tries = [...prises].sort((a, b) => a.date.localeCompare(b.date) || (a.km ?? 0) - (b.km ?? 0));
  const premier = tries.findIndex((p) => p.km !== null);
  const dernier = tries.findLastIndex((p) => p.km !== null);
  // Trois pleins au moins : un seul intervalle dépend trop du niveau restant dans le réservoir.
  if (premier < 0 || dernier - premier < 2) return null;
  const distance = tries[dernier]!.km! - tries[premier]!.km!;
  if (distance < DISTANCE_MINIMALE) return null;
  const quantite = tries.slice(premier + 1, dernier + 1).reduce((s, p) => s + p.quantiteMilliemes, 0);
  return Math.round((quantite / distance) * 100);
}

/** Prix moyen de l'unité en millièmes d'euro, pondéré par les quantités. */
export function prixMoyen(prises: readonly PriseEnergie[]): number | null {
  const quantite = prises.reduce((s, p) => s + p.quantiteMilliemes, 0);
  if (quantite === 0) return null;
  return Math.round((prises.reduce((s, p) => s + p.totalCentimes, 0) * 10_000) / quantite);
}

/** Valeur saisie, sinon moyenne de l'historique, sinon hypothèse par défaut. */
export function choisir(
  saisie: number | null, historique: number | null, detailHistorique: string, defaut: { valeur: number; detail: string },
): Estimation {
  if (saisie !== null) return { valeur: saisie, origine: 'saisi', detail: 'Ta valeur' };
  if (historique !== null) return { valeur: historique, origine: 'historique', detail: detailHistorique };
  return { ...defaut, origine: 'defaut' };
}

/** Coût de l'énergie en centimes pour 100 km. */
export const coutAux100 = (consommation: number, prix: number): number => (consommation * prix) / 10_000;
