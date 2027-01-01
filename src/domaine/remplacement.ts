import type { Vehicule } from '../partage/api.ts';
import { type DateISO, joursEntre } from './dates.ts';
import { coutAux100, type Estimation, type Origine } from './energie.ts';
import type { CategorieDepense } from './operations.ts';
import { perteAnnuelle, projeter, totalPostes } from './projection.ts';

/** Hypothèses de départ, relevées le 01/01/2027. */
export const DEFAUTS_REMPLACEMENT = {
  prixAchat: { valeur: 1_999_000, detail: "Prix moyen d'une voiture d'occasion, La Centrale, 2e trimestre 2026 (auto-infos.fr)" },
  decotePourcent: { valeur: 10, detail: "Repère pour une voiture de 4 ans (fiches-auto.fr)" },
} as const;

/** Moyenne annuelle réelle de certaines dépenses, ou null si l'historique couvre moins de deux ans. */
export function moyenneAnnuelle(v: Vehicule, categories: readonly CategorieDepense[], aujourdhui: DateISO): Estimation | null {
  const debut = v.interventions.at(-1)?.date;
  if (!debut || joursEntre(debut, aujourdhui) < 730) return null;
  const total = v.depenses.filter((d) => categories.includes(d.categorie)).reduce((s, d) => s + d.centimes, 0);
  return {
    valeur: Math.round((total * 365) / joursEntre(debut, aujourdhui)), origine: 'historique', detail: `Moyenne par an depuis ${debut.slice(0, 4)}`,
  };
}

export interface LigneCout {
  libelle: string;
  centimes: number;
  /** null : montant repris de l'autre colonne, faute de mieux. */
  origine: Origine | null;
  detail: string;
}

export interface Simulation {
  garder: LigneCout[];
  remplacer: LigneCout[];
  /** Coûts sur la période, sans les réparations de la voiture gardée. */
  totalGarder: number;
  totalRemplacer: number;
  /** Réparations sur la période à partir desquelles remplacer revient moins cher. Négatif : c'est déjà le cas. */
  seuil: number;
  reparationsParAn: Estimation | null;
  /** Ce qu'il reste pour un devis, une fois comptées les réparations habituelles. */
  marge: number;
  manques: string[];
}

/** Compare, pour une voiture payée, la garder ou la remplacer pendant un nombre d'années. */
export function simulerRemplacement(v: Vehicule, aujourdhui: DateISO, annees: number): Simulation {
  const r = v.remplacement;
  const perte = perteAnnuelle(v);
  const { consommation, prixEnergie, valeur } = v.hypotheses;
  const km = v.rythme.kmParAn * annees;

  const postes = projeter(v, aujourdhui, annees * 12);
  const entretien = moyenneAnnuelle(v, ['entretien', 'controle_technique'], aujourdhui);
  const entretienTotal = entretien
    ? entretien.valeur * annees
    : totalPostes(postes.filter((p) => p.categorie === 'entretien' || p.categorie === 'controle_technique'));
  const assurance = totalPostes(postes.filter((p) => p.categorie === 'assurance'));
  const energie = Math.round((km / 100) * coutAux100(consommation.valeur, prixEnergie.valeur));
  // Une voiture ne perd pas plus que ce qu'elle vaut.
  const perteTotale = perte ? Math.min(perte.valeur * annees, valeur ?? Number.POSITIVE_INFINITY) : 0;

  const garder: LigneCout[] = [
    {
      libelle: 'Énergie', centimes: energie, detail: 'Consommation, prix et kilométrage annuel',
      origine: [consommation.origine, prixEnergie.origine].includes('defaut') ? 'defaut' : consommation.origine === 'saisi' ? prixEnergie.origine : 'historique',
    },
    {
      libelle: 'Entretien et contrôles', centimes: entretienTotal, origine: entretien ? 'historique' : 'defaut',
      detail: entretien?.detail ?? 'Échéances connues seulement',
    },
    ...(assurance > 0 ? [{ libelle: 'Assurance', centimes: assurance, origine: 'saisi' as const, detail: 'Ton contrat' }] : []),
    ...(perte ? [{ libelle: 'Perte de valeur', centimes: perteTotale, origine: perte.origine, detail: perte.detail }] : []),
  ];

  const pareil = 'Comme la voiture actuelle';
  const parAn = (libelle: string, saisi: number | null, actuel: number): LigneCout =>
    saisi === null
      ? { libelle, centimes: actuel, origine: null, detail: pareil }
      : { libelle, centimes: saisi * annees, origine: 'saisi', detail: 'Ta valeur' };
  const voiture: LigneCout = r.location
    ? {
        libelle: 'Location', centimes: (r.apport ?? 0) + (r.mensualite ?? 0) * 12 * annees, origine: 'saisi',
        detail: r.apport ? 'Apport et mensualités' : 'Mensualités',
      }
    : {
        libelle: 'Perte de valeur', centimes: Math.round(r.prixAchat.valeur * (1 - (1 - r.decotePourcent.valeur / 100) ** annees)),
        origine: r.prixAchat.origine === 'defaut' || r.decotePourcent.origine === 'defaut' ? 'defaut' : 'saisi',
        detail: `${r.decotePourcent.valeur} % par an sur le prix d'achat`,
      };
  const remplacer: LigneCout[] = [
    voiture,
    r.energieAux100 === null
      ? { libelle: 'Énergie', centimes: energie, origine: null, detail: pareil }
      : { libelle: 'Énergie', centimes: Math.round((km / 100) * r.energieAux100), origine: 'saisi', detail: 'Ta valeur' },
    parAn('Entretien et contrôles', r.entretienAnnuel, entretienTotal),
    ...(assurance > 0 || r.assuranceAnnuelle !== null ? [parAn('Assurance', r.assuranceAnnuelle, assurance)] : []),
  ];

  const somme = (l: readonly LigneCout[]) => l.reduce((s, x) => s + x.centimes, 0);
  const [totalGarder, totalRemplacer] = [somme(garder), somme(remplacer)];
  const reparationsParAn = moyenneAnnuelle(v, ['reparation'], aujourdhui);
  const seuil = totalRemplacer - totalGarder;

  const manques: string[] = [];
  if (perte === null) manques.push("La valeur actuelle de la voiture est inconnue : sa perte de valeur n'est pas comptée, ce qui avantage un peu le choix de la garder.");
  if (r.assuranceAnnuelle !== null && assurance === 0) manques.push("L'assurance de la voiture actuelle n'est pas saisie : seule celle de la remplaçante est comptée.");
  if (!r.location && r.prixAchat.origine === 'defaut') manques.push("Le prix de la remplaçante est une moyenne nationale, pas celui d'une voiture précise.");
  return {
    garder, remplacer, totalGarder, totalRemplacer, seuil, reparationsParAn,
    marge: seuil - (reparationsParAn?.valeur ?? 0) * annees, manques,
  };
}
