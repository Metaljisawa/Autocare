import type { Vehicule } from '../partage/api.ts';
import { ajouterJours, ajouterMois, type DateISO, joursEntre } from './dates.ts';
import { prelevements } from './echeances.ts';
import { coutAux100, type Estimation, type Origine } from './energie.ts';
import type { CategorieDepense } from './operations.ts';
import { ESSIEUX } from './pneus.ts';

/** Une source de dépenses à venir et ses montants datés. */
export interface Poste {
  cle: string;
  libelle: string;
  categorie: CategorieDepense;
  /** null : une dépense est prévue, mais son montant n'est pas connu. */
  origine: Origine | null;
  detail: string;
  source: { type: 'regle' | 'recurrence' | 'pneus'; id: number } | { type: 'hypotheses' };
  /** Revient chaque mois : mensualité ou énergie. */
  courant: boolean;
  montants: { date: DateISO; centimes: number }[];
}

export const debutMois = (date: DateISO): DateISO => `${date.slice(0, 7)}-01`;
const somme = (p: Poste): number => p.montants.reduce((s, m) => s + m.centimes, 0);
export const totalPostes = (postes: readonly Poste[]): number => postes.reduce((s, p) => s + somme(p), 0);
export { somme as totalPoste };

/** Dates d'un entretien dans la période, la première étant l'échéance calculée. */
function occurrences(r: Pick<Vehicule['regles'][number], 'active' | 'echeance' | 'intervalleKm' | 'intervalleMois'>, kmParAn: number, debut: DateISO, fin: DateISO): DateISO[] {
  if (!r.active || r.echeance.statut === 'a_renseigner') return [];
  const dates: DateISO[] = [];
  // Un entretien en retard reste à faire : il compte dès le premier mois.
  let date = r.echeance.datePrevue < debut ? debut : r.echeance.datePrevue;
  while (date < fin) {
    dates.push(date);
    const suivantes: DateISO[] = [];
    if (r.intervalleMois !== null) suivantes.push(ajouterMois(date, r.intervalleMois));
    if (r.intervalleKm !== null && kmParAn > 0) {
      suivantes.push(ajouterJours(date, Math.max(1, Math.round((r.intervalleKm / kmParAn) * 365))));
    }
    if (suivantes.length === 0) break;
    date = suivantes.sort()[0]!;
  }
  return dates;
}

/** Une dépense par paire de pneus montée dont la fin de vie est estimée. */
function postesPneus(v: Vehicule, debut: DateISO, fin: DateISO): Poste[] {
  return v.pneus.flatMap((p): Poste[] => {
    if (p.essieuActuel === null || p.estimation === null) return [];
    const dates = occurrences({ active: true, echeance: p.echeance, intervalleKm: p.estimation.vieKm, intervalleMois: null }, v.rythme.kmParAn, debut, fin);
    if (dates.length === 0) return [];
    return [{
      cle: `pneus-${p.id}`, libelle: `Pneus ${ESSIEUX[p.essieuActuel].toLowerCase()}`, categorie: 'entretien', origine: p.prix?.origine ?? null,
      detail: p.prix?.detail ?? 'Prix à saisir', source: { type: 'pneus', id: p.id }, courant: false,
      montants: dates.map((date) => ({ date, centimes: p.prix?.valeur ?? 0 })),
    }];
  });
}

/** Dépenses prévues d'une voiture sur des mois entiers, à partir de celui de « debut ». */
export function projeter(v: Vehicule, debut: DateISO, mois: number): Poste[] {
  const premier = debutMois(debut);
  const fin = ajouterMois(premier, mois);
  const postes: Poste[] = [];

  const dejaComptees = new Set<string>();
  for (const r of v.regles) {
    if (r.parPneus) {
      if (r.active) postes.push(...postesPneus(v, premier, fin));
      continue;
    }
    const dates = occurrences(r, v.rythme.kmParAn, premier, fin);
    if (dates.length === 0) continue;
    const montants = dates.flatMap((date) => {
      if (!r.cout) return [];
      // Deux opérations chiffrées d'après la même facture et prévues le même mois ne se paient qu'une fois.
      const cle = r.cout.factures.length > 0 ? `${r.cout.factures.join()}/${date.slice(0, 7)}` : null;
      if (cle !== null && dejaComptees.has(cle)) return [{ date, centimes: 0 }];
      if (cle !== null) dejaComptees.add(cle);
      return [{ date, centimes: r.cout.valeur }];
    });
    postes.push({
      cle: `regle-${r.id}`, libelle: r.libelle,
      categorie: r.type === 'controle_technique' ? 'controle_technique' : 'entretien',
      origine: r.cout?.origine ?? null, detail: r.cout?.detail ?? 'Coût à saisir', source: { type: 'regle', id: r.id }, courant: false,
      montants: r.cout ? montants : dates.map((date) => ({ date, centimes: 0 })),
    });
  }

  for (const r of v.recurrences) {
    const source = { type: 'recurrence' as const, id: r.id };
    const dates = prelevements(r, ajouterJours(fin, -1)).filter((d) => d >= premier);
    if (dates.length > 0) {
      postes.push({
        cle: `recurrence-${r.id}`, libelle: r.libelle, categorie: r.categorie, origine: 'saisi', detail: 'Ton contrat', source,
        courant: r.periodiciteMois === 1, montants: dates.map((date) => ({ date, centimes: r.montantCentimes })),
      });
    }
    if (r.optionLevee && r.optionAchatCentimes !== null && r.fin !== null && r.fin >= premier && r.fin < fin) {
      postes.push({
        cle: `option-${r.id}`, libelle: `Option d'achat, ${r.libelle}`, categorie: 'financement', origine: 'saisi', detail: 'Ton contrat',
        source, courant: false, montants: [{ date: r.fin, centimes: r.optionAchatCentimes }],
      });
    }
  }

  const { consommation, prixEnergie } = v.hypotheses;
  const parMois = Math.round((v.rythme.kmParAn / 1200) * coutAux100(consommation.valeur, prixEnergie.valeur));
  const origines = [consommation.origine, prixEnergie.origine];
  postes.push({
    cle: 'energie', libelle: v.energie === 'diesel' ? 'Carburant' : 'Recharge', categorie: 'energie',
    // L'origine la moins sûre des deux qualifie le montant.
    origine: origines.includes('defaut') ? 'defaut' : origines.includes('historique') ? 'historique' : 'saisi',
    detail: 'Consommation, prix et kilométrage annuel', source: { type: 'hypotheses' }, courant: true,
    montants: Array.from({ length: mois }, (_, i) => ({ date: ajouterMois(premier, i), centimes: parMois })),
  });
  return postes;
}

export const enDepenses = (postes: readonly Poste[]) =>
  postes.flatMap((p) => p.montants.map((m) => ({ ...m, categorie: p.categorie })));

export interface Provision {
  /** Mensualités et énergie. */
  courantes: number;
  /** Entretien, contrôles et échéances non mensuelles, lissés sur l'année. */
  aMettreDeCote: number;
  reserve: number;
  total: number;
}

/** Somme mensuelle qui couvre les 12 mois projetés, réserve pour imprévus comprise. */
export function provisionMensuelle(postes12mois: readonly Poste[], reservePourcent: number): Provision {
  const courantes = Math.round(totalPostes(postes12mois.filter((p) => p.courant)) / 12);
  const aMettreDeCote = Math.round(totalPostes(postes12mois.filter((p) => !p.courant)) / 12);
  const reserve = Math.round(((courantes + aMettreDeCote) * reservePourcent) / 100);
  return { courantes, aMettreDeCote, reserve, total: courantes + aMettreDeCote + reserve };
}

/** Estimation d'une année civile par catégorie : dépenses réelles des mois passés, projection ensuite. */
export function estimerAnnee(v: Vehicule, annee: number, aujourdhui: DateISO): Partial<Record<CategorieDepense, number>> {
  const courant = debutMois(aujourdhui);
  const debut = `${annee}-01-01`;
  const fin = `${annee + 1}-01-01`;
  const reelles = v.depenses.filter((d) => d.date >= debut && d.date < fin && d.date < courant);
  const depuis = debut > courant ? debut : courant;
  const mois = depuis < fin ? Math.round(joursEntre(courant, fin) / 30.44) : 0;
  const prevues = mois > 0 ? enDepenses(projeter(v, aujourdhui, mois)).filter((d) => d.date >= depuis) : [];
  const totaux: Partial<Record<CategorieDepense, number>> = {};
  for (const d of [...reelles, ...prevues]) totaux[d.categorie] = (totaux[d.categorie] ?? 0) + d.centimes;
  return totaux;
}

/** Perte de valeur annuelle d'une voiture de plus de 7 ans (fiches-auto.fr, relevé le 01/01/2027). */
const DECOTE_ANCIENNE = 0.05;

/** Perte de valeur annuelle en centimes : celle saisie, sinon un pourcentage de la valeur actuelle. */
export function perteAnnuelle(v: Vehicule): Estimation | null {
  const { decoteAnnuelle, valeur } = v.hypotheses;
  if (decoteAnnuelle !== null) return { valeur: decoteAnnuelle, origine: 'saisi', detail: 'Ta valeur' };
  if (valeur === null) return null;
  return { valeur: Math.round(valeur * DECOTE_ANCIENNE), origine: 'defaut', detail: '5 % de sa valeur par an (fiches-auto.fr)' };
}

export interface CoutAux100 {
  /** « reel » : dépenses des 12 derniers mois ; « prevu » : projection, faute de recul. */
  base: 'reel' | 'prevu';
  energie: number;
  energieMesuree: boolean;
  horsFinancement: number;
  /** null quand le coût de la voiture elle-même est inconnu. */
  total: number | null;
  /** Données absentes qui faussent ou empêchent la comparaison. */
  manques: string[];
}

/** Coûts en centimes pour 100 km : énergie seule, puis tout sauf l'achat, puis tout compris. */
export function coutsAux100(v: Vehicule, aujourdhui: DateISO): CoutAux100 | null {
  if (v.rythme.kmParAn <= 0) return null;
  const { consommation, prixEnergie } = v.hypotheses;
  const perte = perteAnnuelle(v);
  const energie = coutAux100(consommation.valeur, prixEnergie.valeur);
  const ilYaUnAn = ajouterMois(aujourdhui, -12);
  const debut = v.immatriculationDate > ilYaUnAn ? v.immatriculationDate : ilYaUnAn;
  const reel = v.rythme.origine === 'releves' && joursEntre(debut, aujourdhui) >= 90;
  const depenses = reel
    ? v.depenses.filter((d) => d.date > debut && d.date <= aujourdhui)
    : enDepenses(projeter(v, aujourdhui, 12));
  const km = reel ? (v.rythme.kmParAn * joursEntre(debut, aujourdhui)) / 365 : v.rythme.kmParAn;
  const par100 = (garder: (c: CategorieDepense) => boolean) =>
    (depenses.filter((d) => garder(d.categorie)).reduce((s, d) => s + d.centimes, 0) / km) * 100;

  const horsFinancement = energie + par100((c) => c !== 'energie' && c !== 'financement');
  const finance = v.recurrences.some((r) => r.categorie === 'financement');
  const achat = finance
    ? par100((c) => c === 'financement')
    : perte !== null ? (perte.valeur / v.rythme.kmParAn) * 100 : null;

  const manques: string[] = [];
  const energieMesuree = consommation.origine !== 'defaut' && prixEnergie.origine !== 'defaut';
  if (!energieMesuree) manques.push(v.energie === 'diesel' ? 'Pleins à saisir' : 'Recharges à saisir');
  if (!depenses.some((d) => d.categorie === 'assurance')) manques.push('Assurance à saisir');
  if (!reel) manques.push('Moins de 90 jours de recul');
  if (achat === null) manques.push('Perte de valeur à saisir');
  return { base: reel ? 'reel' : 'prevu', energie, energieMesuree, horsFinancement, total: achat === null ? null : horsFinancement + achat, manques };
}
