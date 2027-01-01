export type Categorie = 'entretien' | 'reparation' | 'controle_technique';

/** Catégories de dépenses, dans l'ordre fixe des couleurs des graphiques. */
export const CATEGORIES_DEPENSE = {
  entretien: 'Entretien',
  reparation: 'Réparations',
  controle_technique: 'Contrôle technique',
  financement: 'Location ou crédit',
  assurance: 'Assurance',
  energie: 'Carburant et recharge',
  autre: 'Autre',
} as const;

export type CategorieDepense = keyof typeof CATEGORIES_DEPENSE;

export const OPERATIONS = {
  vidange: ['Vidange et filtre à huile', 'entretien'],
  revision: ['Révision', 'entretien'],
  filtre_huile: ['Filtre à huile seul', 'entretien'],
  filtre_air: ['Filtre à air', 'entretien'],
  filtre_habitacle: ['Filtre habitacle', 'entretien'],
  filtre_gazole: ['Filtre à gazole', 'entretien'],
  liquide_frein: ['Liquide de frein', 'entretien'],
  liquide_refroidissement: ['Liquide de refroidissement', 'entretien'],
  refroidissement_batterie: ['Liquide de refroidissement batterie', 'entretien'],
  freins: ['Freins', 'entretien'],
  pneus: ['Pneus', 'entretien'],
  permutation_pneus: ['Permutation des pneus', 'entretien'],
  batterie_12v: ['Batterie 12 V', 'entretien'],
  courroie_accessoires: ["Courroie d'accessoires", 'entretien'],
  distribution: ['Contrôle de la chaîne de distribution', 'entretien'],
  fap_egr: ['Surveillance FAP / EGR', 'entretien'],
  soh_batterie: ['État de santé (SOH) de la batterie', 'entretien'],
  essuie_glaces: ["Balais d'essuie-glace", 'entretien'],
  lave_glace: ['Lave-glace', 'entretien'],
  controle_technique: ['Contrôle technique', 'controle_technique'],
  suspension: ['Suspension', 'reparation'],
  direction: ['Direction', 'reparation'],
  vitrage: ['Vitrage', 'reparation'],
  autre: ['Autre', 'reparation'],
} as const satisfies Record<string, readonly [string, Categorie]>;

export type TypeOperation = keyof typeof OPERATIONS;

const SANS_OBJET: Record<'diesel' | 'electrique', TypeOperation[]> = {
  diesel: ['refroidissement_batterie', 'soh_batterie'],
  electrique: ['vidange', 'filtre_huile', 'filtre_air', 'filtre_gazole', 'liquide_refroidissement', 'courroie_accessoires', 'distribution', 'fap_egr'],
};

/** Opérations proposées à la saisie : aucune opération thermique sur une voiture électrique. */
export const operationsPour = (energie: 'diesel' | 'electrique'): TypeOperation[] =>
  (Object.keys(OPERATIONS) as TypeOperation[]).filter((t) => !SANS_OBJET[energie].includes(t));

export const estOperation = (type: string): type is TypeOperation => Object.hasOwn(OPERATIONS, type);

export const libelleOperation = (type: string): string =>
  type in OPERATIONS ? OPERATIONS[type as TypeOperation][0] : type;

export const categorieOperation = (type: TypeOperation): Categorie => OPERATIONS[type][1];

/** Déduit les opérations d'un libellé libre du tableur. Un libellé inconnu devient « autre », jamais ignoré. */
export function reconnaitreOperations(libelle: string): TypeOperation[] {
  const t = libelle.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const trouvees = new Set<TypeOperation>();
  if (/controle technique/.test(t)) trouvees.add('controle_technique');
  if (/vidange/.test(t)) trouvees.add('vidange');
  if (/liquide de freins?/.test(t)) trouvees.add('liquide_frein');
  if (/\b4 filtres\b/.test(t)) {
    // Par convention : huile, air, habitacle et gazole.
    for (const f of ['filtre_huile', 'filtre_air', 'filtre_habitacle', 'filtre_gazole'] as const) trouvees.add(f);
  }
  if (/courroie accessoire|courroie d.accessoire/.test(t)) trouvees.add('courroie_accessoires');
  if (/plaquette|disque/.test(t)) trouvees.add('freins');
  if (/\bpneus?\b/.test(t)) trouvees.add('pneus');
  if (/\bbatterie\b/.test(t)) trouvees.add('batterie_12v');
  if (/suspension/.test(t)) trouvees.add('suspension');
  if (/rotule axiale/.test(t)) trouvees.add('direction');
  if (/pare-?brise/.test(t)) trouvees.add('vitrage');
  return trouvees.size > 0 ? [...trouvees] : ['autre'];
}
