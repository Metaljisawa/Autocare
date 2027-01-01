import {
  BatteryCharging, BatteryFull, CircleGauge, ClipboardCheck, Cloud, CloudRain, Disc3, Droplet, Droplets, Fuel, Infinity as Courroie,
  Link, LifeBuoy, type LucideIcon, MoveVertical, Navigation, RefreshCw, Settings2, Snowflake, Square, Wind, Wrench,
} from 'lucide-react';
import { type ReactNode, type RefCallback, useCallback, useState } from 'react';
import { formaterDateCourte } from '../domaine/dates.ts';
import type { Echeance, Statut } from '../domaine/echeances.ts';
import type { Estimation, Origine } from '../domaine/energie.ts';
import { formaterKm } from '../domaine/nombres.ts';
import { CATEGORIES_DEPENSE, type CategorieDepense, type TypeOperation } from '../domaine/operations.ts';
import type { Intervention, Pneus, Regle, Saisies, Vehicule } from '../partage/api.ts';

/** Ce que l'on demande à saisir. Sans « fiche », c'est un ajout. */
export type Demande =
  | { type: 'releve'; v: Vehicule; fiche?: Vehicule['releves'][number] }
  | { type: 'intervention'; v: Vehicule; fiche?: Intervention; operation?: TypeOperation }
  | { type: 'energie'; v: Vehicule; fiche?: Vehicule['energies'][number] }
  | { type: 'depense'; v: Vehicule; fiche?: Vehicule['depensesPonctuelles'][number] }
  | { type: 'recurrence'; v: Vehicule; fiche?: Vehicule['recurrences'][number]; categorie?: Saisies['recurrence']['categorie'] }
  | { type: 'garantie'; v: Vehicule; fiche?: Vehicule['garanties'][number] }
  | { type: 'regle'; v: Vehicule; fiche: Regle }
  | { type: 'vehicule'; v: Vehicule }
  | { type: 'budget'; v: Vehicule; annee: number }
  | { type: 'hypotheses'; v: Vehicule }
  | { type: 'reserve'; v: Vehicule; reserve: Estimation }
  | { type: 'export'; v: Vehicule }
  | { type: 'pneus'; v: Vehicule; fiche?: Pneus; facture?: Intervention; origine?: boolean }
  | { type: 'mesures'; v: Vehicule }
  | { type: 'avenir'; v: Vehicule };
export type Ouvrir = (d: Demande) => void;

export const ICONES: Record<TypeOperation, LucideIcon> = {
  vidange: Droplet, revision: Settings2, filtre_huile: Droplet, filtre_air: Wind, filtre_habitacle: Wind, filtre_gazole: Fuel,
  liquide_frein: Droplets, liquide_refroidissement: Snowflake, refroidissement_batterie: Snowflake, freins: Disc3, pneus: LifeBuoy,
  permutation_pneus: RefreshCw, batterie_12v: BatteryCharging, courroie_accessoires: Courroie, distribution: Link, fap_egr: Cloud,
  soh_batterie: BatteryFull, essuie_glaces: CloudRain, lave_glace: Droplets, controle_technique: ClipboardCheck,
  suspension: MoveVertical, direction: Navigation, vitrage: Square, autre: Wrench,
};
export const IconeKm = CircleGauge;

export const STATUTS: Record<Statut, string> = {
  a_jour: 'À jour',
  bientot: 'Bientôt',
  en_retard: 'En retard',
  a_renseigner: 'À renseigner',
};

/** Le statut est toujours écrit : la couleur ne fait que l'appuyer. */
export const PastilleStatut = ({ statut }: { statut: Statut }) => <span className={`statut ${statut}`}>{STATUTS[statut]}</span>;

export const nomCourt = (v: Vehicule): string => (v.code === 'diesel' ? 'Diesel' : 'Électrique');

export type EcheanceDatee = Extract<Echeance, { datePrevue: string }>;

export function echeancesDatees(v: Vehicule) {
  return v.regles
    .flatMap((regle) => (!regle.active || regle.echeance.statut === 'a_renseigner' ? [] : [{ v, regle, e: regle.echeance }]))
    .sort((a, b) => a.e.datePrevue.localeCompare(b.e.datePrevue));
}

/** Entretiens proches ou en retard, garanties qui finissent, location qui dépasserait son kilométrage. */
export function alertes(v: Vehicule) {
  const garanties = v.garanties.flatMap((garantie) =>
    garantie.echeance.statut === 'bientot' ? [{ type: 'garantie' as const, v, garantie, e: garantie.echeance }] : []);
  const depasse = v.location?.kmContrat != null && v.location.kmProjete !== null && v.location.kmProjete > v.location.kmContrat;
  return [
    ...echeancesDatees(v).filter(({ e }) => e.statut !== 'a_jour').map((x) => ({ type: 'regle' as const, ...x })),
    ...garanties,
    ...(depasse ? [{ type: 'location' as const, v }] : []),
  ];
}

const ORIGINES: Record<Origine, string> = { saisi: 'Saisi par toi', historique: "Moyenne de l'historique", defaut: 'Hypothèse par défaut' };
export const PastilleOrigine = ({ origine }: { origine: Origine }) => <span className={`origine ${origine}`}>{ORIGINES[origine]}</span>;

export const mensuel = (mois: number): string => (mois === 1 ? 'par mois' : mois === 12 ? 'par an' : `tous les ${mois} mois`);

export function libelleCategorie(c: CategorieDepense, vehicules: Vehicule[]): string {
  const [seule] = vehicules;
  if (c === 'energie' && vehicules.length === 1) return seule!.energie === 'diesel' ? 'Carburant' : 'Recharge';
  return CATEGORIES_DEPENSE[c];
}

function duree(jours: number): string {
  const n = Math.abs(jours);
  if (n < 60) return `${n} jour${n > 1 ? 's' : ''}`;
  return n < 730 ? `${Math.round(n / 30.44)} mois` : `${(n / 365.25).toFixed(1).replace('.', ',')} ans`;
}

export function delai(e: EcheanceDatee): string {
  if (e.statut === 'en_retard') return e.joursRestants < 0 ? `En retard de ${duree(e.joursRestants)}` : 'Kilométrage dépassé';
  return e.joursRestants === 0 ? "Aujourd'hui" : `Dans ${duree(e.joursRestants)}`;
}

/** « 7 févr. 2027 ou 180 425 km », selon les limites connues. */
export const limites = (e: EcheanceDatee): string =>
  [e.dateLimite && formaterDateCourte(e.dateLimite, e.auJour || e.reportee), e.kmLimite !== null && formaterKm(e.kmLimite)]
    .filter(Boolean)
    .join(' ou ');

/** Largeur suivie d'un élément, même s'il n'apparaît qu'après le premier rendu. */
export function useLargeur<T extends Element>(): [RefCallback<T>, number] {
  const [largeur, setLargeur] = useState(0);
  const ref = useCallback((element: T | null) => {
    if (!element) return;
    setLargeur(element.getBoundingClientRect().width);
    const o = new ResizeObserver(([entree]) => entree && setLargeur(entree.contentRect.width));
    o.observe(element);
    return () => o.disconnect();
  }, []);
  return [ref, largeur];
}

export function Kilometrage({ km, estime }: { km: number | null; estime: boolean }) {
  if (km === null) return <span className="discret">Non renseigné</span>;
  return estime ? <span className="estime">≈ {formaterKm(km)}</span> : <>{formaterKm(km)}</>;
}

export function Crans({ part, className = '' }: { part: number; className?: string }) {
  return (
    <div className={`crans ${className}`} aria-hidden="true">
      <i style={{ width: `${Math.min(1, Math.max(0, part)) * 100}%` }} />
    </div>
  );
}

export function ChoixVoitures({ vehicules, code, changer }: { vehicules: Vehicule[]; code: string; changer: (c: string) => void }) {
  return <Segments nom="Voiture" valeur={code} changer={changer} choix={[['', 'Les deux'], ...vehicules.map((v) => [v.code, nomCourt(v)] as const)]} />;
}

export function Segments<T extends string>({ valeur, choix, changer, nom }: {
  valeur: T; choix: readonly (readonly [T, ReactNode])[]; changer: (v: T) => void; nom: string;
}) {
  return (
    <div className="segments" role="group" aria-label={nom}>
      {choix.map(([cle, libelle]) => (
        <button key={cle} type="button" aria-pressed={cle === valeur} onClick={() => changer(cle)}>
          {libelle}
        </button>
      ))}
    </div>
  );
}
