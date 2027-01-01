import { contextBridge, ipcRenderer } from 'electron';
import type { Api, Reponse } from '../partage/api.ts';

async function appeler<T>(canal: string, ...arguments_: unknown[]): Promise<T> {
  const r = (await ipcRenderer.invoke(canal, ...arguments_)) as Reponse<T>;
  if (!r.ok) throw new Error(r.erreur);
  return r.valeur;
}

const api: Api = {
  lireEtat: () => appeler('lire-etat'),
  enregistrer: (type, id, donnees) => appeler('enregistrer', type, id, donnees),
  supprimer: (type, id) => appeler('supprimer', type, id),
  importerExcel: () => appeler('importer-excel'),
  joindre: (interventionId) => appeler('joindre', interventionId),
  ouvrirPiece: (id) => appeler('ouvrir-piece', id),
  exporterCarnet: (vehiculeId, masquerCouts) => appeler('exporter-carnet', vehiculeId, masquerCouts),
  sauvegarder: () => appeler('sauvegarder'),
  restaurer: () => appeler('restaurer'),
};

contextBridge.exposeInMainWorld('autocare', api);
