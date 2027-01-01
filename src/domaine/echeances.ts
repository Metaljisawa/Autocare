import { ajouterJours, ajouterMois, type DateISO, joursEntre } from './dates.ts';

export type Statut = 'a_jour' | 'bientot' | 'en_retard' | 'a_renseigner';

export interface RegleEcheance {
  intervalleKm: number | null;
  intervalleMois: number | null;
  premiereEcheanceMois: number | null;
  premiereFenetreMois: number | null;
  seuilKm: number;
  seuilJours: number;
  /** Report choisi par l'utilisateur ; sans effet dès que l'échéance calculée le dépasse. */
  reportDate?: DateISO | null;
  reportKm?: number | null;
}

export interface ContexteEcheance {
  aujourdhui: DateISO;
  /** Kilométrage du jour, relevé ou estimé. */
  km: number | null;
  kmParAn: number;
  immatriculation: DateISO;
  immatriculationAuJour: boolean;
  /** Vrai si un entretien absent n'a jamais été fait : on compte alors depuis la mise en circulation. */
  historiqueComplet: boolean;
}

export type Echeance =
  | { statut: 'a_renseigner'; manque: 'intervalle' | 'historique' }
  | {
      statut: 'a_jour' | 'bientot' | 'en_retard';
      dateLimite: DateISO | null;
      kmLimite: number | null;
      /** Première des deux limites atteinte, celle des km étant projetée au rythme actuel. */
      datePrevue: DateISO;
      limitant: 'date' | 'km';
      reportee: boolean;
      /** Faux si la date dépend d'une immatriculation connue au mois près. */
      auJour: boolean;
      joursRestants: number;
      kmRestants: number | null;
      /** Part de l'intervalle déjà consommée, de 0 à 1. */
      avancement: number;
    };

export function calculerEcheance(
  regle: RegleEcheance, derniere: { date: DateISO; km: number | null } | null, c: ContexteEcheance,
): Echeance {
  const premiere = derniere === null && regle.premiereEcheanceMois !== null;
  if (regle.intervalleKm === null && regle.intervalleMois === null && !premiere) {
    return { statut: 'a_renseigner', manque: 'intervalle' };
  }
  if (derniere === null && !c.historiqueComplet) return { statut: 'a_renseigner', manque: 'historique' };

  const depuis = derniere ?? { date: c.immatriculation, km: 0 };
  const mois = premiere ? regle.premiereEcheanceMois : regle.intervalleMois;
  const dateCalculee = mois === null ? null : ajouterMois(depuis.date, mois);
  const kmCalcule = regle.intervalleKm === null || depuis.km === null ? null : depuis.km + regle.intervalleKm;
  const dateReportee = dateCalculee !== null && regle.reportDate != null && regle.reportDate > dateCalculee;
  const kmReporte = kmCalcule !== null && regle.reportKm != null && regle.reportKm > kmCalcule;
  const dateLimite = dateReportee ? regle.reportDate! : dateCalculee;
  const kmLimite = kmReporte ? regle.reportKm! : kmCalcule;
  const kmRestants = kmLimite === null || c.km === null ? null : kmLimite - c.km;

  let dateKm: DateISO | null = null;
  if (kmRestants !== null) {
    if (kmRestants <= 0) dateKm = c.aujourdhui;
    else if (c.kmParAn > 0) dateKm = ajouterJours(c.aujourdhui, Math.floor((kmRestants / c.kmParAn) * 365));
  }
  const parKm = dateKm !== null && (dateLimite === null || dateKm < dateLimite);
  const datePrevue = parKm ? dateKm : dateLimite;
  if (datePrevue === null) return { statut: 'a_renseigner', manque: 'historique' };

  const depassee = (dateLimite !== null && c.aujourdhui > dateLimite) || (kmRestants !== null && kmRestants < 0);
  const ouverture =
    dateLimite === null ? null
    : premiere && regle.premiereFenetreMois !== null ? ajouterMois(dateLimite, -regle.premiereFenetreMois)
    : ajouterJours(dateLimite, -regle.seuilJours);
  const proche =
    (ouverture !== null && c.aujourdhui >= ouverture) || (kmRestants !== null && kmRestants <= regle.seuilKm);

  const part = parKm
    ? 1 - kmRestants! / (kmLimite! - depuis.km!)
    : joursEntre(depuis.date, c.aujourdhui) / joursEntre(depuis.date, dateLimite!);
  return {
    statut: depassee ? 'en_retard' : proche ? 'bientot' : 'a_jour',
    dateLimite,
    kmLimite,
    datePrevue,
    limitant: parKm ? 'km' : 'date',
    reportee: dateReportee || kmReporte,
    auJour: derniere !== null || c.immatriculationAuJour,
    joursRestants: joursEntre(c.aujourdhui, datePrevue),
    kmRestants,
    avancement: Math.min(1, Math.max(0, part)),
  };
}

/** Dates de prélèvement passées ou du jour d'une dépense récurrente. */
export function prelevements(
  r: { debut: DateISO; fin: DateISO | null; periodiciteMois: number }, jusquau: DateISO,
): DateISO[] {
  const dates: DateISO[] = [];
  const fin = r.fin !== null && r.fin < jusquau ? r.fin : jusquau;
  for (let n = 0; ; n++) {
    const date = ajouterMois(r.debut, n * r.periodiciteMois);
    if (date > fin) return dates;
    dates.push(date);
  }
}
