import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, session, shell } from 'electron';
import { type Base, ouvrirBase } from '../donnees/base.ts';
import { aujourdhui } from '../domaine/dates.ts';
import { enregistrer, supprimerFiche } from '../donnees/ecriture.ts';
import { importerExcel, importFait } from '../donnees/import-excel.ts';
import { lireReserve, lireVehicules } from '../donnees/lecture.ts';
import { cheminPiece, EXTENSIONS, joindrePiece, piecesDe, supprimerPiece } from '../donnees/pieces.ts';
import { cheminBase, creerSauvegarde, restaurerSauvegarde } from '../donnees/sauvegarde.ts';
import { carnetHtml, piedDePage } from './carnet.ts';
import type { BilanImport, Etat, Reponse, Saisies, TypeSaisie, TypeSuppression } from '../partage/api.ts';

// En développement et en test, on ne touche jamais aux vraies données.
const dossierForce = process.env.AUTOCARE_DONNEES;
if (dossierForce) app.setPath('userData', dossierForce);
else if (!app.isPackaged) app.setPath('userData', join(app.getPath('appData'), 'AutoCare-dev'));

// Aucun service réseau de Chromium (dictionnaires, composants) : ni résolution de noms, ni proxy.
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
app.commandLine.appendSwitch('no-proxy-server');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');

// Dates des formulaires au format JJ/MM/AAAA, quelle que soit la langue de Windows.
app.commandLine.appendSwitch('lang', 'fr-FR');

let base: Base;
let fenetre: BrowserWindow | null = null;

function repondre<A extends unknown[], T>(canal: string, action: (...arguments_: A) => T | Promise<T>): void {
  ipcMain.handle(canal, async (_evenement, ...arguments_): Promise<Reponse<T>> => {
    try {
      return { ok: true, valeur: await action(...(arguments_ as A)) };
    } catch (e) {
      console.error(canal, e);
      return { ok: false, erreur: e instanceof Error ? e.message : String(e) };
    }
  });
}

function declarerApi(): void {
  repondre('lire-etat', (): Etat => {
    const jour = aujourdhui();
    return {
      versionApplication: app.getVersion(),
      dossierDonnees: app.getPath('userData'),
      importFait: importFait(base),
      reserve: lireReserve(base),
      aujourdhui: jour,
      vehicules: lireVehicules(base, jour),
    };
  });

  repondre('enregistrer', <T extends TypeSaisie>(type: T, id: number | null, donnees: Saisies[T]) =>
    enregistrer(base, type, id, donnees));

  repondre('supprimer', (type: TypeSuppression, id: number) => {
    if (type === 'piece') return supprimerPiece(base, app.getPath('userData'), id);
    if (type === 'intervention') for (const p of piecesDe(base, id)) supprimerPiece(base, app.getPath('userData'), p);
    supprimerFiche(base, type, id);
  });

  repondre('importer-excel', async (): Promise<BilanImport | null> => {
    const [fichier] = await choisir("Choisir le fichier Excel de l'historique", 'Classeur Excel', ['xlsx']);
    return fichier ? importerExcel(base, lireFichier(fichier)) : null;
  });

  repondre('joindre', async (interventionId: number): Promise<number | null> => {
    const fichiers = await choisir('Joindre des factures ou des photos', 'Photos et PDF', EXTENSIONS, true);
    for (const f of fichiers) joindrePiece(base, app.getPath('userData'), interventionId, f);
    return fichiers.length || null;
  });

  repondre('ouvrir-piece', async (id: number) => {
    const erreur = await shell.openPath(cheminPiece(base, app.getPath('userData'), id));
    if (erreur) throw new Error(`Windows n'a pas pu ouvrir ce fichier. ${erreur}`);
  });

  repondre('exporter-carnet', async (vehiculeId: number, masquerCouts: boolean): Promise<string | null> => {
    const jour = aujourdhui();
    const v = lireVehicules(base, jour).find((x) => x.id === vehiculeId);
    if (!v) throw new Error('Voiture inconnue.');
    const { filePath } = await dialog.showSaveDialog(fenetre!, {
      title: "Exporter le carnet d'entretien",
      defaultPath: join(app.getPath('documents'), `Carnet ${v.nom} ${jour}${masquerCouts ? ' sans les coûts' : ''}.pdf`),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (!filePath) return null;
    const pdf = await imprimer(carnetHtml(v, jour, masquerCouts), piedDePage(v));
    try {
      writeFileSync(filePath, pdf);
    } catch {
      throw new Error("Le PDF n'a pas pu être enregistré. Ferme-le s'il est déjà ouvert, puis réessaie.");
    }
    return filePath;
  });

  repondre('sauvegarder', async (): Promise<string | null> => {
    const { filePath } = await dialog.showSaveDialog(fenetre!, {
      title: 'Enregistrer la sauvegarde',
      defaultPath: join(app.getPath('documents'), `AutoCare-sauvegarde-${aujourdhui()}.zip`),
      filters: [{ name: 'Sauvegarde AutoCare', extensions: ['zip'] }],
    });
    if (!filePath) return null;
    writeFileSync(filePath, creerSauvegarde(base, app.getPath('userData')));
    return filePath;
  });

  repondre('restaurer', async (): Promise<string | null> => {
    const [fichier] = await choisir('Choisir une sauvegarde', 'Sauvegarde AutoCare', ['zip']);
    if (!fichier) return null;
    const octets = lireFichier(fichier);
    try {
      base = restaurerSauvegarde(base, app.getPath('userData'), octets);
    } finally {
      if (!base.isOpen) base = ouvrirBase(cheminBase(app.getPath('userData')));
    }
    return fichier;
  });
}

/** Met en page dans une fenêtre invisible, sans script ni accès à l'application. */
async function imprimer(html: string, pied: string): Promise<Buffer> {
  const page = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  try {
    await page.loadURL(`data:text/html;charset=utf-8;base64,${Buffer.from(html).toString('base64')}`);
    return await page.webContents.printToPDF({
      pageSize: 'A4', preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: pied,
    });
  } finally {
    page.destroy();
  }
}

async function choisir(titre: string, nom: string, extensions: string[], plusieurs = false): Promise<string[]> {
  const choix = await dialog.showOpenDialog(fenetre!, {
    title: titre,
    filters: [{ name: nom, extensions }],
    properties: plusieurs ? ['openFile', 'multiSelections'] : ['openFile'],
  });
  return choix.canceled ? [] : choix.filePaths;
}

function lireFichier(chemin: string): Uint8Array {
  try {
    return readFileSync(chemin);
  } catch {
    throw new Error("Le fichier n'a pas pu être lu. Ferme-le s'il est ouvert ailleurs, puis réessaie.");
  }
}

/** L'application fonctionne hors ligne : toute requête qui ne vise pas ses propres fichiers est refusée. */
function couperReseau(): void {
  session.defaultSession.webRequest.onBeforeRequest((requete, suite) => {
    suite({ cancel: !/^(file|devtools|data|blob):/.test(requete.url) });
  });
  session.defaultSession.setPermissionRequestHandler((_contenu, _permission, suite) => suite(false));
}

function ouvrirFenetre(): void {
  fenetre = new BrowserWindow({
    width: 1440,
    height: 940,
    backgroundColor: '#0a0a0b',
    minWidth: 760,
    minHeight: 560,
    show: false,
    title: 'AutoCare',
    webPreferences: { preload: join(import.meta.dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, spellcheck: false },
  });
  fenetre.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  fenetre.webContents.on('will-navigate', (e) => e.preventDefault());
  fenetre.once('ready-to-show', () => fenetre?.show());
  fenetre.on('closed', () => (fenetre = null));
  void fenetre.loadFile(join(import.meta.dirname, '../interface/index.html'));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (fenetre?.isMinimized()) fenetre.restore();
    fenetre?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('quit', () => {
    if (base?.isOpen) base.close();
  });
  void app.whenReady().then(() => {
    const chemin = cheminBase(app.getPath('userData'));
    try {
      base = ouvrirBase(chemin);
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      dialog.showErrorBox('AutoCare ne peut pas ouvrir tes données', `${detail}\n\nFichier : ${chemin}`);
      app.exit(1);
      return;
    }
    if (app.isPackaged) Menu.setApplicationMenu(null);
    couperReseau();
    declarerApi();
    ouvrirFenetre();
  });
}
