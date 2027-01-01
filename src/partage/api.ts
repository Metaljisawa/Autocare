import type { DateISO } from '../domaine/dates.ts';
import type { Echeance } from '../domaine/echeances.ts';
import type { Estimation } from '../domaine/energie.ts';
import type { PointKm, Rythme } from '../domaine/kilometrage.ts';
import type { CategorieDepense, TypeOperation } from '../domaine/operations.ts';
import type { Essieu, Saison } from '../domaine/pneus.ts';

/** Contrat entre l'interface et le processus principal. */
export interface Api {
  lireEtat(): Promise<Etat>;
  /** Crée (id null) ou remplace une fiche, et renvoie son identifiant. */
  enregistrer<T extends TypeSaisie>(type: T, id: number | null, donnees: Saisies[T]): Promise<number>;
  supprimer(type: TypeSuppression, id: number): Promise<void>;
  /** Les méthodes qui ouvrent un sélecteur de fichier renvoient null si l'utilisateur annule. */
  importerExcel(): Promise<BilanImport | null>;
  joindre(interventionId: number): Promise<number | null>;
  ouvrirPiece(id: number): Promise<void>;
  /** Renvoie le chemin du PDF créé. */
  exporterCarnet(vehiculeId: number, masquerCouts: boolean): Promise<string | null>;
  sauvegarder(): Promise<string | null>;
  restaurer(): Promise<string | null>;
}

export type Reponse<T> = { ok: true; valeur: T } | { ok: false; erreur: string };

export interface Saisies {
  releve: { vehiculeId: number; date: DateISO; km: number; note: string };
  intervention: {
    vehiculeId: number;
    date: DateISO;
    km: number | null;
    description: string;
    garage: string;
    totalCentimes: number | null;
    notes: string;
    operations: Operation[];
  };
  energie: {
    vehiculeId: number;
    date: DateISO;
    quantiteMilliemes: number;
    totalCentimes: number;
    km: number | null;
    lieu: 'domicile' | 'borne_publique' | null;
  };
  depense: { vehiculeId: number; date: DateISO; categorie: 'assurance' | 'autre'; libelle: string; montantCentimes: number };
  recurrence: {
    vehiculeId: number;
    categorie: 'assurance' | 'financement' | 'entretien';
    libelle: string;
    montantCentimes: number;
    periodiciteMois: number;
    debut: DateISO;
    fin: DateISO | null;
    kmContrat: number | null;
    optionAchatCentimes: number | null;
    /** Vrai si la projection doit compter l'achat en fin de contrat. */
    optionLevee: boolean;
    note: string;
  };
  garantie: { vehiculeId: number; nom: string; dureeMois: number; limiteKm: number | null; note: string };
  regle: {
    intervalleKm: number | null;
    kmConfirme: boolean;
    intervalleMois: number | null;
    moisConfirme: boolean;
    seuilKm: number;
    seuilJours: number;
    source: string;
    coutCentimes: number | null;
    reportDate: DateISO | null;
    reportKm: number | null;
    active: boolean;
  };
  vehicule: {
    version: string;
    immatriculationDate: DateISO;
    immatriculationPrecision: 'jour' | 'mois';
    kmAnnuelEstime: number;
    financement: string;
  };
  /** Remplace le budget d'une année ; une catégorie absente ou nulle n'a pas de budget. */
  budget: { vehiculeId: number; annee: number; montants: Partial<Record<CategorieDepense, number | null>> };
  /** null : revenir à l'historique ou à l'hypothèse par défaut. */
  hypotheses: { vehiculeId: number; consommation: number | null; prixEnergie: number | null; decoteAnnuelle: number | null };
  reserve: { pourcent: number | null };
  /** Une paire de pneus. Profondeur en dixièmes de millimètre, prix de remplacement de la paire. */
  pneus: {
    vehiculeId: number;
    essieu: Essieu;
    marque: string;
    dimension: string;
    saison: Saison | null;
    pose: DateISO;
    profondeurNeuve: number | null;
    prixCentimes: number | null;
    interventionId: number | null;
    note: string;
  };
  /** Une mesure par paire et par jour : la même date remplace la valeur. */
  mesures: { date: DateISO; valeurs: { pneusId: number; dixiemes: number }[] };
  /** Valeur actuelle de la voiture et celle qui la remplacerait ; null : hypothèse par défaut ou même coût que l'actuelle. */
  avenir: {
    vehiculeId: number;
    valeur: number | null;
    location: boolean;
    prixAchat: number | null;
    decotePourcent: number | null;
    mensualite: number | null;
    apport: number | null;
    /** En centimes pour 100 km. */
    energieAux100: number | null;
    assuranceAnnuelle: number | null;
    entretienAnnuel: number | null;
  };
}
export type TypeSaisie = keyof Saisies;
export type TypeSuppression = Exclude<TypeSaisie, 'regle' | 'vehicule' | 'budget' | 'hypotheses' | 'reserve' | 'mesures' | 'avenir'> | 'piece' | 'mesure';

export interface Operation {
  type: TypeOperation;
  piecesCentimes: number | null;
  mainOeuvreCentimes: number | null;
}

type Enregistre<T extends Exclude<TypeSaisie, 'reserve' | 'mesures'>> = Omit<Saisies[T], 'vehiculeId'> & { id: number };

export interface Etat {
  versionApplication: string;
  dossierDonnees: string;
  aujourdhui: DateISO;
  importFait: boolean;
  /** Part ajoutée aux dépenses prévues pour les imprévus. */
  reserve: Estimation;
  vehicules: Vehicule[];
}

export interface Vehicule extends Enregistre<'vehicule'> {
  code: string;
  nom: string;
  energie: 'diesel' | 'electrique';
  annee: number;
  /** Vrai si un entretien absent de l'historique n'a jamais été fait. */
  historiqueComplet: boolean;
  kmDuJour: { km: number; estime: boolean } | null;
  rythme: Rythme;
  location: Location | null;
  /** Dépenses réelles, prélèvements passés compris. */
  depenses: Depense[];
  /** Tous les kilométrages connus : relevés, factures et pleins. */
  points: PointKm[];
  releves: Enregistre<'releve'>[];
  interventions: Intervention[];
  energies: Enregistre<'energie'>[];
  depensesPonctuelles: Enregistre<'depense'>[];
  recurrences: Enregistre<'recurrence'>[];
  garanties: (Enregistre<'garantie'> & { fin: DateISO; echeance: Echeance })[];
  regles: Regle[];
  budgets: { annee: number; categorie: CategorieDepense; centimes: number }[];
  /** Consommation en millièmes aux 100 km, prix en millièmes d'euro, décote en centimes par an. */
  hypotheses: { consommation: Estimation; prixEnergie: Estimation; decoteAnnuelle: number | null; valeur: number | null };
  /** Toutes les paires, la plus récente d'abord. */
  pneus: Pneus[];
  remplacement: Omit<Saisies['avenir'], 'vehiculeId' | 'valeur' | 'prixAchat' | 'decotePourcent'> & { prixAchat: Estimation; decotePourcent: Estimation };
}

export interface Pneus extends Enregistre<'pneus'> {
  /** Essieu occupé aujourd'hui, permutations comprises ; null si la paire a été remplacée. */
  essieuActuel: Essieu | null;
  fin: DateISO | null;
  kmPose: number | null;
  kmPoseEstime: boolean;
  parcourus: number | null;
  /** De la plus récente à la plus ancienne. */
  mesures: { id: number; date: DateISO; dixiemes: number }[];
  echeance: Echeance;
  /** D'où vient l'échéance, et la durée de vie totale qu'elle suppose. */
  estimation: { vieKm: number; detail: string } | null;
  prix: Estimation | null;
}

export interface Depense {
  date: DateISO;
  categorie: CategorieDepense;
  centimes: number;
}

export interface Location {
  libelle: string;
  mensualiteCentimes: number;
  debut: DateISO;
  fin: DateISO;
  kmContrat: number | null;
  kmProjete: number | null;
}

export interface Regle extends Enregistre<'regle'> {
  type: TypeOperation;
  libelle: string;
  echeance: Echeance;
  /** Coût estimé en centimes ; « factures » liste celles dont il est tiré. */
  cout: (Estimation & { factures: number[] }) | null;
  derniere: { date: DateISO; km: number | null; kmEstime: boolean } | null;
  /** Vrai si l'échéance et la projection viennent du suivi des pneus. */
  parPneus: boolean;
}

export interface Intervention extends Enregistre<'intervention'> {
  /** Kilométrage saisi, ou calculé entre deux relevés. */
  kmAffiche: number | null;
  kmEstime: boolean;
  pieces: { id: number; nom: string }[];
}

export interface BilanImport {
  interventions: number;
  releves: number;
  totalCentimes: number;
  lignesVides: number;
  feuillesIgnorees: string[];
  avertissements: string[];
}
