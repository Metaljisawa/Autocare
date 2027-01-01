import { Pencil, Plus, RefreshCw, Ruler } from 'lucide-react';
import { useState } from 'react';
import { formaterDate, formaterDateCourte } from '../domaine/dates.ts';
import { formaterKm, formaterMontant, formaterNombre } from '../domaine/nombres.ts';
import { ESSIEUX, type Essieu, PROFONDEUR_LEGALE, profondeurConseillee, SAISONS } from '../domaine/pneus.ts';
import type { Intervention, Pneus as Paire, Vehicule } from '../partage/api.ts';
import { Crans, delai, Kilometrage, type Ouvrir, PastilleOrigine, PastilleStatut } from './commun.tsx';

const mm = (dixiemes: number): string => `${formaterNombre(dixiemes / 10, 1)} mm`;
const nomPaire = (p: Paire): string => p.marque || 'Marque à préciser';

/** Factures de pneus qui ne correspondent encore à aucune paire. */
export const facturesADecrire = (v: Vehicule): Intervention[] =>
  v.interventions.filter((i) =>
    i.operations.some((o) => o.type === 'pneus') && !v.pneus.some((p) => p.interventionId === i.id || p.pose === i.date));

export function Pneus({ v, ouvrir, relire }: { v: Vehicule; ouvrir: Ouvrir; relire: () => Promise<void> }) {
  const factures = facturesADecrire(v);
  const montee = (essieu: Essieu) => v.pneus.find((p) => p.essieuActuel === essieu);
  const remplacees = v.pneus.filter((p) => p.fin !== null);
  const montees = v.pneus.some((p) => p.essieuActuel !== null);
  return (
    <>
      {factures.length > 0 && (
        <section className="carte avertissement">
          <div>
            <h2>Factures de pneus à décrire</h2>
            <p className="discret">Vérifie la marque et la position. Tes anciens pneus servent à estimer la durée de vie des suivants.</p>
          </div>
          <ul className="lignes">
            {factures.map((i) => (
              <li key={i.id} className="avec-action facture">
                <span>
                  <strong>{i.description}</strong>
                  <small>
                    {formaterDate(i.date)}, <Kilometrage km={i.kmAffiche} estime={i.kmEstime} />
                    {i.totalCentimes !== null && `, ${formaterMontant(i.totalCentimes)}`}
                  </small>
                </span>
                <button type="button" onClick={() => ouvrir({ type: 'pneus', v, facture: i })}>Décrire</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="carte">
        <header>
          <div>
            <h2>Pneus montés</h2>
            <p className="discret">Minimum légal : {mm(PROFONDEUR_LEGALE)} de profondeur.</p>
          </div>
          <div className="actions">
            {montees && (
              <>
                <button type="button" onClick={() => ouvrir({ type: 'mesures', v })}>
                  <Ruler size={16} /> Mesurer l'usure
                </button>
                <button type="button" onClick={() => ouvrir({ type: 'intervention', v, operation: 'permutation_pneus' })}>
                  <RefreshCw size={16} /> Permuter
                </button>
              </>
            )}
            <button type="button" onClick={() => ouvrir({ type: 'pneus', v })}>
              <Plus size={16} /> Pneus
            </button>
          </div>
        </header>
        {!montees && v.historiqueComplet && (
          <div className="completion">
            <p className="vide">Aucun pneu décrit.</p>
            <button type="button" onClick={() => ouvrir({ type: 'pneus', v, origine: true })}>Décrire les pneus d'origine</button>
          </div>
        )}
        <div className="essieux">
          {(montees || !v.historiqueComplet) && (['avant', 'arriere'] as const).map((essieu) => {
            const p = montee(essieu);
            return p ? <Monte key={essieu} p={p} essieu={essieu} v={v} ouvrir={ouvrir} relire={relire} /> : (
              <article key={essieu} className="essieu">
                <h3>{ESSIEUX[essieu]}</h3>
                <p className="vide">Pneus inconnus.</p>
              </article>
            );
          })}
        </div>
      </section>

      {remplacees.length > 0 && (
        <section className="carte">
          <h2>Pneus remplacés</h2>
          <ul className="lignes">
            {remplacees.map((p) => (
              <li key={p.id}>
                <button type="button" className="ligne simple" onClick={() => ouvrir({ type: 'pneus', v, fiche: p })}>
                  <span>
                    <strong>{nomPaire(p)}</strong>
                    <small>{ESSIEUX[p.essieu]}, de {formaterDateCourte(p.pose, false)} à {formaterDateCourte(p.fin!, false)}</small>
                  </span>
                  <span className="droite">
                    <strong>{p.parcourus === null ? 'Distance inconnue' : `≈ ${formaterKm(p.parcourus)}`}</strong>
                    <small>parcourus</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Monte({ p, essieu, v, ouvrir, relire }: { p: Paire; essieu: Essieu; v: Vehicule; ouvrir: Ouvrir; relire: () => Promise<void> }) {
  const derniere = p.mesures[0];
  const e = p.echeance;
  const [aRetirer, setARetirer] = useState<number | null>(null);
  const conseillee = profondeurConseillee(p.saison);
  return (
    <article className="essieu">
      <header>
        <div>
          <h3>{ESSIEUX[essieu]}</h3>
          <p className="total">{nomPaire(p)}</p>
          <p className="discret">{[p.dimension, p.saison && SAISONS[p.saison]].filter(Boolean).join(', ')}</p>
        </div>
        <button type="button" className="rond" aria-label={`Modifier les pneus ${ESSIEUX[essieu].toLowerCase()}`} onClick={() => ouvrir({ type: 'pneus', v, fiche: p })}>
          <Pencil size={16} />
        </button>
      </header>
      <dl>
        <div>
          <dt>Posés</dt>
          <dd>{formaterDate(p.pose)}</dd>
          <dd className="discret"><Kilometrage km={p.kmPose} estime={p.kmPoseEstime} /></dd>
        </div>
        <div>
          <dt>Parcourus</dt>
          <dd>{p.parcourus === null ? 'Inconnu' : `≈ ${formaterKm(p.parcourus)}`}</dd>
        </div>
        <div>
          <dt>Profondeur</dt>
          <dd>{derniere ? mm(derniere.dixiemes) : 'À mesurer'}</dd>
          {derniere && <dd className="discret">le {formaterDate(derniere.date)}</dd>}
        </div>
      </dl>
      {derniere && derniere.dixiemes <= conseillee && (
        <p className="depasse">
          {derniere.dixiemes < PROFONDEUR_LEGALE
            ? 'Sous le minimum légal : à remplacer avant de rouler.'
            : `Remplacement conseillé dès ${mm(conseillee)}.`}
        </p>
      )}
      {e.statut === 'a_renseigner' ? (
        <p className="discret">Remplacement non estimé. Mesure l'usure deux fois, à au moins 1 000 km et 1 mm d'écart, ou décris la paire précédente.</p>
      ) : (
        <div className="completion">
          <p>
            <strong>
              {e.statut === 'en_retard' ? 'À remplacer' : `À remplacer vers ${formaterDateCourte(e.datePrevue, false)}`}
            </strong>
            <span>{e.kmLimite !== null && `≈ ${formaterKm(e.kmLimite)}`}</span>
          </p>
          <Crans part={e.avancement} className={e.statut} />
          <p>
            <span>{p.estimation?.detail}, {delai(e).toLowerCase()}</span>
            <PastilleStatut statut={e.statut} />
          </p>
          <p>
            <span>{p.prix ? `${formaterMontant(p.prix.valeur)} la paire` : 'Prix de remplacement à saisir'}</span>
            {p.prix && <PastilleOrigine origine={p.prix.origine} />}
          </p>
        </div>
      )}
      {p.mesures.length > 0 && (
        <details>
          <summary>{p.mesures.length} mesure{p.mesures.length > 1 ? 's' : ''} d'usure</summary>
          <ul className="mesures">
            {p.mesures.map((m) => (
              <li key={m.id}>
                {formaterDate(m.date)} <strong>{mm(m.dixiemes)}</strong>
                <button
                  type="button" className={aRetirer === m.id ? 'danger' : ''} aria-label={`Supprimer la mesure du ${formaterDate(m.date)}`}
                  onClick={async () => {
                    if (aRetirer !== m.id) return setARetirer(m.id);
                    await window.autocare.supprimer('mesure', m.id);
                    await relire();
                  }}
                >
                  {aRetirer === m.id ? 'Confirmer' : 'Supprimer'}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}
