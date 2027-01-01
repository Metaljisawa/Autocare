/**
 * Migrations dans l'ordre d'application ; la version de la base est leur nombre (PRAGMA user_version).
 * Une migration publiée ne se modifie jamais : on en ajoute une à la fin.
 */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE vehicules (
    id INTEGER PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    nom TEXT NOT NULL,
    version TEXT NOT NULL,
    energie TEXT NOT NULL CHECK (energie IN ('diesel', 'electrique')),
    annee INTEGER NOT NULL,
    immatriculation_date TEXT NOT NULL,
    immatriculation_precision TEXT NOT NULL CHECK (immatriculation_precision IN ('jour', 'mois')),
    km_annuel_estime INTEGER NOT NULL CHECK (km_annuel_estime >= 0),
    financement TEXT NOT NULL,
    -- 1 si tout l'historique est connu : un entretien absent n'a alors jamais été fait.
    historique_complet INTEGER NOT NULL DEFAULT 0 CHECK (historique_complet IN (0, 1))
  ) STRICT;

  CREATE TABLE garanties (
    id INTEGER PRIMARY KEY,
    vehicule_id INTEGER NOT NULL REFERENCES vehicules(id),
    nom TEXT NOT NULL,
    duree_mois INTEGER NOT NULL,
    limite_km INTEGER,
    note TEXT NOT NULL DEFAULT ''
  ) STRICT;

  CREATE TABLE interventions (
    id INTEGER PRIMARY KEY,
    vehicule_id INTEGER NOT NULL REFERENCES vehicules(id),
    date TEXT NOT NULL,
    km INTEGER CHECK (km >= 0),
    description TEXT NOT NULL,
    garage TEXT NOT NULL DEFAULT '',
    total_centimes INTEGER CHECK (total_centimes >= 0),
    notes TEXT NOT NULL DEFAULT '',
    origine TEXT NOT NULL CHECK (origine IN ('saisie', 'excel', 'initiale'))
  ) STRICT;
  CREATE INDEX interventions_vehicule_date ON interventions(vehicule_id, date);

  CREATE TABLE operations (
    id INTEGER PRIMARY KEY,
    intervention_id INTEGER NOT NULL REFERENCES interventions(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    categorie TEXT NOT NULL CHECK (categorie IN ('entretien', 'reparation', 'controle_technique')),
    pieces_centimes INTEGER CHECK (pieces_centimes >= 0),
    main_oeuvre_centimes INTEGER CHECK (main_oeuvre_centimes >= 0),
    UNIQUE (intervention_id, type)
  ) STRICT;

  CREATE TABLE pieces_jointes (
    id INTEGER PRIMARY KEY,
    intervention_id INTEGER NOT NULL REFERENCES interventions(id) ON DELETE CASCADE,
    nom TEXT NOT NULL,
    fichier TEXT NOT NULL UNIQUE,
    type_mime TEXT NOT NULL
  ) STRICT;

  CREATE TABLE releves (
    id INTEGER PRIMARY KEY,
    vehicule_id INTEGER NOT NULL REFERENCES vehicules(id),
    date TEXT NOT NULL,
    km INTEGER NOT NULL CHECK (km >= 0),
    origine TEXT NOT NULL CHECK (origine IN ('saisie', 'excel', 'initiale', 'intervention')),
    intervention_id INTEGER REFERENCES interventions(id) ON DELETE SET NULL,
    note TEXT NOT NULL DEFAULT '',
    UNIQUE (vehicule_id, date)
  ) STRICT;

  CREATE TABLE regles (
    id INTEGER PRIMARY KEY,
    vehicule_id INTEGER NOT NULL REFERENCES vehicules(id),
    type_operation TEXT NOT NULL,
    libelle TEXT NOT NULL,
    intervalle_km INTEGER CHECK (intervalle_km > 0),
    km_confirme INTEGER NOT NULL DEFAULT 0 CHECK (km_confirme IN (0, 1)),
    intervalle_mois INTEGER CHECK (intervalle_mois > 0),
    mois_confirme INTEGER NOT NULL DEFAULT 0 CHECK (mois_confirme IN (0, 1)),
    premiere_echeance_mois INTEGER CHECK (premiere_echeance_mois > 0),
    premiere_fenetre_mois INTEGER CHECK (premiere_fenetre_mois > 0),
    seuil_km INTEGER NOT NULL DEFAULT 1500,
    seuil_jours INTEGER NOT NULL DEFAULT 30,
    source TEXT NOT NULL,
    report_date TEXT,
    report_km INTEGER,
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    UNIQUE (vehicule_id, type_operation)
  ) STRICT;

  CREATE TABLE energie (
    id INTEGER PRIMARY KEY,
    vehicule_id INTEGER NOT NULL REFERENCES vehicules(id),
    date TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('plein', 'recharge')),
    quantite_milliemes INTEGER NOT NULL CHECK (quantite_milliemes > 0),
    total_centimes INTEGER NOT NULL CHECK (total_centimes >= 0),
    km INTEGER CHECK (km >= 0),
    lieu TEXT CHECK (lieu IN ('domicile', 'borne_publique'))
  ) STRICT;

  CREATE TABLE recurrences (
    id INTEGER PRIMARY KEY,
    vehicule_id INTEGER NOT NULL REFERENCES vehicules(id),
    categorie TEXT NOT NULL CHECK (categorie IN ('assurance', 'financement', 'entretien')),
    libelle TEXT NOT NULL,
    montant_centimes INTEGER NOT NULL CHECK (montant_centimes >= 0),
    periodicite_mois INTEGER NOT NULL DEFAULT 1 CHECK (periodicite_mois > 0),
    debut TEXT NOT NULL,
    fin TEXT,
    km_contrat INTEGER,
    option_achat_centimes INTEGER,
    note TEXT NOT NULL DEFAULT ''
  ) STRICT;

  CREATE TABLE depenses (
    id INTEGER PRIMARY KEY,
    vehicule_id INTEGER NOT NULL REFERENCES vehicules(id),
    date TEXT NOT NULL,
    categorie TEXT NOT NULL,
    libelle TEXT NOT NULL,
    montant_centimes INTEGER NOT NULL CHECK (montant_centimes >= 0)
  ) STRICT;

  CREATE TABLE budgets (
    vehicule_id INTEGER NOT NULL REFERENCES vehicules(id),
    annee INTEGER NOT NULL,
    categorie TEXT NOT NULL,
    montant_centimes INTEGER NOT NULL CHECK (montant_centimes >= 0),
    PRIMARY KEY (vehicule_id, annee, categorie)
  ) STRICT;

  CREATE TABLE parametres (
    cle TEXT PRIMARY KEY,
    valeur TEXT NOT NULL,
    origine TEXT NOT NULL CHECK (origine IN ('saisi', 'historique', 'defaut', 'systeme'))
  ) STRICT;
  `,
  // Le kilométrage d'une facture ou d'un plein fait office de relevé : il n'est plus recopié dans « releves ».
  `
  DELETE FROM releves WHERE intervention_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM interventions i WHERE i.id = releves.intervention_id AND i.km = releves.km AND i.date = releves.date
  );
  `,
  // Projections : coût estimé d'un entretien, et choix d'acheter la voiture en fin de location.
  `
  ALTER TABLE regles ADD COLUMN cout_centimes INTEGER CHECK (cout_centimes >= 0);
  ALTER TABLE recurrences ADD COLUMN option_levee INTEGER NOT NULL DEFAULT 0 CHECK (option_levee IN (0, 1));
  `,
  // Suivi des pneus, par paire. L'essieu actuel, la dépose et les kilomètres se calculent.
  `
  CREATE TABLE pneus (
    id INTEGER PRIMARY KEY,
    vehicule_id INTEGER NOT NULL REFERENCES vehicules(id),
    essieu TEXT NOT NULL CHECK (essieu IN ('avant', 'arriere')),
    marque TEXT NOT NULL DEFAULT '',
    dimension TEXT NOT NULL DEFAULT '',
    saison TEXT CHECK (saison IN ('ete', 'hiver', 'toutes_saisons')),
    pose TEXT NOT NULL,
    profondeur_neuve INTEGER CHECK (profondeur_neuve > 0),
    prix_centimes INTEGER CHECK (prix_centimes >= 0),
    intervention_id INTEGER REFERENCES interventions(id) ON DELETE SET NULL,
    note TEXT NOT NULL DEFAULT '',
    UNIQUE (vehicule_id, essieu, pose)
  ) STRICT;

  CREATE TABLE mesures_pneus (
    id INTEGER PRIMARY KEY,
    pneus_id INTEGER NOT NULL REFERENCES pneus(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    dixiemes INTEGER NOT NULL CHECK (dixiemes >= 0),
    UNIQUE (pneus_id, date)
  ) STRICT;
  `,
];
