import { aujourdhui, type DateISO, estDateValide } from '../domaine/dates.ts';
import { incoherence } from '../domaine/kilometrage.ts';
import { categorieOperation, estOperation, libelleOperation } from '../domaine/operations.ts';
import { CATEGORIES_DEPENSE } from '../domaine/operations.ts';
import type { Saisies, TypeSaisie, TypeSuppression } from '../partage/api.ts';
import { type Base, transaction } from './base.ts';
import { type Exclusion, pointsKm } from './lecture.ts';

type Colonnes = Record<string, string | number | null>;

/** Saisies rangées sur une seule ligne d'une table ; les autres ont leur propre écriture. */
type TypeFiche = Exclude<TypeSaisie, 'budget' | 'hypotheses' | 'reserve' | 'mesures' | 'avenir'>;

const TABLES = {
  releve: 'releves',
  intervention: 'interventions',
  energie: 'energie',
  depense: 'depenses',
  recurrence: 'recurrences',
  garantie: 'garanties',
  regle: 'regles',
  vehicule: 'vehicules',
  pneus: 'pneus',
} as const satisfies Record<TypeFiche, string>;

function exiger(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const date = (d: string, nom = 'La date'): DateISO => {
  exiger(typeof d === 'string' && estDateValide(d), `${nom} est invalide.`);
  return d;
};
const datePassee = (d: string, jour: DateISO): DateISO => {
  exiger(date(d) <= jour, 'La date ne peut pas être dans le futur.');
  return d;
};
const entier = (n: number, nom: string, min = 0): number => {
  exiger(Number.isSafeInteger(n) && n >= min, min > 0 ? `${nom} doit être supérieur à zéro.` : `${nom} est invalide.`);
  return n;
};
const entierOuVide = (n: number | null, nom: string, min = 0): number | null => (n === null ? null : entier(n, nom, min));
const requis = (t: string, nom: string): string => {
  exiger(typeof t === 'string' && t.trim() !== '', `${nom} est à remplir.`);
  return t.trim();
};
const parmi = <T extends string>(v: T, valeurs: readonly T[], nom: string): T => {
  exiger(valeurs.includes(v), `${nom} est à choisir.`);
  return v;
};

function ecrire(base: Base, table: string, id: number | null, colonnes: Colonnes): number {
  const noms = Object.keys(colonnes);
  const valeurs = Object.values(colonnes);
  if (id === null) {
    return Number(
      base.prepare(`INSERT INTO ${table} (${noms.join(', ')}) VALUES (${noms.map(() => '?').join(', ')})`)
        .run(...valeurs).lastInsertRowid,
    );
  }
  const { changes } = base.prepare(`UPDATE ${table} SET ${noms.map((n) => `${n} = ?`).join(', ')} WHERE id = ?`).run(...valeurs, id);
  exiger(Number(changes) === 1, "Cette fiche n'existe plus.");
  return id;
}

export function enregistrer<T extends TypeSaisie>(
  base: Base, type: T, id: number | null, saisie: Saisies[T], jour: DateISO = aujourdhui(),
): number {
  return transaction(base, () => {
    if (type === 'budget') return ecrireBudget(base, saisie as Saisies['budget']);
    if (type === 'hypotheses') return ecrireHypotheses(base, saisie as Saisies['hypotheses']);
    if (type === 'reserve') return ecrireReserve(base, saisie as Saisies['reserve']);
    if (type === 'mesures') return ecrireMesures(base, saisie as Saisies['mesures'], jour);
    if (type === 'avenir') return ecrireAvenir(base, saisie as Saisies['avenir']);
    exiger(Object.hasOwn(TABLES, type), 'Type de fiche inconnu.');
    return ecrireFiche(base, type as TypeFiche, id, saisie as Saisies[TypeFiche], jour);
  });
}

function ecrireFiche<T extends TypeFiche>(base: Base, type: T, id: number | null, saisie: Saisies[T], jour: DateISO): number {
  const colonnes = COLONNES[type](saisie, { base, id, jour });
  if (id === null) exiger(type !== 'regle' && type !== 'vehicule', 'Cette fiche ne peut pas être créée.');
  const nouvelId = ecrire(base, TABLES[type], id, colonnes);
  if (type === 'intervention') ecrireOperations(base, nouvelId, saisie as Saisies['intervention']);
  return nouvelId;
}

function ecrireBudget(base: Base, s: Saisies['budget']): number {
  entier(s.annee, "L'année", 1);
  base.prepare('DELETE FROM budgets WHERE vehicule_id = ? AND annee = ?').run(s.vehiculeId, s.annee);
  for (const [categorie, centimes] of Object.entries(s.montants)) {
    exiger(Object.hasOwn(CATEGORIES_DEPENSE, categorie), 'Catégorie inconnue.');
    if (centimes === null) continue;
    base.prepare('INSERT INTO budgets (vehicule_id, annee, categorie, montant_centimes) VALUES (?, ?, ?, ?)')
      .run(s.vehiculeId, s.annee, categorie, entier(centimes, 'Le budget'));
  }
  return s.vehiculeId;
}

function ecrireParametre(base: Base, cle: string, valeur: number | null): void {
  if (valeur === null) base.prepare('DELETE FROM parametres WHERE cle = ?').run(cle);
  else {
    base.prepare(
      `INSERT INTO parametres (cle, valeur, origine) VALUES (?, ?, 'saisi')
       ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur, origine = excluded.origine`,
    ).run(cle, String(valeur));
  }
}

function ecrireHypotheses(base: Base, s: Saisies['hypotheses']): number {
  entier(s.vehiculeId, 'La voiture', 1);
  ecrireParametre(base, `vehicule.${s.vehiculeId}.consommation`, entierOuVide(s.consommation, 'La consommation', 1));
  ecrireParametre(base, `vehicule.${s.vehiculeId}.prixEnergie`, entierOuVide(s.prixEnergie, "Le prix de l'énergie", 1));
  ecrireParametre(base, `vehicule.${s.vehiculeId}.decoteAnnuelle`, entierOuVide(s.decoteAnnuelle, 'La perte de valeur'));
  return s.vehiculeId;
}

function ecrireReserve(base: Base, s: Saisies['reserve']): number {
  exiger(s.pourcent === null || (Number.isSafeInteger(s.pourcent) && s.pourcent >= 0 && s.pourcent <= 100),
    'La réserve est un pourcentage entier, de 0 à 100.');
  ecrireParametre(base, 'reserve', s.pourcent);
  return 0;
}

function ecrireAvenir(base: Base, s: Saisies['avenir']): number {
  entier(s.vehiculeId, 'La voiture', 1);
  exiger(s.decotePourcent === null || (Number.isSafeInteger(s.decotePourcent) && s.decotePourcent >= 0 && s.decotePourcent < 100),
    'La perte de valeur est un pourcentage entier, de 0 à 99.');
  exiger(!s.location || s.mensualite !== null, 'La mensualité est à remplir pour une location.');
  const ecrireCle = (cle: string, valeur: number | null) => ecrireParametre(base, `vehicule.${s.vehiculeId}.${cle}`, valeur);
  ecrireCle('valeur', entierOuVide(s.valeur, 'La valeur de la voiture'));
  ecrireCle('remplacement.location', s.location ? 1 : null);
  ecrireCle('remplacement.prixAchat', entierOuVide(s.prixAchat, "Le prix d'achat", 1));
  ecrireCle('remplacement.decotePourcent', s.decotePourcent);
  ecrireCle('remplacement.mensualite', entierOuVide(s.mensualite, 'La mensualité', 1));
  ecrireCle('remplacement.apport', entierOuVide(s.apport, "L'apport"));
  ecrireCle('remplacement.energieAux100', entierOuVide(s.energieAux100, "Le coût de l'énergie"));
  ecrireCle('remplacement.assuranceAnnuelle', entierOuVide(s.assuranceAnnuelle, "L'assurance"));
  ecrireCle('remplacement.entretienAnnuel', entierOuVide(s.entretienAnnuel, "L'entretien"));
  return s.vehiculeId;
}

const millimetres = (dixiemes: number): string => `${String(dixiemes / 10).replace('.', ',')} mm`;

function ecrireMesures(base: Base, s: Saisies['mesures'], jour: DateISO): number {
  datePassee(s.date, jour);
  exiger(s.valeurs.length > 0, 'Saisis au moins une profondeur.');
  for (const { pneusId, dixiemes } of s.valeurs) {
    exiger(Number.isSafeInteger(dixiemes) && dixiemes >= 0 && dixiemes <= 200, 'La profondeur doit être comprise entre 0 et 20 mm.');
    const paire = base.prepare('SELECT pose, profondeur_neuve FROM pneus WHERE id = ?').get(pneusId) as
      { pose: string; profondeur_neuve: number | null } | undefined;
    exiger(paire !== undefined, "Ces pneus n'existent plus.");
    exiger(s.date >= paire.pose, 'La mesure ne peut pas précéder la pose des pneus.');
    exiger(paire.profondeur_neuve === null || dixiemes <= paire.profondeur_neuve,
      `La profondeur dépasse celle des pneus neufs, ${millimetres(paire.profondeur_neuve ?? 0)}.`);
    // Un pneu ne fait que s'user.
    const avant = base.prepare('SELECT min(dixiemes) AS d FROM mesures_pneus WHERE pneus_id = ? AND date < ?').get(pneusId, s.date) as { d: number | null };
    exiger(avant.d === null || dixiemes <= avant.d, `La profondeur dépasse une mesure plus ancienne, ${millimetres(avant.d ?? 0)}.`);
    const apres = base.prepare('SELECT max(dixiemes) AS d FROM mesures_pneus WHERE pneus_id = ? AND date > ?').get(pneusId, s.date) as { d: number | null };
    exiger(apres.d === null || dixiemes >= apres.d, `La profondeur est inférieure à une mesure plus récente, ${millimetres(apres.d ?? 0)}.`);
    base.prepare(
      'INSERT INTO mesures_pneus (pneus_id, date, dixiemes) VALUES (?, ?, ?) ON CONFLICT (pneus_id, date) DO UPDATE SET dixiemes = excluded.dixiemes',
    ).run(pneusId, s.date, dixiemes);
  }
  return 0;
}

interface Contexte {
  base: Base;
  id: number | null;
  jour: DateISO;
}

function kmCoherent(c: Contexte, type: Exclusion['type'], s: { vehiculeId: number; date: DateISO; km: number | null }): number | null {
  if (s.km === null) return null;
  entier(s.km, 'Le kilométrage');
  const probleme = incoherence(pointsKm(c.base, s.vehiculeId, c.id === null ? undefined : { type, id: c.id }), { date: s.date, km: s.km });
  exiger(probleme === null, `Kilométrage incohérent. ${probleme}`);
  return s.km;
}

const COLONNES: { [T in TypeFiche]: (s: Saisies[T], c: Contexte) => Colonnes } = {
  releve: (s, c) => {
    datePassee(s.date, c.jour);
    const existe = c.base.prepare('SELECT 1 FROM releves WHERE vehicule_id = ? AND date = ? AND id <> ?').get(s.vehiculeId, s.date, c.id ?? -1);
    exiger(!existe, 'Un relevé existe déjà à cette date. Modifie-le plutôt.');
    return {
      vehicule_id: s.vehiculeId, date: s.date, km: kmCoherent(c, 'releve', s), note: s.note.trim(),
      ...(c.id === null && { origine: 'saisie' }),
    };
  },
  intervention: (s, c) => {
    datePassee(s.date, c.jour);
    exiger(s.operations.length > 0, 'Choisis au moins une opération.');
    exiger(s.operations.every((o) => estOperation(o.type)), 'Opération inconnue.');
    let detail = 0;
    for (const o of s.operations) {
      detail += entierOuVide(o.piecesCentimes, 'Le prix des pièces') ?? 0;
      detail += entierOuVide(o.mainOeuvreCentimes, "Le prix de la main-d'œuvre") ?? 0;
    }
    const total = entierOuVide(s.totalCentimes, 'Le total') ?? (detail > 0 ? detail : null);
    exiger(total === null || detail <= total, "Les pièces et la main-d'œuvre dépassent le total de la facture.");
    return {
      vehicule_id: s.vehiculeId,
      date: s.date,
      km: kmCoherent(c, 'intervention', s),
      description: s.description.trim() || s.operations.map((o) => libelleOperation(o.type)).join(', '),
      garage: s.garage.trim(),
      total_centimes: total,
      notes: s.notes.trim(),
      ...(c.id === null && { origine: 'saisie' }),
    };
  },
  energie: (s, c) => {
    const v = c.base.prepare('SELECT energie FROM vehicules WHERE id = ?').get(s.vehiculeId);
    exiger(v !== undefined, 'Voiture inconnue.');
    const electrique = v.energie === 'electrique';
    if (electrique) parmi(s.lieu ?? 'domicile', ['domicile', 'borne_publique'], 'Le lieu');
    return {
      vehicule_id: s.vehiculeId,
      date: datePassee(s.date, c.jour),
      type: electrique ? 'recharge' : 'plein',
      quantite_milliemes: entier(s.quantiteMilliemes, 'La quantité', 1),
      total_centimes: entier(s.totalCentimes, 'Le prix'),
      km: kmCoherent(c, 'energie', s),
      lieu: electrique ? (s.lieu ?? 'domicile') : null,
    };
  },
  depense: (s, c) => ({
    vehicule_id: s.vehiculeId,
    date: datePassee(s.date, c.jour),
    categorie: parmi(s.categorie, ['assurance', 'autre'], 'La catégorie'),
    libelle: requis(s.libelle, 'Le libellé'),
    montant_centimes: entier(s.montantCentimes, 'Le montant', 1),
  }),
  recurrence: (s) => {
    date(s.debut, 'La date de début');
    if (s.fin !== null) exiger(date(s.fin, 'La date de fin') >= s.debut, 'La fin doit suivre le début.');
    return {
      vehicule_id: s.vehiculeId,
      categorie: parmi(s.categorie, ['assurance', 'financement', 'entretien'], 'La catégorie'),
      libelle: requis(s.libelle, 'Le libellé'),
      montant_centimes: entier(s.montantCentimes, 'Le montant', 1),
      periodicite_mois: entier(s.periodiciteMois, 'La périodicité', 1),
      debut: s.debut,
      fin: s.fin,
      km_contrat: entierOuVide(s.kmContrat, 'Le kilométrage du contrat', 1),
      option_achat_centimes: entierOuVide(s.optionAchatCentimes, "L'option d'achat"),
      option_levee: s.optionLevee && s.optionAchatCentimes !== null && s.fin !== null ? 1 : 0,
      note: s.note.trim(),
    };
  },
  garantie: (s) => ({
    vehicule_id: s.vehiculeId,
    nom: requis(s.nom, 'Le nom'),
    duree_mois: entier(s.dureeMois, 'La durée', 1),
    limite_km: entierOuVide(s.limiteKm, 'La limite en km', 1),
    note: s.note.trim(),
  }),
  regle: (s) => ({
    intervalle_km: entierOuVide(s.intervalleKm, "L'intervalle en km", 1),
    km_confirme: s.kmConfirme && s.intervalleKm !== null ? 1 : 0,
    intervalle_mois: entierOuVide(s.intervalleMois, "L'intervalle en mois", 1),
    mois_confirme: s.moisConfirme && s.intervalleMois !== null ? 1 : 0,
    seuil_km: entier(s.seuilKm, "Le seuil d'alerte en km"),
    seuil_jours: entier(s.seuilJours, "Le seuil d'alerte en jours"),
    source: s.source.trim(),
    cout_centimes: entierOuVide(s.coutCentimes, 'Le coût estimé'),
    report_date: s.reportDate === null ? null : date(s.reportDate, 'La date de report'),
    report_km: entierOuVide(s.reportKm, 'Le report en km', 1),
    active: s.active ? 1 : 0,
  }),
  vehicule: (s, c) => ({
    version: s.version.trim(),
    immatriculation_date: datePassee(s.immatriculationDate, c.jour),
    immatriculation_precision: parmi(s.immatriculationPrecision, ['jour', 'mois'], 'La précision'),
    km_annuel_estime: entier(s.kmAnnuelEstime, "L'estimation annuelle"),
    financement: s.financement.trim(),
  }),
  pneus: (s, c) => {
    const pose = datePassee(s.pose, c.jour);
    const essieu = parmi(s.essieu, ['avant', 'arriere'], "L'essieu");
    const existe = c.base.prepare('SELECT 1 FROM pneus WHERE vehicule_id = ? AND essieu = ? AND pose = ? AND id <> ?')
      .get(s.vehiculeId, essieu, pose, c.id ?? -1);
    exiger(!existe, `Des pneus ${essieu === 'avant' ? 'avant' : 'arrière'} sont déjà notés à cette date. Modifie-les plutôt.`);
    const mesures = c.base.prepare('SELECT min(date) AS debut, max(dixiemes) AS d FROM mesures_pneus WHERE pneus_id = ?').get(c.id ?? -1) as
      { debut: string | null; d: number | null };
    exiger(mesures.debut === null || pose <= mesures.debut, "La pose doit précéder les mesures d'usure déjà saisies.");
    const neuve = entierOuVide(s.profondeurNeuve, 'La profondeur à neuf', 1);
    exiger(neuve === null || neuve <= 200, 'La profondeur à neuf doit être inférieure à 20 mm.');
    exiger(neuve === null || mesures.d === null || neuve >= mesures.d, 'La profondeur à neuf est inférieure à une mesure déjà saisie.');
    if (s.interventionId !== null) {
      exiger(!!c.base.prepare('SELECT 1 FROM interventions WHERE id = ? AND vehicule_id = ?').get(s.interventionId, s.vehiculeId),
        "La facture de ces pneus n'existe plus.");
    }
    return {
      vehicule_id: s.vehiculeId, essieu, marque: s.marque.trim(), dimension: s.dimension.trim(),
      saison: s.saison === null ? null : parmi(s.saison, ['ete', 'hiver', 'toutes_saisons'], 'La saison'),
      pose, profondeur_neuve: neuve, prix_centimes: entierOuVide(s.prixCentimes, 'Le prix'), intervention_id: s.interventionId, note: s.note.trim(),
    };
  },
};

function ecrireOperations(base: Base, interventionId: number, s: Saisies['intervention']): void {
  base.prepare('DELETE FROM operations WHERE intervention_id = ?').run(interventionId);
  for (const o of s.operations) {
    base.prepare(
      'INSERT INTO operations (intervention_id, type, categorie, pieces_centimes, main_oeuvre_centimes) VALUES (?, ?, ?, ?, ?)',
    ).run(interventionId, o.type, categorieOperation(o.type), o.piecesCentimes, o.mainOeuvreCentimes);
  }
}

export function supprimerFiche(base: Base, type: Exclude<TypeSuppression, 'piece'>, id: number): void {
  if (type === 'mesure') {
    base.prepare('DELETE FROM mesures_pneus WHERE id = ?').run(id);
    return;
  }
  exiger(Object.hasOwn(TABLES, type) && !['regle', 'vehicule'].includes(type), 'Cette fiche ne peut pas être supprimée.');
  base.prepare(`DELETE FROM ${TABLES[type]} WHERE id = ?`).run(id);
}
