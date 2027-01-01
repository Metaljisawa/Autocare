import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { useState } from 'react';
import type { Etat } from '../partage/api.ts';
import { Segments } from './commun.tsx';

export type Theme = 'sombre' | 'clair';

export function Reglages({ etat, theme, changerTheme, executer, importer }: {
  etat: Etat; theme: Theme; changerTheme: (t: Theme) => void;
  executer: (action: () => Promise<string | null>) => Promise<void>; importer: () => void;
}) {
  const [confirmer, setConfirmer] = useState(false);
  return (
    <>
      <section className="carte">
        <h2>Sauvegarde</h2>
        <p className="discret">
          Un seul fichier contient toutes tes données et tes factures. Garde-le ailleurs que sur ce PC, par exemple sur une clé USB.
        </p>
        <div className="actions">
          <button
            type="button" className="principal"
            onClick={() => void executer(async () => {
              const fichier = await window.autocare.sauvegarder();
              return fichier && `Sauvegarde enregistrée : ${fichier}`;
            })}
          >
            <Download size={16} /> Sauvegarder
          </button>
          <button
            type="button" className={confirmer ? 'danger' : ''}
            onClick={() => {
              if (!confirmer) return setConfirmer(true);
              setConfirmer(false);
              void executer(async () => ((await window.autocare.restaurer()) ? 'Sauvegarde restaurée' : null));
            }}
          >
            <Upload size={16} /> {confirmer ? 'Remplacer mes données actuelles' : 'Restaurer une sauvegarde'}
          </button>
        </div>
        {confirmer && (
          <p>La sauvegarde choisie remplacera tout ce qui est affiché. Une copie des données actuelles sera gardée dans le dossier d'AutoCare.</p>
        )}
      </section>
      <section className="carte">
        <h2>Apparence</h2>
        <Segments nom="Thème" valeur={theme} changer={changerTheme} choix={[['sombre', 'Sombre'], ['clair', 'Clair']]} />
      </section>
      {!etat.importFait && (
        <section className="carte">
          <h2>Historique Excel</h2>
          <p className="discret">Le fichier est seulement lu, jamais modifié.</p>
          <div className="actions">
            <button type="button" onClick={importer}>
              <FileSpreadsheet size={16} /> Choisir le fichier Excel
            </button>
          </div>
        </section>
      )}
      <section className="carte">
        <h2>À propos</h2>
        <p>
          AutoCare {etat.versionApplication}. Données enregistrées dans <span className="chemin">{etat.dossierDonnees}</span>
        </p>
      </section>
    </>
  );
}
