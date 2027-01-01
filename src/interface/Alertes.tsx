import { Gauge, ShieldAlert } from 'lucide-react';
import { formaterDateCourte } from '../domaine/dates.ts';
import { formaterKm } from '../domaine/nombres.ts';
import type { Vehicule } from '../partage/api.ts';
import { alertes, delai, ICONES, limites, nomCourt, type Ouvrir, PastilleStatut } from './commun.tsx';

/** Ce qui demande une action : entretiens proches ou en retard, fins de garantie, dépassement du contrat de location. */
export function Alertes({ vehicules, ouvrir }: { vehicules: Vehicule[]; ouvrir: Ouvrir }) {
  const liste = vehicules.flatMap(alertes);
  if (liste.length === 0) return null;
  return (
    <section className="carte alertes">
      <h2>À ne pas manquer</h2>
      <ul className="lignes">
        {liste.map((a) => {
          const Icone = a.type === 'regle' ? ICONES[a.regle.type] : a.type === 'garantie' ? ShieldAlert : Gauge;
          const loa = a.v.location;
          return (
            <li key={`${a.v.id}-${a.type}-${a.type === 'location' ? '' : a.type === 'regle' ? a.regle.id : a.garantie.id}`}>
              <button
                type="button" className="ligne echeance"
                onClick={() => {
                  if (a.type === 'regle') ouvrir({ type: 'regle', v: a.v, fiche: a.regle });
                  else if (a.type === 'garantie') ouvrir({ type: 'garantie', v: a.v, fiche: a.garantie });
                  else ouvrir({ type: 'releve', v: a.v });
                }}
              >
                <span className="tuile">
                  <Icone size={20} />
                </span>
                <span>
                  <strong>{a.type === 'regle' ? a.regle.libelle : a.type === 'garantie' ? `Fin de garantie : ${a.garantie.nom}` : `Kilométrage de la ${loa!.libelle}`}</strong>
                  <small>{nomCourt(a.v)}</small>
                </span>
                {a.type === 'location' ? <span className="statut bientot">Dépassement prévu</span> : <PastilleStatut statut={a.e.statut} />}
                <span className="droite">
                  <strong>{a.type === 'location' ? `≈ ${formaterKm(loa!.kmProjete!)}` : delai(a.e)}</strong>
                  <small>
                    {a.type === 'location' ? `pour ${formaterKm(loa!.kmContrat!)} en ${formaterDateCourte(loa!.fin, false)}` : limites(a.e)}
                  </small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
