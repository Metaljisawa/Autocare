import { ArrowRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { ajouterMois, formaterDate } from '../domaine/dates.ts';
import { formaterKm, formaterMontant } from '../domaine/nombres.ts';
import type { Etat, Vehicule } from '../partage/api.ts';
import { debutMois, projeter, provisionMensuelle } from '../domaine/projection.ts';
import { Alertes } from './Alertes.tsx';
import {
  Crans, delai, echeancesDatees, ICONES, IconeKm, limites, nomCourt, type Ouvrir, PastilleStatut, Segments,
} from './commun.tsx';
import { clesAnnees, clesMois, HistogrammeDepenses, Repartition } from './Graphiques.tsx';
import { Itineraire } from './Itineraire.tsx';
import { Voiture } from './Voiture.tsx';

export function Synthese({ etat, aller, ouvrir }: { etat: Etat; aller: (page: string) => void; ouvrir: Ouvrir }) {
  const { vehicules, aujourdhui } = etat;
  const [mode, setMode] = useState<'mois' | 'annee'>('annee');
  const [portee, setPortee] = useState<'annee' | 'tout'>('tout');
  const annee = aujourdhui.slice(0, 4);
  const depenses = vehicules.flatMap((v) => v.depenses);
  const deLAnnee = depenses.filter((d) => d.date.startsWith(annee));
  const total = deLAnnee.reduce((s, d) => s + d.centimes, 0);
  const precedente = String(Number(annee) - 1);
  const avant = depenses.filter((d) => d.date.startsWith(precedente)).reduce((s, d) => s + d.centimes, 0);
  const budgets = vehicules.map((v) => ({
    v,
    prevu: v.budgets.filter((b) => b.annee === Number(annee)).reduce((s, b) => s + b.centimes, 0),
    reel: v.depenses.filter((d) => d.date.startsWith(annee)).reduce((s, d) => s + d.centimes, 0),
  }));
  const provision = provisionMensuelle(vehicules.flatMap((v) => projeter(v, aujourdhui, 12)), etat.reserve.valeur);
  const datees = vehicules.flatMap(echeancesDatees).sort((a, b) => a.e.datePrevue.localeCompare(b.e.datePrevue));

  return (
    <>
      <div className="grille-2">
        {vehicules.map((v) => (
          <CarteVoiture key={v.id} v={v} aller={() => aller(v.code)} ouvrir={ouvrir} />
        ))}
      </div>

      <Alertes vehicules={vehicules} ouvrir={ouvrir} />

      <div className="grille-3-2">
        <section className="carte">
          <header>
            <h2>Dépenses {annee}</h2>
            <Segments nom="Période" valeur={mode} changer={setMode} choix={[['mois', '12 mois'], ['annee', 'Par année']]} />
          </header>
          <div>
            <p className="chiffre">{formaterMontant(total)}</p>
            <p className="discret">
              {formaterMontant(avant)} en {precedente}, les deux voitures ensemble
            </p>
          </div>
          <HistogrammeDepenses
            depenses={depenses}
            cles={mode === 'mois' ? clesMois(ajouterMois(debutMois(aujourdhui), -11), 12) : clesAnnees(depenses, Number(annee))}
          />
        </section>
        <section className="carte">
          <header>
            <h2>Répartition</h2>
            <Segments nom="Portée" valeur={portee} changer={setPortee} choix={[['annee', annee], ['tout', 'Tout']]} />
          </header>
          <Repartition depenses={portee === 'tout' ? depenses : deLAnnee} />
        </section>
      </div>

      <div className="grille-2">
        <section className="carte">
          <header>
            <h2>Budget {annee}</h2>
            <button type="button" className="rond" onClick={() => aller('budget')} aria-label="Ouvrir le budget">
              <ArrowRight size={18} />
            </button>
          </header>
          {budgets.map(({ v, prevu, reel }) => (
            <div key={v.id} className="completion">
              <p>
                <strong>{nomCourt(v)}</strong>
                <span>{prevu > 0 ? `${formaterMontant(reel)} sur ${formaterMontant(prevu)}` : `${formaterMontant(reel)}, sans budget`}</span>
              </p>
              {prevu > 0 ? <Crans part={reel / prevu} className={reel > prevu ? 'en_retard' : ''} /> : (
                <button type="button" onClick={() => ouvrir({ type: 'budget', v, annee: Number(annee) })}>Fixer un budget</button>
              )}
            </div>
          ))}
        </section>
        <section className="carte">
          <header>
            <h2>Provision conseillée</h2>
            <button type="button" className="rond" onClick={() => aller('projection')} aria-label="Ouvrir la projection">
              <ArrowRight size={18} />
            </button>
          </header>
          <div>
            <p className="chiffre">{formaterMontant(provision.total)}</p>
            <p className="discret">par mois pour les deux voitures, réserve de {etat.reserve.valeur} % comprise</p>
          </div>
          <p className="discret">
            {formaterMontant(provision.courantes)} de mensualités et d'énergie, {formaterMontant(provision.aMettreDeCote)} à mettre de côté pour
            l'entretien.
          </p>
        </section>
      </div>

      <section className="carte">
        <h2>Les 30 prochains mois</h2>
        <Itineraire vehicules={vehicules} aujourdhui={aujourdhui} ouvrir={ouvrir} />
      </section>

      <div className="grille-3-2">
        <section className="carte">
          <h2>Prochaines échéances</h2>
          {datees.length === 0 && <p className="vide">Ajoute un entretien ou importe ton historique pour calculer les échéances.</p>}
          <ul className="lignes">
            {datees.map(({ v, regle, e }) => {
              const Icone = ICONES[regle.type];
              return (
                <li key={regle.id}>
                  <button type="button" className="ligne echeance" onClick={() => ouvrir({ type: 'regle', v, fiche: regle })}>
                    <span className="tuile">
                      <Icone size={20} />
                    </span>
                    <span>
                      <strong>{regle.libelle}</strong>
                      <small>{nomCourt(v)}</small>
                    </span>
                    <PastilleStatut statut={e.statut} />
                    <span className="droite">
                      <strong>{delai(e)}</strong>
                      <small>{limites(e)}</small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
        <section className="carte">
          <h2>À compléter</h2>
          <p className="discret">Sans intervalle ou sans date connue, un entretien ne peut pas avoir d'alerte.</p>
          {vehicules.map((v) => {
            const actives = v.regles.filter((r) => r.active);
            const manquantes = actives.filter((r) => r.echeance.statut === 'a_renseigner');
            return (
              <div key={v.id} className="completion">
                <p>
                  <strong>{nomCourt(v)}</strong>
                  <span>
                    {actives.length - manquantes.length} sur {actives.length} suivis
                  </span>
                </p>
                <Crans part={actives.length ? 1 - manquantes.length / actives.length : 0} />
                {manquantes[0] && (
                  <button type="button" onClick={() => aller(v.code)}>
                    Compléter les règles
                  </button>
                )}
              </div>
            );
          })}
        </section>
      </div>
    </>
  );
}

function CarteVoiture({ v, aller, ouvrir }: { v: Vehicule; aller: () => void; ouvrir: Ouvrir }) {
  const prochaine = echeancesDatees(v)[0];
  const dernier = v.points.at(-1);
  const Icone = prochaine ? ICONES[prochaine.regle.type] : IconeKm;
  return (
    <section className={`carte vitrine ${v.code}`}>
      <header>
        <div>
          <h2>{v.nom}</h2>
          <p className="discret">{v.version}</p>
        </div>
        <button type="button" className="rond" onClick={aller} aria-label={`Ouvrir la fiche ${v.nom}`}>
          <ArrowRight size={18} />
        </button>
      </header>
      <Voiture code={v.code} />
      <div className="compteur">
        <span className="tuile">
          <IconeKm size={22} />
        </span>
        <div>
          <p className="discret">{v.kmDuJour?.estime ? "Kilométrage estimé aujourd'hui" : 'Kilométrage relevé'}</p>
          <p className={v.kmDuJour?.estime ? 'chiffre estimation' : 'chiffre'}>
            {v.kmDuJour ? `${v.kmDuJour.estime ? '≈ ' : ''}${formaterKm(v.kmDuJour.km)}` : 'Aucun relevé'}
          </p>
          {dernier && (
            <p className="discret">
              Dernier relevé : {formaterKm(dernier.km)} le {formaterDate(dernier.date)}
            </p>
          )}
        </div>
        <button type="button" className="rond principal" onClick={() => ouvrir({ type: 'releve', v })} aria-label={`Ajouter un relevé, ${nomCourt(v)}`}>
          <Plus size={20} />
        </button>
      </div>
      {prochaine ? (
        <button type="button" className={`prochaine ${prochaine.e.statut}`} onClick={() => ouvrir({ type: 'regle', v, fiche: prochaine.regle })}>
          <span className="tuile">
            <Icone size={20} />
          </span>
          <span className="corps">
            <span className="haut">
              <strong>{prochaine.regle.libelle}</strong>
              <strong>{delai(prochaine.e)}</strong>
            </span>
            <Crans part={prochaine.e.avancement} />
            <small>Au plus tard : {limites(prochaine.e)}</small>
          </span>
        </button>
      ) : (
        <p className="vide">Aucune échéance calculable pour le moment.</p>
      )}
    </section>
  );
}
