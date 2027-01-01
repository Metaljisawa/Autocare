const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const elargir = (t: string): string => t.replaceAll('\u202f', '\u00a0');

/** Convertit un montant décimal en centimes entiers, seule forme stockée. */
export function versCentimes(montant: number): number {
  if (!Number.isFinite(montant)) throw new Error('Montant invalide');
  return Math.round(Number((montant * 100).toFixed(4)));
}

/** Lit « 1 234,56 » ou « 1234.56 ». Renvoie null si le champ est vide, NaN s'il est illisible. */
export function lireNombre(texte: string): number | null {
  const t = texte.replace(/[\s\u202f\u00a0€]/g, '').replace(',', '.');
  if (t === '') return null;
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : Number.NaN;
}

export const formaterMontant = (centimes: number): string => elargir(euros.format(centimes / 100));
/** Nombre avec espaces insécables larges : l'espace fine d'Intl se voit à peine dans la police de l'interface. */
export const formaterNombre = (n: number, decimales = 0): string =>
  elargir(new Intl.NumberFormat('fr-FR', { maximumFractionDigits: decimales }).format(n));
export const formaterKm = (km: number): string => `${formaterNombre(km)} km`;
