import { FileText } from 'lucide-react';
import { ajouterMois, type DateISO, formaterDateCourte, joursEntre } from '../domaine/dates.ts';
import type { Statut } from '../domaine/echeances.ts';
import type { TypeOperation } from '../domaine/operations.ts';
import type { Regle, Vehicule } from '../partage/api.ts';
import { echeancesDatees, ICONES, nomCourt, type Ouvrir, STATUTS, useLargeur } from './commun.tsx';

const MOIS_VISIBLES = 30;
const LARGEUR = 148;
/** Débord permis à gauche, sous le nom de la voiture, pour garder l'étiquette sous son repère. */
const DEBORD = 60;

interface Etape {
  cle: string;
  titre: string;
  date: DateISO;
  auJour: boolean;
  statut: Statut | null;
  type: TypeOperation | null;
  regle: Regle | null;
}

function etapes(v: Vehicule, fin: DateISO): Etape[] {
  const liste: Etape[] = echeancesDatees(v).map(({ regle, e }) => ({
    cle: `r${regle.id}`, titre: regle.libelle.replace(' et filtre à huile', ''), date: e.datePrevue,
    auJour: e.auJour && e.limitant === 'date', statut: e.statut, type: regle.type, regle,
  }));
  if (v.location) {
    liste.push({ cle: 'loa', titre: `Fin de la ${v.location.libelle}`, date: v.location.fin, auJour: false, statut: null, type: null, regle: null });
  }
  return liste.filter((b) => b.date <= fin).sort((a, b) => a.date.localeCompare(b.date));
}

/** Écarte les étiquettes qui se chevauchent sans les faire sortir de la ligne. */
function placer(vises: number[], largeur: number): number[] {
  const x = vises.map((v) => Math.min(Math.max(v - LARGEUR / 2, -DEBORD), largeur - LARGEUR));
  for (let i = 1; i < x.length; i++) x[i] = Math.max(x[i]!, x[i - 1]! + LARGEUR);
  for (let i = x.length - 1; i >= 0; i--) {
    x[i] = Math.min(x[i]!, i === x.length - 1 ? largeur - LARGEUR : x[i + 1]! - LARGEUR);
  }
  return x;
}

/** Les 30 prochains mois, vus comme le trajet de chaque voiture. */
export function Itineraire({ vehicules, aujourdhui, ouvrir }: { vehicules: Vehicule[]; aujourdhui: DateISO; ouvrir: Ouvrir }) {
  const fin = ajouterMois(aujourdhui, MOIS_VISIBLES);
  const duree = joursEntre(aujourdhui, fin);
  const part = (d: DateISO) => Math.min(1, Math.max(0, joursEntre(aujourdhui, d) / duree));
  const reperes: DateISO[] = [];
  for (let d = `${aujourdhui.slice(0, 4)}-01-01`; d < fin; d = ajouterMois(d, 6)) {
    if (part(d) > 0.08 && part(d) < 0.96) reperes.push(d);
  }
  return (
    <div className="itineraire">
      {vehicules.map((v) => (
        <Trajet key={v.id} v={v} liste={etapes(v, fin)} part={part} ouvrir={ouvrir} />
      ))}
      <div className="reperes" aria-hidden="true">
        <span style={{ left: 0, transform: 'none' }}>Aujourd'hui</span>
        {reperes.map((d) => (
          <span key={d} style={{ left: `${part(d) * 100}%` }}>
            {formaterDateCourte(d, false)}
          </span>
        ))}
      </div>
    </div>
  );
}

function Trajet({ v, liste, part, ouvrir }: { v: Vehicule; liste: Etape[]; part: (d: DateISO) => number; ouvrir: Ouvrir }) {
  const [ref, largeur] = useLargeur<HTMLOListElement>();
  const vises = liste.map((b) => part(b.date) * largeur);
  const x = placer(vises, largeur);
  return (
    <div className={`trajet ${v.code}`}>
      <h3>{nomCourt(v)}</h3>
      <ol ref={ref}>
        {largeur > 0 && liste.map((b, i) => {
          const Icone = b.type ? ICONES[b.type] : FileText;
          const centre = Math.min(Math.max(vises[i]!, 17), largeur - 17);
          return (
            <li key={b.cle}>
              <span className={`repere ${b.statut ?? ''}`} style={{ left: centre }}>
                <Icone size={16} />
              </span>
              <button
                type="button" style={{ left: x[i], width: LARGEUR }} disabled={!b.regle}
                className={x[i] === largeur - LARGEUR ? 'fin' : ''}
                onClick={() => b.regle && ouvrir({ type: 'regle', v, fiche: b.regle })}
              >
                <strong>{b.titre}</strong>
                <span>
                  {formaterDateCourte(b.date, b.auJour)}
                  {b.statut && b.statut !== 'a_jour' && `, ${STATUTS[b.statut].toLowerCase()}`}
                </span>
              </button>
            </li>
          );
        })}
        {liste.length === 0 && <li className="vide">Aucune échéance datée sur cette période.</li>}
      </ol>
    </div>
  );
}
