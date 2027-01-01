import { type DateISO, formaterDate, joursEntre } from './dates.ts';
import { formaterKm } from './nombres.ts';

export interface PointKm {
  date: DateISO;
  km: number;
}

/**
 * Explique pourquoi un relevé contredit les dates voisines, ou renvoie null s'il est cohérent.
 * Le même jour, plusieurs valeurs sont possibles (un plein, puis un relevé le soir) : la plus haute compte.
 */
export function incoherence(releves: readonly PointKm[], nouveau: PointKm): string | null {
  if (!Number.isInteger(nouveau.km) || nouveau.km < 0) return 'Le kilométrage doit être un nombre entier positif.';
  for (const r of releves) {
    const texte = `${formaterKm(r.km)} le ${formaterDate(r.date)}`;
    if (r.date < nouveau.date && r.km > nouveau.km) return `Inférieur à un relevé antérieur : ${texte}.`;
    if (r.date > nouveau.date && r.km < nouveau.km) return `Supérieur à un relevé postérieur : ${texte}.`;
  }
  return null;
}

/** Kilométrage estimé à une date encadrée par deux relevés ; null hors de cet intervalle. */
export function interpoler(releves: readonly PointKm[], date: DateISO): number | null {
  const tries = [...releves].sort((a, b) => a.date.localeCompare(b.date));
  const avant = tries.findLast((r) => r.date <= date);
  const apres = tries.find((r) => r.date >= date);
  if (!avant || !apres) return null;
  const duree = joursEntre(avant.date, apres.date);
  if (duree === 0) return avant.km;
  return Math.round(avant.km + ((apres.km - avant.km) * joursEntre(avant.date, date)) / duree);
}

export interface Rythme {
  kmParAn: number;
  origine: 'releves' | 'estimation';
}

/**
 * Rythme annuel : moyenne réelle sur les 12 derniers mois environ, ou estimation de l'utilisateur
 * tant que les relevés couvrent moins de 90 jours.
 */
export function rythmeAnnuel(releves: readonly PointKm[], estimation: number): Rythme {
  const tries = [...releves].sort((a, b) => a.date.localeCompare(b.date));
  const premier = tries[0];
  const dernier = tries.at(-1);
  if (!premier || !dernier || joursEntre(premier.date, dernier.date) < 90) {
    return { kmParAn: estimation, origine: 'estimation' };
  }
  const depart = tries.findLast((r) => joursEntre(r.date, dernier.date) >= 365) ?? premier;
  const kmParAn = ((dernier.km - depart.km) / joursEntre(depart.date, dernier.date)) * 365;
  return { kmParAn: Math.round(kmParAn), origine: 'releves' };
}

/** Kilométrage à une date : relevé exact, interpolation, ou prolongation du dernier relevé au rythme donné. */
export function kmALaDate(
  releves: readonly PointKm[], date: DateISO, kmParAn: number,
): { km: number; estime: boolean } | null {
  const exact = releves.find((r) => r.date === date);
  if (exact) return { km: exact.km, estime: false };
  const entreDeux = interpoler(releves, date);
  if (entreDeux !== null) return { km: entreDeux, estime: true };
  const dernier = [...releves].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  if (!dernier || date < dernier.date) return null;
  return { km: Math.round(dernier.km + (kmParAn * joursEntre(dernier.date, date)) / 365), estime: true };
}
