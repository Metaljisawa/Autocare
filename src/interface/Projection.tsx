import { FileText, Fuel, Pencil, Plus, Zap } from 'lucide-react';
import { useState } from 'react';
import { ajouterMois, formaterDateCourte, formaterMois } from '../domaine/dates.ts';
import { formaterMontant } from '../domaine/nombres.ts';
import { debutMois, enDepenses, type Poste, projeter, provisionMensuelle, totalPoste, totalPostes } from '../domaine/projection.ts';
import type { Etat, Vehicule } from '../partage/api.ts';
import { ChoixVoitures, ICONES, nomCourt, type Ouvrir, PastilleOrigine, Segments } from './commun.tsx';
import { clesMois, HistogrammeDepenses } from './Graphiques.tsx';

export function Projection({ etat, ouvrir, aller }: { etat: Etat; ouvrir: Ouvrir; aller: (page: string) => void }) {
  const { vehicules, aujourdhui, reserve } = etat;
  const [duree, setDuree] = useState<'12' | '36'>('12');
  const [code, setCode] = useState('');
  const choisies = vehicules.filter((v) => !code || v.code === code);
  const debut = debutMois(aujourdhui);
  const n = Number(duree);
  const projections = choisies.map((v) => ({ v, postes: projeter(v, aujourdhui, n) }));
  const postes = projections.flatMap((p) => p.postes);
  const depenses = enDepenses(postes);
  const provision = provisionMensuelle(choisies.flatMap((v) => projeter(v, aujourdhui, 12)), reserve.valeur);
  const annees = Array.from({ length: n / 12 }, (_, i) => {
    const [de, a] = [ajouterMois(debut, i * 12), ajouterMois(debut, (i + 1) * 12)];
    return { de, fin: ajouterMois(de, 11), total: depenses.filter((d) => d.date >= de && d.date < a).reduce((s, d) => s + d.centimes, 0) };
  });

  return (
    <>
      <div className="barre-filtres">
        <Segments nom="Durée" valeur={duree} changer={setDuree} choix={[['12', '12 mois'], ['36', '3 ans']]} />
        <ChoixVoitures vehicules={vehicules} code={code} changer={setCode} />
      </div>

      <div className="grille-3-2">
        <section className="carte">
          <h2>Dépenses à venir</h2>
          <div>
            <p className="chiffre">≈ {formaterMontant(totalPostes(postes))}</p>
            <p className="discret">de {formaterMois(debut)} à {formaterMois(ajouterMois(debut, n - 1))}</p>
          </div>
          <HistogrammeDepenses depenses={depenses} cles={clesMois(debut, n)} />
          {annees.length > 1 && (
            <ul className="annees">
              {annees.map((a) => (
                <li key={a.de}>
                  <small>{formaterDateCourte(a.de, false)} à {formaterDateCourte(a.fin, false)}</small>
                  <strong>{formaterMontant(a.total)}</strong>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="carte provision">
          <h2>Provision conseillée</h2>
          <div>
            <p className="chiffre">{formaterMontant(provision.total)}</p>
            <p className="discret">par mois, pour couvrir les 12 prochains mois</p>
          </div>
          <dl>
            <div>
              <dt>Mensualités et énergie</dt>
              <dd>{formaterMontant(provision.courantes)}</dd>
            </div>
            <div>
              <dt>À mettre de côté pour l'entretien et les échéances</dt>
              <dd>{formaterMontant(provision.aMettreDeCote)}</dd>
            </div>
            <div>
              <dt>
                Réserve pour imprévus, {reserve.valeur} % <PastilleOrigine origine={reserve.origine} />
              </dt>
              <dd>{formaterMontant(provision.reserve)}</dd>
            </div>
          </dl>
          <div className="actions">
            <button type="button" onClick={() => ouvrir({ type: 'reserve', v: choisies[0]!, reserve })}>
              <Pencil size={16} /> Changer la réserve
            </button>
          </div>
        </section>
      </div>

      {projections.map(({ v, postes: siens }) => (
        <Sources key={v.id} v={v} postes={siens} ouvrir={ouvrir} aller={aller} />
      ))}
    </>
  );
}

function Sources({ v, postes, ouvrir, aller }: { v: Vehicule; postes: Poste[]; ouvrir: Ouvrir; aller: (page: string) => void }) {
  const ignorees = v.regles.filter((r) => r.active && r.echeance.statut === 'a_renseigner').length;
  const sansAssurance = !v.recurrences.some((r) => r.categorie === 'assurance');
  const finLoa = postes.some((p) => p.categorie === 'financement') && v.recurrences.find((r) => r.categorie === 'financement' && r.fin && !r.optionLevee);
  const modifier = (p: Poste) => {
    const { source } = p;
    if (source.type === 'hypotheses') return ouvrir({ type: 'hypotheses', v });
    if (source.type === 'recurrence') return ouvrir({ type: 'recurrence', v, fiche: v.recurrences.find((r) => r.id === source.id)! });
    if (source.type === 'pneus') return ouvrir({ type: 'pneus', v, fiche: v.pneus.find((x) => x.id === source.id)! });
    ouvrir({ type: 'regle', v, fiche: v.regles.find((r) => r.id === source.id)! });
  };
  return (
    <section className="carte">
      <header>
        <div>
          <h2>{nomCourt(v)}</h2>
          <p className="discret">Clique sur un montant pour le modifier.</p>
        </div>
        <p className="total">{formaterMontant(totalPostes(postes))}</p>
      </header>
      <ul className="lignes">
        {[...postes].sort((a, b) => totalPoste(b) - totalPoste(a)).map((p) => {
          const regle = p.source.type === 'regle' ? v.regles.find((r) => r.id === (p.source as { id: number }).id) : undefined;
          const Icone = p.source.type === 'pneus' ? ICONES.pneus : regle ? ICONES[regle.type] : p.source.type === 'recurrence' ? FileText : v.energie === 'diesel' ? Fuel : Zap;
          const dates = p.montants.map((m) => formaterDateCourte(m.date, false));
          return (
            <li key={p.cle}>
              <button type="button" className="ligne poste" onClick={() => modifier(p)}>
                <span className="tuile">
                  <Icone size={20} />
                </span>
                <span>
                  <strong>{p.libelle}</strong>
                  <small>{p.detail}</small>
                </span>
                {p.origine ? <PastilleOrigine origine={p.origine} /> : <span className="statut bientot">Coût à saisir</span>}
                <span className="droite">
                  <strong>{p.origine ? formaterMontant(totalPoste(p)) : 'Non compté'}</strong>
                  <small>{p.courant || dates.length > 3 ? `${dates.length} mois` : [...new Set(dates)].join(', ')}</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {(ignorees > 0 || sansAssurance || finLoa) && (
        <div className="manques">
          <h3>Non compté dans ces montants</h3>
          <ul>
            {sansAssurance && (
              <li>
                L'assurance n'est pas saisie.
                <button type="button" onClick={() => ouvrir({ type: 'recurrence', v, categorie: 'assurance' })}>
                  <Plus size={16} /> Assurance
                </button>
              </li>
            )}
            {ignorees > 0 && (
              <li>
                {ignorees} entretien{ignorees > 1 ? 's' : ''} sans intervalle ou sans date connue.
                <button type="button" onClick={() => aller(v.code)}>Compléter</button>
              </li>
            )}
            {finLoa && (
              <li>
                Après {formaterDateCourte(finLoa.fin!, false)}, ni l'achat de la voiture ni un nouveau contrat.
                <button type="button" onClick={() => ouvrir({ type: 'recurrence', v, fiche: finLoa })}>Prévoir l'achat</button>
              </li>
            )}
          </ul>
        </div>
      )}
    </section>
  );
}
