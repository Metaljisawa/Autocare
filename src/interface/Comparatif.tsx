import { Pencil } from 'lucide-react';
import { useState } from 'react';
import type { DateISO } from '../domaine/dates.ts';
import type { Estimation } from '../domaine/energie.ts';
import { formaterKm, formaterMontant } from '../domaine/nombres.ts';
import { type CoutAux100, coutsAux100 } from '../domaine/projection.ts';
import type { Vehicule } from '../partage/api.ts';
import { nomCourt, type Ouvrir, PastilleOrigine, Segments } from './commun.tsx';

const NIVEAUX = [
  ['energie', 'Énergie seule', 'Carburant ou électricité'],
  ['horsFinancement', 'Hors financement', 'Énergie, entretien, réparations, contrôle technique, assurance et autres frais'],
  ['total', 'Coût total', 'Avec la location, ou la perte de valeur de la voiture achetée'],
] as const;
const DISTANCES = ['5000', '10000', '15000', '20000'] as const;

export function Comparatif({ vehicules, aujourdhui, ouvrir }: { vehicules: Vehicule[]; aujourdhui: DateISO; ouvrir: Ouvrir }) {
  const [distance, setDistance] = useState<(typeof DISTANCES)[number]>('10000');
  const voitures = vehicules.flatMap((v) => {
    const c = coutsAux100(v, aujourdhui);
    return c ? [{ v, c }] : [];
  });
  if (voitures.length < 2) return <p className="carte vide">Il faut un kilométrage annuel pour les deux voitures afin de les comparer.</p>;
  const [a, b] = voitures as [(typeof voitures)[0], (typeof voitures)[0]];
  const max = Math.max(...voitures.flatMap(({ c }) => [c.energie, c.horsFinancement, c.total ?? 0]));
  const incomplet = voitures.some(({ c }) => c.manques.length > 0);
  const km = Number(distance);

  return (
    <>
      {incomplet && (
        <section className="carte avertissement">
          <h2>Comparaison encore incertaine</h2>
          <p className="discret">Ces données manquent. Les montants concernés reposent sur des hypothèses ou sont sous-estimés.</p>
          <ul>
            {voitures.filter(({ c }) => c.manques.length > 0).map(({ v, c }) => (
              <li key={v.id}>
                <strong>{nomCourt(v)}</strong> {c.manques.map((m, i) => (i === 0 ? m : m.charAt(0).toLowerCase() + m.slice(1))).join(', ')}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="carte">
        <h2>Coût aux 100 km</h2>
        <div className="niveaux">
          {NIVEAUX.map(([cle, titre, detail]) => (
            <div key={cle}>
              <div>
                <h3>{titre}</h3>
                <p className="discret">{detail}</p>
              </div>
              <div>
                {voitures.map(({ v, c }) => (
                  <Barre key={v.id} v={v} valeur={c[cle]} max={max} />
                ))}
                <p>{ecart(a, b, cle)}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="carte">
        <header>
          <h2>Énergie sur un an, à distance égale</h2>
          <Segments nom="Distance" valeur={distance} changer={setDistance} choix={DISTANCES.map((d) => [d, formaterKm(Number(d))] as const)} />
        </header>
        <div className="duel">
          {voitures.map(({ v, c }) => (
            <div key={v.id} className={v.code}>
              <p className="discret">{nomCourt(v)}</p>
              <p className="chiffre">{formaterMontant(Math.round((c.energie * km) / 100))}</p>
            </div>
          ))}
          <div>
            <p className="discret">Écart</p>
            <p className="chiffre">{formaterMontant(Math.round((Math.abs(a.c.energie - b.c.energie) * km) / 100))}</p>
          </div>
        </div>
      </section>

      <div className="grille-2">
        {voitures.map(({ v, c }) => (
          <section key={v.id} className="carte">
            <header>
              <h2>Base de calcul, {nomCourt(v)}</h2>
              <button type="button" onClick={() => ouvrir({ type: 'hypotheses', v })}>
                <Pencil size={16} /> Modifier
              </button>
            </header>
            <ul className="lignes bases">
              <Base nom="Consommation" e={v.hypotheses.consommation} unite={v.energie === 'diesel' ? 'L / 100 km' : 'kWh / 100 km'} decimales={1} />
              <Base nom="Prix" e={v.hypotheses.prixEnergie} unite={v.energie === 'diesel' ? '€ / L' : '€ / kWh'} decimales={3} />
              <li>
                <span>
                  <strong>Distance</strong>
                  <small>{v.rythme.origine === 'releves' ? 'Moyenne réelle de tes relevés' : 'Ton estimation annuelle'}</small>
                </span>
                <PastilleOrigine origine={v.rythme.origine === 'releves' ? 'historique' : 'saisi'} />
                <strong>{formaterKm(v.rythme.kmParAn)} / an</strong>
              </li>
              <li>
                <span>
                  <strong>Autres frais</strong>
                  <small>{c.base === 'reel' ? 'Dépenses réelles des 12 derniers mois' : 'Projection des 12 prochains mois'}</small>
                </span>
              </li>
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

function ecart(a: { v: Vehicule; c: CoutAux100 }, b: { v: Vehicule; c: CoutAux100 }, cle: (typeof NIVEAUX)[number][0]): string {
  const [x, y] = [a.c[cle], b.c[cle]];
  if (x === null || y === null) return 'Données insuffisantes pour comparer.';
  const [x2, y2] = [Math.round(x), Math.round(y)];
  if (x2 === y2) return 'Coût identique.';
  const gagnante = x2 < y2 ? a : b;
  return `${nomCourt(gagnante.v)} : ${formaterMontant(Math.abs(x2 - y2))} de moins aux 100 km.`;
}

function Barre({ v, valeur, max }: { v: Vehicule; valeur: number | null; max: number }) {
  return (
    <div className={`barre ${v.code}`}>
      <span>{nomCourt(v)}</span>
      {valeur === null ? <small>Perte de valeur inconnue</small> : (
        <>
          <i style={{ width: `${(valeur / max) * 100}%` }} />
          <strong>{formaterMontant(Math.round(valeur))}</strong>
        </>
      )}
    </div>
  );
}

function Base({ nom, e, unite, decimales }: { nom: string; e: Estimation; unite: string; decimales: number }) {
  return (
    <li>
      <span>
        <strong>{nom}</strong>
        <small>{e.detail}</small>
      </span>
      <PastilleOrigine origine={e.origine} />
      <strong>{(e.valeur / 1000).toLocaleString('fr-FR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales })} {unite}</strong>
    </li>
  );
}
