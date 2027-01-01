import { FileDown, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { type DateISO, formaterDate, formaterDateCourte, formaterMois } from '../domaine/dates.ts';
import { formaterKm, formaterMontant } from '../domaine/nombres.ts';
import type { Regle, Vehicule } from '../partage/api.ts';
import { Crans, delai, ICONES, Kilometrage, limites, mensuel, type Ouvrir, PastilleStatut, Segments } from './commun.tsx';
import { CourbeKilometrage } from './Graphiques.tsx';
import { Journal } from './Journal.tsx';
import { Avenir } from './Avenir.tsx';
import { facturesADecrire, Pneus } from './Pneus.tsx';
import { Voiture } from './Voiture.tsx';

const ORDRE = { en_retard: 0, bientot: 1, a_jour: 2, a_renseigner: 3 };
type Onglet = 'entretien' | 'pneus' | 'avenir' | 'journal' | 'km' | 'contrats';

export function PageVehicule({ v, aujourdhui, ouvrir, relire }: {
  v: Vehicule; aujourdhui: DateISO; ouvrir: Ouvrir; relire: () => Promise<void>;
}) {
  const [onglet, setOnglet] = useState<Onglet>('entretien');
  const total = v.depenses.reduce((s, d) => s + d.centimes, 0);
  const aDecrire = facturesADecrire(v).length;
  // Une voiture louée se rend ou s'achète en fin de contrat : la question ne se pose que pour une voiture payée.
  const payee = !v.recurrences.some((r) => r.categorie === 'financement');
  return (
    <>
      <section className={`carte vitrine large ${v.code}`}>
        <div>
          <h2>{v.nom}</h2>
          <p className="discret">
            {v.version}, {v.energie === 'diesel' ? 'diesel' : 'électrique'}, {v.annee}
          </p>
          <p className={v.kmDuJour?.estime ? 'chiffre estimation' : 'chiffre'}>
            {v.kmDuJour ? `${v.kmDuJour.estime ? '≈ ' : ''}${formaterKm(v.kmDuJour.km)}` : 'Aucun relevé'}
          </p>
          <dl>
            <div>
              <dt>Première immatriculation</dt>
              <dd>{v.immatriculationPrecision === 'jour' ? formaterDate(v.immatriculationDate) : formaterMois(v.immatriculationDate)}</dd>
            </div>
            <div>
              <dt>Financement</dt>
              <dd>{v.financement || 'Non renseigné'}</dd>
            </div>
            <div>
              <dt>Total dépensé</dt>
              <dd>{formaterMontant(total)}</dd>
            </div>
          </dl>
          <div className="actions">
            <button type="button" onClick={() => ouvrir({ type: 'vehicule', v })}>
              <Pencil size={16} /> Modifier la voiture
            </button>
            <button type="button" onClick={() => ouvrir({ type: 'export', v })}>
              <FileDown size={16} /> Exporter en PDF
            </button>
          </div>
        </div>
        <Voiture code={v.code} />
      </section>

      <Segments
        nom="Rubriques" valeur={onglet} changer={setOnglet}
        choix={[
          ['entretien', 'Entretien'], ['pneus', aDecrire > 0 ? `Pneus (${aDecrire} à décrire)` : 'Pneus'], ['journal', 'Journal'], ['km', 'Kilométrage'],
          ['contrats', 'Contrats et garanties'], ...(payee ? [['avenir', 'Garder ou remplacer'] as const] : []),
        ]}
      />

      {onglet === 'entretien' && <Regles v={v} ouvrir={ouvrir} />}
      {onglet === 'pneus' && <Pneus v={v} ouvrir={ouvrir} relire={relire} />}
      {onglet === 'avenir' && payee && <Avenir v={v} aujourdhui={aujourdhui} ouvrir={ouvrir} />}
      {onglet === 'journal' && <Journal vehicules={[v]} aujourdhui={aujourdhui} ouvrir={ouvrir} />}
      {onglet === 'km' && (
        <section className="carte">
          <header>
            <div>
              <h2>Kilométrage</h2>
              <p className="discret">
                {v.rythme.origine === 'releves' ? 'Moyenne réelle' : 'Ton estimation'} : {formaterKm(v.rythme.kmParAn)} par an
              </p>
            </div>
            <button type="button" onClick={() => ouvrir({ type: 'releve', v })}>
              <Plus size={16} /> Relevé
            </button>
          </header>
          <CourbeKilometrage v={v} aujourdhui={aujourdhui} />
        </section>
      )}
      {onglet === 'contrats' && <Contrats v={v} ouvrir={ouvrir} />}
    </>
  );
}

function Regles({ v, ouvrir }: { v: Vehicule; ouvrir: Ouvrir }) {
  const regles = [...v.regles].sort(
    (a, b) => Number(b.active) - Number(a.active) || ORDRE[a.echeance.statut] - ORDRE[b.echeance.statut],
  );
  return (
    <section className="carte">
      <header>
        <h2>Règles d'entretien</h2>
        <p className="discret">Clique sur une ligne pour changer l'intervalle, reporter ou désactiver l'alerte.</p>
      </header>
      <ul className="lignes">
        {regles.map((r) => (
          <LigneRegle key={r.id} r={r} v={v} ouvrir={ouvrir} />
        ))}
      </ul>
    </section>
  );
}

function intervalle(r: Regle): string {
  if (r.parPneus) return "Échéance tirée de l'onglet Pneus";
  const parties = [
    r.intervalleKm !== null && `${formaterKm(r.intervalleKm)}${r.kmConfirme ? '' : ' (à confirmer)'}`,
    r.intervalleMois !== null && `${r.intervalleMois} mois${r.moisConfirme ? '' : ' (à confirmer)'}`,
  ].filter(Boolean);
  return parties.length ? `Tous les ${parties.join(' ou ')}` : 'Intervalle à confirmer dans le carnet constructeur';
}

function LigneRegle({ r, v, ouvrir }: { r: Regle; v: Vehicule; ouvrir: Ouvrir }) {
  const Icone = ICONES[r.type];
  const e = r.echeance;
  const datee = r.active && e.statut !== 'a_renseigner' ? e : null;
  return (
    <li className="avec-action">
      <button type="button" className={r.active ? 'ligne regle' : 'ligne regle inactive'} onClick={() => ouvrir({ type: 'regle', v, fiche: r })}>
        <span className="tuile">
          <Icone size={20} />
        </span>
        <span>
          <strong>{r.libelle}</strong>
          <small>{intervalle(r)}</small>
        </span>
        {r.active ? <PastilleStatut statut={e.statut} /> : <span className="statut">Désactivée</span>}
        <span>
          {r.derniere ? (
            <>
              {formaterDate(r.derniere.date)}
              <small>
                <Kilometrage km={r.derniere.km} estime={r.derniere.kmEstime} />
              </small>
            </>
          ) : (
            <small>{v.historiqueComplet ? 'Jamais réalisé' : 'Dernière date inconnue'}</small>
          )}
        </span>
        <span className="droite">
          {datee && (
            <>
              <strong>{delai(datee)}</strong>
              <small>
                {limites(datee)}
                {datee.reportee && ' (reportée)'}
              </small>
              <Crans part={datee.avancement} className={datee.statut} />
            </>
          )}
        </span>
      </button>
      <button type="button" onClick={() => ouvrir({ type: 'intervention', v, operation: r.type })}>
        Fait
      </button>
    </li>
  );
}

function Contrats({ v, ouvrir }: { v: Vehicule; ouvrir: Ouvrir }) {
  const loa = v.location;
  return (
    <div className="grille-2">
      <section className="carte">
        <header>
          <h2>Contrats</h2>
          <button type="button" onClick={() => ouvrir({ type: 'recurrence', v })}>
            <Plus size={16} /> Contrat
          </button>
        </header>
        {v.recurrences.length === 0 && <p className="vide">Ajoute ton assurance pour la compter dans les dépenses.</p>}
        <ul className="lignes">
          {v.recurrences.map((r) => (
            <li key={r.id}>
              <button type="button" className="ligne simple" onClick={() => ouvrir({ type: 'recurrence', v, fiche: r })}>
                <span>
                  <strong>{r.libelle}</strong>
                  <small>
                    {r.fin
                      ? `${formaterDateCourte(r.debut, false)} à ${formaterDateCourte(r.fin, false)}`
                      : `Depuis ${formaterDateCourte(r.debut, false)}`}
                  </small>
                  {r.categorie === 'financement' && r.optionAchatCentimes === null && r.fin && <small>Option d'achat à saisir</small>}
                </span>
                <span className="droite">
                  <strong>{formaterMontant(r.montantCentimes)}</strong>
                  <small>{mensuel(r.periodiciteMois)}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {loa?.kmContrat && loa.kmProjete !== null && (
          <div className="completion">
            <p>
              <strong>Kilométrage en fin de {loa.libelle}</strong>
              <span>
                ≈ {formaterKm(loa.kmProjete)} sur {formaterKm(loa.kmContrat)}
              </span>
            </p>
            <Crans part={loa.kmProjete / loa.kmContrat} className={loa.kmProjete > loa.kmContrat ? 'en_retard' : ''} />
          </div>
        )}
      </section>
      <section className="carte">
        <header>
          <h2>Garanties</h2>
          <button type="button" onClick={() => ouvrir({ type: 'garantie', v })}>
            <Plus size={16} /> Garantie
          </button>
        </header>
        {v.garanties.length === 0 && <p className="vide">Aucune garantie enregistrée.</p>}
        <ul className="lignes">
          {v.garanties.map((g) => (
            <li key={g.id}>
              <button type="button" className="ligne simple" onClick={() => ouvrir({ type: 'garantie', v, fiche: g })}>
                <span>
                  <strong>{g.nom}</strong>
                  {g.note && <small>{g.note}</small>}
                  {g.echeance.statut === 'bientot' && <small>Se termine bientôt</small>}
                  {g.echeance.statut === 'en_retard' && <small>Terminée</small>}
                </span>
                <span className="droite">
                  <strong>{formaterDateCourte(g.fin, v.immatriculationPrecision === 'jour')}</strong>
                  {g.limiteKm !== null && <small>ou {formaterKm(g.limiteKm)}</small>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
