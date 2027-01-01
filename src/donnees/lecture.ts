import { ajouterMois, aujourdhui, type DateISO } from '../domaine/dates.ts';
import { choisir, consommationReelle, DEFAUTS, type Estimation, prixMoyen } from '../domaine/energie.ts';
import { calculerEcheance, type ContexteEcheance, prelevements } from '../domaine/echeances.ts';
import { interpoler, kmALaDate, type PointKm, rythmeAnnuel } from '../domaine/kilometrage.ts';
import { type CategorieDepense, categorieOperation, type TypeOperation } from '../domaine/operations.ts';
import { type Essieu, kmLimiteMesure, profondeurConseillee, type Saison, suivreMontages, vieMoyenne } from '../domaine/pneus.ts';
import { DEFAUTS_REMPLACEMENT } from '../domaine/remplacement.ts';
import type { Depense, Intervention, Pneus, Regle, Vehicule } from '../partage/api.ts';
import type { Base } from './base.ts';

type Valeur = string | number | null | undefined;
type Rangee = Record<string, Valeur>;

const nombre = (x: Valeur): number | null => (x == null ? null : Number(x));
const texte = (x: Valeur): string | null => (x == null ? null : String(x));

export interface Exclusion {
  type: 'releve' | 'intervention' | 'energie';
  id: number;
}

/** Kilométrages connus d'une voiture, un par date. « sauf » écarte la fiche en cours de modification. */
export function pointsKm(base: Base, vehiculeId: number, sauf?: Exclusion): PointKm[] {
  const id = (type: Exclusion['type']) => (sauf?.type === type ? sauf.id : -1);
  return (
    base.prepare(
      `SELECT date, max(km) AS km FROM (
         SELECT date, km FROM releves WHERE vehicule_id = ?1 AND id <> ?2
         UNION ALL SELECT date, km FROM interventions WHERE vehicule_id = ?1 AND km IS NOT NULL AND id <> ?3
         UNION ALL SELECT date, km FROM energie WHERE vehicule_id = ?1 AND km IS NOT NULL AND id <> ?4
       ) GROUP BY date ORDER BY date`,
    ).all(vehiculeId, id('releve'), id('intervention'), id('energie')) as Rangee[]
  ).map((r) => ({ date: String(r.date), km: Number(r.km) }));
}

const lireParametre = (base: Base, cle: string): number | null =>
  nombre((base.prepare("SELECT valeur FROM parametres WHERE cle = ? AND origine = 'saisi'").get(cle) as Rangee | undefined)?.valeur);

export const lireReserve = (base: Base): Estimation =>
  choisir(lireParametre(base, 'reserve'), null, '', { valeur: 10, detail: 'Réserve de départ, à ajuster' });

/** Coût moyen des factures qui contiennent une opération. Le détail par opération, s'il existe, prime sur le total. */
function coutHistorique(interventions: readonly Intervention[], type: TypeOperation): Regle['cout'] {
  const connus = interventions.flatMap((i): { centimes: number; facture: number | null; entiere: boolean }[] => {
    const o = i.operations.find((x) => x.type === type);
    if (!o) return [];
    const detail = (o.piecesCentimes ?? 0) + (o.mainOeuvreCentimes ?? 0);
    if (detail > 0) return [{ centimes: detail, facture: null, entiere: false }];
    return i.totalCentimes ? [{ centimes: i.totalCentimes, facture: i.id, entiere: i.operations.length > 1 }] : [];
  });
  if (connus.length === 0) return null;
  const n = connus.length;
  return {
    valeur: Math.round(connus.reduce((s, c) => s + c.centimes, 0) / n),
    origine: 'historique',
    detail: `${n === 1 ? 'Une facture' : `Moyenne de ${n} factures`}${connus.some((c) => c.entiere) ? ', autres opérations comprises' : ''}`,
    factures: connus.flatMap((c) => (c.facture === null ? [] : [c.facture])),
  };
}

export function lireVehicules(base: Base, jour: DateISO = aujourdhui()): Vehicule[] {
  return (base.prepare('SELECT * FROM vehicules ORDER BY id').all() as Rangee[]).map((v) => lireVehicule(base, v, jour));
}

function lireVehicule(base: Base, v: Rangee, jour: DateISO): Vehicule {
  const id = Number(v.id);
  const tout = (sql: string): Rangee[] => base.prepare(sql).all(id) as Rangee[];
  const points = pointsKm(base, id);
  const immatriculation = String(v.immatriculation_date);
  const rythme = rythmeAnnuel(points, Number(v.km_annuel_estime));
  const kmDuJour = kmALaDate(points, jour, rythme.kmParAn);

  const operations = tout(
    'SELECT o.* FROM operations o JOIN interventions i ON i.id = o.intervention_id WHERE i.vehicule_id = ? ORDER BY o.id',
  );
  const pieces = tout(
    'SELECT p.* FROM pieces_jointes p JOIN interventions i ON i.id = p.intervention_id WHERE i.vehicule_id = ? ORDER BY p.id',
  );
  const interventions = tout('SELECT * FROM interventions WHERE vehicule_id = ? ORDER BY date DESC, id DESC').map(
    (i): Intervention => {
      const km = nombre(i.km);
      const kmAffiche = km ?? interpoler(points, String(i.date));
      return {
        id: Number(i.id),
        date: String(i.date),
        km,
        kmAffiche,
        kmEstime: km === null && kmAffiche !== null,
        description: String(i.description),
        garage: String(i.garage),
        totalCentimes: nombre(i.total_centimes),
        notes: String(i.notes),
        operations: operations.filter((o) => o.intervention_id === i.id).map((o) => ({
          type: o.type as TypeOperation,
          piecesCentimes: nombre(o.pieces_centimes),
          mainOeuvreCentimes: nombre(o.main_oeuvre_centimes),
        })),
        pieces: pieces.filter((p) => p.intervention_id === i.id).map((p) => ({ id: Number(p.id), nom: String(p.nom) })),
      };
    },
  );

  const energies = tout('SELECT * FROM energie WHERE vehicule_id = ? ORDER BY date DESC, id DESC').map((e) => ({
    id: Number(e.id),
    date: String(e.date),
    quantiteMilliemes: Number(e.quantite_milliemes),
    totalCentimes: Number(e.total_centimes),
    km: nombre(e.km),
    lieu: e.lieu as 'domicile' | 'borne_publique' | null,
  }));
  const depensesPonctuelles = tout('SELECT * FROM depenses WHERE vehicule_id = ? ORDER BY date DESC, id DESC').map((d) => ({
    id: Number(d.id),
    date: String(d.date),
    categorie: d.categorie as 'assurance' | 'autre',
    libelle: String(d.libelle),
    montantCentimes: Number(d.montant_centimes),
  }));
  const recurrences = tout('SELECT * FROM recurrences WHERE vehicule_id = ? ORDER BY debut, id').map((r) => ({
    id: Number(r.id),
    categorie: r.categorie as 'assurance' | 'financement' | 'entretien',
    libelle: String(r.libelle),
    montantCentimes: Number(r.montant_centimes),
    periodiciteMois: Number(r.periodicite_mois),
    debut: String(r.debut),
    fin: texte(r.fin),
    kmContrat: nombre(r.km_contrat),
    optionAchatCentimes: nombre(r.option_achat_centimes),
    optionLevee: r.option_levee === 1,
    note: String(r.note),
  }));
  const loa = recurrences.find((r) => r.categorie === 'financement' && r.fin !== null);

  const depenses: Depense[] = [
    ...interventions.flatMap((i) =>
      i.totalCentimes
        ? [{ date: i.date, categorie: categorieOperation(i.operations[0]?.type ?? 'autre'), centimes: i.totalCentimes }]
        : [],
    ),
    ...energies.map((e) => ({ date: e.date, categorie: 'energie' as const, centimes: e.totalCentimes })),
    ...depensesPonctuelles.map((d) => ({ date: d.date, categorie: d.categorie, centimes: d.montantCentimes })),
    ...recurrences.flatMap((r) =>
      prelevements(r, jour).map((date) => ({ date, categorie: r.categorie, centimes: r.montantCentimes })),
    ),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const contexte = {
    aujourdhui: jour,
    km: kmDuJour?.km ?? null,
    kmParAn: rythme.kmParAn,
    immatriculation,
    immatriculationAuJour: v.immatriculation_precision === 'jour',
  };
  const defauts = DEFAUTS[v.energie as Vehicule['energie']];
  const pneus = lirePneus(base, id, points, interventions, contexte, v.historique_complet === 1);
  const parametre = (cle: string) => lireParametre(base, `vehicule.${id}.${cle}`);
  const recentes = energies.filter((e) => e.date > ajouterMois(jour, -12));

  return {
    id,
    code: String(v.code),
    nom: String(v.nom),
    version: String(v.version),
    energie: v.energie as Vehicule['energie'],
    annee: Number(v.annee),
    immatriculationDate: immatriculation,
    immatriculationPrecision: v.immatriculation_precision as Vehicule['immatriculationPrecision'],
    kmAnnuelEstime: Number(v.km_annuel_estime),
    financement: String(v.financement),
    historiqueComplet: v.historique_complet === 1,
    kmDuJour,
    rythme,
    location: loa
      ? {
          libelle: loa.libelle,
          mensualiteCentimes: loa.montantCentimes,
          debut: loa.debut,
          fin: loa.fin!,
          kmContrat: loa.kmContrat,
          kmProjete: kmALaDate(points, loa.fin!, rythme.kmParAn)?.km ?? null,
        }
      : null,
    depenses,
    points,
    releves: tout('SELECT * FROM releves WHERE vehicule_id = ? ORDER BY date DESC').map((r) => ({
      id: Number(r.id),
      date: String(r.date),
      km: Number(r.km),
      note: String(r.note),
    })),
    interventions,
    energies,
    depensesPonctuelles,
    recurrences,
    garanties: tout('SELECT * FROM garanties WHERE vehicule_id = ? ORDER BY id').map((g) => ({
      id: Number(g.id),
      nom: String(g.nom),
      dureeMois: Number(g.duree_mois),
      limiteKm: nombre(g.limite_km),
      note: String(g.note),
      fin: ajouterMois(immatriculation, Number(g.duree_mois)),
      echeance: calculerEcheance(
        {
          intervalleKm: nombre(g.limite_km), intervalleMois: Number(g.duree_mois), premiereEcheanceMois: null, premiereFenetreMois: null,
          seuilKm: 1500, seuilJours: 30,
        },
        null,
        { ...contexte, historiqueComplet: true },
      ),
    })),
    regles: tout('SELECT * FROM regles WHERE vehicule_id = ? ORDER BY id').map((r): Regle => {
      const type = r.type_operation as TypeOperation;
      const faite = interventions.find((i) => i.operations.some((o) => o.type === type));
      const derniere = faite ? { date: faite.date, km: faite.kmAffiche, kmEstime: faite.kmEstime } : null;
      const coutCentimes = nombre(r.cout_centimes);
      const regle = {
        intervalleKm: nombre(r.intervalle_km),
        intervalleMois: nombre(r.intervalle_mois),
        seuilKm: Number(r.seuil_km),
        seuilJours: Number(r.seuil_jours),
        reportDate: texte(r.report_date),
        reportKm: nombre(r.report_km),
      };
      const estimees = pneus.filter((p) => p.essieuActuel !== null && p.estimation !== null);
      const parPneus = type === 'pneus' && regle.intervalleKm === null && regle.intervalleMois === null && estimees.length > 0;
      return {
        ...regle,
        parPneus,
        id: Number(r.id),
        type,
        libelle: String(r.libelle),
        kmConfirme: r.km_confirme === 1,
        moisConfirme: r.mois_confirme === 1,
        source: String(r.source),
        active: r.active === 1,
        derniere,
        coutCentimes,
        cout: coutCentimes === null
          ? coutHistorique(interventions, type)
          : { valeur: coutCentimes, origine: 'saisi', detail: 'Ton estimation', factures: [] },
        echeance: (parPneus && echeancePneus(estimees)) || calculerEcheance(
          {
            ...regle,
            premiereEcheanceMois: nombre(r.premiere_echeance_mois),
            premiereFenetreMois: nombre(r.premiere_fenetre_mois),
          },
          derniere,
          { ...contexte, historiqueComplet: v.historique_complet === 1 },
        ),
      };
    }),
    budgets: tout('SELECT * FROM budgets WHERE vehicule_id = ?').map((b) => ({
      annee: Number(b.annee),
      categorie: b.categorie as CategorieDepense,
      centimes: Number(b.montant_centimes),
    })),
    hypotheses: {
      consommation: choisir(
        lireParametre(base, `vehicule.${id}.consommation`), consommationReelle(energies), 'Calculée sur tes pleins ou recharges',
        defauts.consommation,
      ),
      prixEnergie: choisir(
        lireParametre(base, `vehicule.${id}.prixEnergie`), prixMoyen(recentes), 'Moyenne payée sur 12 mois', defauts.prix,
      ),
      decoteAnnuelle: parametre('decoteAnnuelle'),
      valeur: parametre('valeur'),
    },
    pneus,
    remplacement: {
      location: parametre('remplacement.location') === 1,
      prixAchat: choisir(parametre('remplacement.prixAchat'), null, '', DEFAUTS_REMPLACEMENT.prixAchat),
      decotePourcent: choisir(parametre('remplacement.decotePourcent'), null, '', DEFAUTS_REMPLACEMENT.decotePourcent),
      mensualite: parametre('remplacement.mensualite'),
      apport: parametre('remplacement.apport'),
      energieAux100: parametre('remplacement.energieAux100'),
      assuranceAnnuelle: parametre('remplacement.assuranceAnnuelle'),
      entretienAnnuel: parametre('remplacement.entretienAnnuel'),
    },
  };
}

type Datee = Exclude<Pneus['echeance'], { statut: 'a_renseigner' }>;
const datee = (p: Pneus): Datee[] => (p.echeance.statut === 'a_renseigner' ? [] : [p.echeance]);

/** Première paire à remplacer. Un seul essieu connu ne permet pas d'affirmer que les pneus sont à jour. */
function echeancePneus(paires: readonly Pneus[]): Datee | null {
  const premiere = paires.flatMap(datee).sort((a, b) => a.datePrevue.localeCompare(b.datePrevue))[0];
  return !premiere || (premiere.statut === 'a_jour' && paires.length < 2) ? null : premiere;
}

function lirePneus(
  base: Base, vehiculeId: number, points: readonly PointKm[], interventions: readonly Intervention[],
  contexte: Omit<ContexteEcheance, 'historiqueComplet'>, historiqueComplet: boolean,
): Pneus[] {
  const rangees = base.prepare('SELECT * FROM pneus WHERE vehicule_id = ? ORDER BY pose DESC, id DESC').all(vehiculeId) as Rangee[];
  const mesures = base.prepare(
    'SELECT m.* FROM mesures_pneus m JOIN pneus p ON p.id = m.pneus_id WHERE p.vehicule_id = ? ORDER BY m.date DESC',
  ).all(vehiculeId) as Rangee[];
  const montages = suivreMontages(
    rangees.map((r) => ({ id: Number(r.id), essieu: r.essieu as Essieu, pose: String(r.pose) })),
    interventions.filter((i) => i.operations.some((o) => o.type === 'permutation_pneus')).map((i) => i.date),
  );
  // Une voiture suivie depuis sa sortie d'usine est partie de zéro.
  const depart = historiqueComplet && (points[0] === undefined || contexte.immatriculation < points[0].date)
    ? [{ date: contexte.immatriculation, km: 0 }, ...points] : points;
  const kmLe = (date: DateISO) => kmALaDate(depart, date, contexte.kmParAn);

  const paires = rangees.map((r) => {
    const montage = montages.get(Number(r.id))!;
    const pose = kmLe(String(r.pose));
    const arrivee = montage.fin === null ? contexte.km : kmLe(montage.fin)?.km ?? null;
    return {
      r, montage, kmPose: pose?.km ?? null, kmPoseEstime: pose?.estime ?? false, essieu: r.essieu as Essieu,
      parcourus: pose === null || arrivee === null ? null : Math.max(0, arrivee - pose.km),
    };
  });
  const remplacees = paires.filter((p) => p.montage.fin !== null);
  const seuilKm = nombre((base.prepare("SELECT seuil_km FROM regles WHERE vehicule_id = ? AND type_operation = 'pneus'").get(vehiculeId) as
    Rangee | undefined)?.seuil_km) ?? 1500;

  return paires.map(({ r, montage, kmPose, kmPoseEstime, essieu, parcourus }): Pneus => {
    const id = Number(r.id);
    const siennes = mesures.filter((m) => m.pneus_id === id).map((m) => ({ id: Number(m.id), date: String(m.date), dixiemes: Number(m.dixiemes) }));
    const saison = r.saison as Saison | null;
    const profondeurNeuve = nombre(r.profondeur_neuve);
    const limiteMesuree = kmLimiteMesure(kmPose, profondeurNeuve, siennes.map((m) => ({ km: kmLe(m.date)?.km ?? null, dixiemes: m.dixiemes })));
    const vie = vieMoyenne(remplacees.filter((p) => p.r.id !== r.id), essieu);
    const estimation = montage.fin !== null || kmPose === null ? null
      : limiteMesuree !== null ? { vieKm: Math.max(1, limiteMesuree - kmPose), detail: "D'après tes mesures d'usure" }
      : vie !== null ? {
          vieKm: vie.km,
          detail: `D'après ${vie.nombre === 1 ? 'ta paire précédente' : `tes ${vie.nombre} paires précédentes`}${vie.memeEssieu ? '' : " de l'autre essieu"}`,
        }
      : null;
    const echeance = calculerEcheance(
      { intervalleKm: estimation?.vieKm ?? null, intervalleMois: null, premiereEcheanceMois: null, premiereFenetreMois: null, seuilKm, seuilJours: 30 },
      { date: String(r.pose), km: kmPose },
      { ...contexte, historiqueComplet },
    );
    const faible = siennes[0] !== undefined && siennes[0].dixiemes <= profondeurConseillee(saison);
    const facture = interventions.find((i) => i.id === r.intervention_id);
    const paye = facture ? coutHistorique([facture], 'pneus') : null;
    const memeFacture = rangees.filter((x) => x.intervention_id !== null && x.intervention_id === r.intervention_id).length;
    const prixCentimes = nombre(r.prix_centimes);
    return {
      id, essieu, marque: String(r.marque), dimension: String(r.dimension), saison, pose: String(r.pose), profondeurNeuve, prixCentimes,
      interventionId: nombre(r.intervention_id), note: String(r.note),
      essieuActuel: montage.essieu, fin: montage.fin, kmPose, kmPoseEstime, parcourus, mesures: siennes, estimation,
      echeance: faible && echeance.statut === 'a_jour' ? { ...echeance, statut: 'bientot' } : echeance,
      prix: prixCentimes !== null ? { valeur: prixCentimes, origine: 'saisi', detail: 'Ton estimation' }
        : paye ? {
            valeur: Math.round(paye.valeur / memeFacture), origine: 'historique',
            detail: `Prix payé la dernière fois${/autres/.test(paye.detail) ? ', autres opérations comprises' : ''}`,
          }
        : null,
    };
  });
}
