import {
  Car, ChartColumn, CircleGauge, FileSpreadsheet, Fuel, LayoutDashboard, List, Plus, Receipt, Scale, Settings, TrendingUp, Wrench, X, Zap,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formaterMontant } from '../domaine/nombres.ts';
import type { BilanImport, Etat } from '../partage/api.ts';
import { Budget } from './Budget.tsx';
import { alertes, type Demande, nomCourt } from './commun.tsx';
import { Comparatif } from './Comparatif.tsx';
import { Formulaire } from './Formulaires.tsx';
import { Journal } from './Journal.tsx';
import { PageVehicule } from './PageVehicule.tsx';
import { Projection } from './Projection.tsx';
import { Reglages, type Theme } from './Reglages.tsx';
import { Synthese } from './Synthese.tsx';

const messageErreur = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const themeInitial = (): Theme => (localStorage.getItem('theme') === 'clair' ? 'clair' : 'sombre');

type Avis = { genre: 'succes' | 'erreur'; texte: string; details?: string[] };

function resumer(b: BilanImport): Avis {
  const vides = b.lignesVides > 0 ? ` ${b.lignesVides} lignes vides ignorées.` : '';
  const ignorees = b.feuillesIgnorees.length > 0 ? ` Non repris : ${b.feuillesIgnorees.join(', ')}.` : '';
  return {
    genre: 'succes',
    texte: `Historique repris : ${b.interventions} entretiens et contrôles, ${formaterMontant(b.totalCentimes)}.${vides}${ignorees}`,
    details: b.avertissements,
  };
}

export function App() {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [page, setPage] = useState('synthese');
  const [demande, setDemande] = useState<Demande | null>(null);
  const [menu, setMenu] = useState(false);
  const [avis, setAvis] = useState<Avis | null>(null);
  const [theme, setTheme] = useState(themeInitial);
  const contenu = useRef<HTMLElement>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('theme', theme);
  }, [theme]);

  const relire = useCallback(async () => {
    try {
      setEtat(await window.autocare.lireEtat());
    } catch (e) {
      setAvis({ genre: 'erreur', texte: messageErreur(e) });
    }
  }, []);

  // Relit au retour sur la fenêtre : la date et les estimations changent si l'application reste ouverte.
  useEffect(() => {
    void relire();
    const auRetour = () => void relire();
    window.addEventListener('focus', auRetour);
    return () => window.removeEventListener('focus', auRetour);
  }, [relire]);

  useEffect(() => {
    if (avis?.genre !== 'succes' || avis.details?.length) return;
    const t = setTimeout(() => setAvis(null), 6000);
    return () => clearTimeout(t);
  }, [avis]);

  useEffect(() => {
    if (!menu) return;
    const fermer = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as Element).closest('.ajouter')) setMenu(false);
    };
    document.addEventListener('mousedown', fermer);
    document.addEventListener('keydown', fermer);
    return () => {
      document.removeEventListener('mousedown', fermer);
      document.removeEventListener('keydown', fermer);
    };
  }, [menu]);

  function aller(vers: string) {
    setPage(vers);
    contenu.current?.scrollTo(0, 0);
  }

  async function executer(action: () => Promise<string | null>) {
    try {
      const texte = await action();
      if (texte) setAvis({ genre: 'succes', texte });
      await relire();
    } catch (e) {
      setAvis({ genre: 'erreur', texte: messageErreur(e) });
      await relire();
    }
  }

  async function importer() {
    try {
      const bilan = await window.autocare.importerExcel();
      if (bilan) setAvis(resumer(bilan));
      await relire();
    } catch (e) {
      setAvis({ genre: 'erreur', texte: messageErreur(e) });
    }
  }

  if (!etat) return avis ? <p className="avis erreur" role="alert">{avis.texte}</p> : null;

  const { vehicules, aujourdhui } = etat;
  const vehicule = vehicules.find((v) => v.code === page);
  const courant = vehicule ?? vehicules[0]!;
  const pages = [
    { cle: 'synthese', nom: 'Synthèse', Icone: LayoutDashboard, alertes: 0 },
    ...vehicules.map((v) => ({ cle: v.code, nom: nomCourt(v), Icone: v.energie === 'electrique' ? Zap : Car, alertes: alertes(v).length })),
    { cle: 'journal', nom: 'Journal', Icone: List, alertes: 0 },
    { cle: 'budget', nom: 'Budget', Icone: ChartColumn, alertes: 0 },
    { cle: 'projection', nom: 'Projection', Icone: TrendingUp, alertes: 0 },
    { cle: 'comparatif', nom: 'Comparatif', Icone: Scale, alertes: 0 },
    { cle: 'reglages', nom: 'Réglages', Icone: Settings, alertes: 0 },
  ];
  const electrique = courant.energie === 'electrique';
  const ajouts = [
    { type: 'releve', nom: 'Relevé kilométrique', Icone: CircleGauge },
    { type: 'intervention', nom: 'Entretien ou réparation', Icone: Wrench },
    { type: 'energie', nom: vehicule ? (electrique ? 'Recharge' : 'Plein') : 'Plein ou recharge', Icone: vehicule && electrique ? Zap : Fuel },
    { type: 'depense', nom: 'Autre dépense', Icone: Receipt },
  ] as const;

  return (
    <div className="application">
      <aside>
        <p className="marque-app">
          <span aria-hidden="true"><CircleGauge size={20} /></span> AutoCare
        </p>
        <nav aria-label="Pages">
          {pages.map((p) => (
            <button key={p.cle} type="button" aria-current={page === p.cle ? 'page' : undefined} onClick={() => aller(p.cle)}>
              <p.Icone size={20} /> <span>{p.nom}</span>
              {p.alertes > 0 && <b aria-label={`${p.alertes} alertes`}>{p.alertes}</b>}
            </button>
          ))}
        </nav>
      </aside>

      <main ref={contenu}>
        <header className="barre-haute">
          <h1>{vehicule ? vehicule.nom : pages.find((p) => p.cle === page)!.nom}</h1>
          <div className="ajouter">
            <button type="button" className="principal" aria-expanded={menu} onClick={() => setMenu(!menu)}>
              <Plus size={18} /> Ajouter
            </button>
            {menu && (
              <ul>
                {ajouts.map((a) => (
                  <li key={a.type}>
                    <button type="button" onClick={() => { setMenu(false); setDemande({ type: a.type, v: courant }); }}>
                      <a.Icone size={18} /> {a.nom}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </header>

        {!etat.importFait && page !== 'reglages' && (
          <section className="carte invitation">
            <FileSpreadsheet size={28} aria-hidden="true" />
            <div>
              <h2>Reprendre l'historique de la voiture diesel</h2>
              <p className="discret">Choisis ton fichier Excel. Il est seulement lu, jamais modifié.</p>
            </div>
            <button type="button" className="principal" onClick={() => void importer()}>Choisir le fichier Excel</button>
          </section>
        )}

        {page === 'synthese' && <Synthese etat={etat} aller={aller} ouvrir={setDemande} />}
        {vehicule && <PageVehicule key={vehicule.id} v={vehicule} aujourdhui={aujourdhui} ouvrir={setDemande} relire={relire} />}
        {page === 'journal' && <Journal vehicules={vehicules} aujourdhui={aujourdhui} ouvrir={setDemande} />}
        {page === 'budget' && <Budget vehicules={vehicules} aujourdhui={aujourdhui} ouvrir={setDemande} />}
        {page === 'projection' && <Projection etat={etat} ouvrir={setDemande} aller={aller} />}
        {page === 'comparatif' && <Comparatif vehicules={vehicules} aujourdhui={aujourdhui} ouvrir={setDemande} />}
        {page === 'reglages' && (
          <Reglages etat={etat} theme={theme} changerTheme={setTheme} executer={executer} importer={() => void importer()} />
        )}
      </main>

      {demande && (
        <Formulaire
          d={demande} aujourdhui={aujourdhui} vehicules={vehicules} relire={relire} fermer={() => setDemande(null)}
          terminer={(texte) => { setDemande(null); setAvis({ genre: 'succes', texte }); void relire(); }}
        />
      )}
      {avis && (
        <div className={`avis ${avis.genre}`} role={avis.genre === 'erreur' ? 'alert' : 'status'}>
          <div>
            <p>{avis.texte}</p>
            {avis.details && avis.details.length > 0 && <ul>{avis.details.map((x) => <li key={x}>{x}</li>)}</ul>}
          </div>
          <button type="button" className="rond" onClick={() => setAvis(null)} aria-label="Fermer le message">
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
