import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { _electron } from 'playwright-core';
import { classeurExemple } from '../outils.ts';

/** Lance la vraie application. AUTOCARE_EXE cible l'application installée plutôt que dist/. */
test("l'application démarre, reprend l'Excel, se laisse modifier et garde les données", { timeout: 120_000 }, async (t) => {
  const dossier = mkdtempSync(join(tmpdir(), 'autocare-demarrage-'));
  t.after(() => rmSync(dossier, { recursive: true, force: true, maxRetries: 5 }));
  mkdirSync('captures', { recursive: true });
  const excel = process.env.AUTOCARE_EXCEL ?? join(dossier, 'exemple.xlsx');
  if (!process.env.AUTOCARE_EXCEL) writeFileSync(excel, classeurExemple());
  const facture = join(dossier, 'facture.pdf');
  writeFileSync(facture, '%PDF-1.4\n%%EOF');
  const archive = join(dossier, 'sauvegarde.zip');

  const lancer = async () => {
    const app = await _electron.launch({
      timeout: 30_000,
      ...(process.env.AUTOCARE_EXE ? { executablePath: process.env.AUTOCARE_EXE, args: [] } : { args: ['.'] }),
      ...(process.platform === 'linux' && { chromiumSandbox: false }),
      env: { ...process.env, AUTOCARE_DONNEES: join(dossier, 'donnees') } as Record<string, string>,
    });
    const page = await app.firstWindow();
    page.setDefaultTimeout(10_000);
    return { app, page };
  };

  let { app, page } = await lancer();
  // Sans fermeture, une étape ratée laisserait l'application ouverte et le test sans fin.
  t.after(() => app.close().catch(() => {}));
  const erreurs: string[] = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()));
  const choisir = (chemin: string) =>
    app.evaluate(({ dialog }, f) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
    }, chemin);
  const nav = page.getByRole('navigation');
  const panneau = page.getByRole('dialog');
  const ajouter = async (nom: string) => {
    await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
    await page.getByRole('button', { name: nom, exact: true }).click();
  };
  const enregistrer = async () => {
    await panneau.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await panneau.waitFor({ state: 'detached' });
  };

  await page.getByRole('heading', { name: 'Voiture électrique' }).waitFor();
  await page.screenshot({ path: 'captures/1-premier-lancement.png' });

  await choisir(excel);
  await page.getByRole('button', { name: 'Choisir le fichier Excel' }).click();
  await page.getByText(/^Historique repris/).waitFor();
  await page.getByRole('button', { name: 'Fermer le message' }).click();
  await page.getByRole('img', { name: /^2023 : / }).waitFor();
  await page.screenshot({ path: 'captures/2-synthese.png' });

  // Une saisie illisible est refusée avec une explication, puis corrigée dans le même panneau.
  await nav.getByRole('button', { name: 'Électrique' }).click();
  await ajouter('Relevé kilométrique');
  await panneau.getByLabel('Kilométrage au compteur').fill('beaucoup');
  await panneau.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await panneau.getByRole('alert').waitFor();
  await panneau.getByLabel('Kilométrage au compteur').fill('1 234');
  await enregistrer();
  await page.locator('.vitrine .chiffre', { hasText: /^1\s234\skm$/ }).waitFor();

  // Un entretien et sa facture, puis une modification.
  await choisir(facture);
  await ajouter('Entretien ou réparation');
  await panneau.getByRole('button', { name: 'Pneus', exact: true }).click();
  await panneau.getByLabel('Total de la facture').fill('412,50');
  await page.screenshot({ path: 'captures/3-saisie.png' });
  await panneau.getByRole('button', { name: 'Enregistrer et joindre la facture' }).click();
  await panneau.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Journal' }).last().click();
  await page.getByRole('button', { name: /412,50/ }).click();
  await panneau.getByText('facture.pdf').waitFor();
  await panneau.getByLabel('Total de la facture').fill('400');
  await enregistrer();
  await page.getByRole('button', { name: /400,00/ }).waitFor();

  // L'intervalle d'une règle se modifie, et la voiture diesel garde son historique.
  await nav.getByRole('button', { name: 'Diesel' }).click();
  await page.screenshot({ path: 'captures/4-diesel.png' });
  await page.getByRole('button', { name: /^Freins/ }).click();
  await panneau.getByLabel('Durée').fill('24');
  await enregistrer();
  await page.getByRole('button', { name: /^Freins.*24 mois/ }).waitFor();
  await nav.getByRole('button', { name: 'Journal' }).click();
  await page.getByText('Vidange et liquide de frein').waitFor();
  await page.screenshot({ path: 'captures/5-journal.png' });

  // Budget rempli avec les prévisions, projection, comparatif.
  await nav.getByRole('button', { name: 'Budget' }).click();
  await page.getByRole('button', { name: /^Budget Diesel/ }).click();
  await panneau.getByRole('button', { name: 'Remplir avec les prévisions' }).click();
  await enregistrer();
  await page.getByText(/^sur .* prévus/).waitFor();
  await page.screenshot({ path: 'captures/7-budget.png' });
  await nav.getByRole('button', { name: 'Projection' }).click();
  await page.getByRole('button', { name: '3 ans' }).click();
  await page.getByRole('button', { name: /^Recharge/ }).click();
  await panneau.getByLabel('Prix du kWh').fill('0,25');
  await enregistrer();
  await page.getByRole('button', { name: /^Recharge.*Hypothèse par défaut/ }).waitFor();
  await page.screenshot({ path: 'captures/8-projection.png' });
  await nav.getByRole('button', { name: 'Comparatif' }).click();
  await page.getByText('Données insuffisantes pour comparer.').waitFor();
  await page.screenshot({ path: 'captures/9-comparatif.png' });

  // Pneus décrits d'après leur facture, usure mesurée, puis simulation de remplacement.
  await nav.getByRole('button', { name: 'Électrique' }).click();
  await page.getByRole('button', { name: 'Pneus (1 à décrire)' }).click();
  await page.getByRole('button', { name: 'Décrire', exact: true }).click();
  await panneau.getByLabel('Marque et modèle').fill('Essai');
  await enregistrer();
  await page.getByRole('button', { name: "Mesurer l'usure" }).click();
  await panneau.getByLabel(/^Avant/).fill('6,5');
  await enregistrer();
  await page.getByText('6,5 mm', { exact: true }).first().waitFor();
  await page.screenshot({ path: 'captures/10-pneus.png' });
  await nav.getByRole('button', { name: 'Diesel' }).click();
  await page.getByRole('button', { name: 'Garder ou remplacer' }).click();
  await page.getByText(/^de réparations en 3 ans/).waitFor();
  await page.getByLabel('Réparation proposée par le garage').fill('100');
  await page.getByText(/^Réparer reste plus économique/).waitFor();
  await page.getByRole('button', { name: 'Préciser les valeurs' }).click();
  await panneau.getByLabel(/^Valeur actuelle/).fill('6000');
  await enregistrer();
  await page.getByText(/valeur actuelle de la voiture est inconnue/).waitFor({ state: 'detached' });
  await page.screenshot({ path: 'captures/11-avenir.png' });

  // Carnet PDF.
  const carnet = join(dossier, 'carnet.pdf');
  await app.evaluate(({ dialog }, f) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: f });
  }, carnet);
  await nav.getByRole('button', { name: 'Diesel' }).click();
  await page.getByRole('button', { name: 'Exporter en PDF' }).click();
  await panneau.getByLabel('Masquer les coûts, pour une revente').check();
  await panneau.getByRole('button', { name: 'Créer le PDF' }).click();
  await page.getByText(/^Carnet enregistré/).waitFor();
  assert.equal(readFileSync(carnet).subarray(0, 5).toString(), '%PDF-');

  // Sauvegarde, suppression, restauration : tout revient.
  await nav.getByRole('button', { name: 'Réglages' }).click();
  await app.evaluate(({ dialog }, f) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: f });
  }, archive);
  await page.getByRole('button', { name: 'Sauvegarder' }).click();
  await page.getByText(/^Sauvegarde enregistrée/).waitFor();
  assert.ok(existsSync(archive));
  await nav.getByRole('button', { name: 'Journal' }).click();
  await page.getByRole('button', { name: /400,00/ }).click();
  await panneau.getByRole('button', { name: 'Supprimer' }).click();
  await panneau.getByRole('button', { name: 'Confirmer la suppression' }).click();
  await panneau.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: /400,00/ }).waitFor({ state: 'detached' });
  await nav.getByRole('button', { name: 'Réglages' }).click();
  await choisir(archive);
  await page.getByRole('button', { name: 'Restaurer une sauvegarde' }).click();
  await page.getByRole('button', { name: 'Remplacer mes données actuelles' }).click();
  await page.getByText('Sauvegarde restaurée').waitFor();
  await page.getByRole('button', { name: 'Clair' }).click();
  await nav.getByRole('button', { name: 'Journal' }).click();
  await page.getByRole('button', { name: /400,00/ }).click();
  await panneau.getByText('facture.pdf').waitFor();
  await panneau.getByRole('button', { name: 'Fermer sans enregistrer' }).click();

  await nav.getByRole('button', { name: 'Synthèse' }).click();
  await page.screenshot({ path: 'captures/6-theme-clair.png' });
  assert.equal(
    await page.evaluate(() => [document.documentElement, document.querySelector('main')!].some((e) => e.scrollWidth > e.clientWidth)),
    false, 'la page ne défile pas horizontalement',
  );
  assert.equal(await page.evaluate(() => fetch('https://example.com').then(() => 'ouvert', () => 'bloqué')), 'bloqué');
  assert.deepEqual(erreurs.filter((e) => !e.includes('example.com')), []);
  await app.close();

  ({ app, page } = await lancer());
  await page.getByRole('img', { name: /^2023 : / }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'clair', 'le thème choisi est gardé');
  assert.equal(await page.getByRole('button', { name: 'Choisir le fichier Excel' }).count(), 0);
  await app.close();
});
