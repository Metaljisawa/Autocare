import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { type DateISO, formaterDateCourte } from '../domaine/dates.ts';
import { formaterMontant } from '../domaine/nombres.ts';
import { CATEGORIES_DEPENSE, type CategorieDepense } from '../domaine/operations.ts';
import { estimerAnnee } from '../domaine/projection.ts';
import type { Vehicule } from '../partage/api.ts';
import { ChoixVoitures, Crans, libelleCategorie, mensuel, nomCourt, type Ouvrir, Segments } from './commun.tsx';
import { clesMois, HistogrammeDepenses } from './Graphiques.tsx';

const CATEGORIES = Object.keys(CATEGORIES_DEPENSE) as CategorieDepense[];

export function Budget({ vehicules, aujourdhui, ouvrir }: { vehicules: Vehicule[]; aujourdhui: DateISO; ouvrir: Ouvrir }) {
  const courante = Number(aujourdhui.slice(0, 4));
  const [annee, setAnnee] = useState(String(courante));
  const [code, setCode] = useState('');
  const choisies = vehicules.filter((v) => !code || v.code === code);
  const depenses = choisies.flatMap((v) => v.depenses).filter((d) => d.date.startsWith(annee));
  const estimations = choisies.map((v) => estimerAnnee(v, Number(annee), aujourdhui));
  const lignes = CATEGORIES.map((c) => {
    const budgets = choisies.flatMap((v) => v.budgets.filter((b) => b.annee === Number(annee) && b.categorie === c));
    return {
      c,
      prevu: budgets.length ? budgets.reduce((s, b) => s + b.centimes, 0) : null,
      reel: depenses.filter((d) => d.categorie === c).reduce((s, d) => s + d.centimes, 0),
      estime: estimations.reduce((s, e) => s + (e[c] ?? 0), 0),
    };
  }).filter((l) => l.prevu !== null || l.reel > 0 || l.estime > 0);
  const total = (cle: 'prevu' | 'reel' | 'estime') => lignes.reduce((s, l) => s + (l[cle] ?? 0), 0);
  const [prevu, reel, estime] = [total('prevu'), total('reel'), total('estime')];
  const aBudget = lignes.some((l) => l.prevu !== null);
  const passee = Number(annee) < courante;
  const sansBudget = choisies.filter((v) => !v.budgets.some((b) => b.annee === Number(annee)));

  return (
    <>
      <div className="barre-filtres">
        <Segments
          nom="Année" valeur={annee} changer={setAnnee}
          choix={[courante - 1, courante, courante + 1].map((a) => [String(a), String(a)] as const)}
        />
        <ChoixVoitures vehicules={vehicules} code={code} changer={setCode} />
      </div>

      <div className="grille-3-2">
        <section className="carte">
          <header>
            <h2>Dépensé en {annee}</h2>
            <div className="actions">
              {choisies.map((v) => (
                <button key={v.id} type="button" onClick={() => ouvrir({ type: 'budget', v, annee: Number(annee) })}>
                  <Pencil size={16} /> Budget {nomCourt(v)}
                </button>
              ))}
            </div>
          </header>
          <div>
            <p className="chiffre">{formaterMontant(reel)}</p>
            <p className="discret">
              {aBudget ? `sur ${formaterMontant(prevu)} prévus` : 'Aucun budget fixé pour cette année'}
              {!passee && `, environ ${formaterMontant(estime)} attendus à la fin de l'année`}
            </p>
          </div>
          {aBudget && prevu > 0 && <Crans part={reel / prevu} className={reel > prevu ? 'en_retard' : ''} />}
          {aBudget && sansBudget.length > 0 && <p className="discret">Sans budget : {sansBudget.map(nomCourt).join(', ')}.</p>}
          {!aBudget && !passee && (
            <p>Ouvre le budget d'une voiture : AutoCare peut le remplir avec ses prévisions, tu n'as plus qu'à ajuster.</p>
          )}
          <HistogrammeDepenses
            depenses={depenses} cles={clesMois(`${annee}-01-01`, 12)}
            repere={aBudget && prevu > 0 ? { centimes: prevu / 12, nom: 'Budget moyen par mois' } : undefined}
          />
        </section>

        <section className="carte">
          <header>
            <h2>Contrats</h2>
            <button type="button" onClick={() => ouvrir({ type: 'recurrence', v: choisies[0]! })}>
              <Plus size={16} /> Contrat
            </button>
          </header>
          <p className="discret">Les prélèvements sont comptés automatiquement à leur date.</p>
          <ul className="lignes">
            {choisies.flatMap((v) => v.recurrences.map((r) => (
              <li key={r.id}>
                <button type="button" className="ligne simple" onClick={() => ouvrir({ type: 'recurrence', v, fiche: r })}>
                  <span>
                    <strong>{r.libelle}</strong>
                    <small>{nomCourt(v)}{r.fin && `, jusqu'en ${formaterDateCourte(r.fin, false)}`}</small>
                  </span>
                  <span className="droite">
                    <strong>{formaterMontant(r.montantCentimes)}</strong>
                    <small>{mensuel(r.periodiciteMois)}</small>
                  </span>
                </button>
              </li>
            )))}
          </ul>
          {choisies.filter((v) => !v.recurrences.some((r) => r.categorie === 'assurance')).map((v) => (
            <button key={v.id} type="button" onClick={() => ouvrir({ type: 'recurrence', v, categorie: 'assurance' })}>
              <Plus size={16} /> Assurance {nomCourt(v)}
            </button>
          ))}
        </section>
      </div>

      <section className="carte">
        <h2>Prévu et réel par catégorie</h2>
        {lignes.length === 0 ? <p className="vide">Aucune dépense ni aucun budget pour {annee}.</p> : (
          <table className="tableau">
            <thead>
              <tr>
                <th>Catégorie</th>
                <th>Prévu</th>
                <th>Réel</th>
                <th>Reste</th>
                <th className="large">Consommé</th>
                {!passee && <th>Attendu sur l'année</th>}
              </tr>
            </thead>
            <tbody>
              {lignes.map((l) => {
                const reste = l.prevu === null ? null : l.prevu - l.reel;
                return (
                  <tr key={l.c}>
                    <th scope="row">{libelleCategorie(l.c, choisies)}</th>
                    <td>{l.prevu === null ? <small>Sans budget</small> : formaterMontant(l.prevu)}</td>
                    <td>{formaterMontant(l.reel)}</td>
                    <td className={reste !== null && reste < 0 ? 'depasse' : ''}>
                      {reste !== null && (reste < 0 ? `Dépassé de ${formaterMontant(-reste)}` : formaterMontant(reste))}
                    </td>
                    <td className="large">
                      {l.prevu !== null && l.prevu > 0 && <Crans part={l.reel / l.prevu} className={l.reel > l.prevu ? 'en_retard' : ''} />}
                    </td>
                    {!passee && <td>{formaterMontant(l.estime)}</td>}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td>{aBudget ? formaterMontant(prevu) : ''}</td>
                <td>{formaterMontant(reel)}</td>
                <td>{aBudget ? formaterMontant(prevu - reel) : ''}</td>
                <td className="large" />
                {!passee && <td>{formaterMontant(estime)}</td>}
              </tr>
            </tfoot>
          </table>
        )}
      </section>
    </>
  );
}
