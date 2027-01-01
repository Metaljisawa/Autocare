import type { DateISO } from './dates.ts';

/** Les pneus se suivent par paire : les deux d'un même essieu s'usent et se remplacent ensemble. */
export type Essieu = 'avant' | 'arriere';
export const ESSIEUX = { avant: 'Avant', arriere: 'Arrière' } as const satisfies Record<Essieu, string>;
export const SAISONS = { ete: 'Été', hiver: 'Hiver', toutes_saisons: 'Toutes saisons' } as const;
export type Saison = keyof typeof SAISONS;

/** Profondeurs en dixièmes de millimètre. Minimum légal : 1,6 mm. */
export const PROFONDEUR_LEGALE = 16;
/** Seuils conseillés par allopneus.com, relevés le 01/01/2027 : 3 mm, et 4 mm pour un pneu hiver. */
export const profondeurConseillee = (saison: Saison | null): number => (saison === 'hiver' ? 40 : 30);

// En dessous, l'imprécision de la mesure l'emporte sur l'usure.
const DISTANCE_MINIMALE = 1_000;
const USURE_MINIMALE = 10;
/** Une paire démontée plus tôt (crevaison, échange) ne dit rien de la durée de vie. */
const VIE_MINIMALE = 5_000;

export interface Montage {
  /** Essieu occupé aujourd'hui, ou null si la paire a été remplacée. */
  essieu: Essieu | null;
  fin: DateISO | null;
}

/**
 * Rejoue les poses et les permutations dans l'ordre. Le même jour, la permutation passe avant la pose :
 * le garage déplace les pneus à garder, puis monte les neufs.
 */
export function suivreMontages(
  paires: readonly { id: number; essieu: Essieu; pose: DateISO }[], permutations: readonly DateISO[],
): Map<number, Montage> {
  const montages = new Map<number, Montage>();
  const surEssieu: Record<Essieu, number | null> = { avant: null, arriere: null };
  const evenements = [
    ...permutations.map((date) => ({ date, ordre: 0, paire: null })),
    ...paires.map((paire) => ({ date: paire.pose, ordre: 1, paire })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.ordre - b.ordre || (a.paire?.id ?? 0) - (b.paire?.id ?? 0));
  for (const { date, paire } of evenements) {
    if (paire === null) {
      [surEssieu.avant, surEssieu.arriere] = [surEssieu.arriere, surEssieu.avant];
      continue;
    }
    const remplacee = surEssieu[paire.essieu];
    if (remplacee !== null) montages.set(remplacee, { essieu: null, fin: date });
    surEssieu[paire.essieu] = paire.id;
  }
  for (const essieu of ['avant', 'arriere'] as const) {
    const id = surEssieu[essieu];
    if (id !== null) montages.set(id, { essieu, fin: null });
  }
  return montages;
}

/** Kilométrage auquel la profondeur atteindra le minimum légal, d'après les mesures ; null si elles ne suffisent pas. */
export function kmLimiteMesure(
  kmPose: number | null, profondeurNeuve: number | null, mesures: readonly { km: number | null; dixiemes: number }[],
): number | null {
  const points = mesures.flatMap((m) => (m.km === null ? [] : [{ km: m.km, dixiemes: m.dixiemes }])).sort((a, b) => a.km - b.km);
  const derniere = points.at(-1);
  if (!derniere) return null;
  if (derniere.dixiemes < PROFONDEUR_LEGALE) return derniere.km - 1;
  if (kmPose !== null && profondeurNeuve !== null) points.unshift({ km: kmPose, dixiemes: profondeurNeuve });
  const distance = derniere.km - points[0]!.km;
  const usure = points[0]!.dixiemes - derniere.dixiemes;
  if (distance < DISTANCE_MINIMALE || usure < USURE_MINIMALE) return null;
  return Math.round(derniere.km + ((derniere.dixiemes - PROFONDEUR_LEGALE) * distance) / usure);
}

/** Distance moyenne parcourue par les paires déjà remplacées, celles du même essieu d'abord. */
export function vieMoyenne(
  remplacees: readonly { essieu: Essieu; parcourus: number | null }[], essieu: Essieu,
): { km: number; nombre: number; memeEssieu: boolean } | null {
  const connues = remplacees.flatMap((p) => (p.parcourus !== null && p.parcourus >= VIE_MINIMALE ? [{ ...p, parcourus: p.parcourus }] : []));
  const memes = connues.filter((p) => p.essieu === essieu);
  const retenues = memes.length > 0 ? memes : connues;
  if (retenues.length === 0) return null;
  return {
    km: Math.round(retenues.reduce((s, p) => s + p.parcourus, 0) / retenues.length), nombre: retenues.length, memeEssieu: memes.length > 0,
  };
}

/** Essieux annoncés par un libellé de facture : « 2 pneus av », « 4 pneus ». Les deux si rien ne tranche. */
export function essieuxDuLibelle(libelle: string): Essieu[] {
  const t = libelle.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const avant = /\bav(ant)?\b/.test(t);
  const arriere = /\barr?(iere)?\b/.test(t);
  return avant === arriere ? ['avant', 'arriere'] : avant ? ['avant'] : ['arriere'];
}

const MARQUES = [
  'Barum', 'BFGoodrich', 'Bridgestone', 'Continental', 'Cooper', 'Dunlop', 'Falken', 'Firestone', 'General Tire', 'Goodyear', 'Hankook',
  'Kleber', 'Kumho', 'Laufenn', 'Maxxis', 'Michelin', 'Nexen', 'Nokian', 'Pirelli', 'Sava', 'Toyo', 'Uniroyal', 'Vredestein', 'Yokohama',
];
export const marqueDuLibelle = (libelle: string): string =>
  MARQUES.find((m) => libelle.toLowerCase().includes(m.toLowerCase())) ?? '';
