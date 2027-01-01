/** Dates civiles au format AAAA-MM-JJ, sans heure ni fuseau. */
export type DateISO = string;

const JOUR_MS = 86_400_000;

function versUTC(date: DateISO): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new Error(`Date invalide : « ${date} »`);
  const [a, mo, j] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(a, mo - 1, j);
  if (new Date(t).toISOString().slice(0, 10) !== date) throw new Error(`Date invalide : « ${date} »`);
  return t;
}

const depuisUTC = (t: number): DateISO => new Date(t).toISOString().slice(0, 10);

export function estDateValide(date: string): boolean {
  try {
    versUTC(date);
    return true;
  } catch {
    return false;
  }
}

export const ajouterJours = (date: DateISO, jours: number): DateISO => depuisUTC(versUTC(date) + jours * JOUR_MS);

export const joursEntre = (debut: DateISO, fin: DateISO): number =>
  Math.round((versUTC(fin) - versUTC(debut)) / JOUR_MS);

/** Ajoute des mois ; un jour absent du mois d'arrivée devient le dernier jour (29/02 + 12 mois = 28/02). */
export function ajouterMois(date: DateISO, mois: number): DateISO {
  const d = new Date(versUTC(date));
  const jour = d.getUTCDate();
  const cible = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + mois, 1);
  const c = new Date(cible);
  const dernier = new Date(Date.UTC(c.getUTCFullYear(), c.getUTCMonth() + 1, 0)).getUTCDate();
  return depuisUTC(cible + (Math.min(jour, dernier) - 1) * JOUR_MS);
}

/** Numéro de série Excel (calendrier 1900) vers date civile. */
export const depuisSerieExcel = (serie: number): DateISO =>
  depuisUTC(Date.UTC(1899, 11, 30) + Math.floor(serie) * JOUR_MS);

export function aujourdhui(maintenant = new Date()): DateISO {
  const deux = (n: number) => String(n).padStart(2, '0');
  return `${maintenant.getFullYear()}-${deux(maintenant.getMonth() + 1)}-${deux(maintenant.getDate())}`;
}

export function formaterDate(date: DateISO): string {
  versUTC(date);
  const [a, m, j] = date.split('-');
  return `${j}/${m}/${a}`;
}

export function formaterMois(date: DateISO): string {
  return new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(versUTC(date));
}

/** « 7 févr. 2027 », ou « févr. 2027 » quand le jour n'est pas connu. */
export function formaterDateCourte(date: DateISO, avecJour = true): string {
  return new Intl.DateTimeFormat('fr-FR', {
    ...(avecJour && { day: 'numeric' }), month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(versUTC(date));
}
