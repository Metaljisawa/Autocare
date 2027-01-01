import { type DateISO, depuisSerieExcel, formaterDate } from '../domaine/dates.ts';
import { incoherence } from '../domaine/kilometrage.ts';
import { versCentimes } from '../domaine/nombres.ts';
import { categorieOperation, reconnaitreOperations, type TypeOperation } from '../domaine/operations.ts';
import type { BilanImport } from '../partage/api.ts';
import { type Base, transaction } from './base.ts';
import { pointsKm } from './lecture.ts';
import { type Cellule, type Feuille, lireClasseur } from './xlsx.ts';

const FEUILLE_CONTROLES = 'Contrôles techniques';
const FEUILLE_ENTRETIENS = 'Entretiens';

const normaliser = (s: Cellule | undefined): string =>
  String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

const estVide = (c: Cellule | undefined): c is null | undefined => c == null || normaliser(c) === 'n/a';

type Ligne = Record<string, Cellule | undefined>;

/** Repère la ligne d'en-tête, puis renvoie les lignes de données indexées par titre de colonne. */
function tableau(feuille: Feuille, titres: string[]): Ligne[] {
  const debut = feuille.lignes.findIndex((l) => {
    const presents = [...l.values()].map(normaliser);
    return titres.every((t) => presents.includes(t));
  });
  if (debut < 0) throw new Error(`Colonnes attendues introuvables dans la feuille « ${feuille.nom} ».`);
  const entetes = [...feuille.lignes[debut]!].map(([colonne, titre]) => [colonne, normaliser(titre)] as const);
  return feuille.lignes
    .slice(debut + 1)
    .map((l) => Object.fromEntries(entetes.map(([colonne, titre]) => [titre, l.get(colonne)])));
}

/** Reprend l'historique de la voiture diesel. Tout est importé, ou rien ne l'est. */
export function importerExcel(base: Base, octets: Uint8Array): BilanImport {
  if (importFait(base)) throw new Error('L’historique Excel a déjà été repris.');
  const feuilles = lireClasseur(octets);
  const trouver = (nom: string): Feuille => {
    const f = feuilles.find((x) => normaliser(x.nom) === normaliser(nom));
    if (!f) throw new Error(`La feuille « ${nom} » est introuvable dans ce fichier.`);
    return f;
  };
  const controles = tableau(trouver(FEUILLE_CONTROLES), ['date', 'kilometrage']);
  const entretiens = tableau(trouver(FEUILLE_ENTRETIENS), ['date', 'nature', 'prix', 'kilometrage']);

  return transaction(base, () => {
    const vehiculeId = Number(base.prepare("SELECT id FROM vehicules WHERE code = 'diesel'").get()!.id);
    const bilan: BilanImport = {
      interventions: 0,
      releves: 0,
      totalCentimes: 0,
      lignesVides: 0,
      feuillesIgnorees: feuilles
        .map((f) => f.nom)
        .filter((n) => ![FEUILLE_CONTROLES, FEUILLE_ENTRETIENS].some((a) => normaliser(a) === normaliser(n))),
      avertissements: [],
    };

    const lireDate = (l: Ligne, feuille: string): DateISO | null => {
      if (typeof l.date === 'number' && l.date > 0) return depuisSerieExcel(l.date);
      bilan.avertissements.push(`${feuille} : une ligne sans date lisible n’a pas été reprise.`);
      return null;
    };
    const lireNombre = (c: Cellule | undefined, quoi: string, date: DateISO): number | null => {
      if (estVide(c)) return null;
      if (typeof c === 'number' && c >= 0) return c;
      bilan.avertissements.push(`${formaterDate(date)} : ${quoi} illisible (« ${c} »), laissé vide.`);
      return null;
    };

    /** Rend le kilométrage s'il est cohérent avec les autres, sinon le signale et l'écarte. */
    const verifierKm = (date: DateISO, km: number | null): number | null => {
      if (km === null) return null;
      const connus = pointsKm(base, vehiculeId);
      const probleme = incoherence(connus, { date, km });
      if (probleme) {
        bilan.avertissements.push(`${formaterDate(date)} : kilométrage ${km} non repris. ${probleme}`);
        return null;
      }
      if (!connus.some((r) => r.date === date)) bilan.releves++;
      return km;
    };

    const ajouterIntervention = (
      date: DateISO, kmLu: number | null, description: string, types: TypeOperation[], total: number | null, notes: string,
    ): void => {
      if (total !== null) bilan.totalCentimes += total;
      const km = verifierKm(date, kmLu);
      // Le contrôle technique préchargé au premier lancement est complété, pas dupliqué.
      const existante = types.includes('controle_technique')
        ? base.prepare(
            `SELECT i.id FROM interventions i JOIN operations o ON o.intervention_id = i.id
             WHERE i.vehicule_id = ? AND i.date = ? AND o.type = 'controle_technique'`,
          ).get(vehiculeId, date)
        : undefined;
      let id: number;
      if (existante) {
        id = Number(existante.id);
        base.prepare(
          `UPDATE interventions SET km = coalesce(km, ?), total_centimes = coalesce(total_centimes, ?),
             notes = CASE WHEN notes = '' THEN ? ELSE notes END WHERE id = ?`,
        ).run(km, total, notes, id);
      } else {
        id = Number(
          base.prepare(
            `INSERT INTO interventions (vehicule_id, date, km, description, total_centimes, notes, origine)
             VALUES (?, ?, ?, ?, ?, ?, 'excel')`,
          ).run(vehiculeId, date, km, description, total, notes).lastInsertRowid,
        );
        for (const t of types) {
          base.prepare('INSERT INTO operations (intervention_id, type, categorie) VALUES (?, ?, ?)')
            .run(id, t, categorieOperation(t));
        }
      }
      bilan.interventions++;
    };

    const lireKm = (l: Ligne, date: DateISO): number | null => {
      const km = lireNombre(l.kilometrage, 'kilométrage', date);
      return km === null ? null : Math.round(km);
    };

    for (const l of controles) {
      const details = ['passe', 'defaut majeur', 'defaut mineur', 'kilometrage'].map((c) => l[c]);
      if (details.every((c) => c == null)) {
        bilan.lignesVides++;
        continue;
      }
      const date = lireDate(l, FEUILLE_CONTROLES);
      if (!date) continue;
      const notes = [
        ['Défauts majeurs', l['defaut majeur']],
        ['Défauts mineurs', l['defaut mineur']],
        ['Passé', l.passe],
      ].filter(([, v]) => !estVide(v)).map(([t, v]) => `${t} : ${v}`).join('\n');
      ajouterIntervention(date, lireKm(l, date), 'Contrôle technique', ['controle_technique'], null, notes);
    }

    for (const l of entretiens) {
      if ([l.nature, l.prix, l.kilometrage].every((c) => c == null)) {
        bilan.lignesVides++;
        continue;
      }
      const date = lireDate(l, FEUILLE_ENTRETIENS);
      if (!date) continue;
      const km = lireKm(l, date);
      const prix = lireNombre(l.prix, 'prix', date);
      if (estVide(l.nature) && prix === null) {
        const releve = verifierKm(date, km);
        if (releve !== null) {
          base.prepare(
            `INSERT INTO releves (vehicule_id, date, km, origine) VALUES (?, ?, ?, 'excel')
             ON CONFLICT (vehicule_id, date) DO NOTHING`,
          ).run(vehiculeId, date, releve);
        }
        continue;
      }
      const nature = estVide(l.nature) ? 'Nature non précisée' : String(l.nature);
      ajouterIntervention(date, km, nature, reconnaitreOperations(nature), prix === null ? null : versCentimes(prix), '');
    }

    base.prepare("INSERT INTO parametres (cle, valeur, origine) VALUES ('import_excel', ?, 'systeme')")
      .run(new Date().toISOString());
    return bilan;
  });
}

export const importFait = (base: Base): boolean =>
  base.prepare("SELECT 1 FROM parametres WHERE cle = 'import_excel'").get() !== undefined;
