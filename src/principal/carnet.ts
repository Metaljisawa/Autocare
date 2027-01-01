import { type DateISO, formaterDate, formaterMois } from '../domaine/dates.ts';
import { formaterKm, formaterMontant, formaterNombre } from '../domaine/nombres.ts';
import { libelleOperation } from '../domaine/operations.ts';
import type { Vehicule } from '../partage/api.ts';

const echapper = (t: string): string =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const STYLE = `
  @page { size: A4; margin: 16mm 14mm 18mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 10pt/1.45 'Segoe UI', 'Liberation Sans', sans-serif; color: #17181a; }
  h1 { margin: 0; font-size: 24pt; line-height: 1.15; }
  h2 { margin: 9mm 0 2.5mm; font-size: 13pt; break-after: avoid; }
  p { margin: 0 0 2mm; }
  .entete { border-bottom: 1.2mm solid #ffc72c; padding-bottom: 5mm; margin-bottom: 6mm; }
  .discret { color: #5d6066; }
  dl { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm 6mm; margin: 0; }
  dt { color: #5d6066; font-size: 8.5pt; }
  dd { margin: 0; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  th { text-align: left; font-size: 8.5pt; color: #5d6066; font-weight: 600; border-bottom: .3mm solid #17181a; padding: 1.2mm 3mm 1.2mm 0; }
  td { vertical-align: top; border-bottom: .2mm solid #d9dadd; padding: 1.8mm 3mm 1.8mm 0; }
  tr { break-inside: avoid; }
  .n { text-align: right; white-space: nowrap; }
  th:last-child, td:last-child { padding-right: 0; }
  td.date { white-space: nowrap; }
  td small { display: block; white-space: pre-line; color: #5d6066; font-size: 8.5pt; }
  /* Un vrai pied de tableau se répéterait sur chaque page. */
  tfoot { display: table-row-group; }
  tfoot td { font-weight: 700; border-bottom: 0; }
  .estime { font-style: italic; color: #5d6066; }
`;

const km = (valeur: number | null, estime: boolean): string =>
  valeur === null ? 'Non renseigné' : estime ? `<span class="estime">≈ ${formaterKm(valeur)}</span>` : formaterKm(valeur);

/** Page HTML du carnet, prête à imprimer. Sans coûts, aucun montant ni mode de financement n'apparaît. */
export function carnetHtml(v: Vehicule, jour: DateISO, masquerCouts: boolean): string {
  const interventions = [...v.interventions].reverse();
  const total = interventions.reduce((s, i) => s + (i.totalCentimes ?? 0), 0);
  const factures = interventions.flatMap((i) => i.pieces.map((p) => ({ ...p, intervention: i })));
  const identite: [string, string][] = [
    ['Version', v.version],
    ['Énergie', v.energie === 'diesel' ? 'Diesel' : 'Électrique'],
    ['Année', String(v.annee)],
    ['Première immatriculation', v.immatriculationPrecision === 'jour' ? formaterDate(v.immatriculationDate) : formaterMois(v.immatriculationDate)],
    ['Kilométrage', v.kmDuJour ? `${v.kmDuJour.estime ? '≈ ' : ''}${formaterKm(v.kmDuJour.km)}${v.kmDuJour.estime ? ' (estimé)' : ''}` : 'Non renseigné'],
    ...(masquerCouts ? [] : [['Financement', v.financement || 'Non renseigné'] as [string, string]]),
  ];

  const lignes = interventions.map((i) => {
    const operations = i.operations.map((o) => libelleOperation(o.type)).join(', ');
    const details = [operations !== i.description && operations, i.garage, i.notes].filter((t): t is string => !!t);
    return `<tr><td class="date">${formaterDate(i.date)}</td><td class="n">${km(i.kmAffiche, i.kmEstime)}</td>
      <td><b>${echapper(i.description)}</b>${details.map((d) => `<small>${echapper(d)}</small>`).join('')}</td>
      ${masquerCouts ? '' : `<td class="n">${i.totalCentimes === null ? '<span class="discret">Non renseigné</span>' : formaterMontant(i.totalCentimes)}</td>`}</tr>`;
  });

  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Carnet d'entretien, ${echapper(v.nom)}</title><style>${STYLE}</style></head><body>
<div class="entete"><p class="discret">Carnet d'entretien au ${formaterDate(jour)}</p><h1>${echapper(v.nom)}</h1></div>
<dl>${identite.map(([t, d]) => `<div><dt>${t}</dt><dd>${echapper(d)}</dd></div>`).join('')}</dl>

<h2>Entretiens, réparations et contrôles</h2>
${lignes.length === 0 ? '<p class="discret">Aucune intervention enregistrée.</p>' : `<table><thead><tr><th>Date</th><th class="n">Kilométrage</th><th>Intervention</th>${masquerCouts ? '' : '<th class="n">Montant</th>'}</tr></thead>
<tbody>${lignes.join('')}</tbody>${masquerCouts ? '' : `<tfoot><tr><td colspan="3">Total dépensé en entretien, réparations et contrôles</td><td class="n">${formaterMontant(total)}</td></tr></tfoot>`}</table>`}
${interventions.some((i) => i.kmEstime) ? '<p class="discret" style="margin-top:2mm">≈ : kilométrage calculé entre deux relevés.</p>' : ''}

<h2>Relevés kilométriques</h2>
${v.points.length === 0 ? '<p class="discret">Aucun relevé.</p>' : `<table><thead><tr><th>Date</th><th class="n">Compteur</th><th class="n">Depuis le relevé précédent</th></tr></thead>
<tbody>${v.points.map((p, n) => `<tr><td class="date">${formaterDate(p.date)}</td><td class="n">${formaterKm(p.km)}</td><td class="n">${n === 0 ? '' : `+ ${formaterNombre(p.km - v.points[n - 1]!.km)} km`}</td></tr>`).join('')}</tbody></table>`}

<h2>Factures conservées</h2>
${factures.length === 0 ? '<p class="discret">Aucune facture jointe dans AutoCare.</p>' : `<table><thead><tr><th>Date</th><th>Intervention</th><th>Fichier</th></tr></thead>
<tbody>${factures.map((f) => `<tr><td class="date">${formaterDate(f.intervention.date)}</td><td>${echapper(f.intervention.description)}</td><td>${echapper(f.nom)}</td></tr>`).join('')}</tbody></table>`}
</body></html>`;
}

export const piedDePage = (v: Vehicule): string =>
  `<div style="width:100%;padding:0 14mm;font:7.5pt 'Segoe UI',sans-serif;color:#5d6066;display:flex;justify-content:space-between">
    <span>${echapper(v.nom)}, carnet d'entretien</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`;
