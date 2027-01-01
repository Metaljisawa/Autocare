import { strToU8, zipSync } from 'fflate';

type Valeur = string | number | null;
const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** Fabrique un petit classeur .xlsx, pour tester sans données personnelles. */
export function classeur(feuilles: Record<string, Valeur[][]>): Uint8Array {
  const textes: string[] = [];
  const fichiers: Record<string, Uint8Array> = {};
  const noms = Object.keys(feuilles);
  noms.forEach((nom, n) => {
    const lignes = feuilles[nom]!.map((ligne, l) => {
      const cellules = ligne.map((v, c) => {
        const ref = `${String.fromCharCode(66 + c)}${l + 2}`;
        if (v === null) return `<c r="${ref}" s="1"/>`;
        if (typeof v === 'number') return `<c r="${ref}" s="1"><v>${v}</v></c>`;
        return `<c r="${ref}" t="s"><v>${textes.push(v) - 1}</v></c>`;
      });
      return `<row r="${l + 2}">${cellules.join('')}</row>`;
    });
    fichiers[`xl/worksheets/sheet${n + 1}.xml`] = strToU8(`<worksheet><sheetData>${lignes.join('')}</sheetData></worksheet>`);
  });
  fichiers['xl/workbook.xml'] = strToU8(
    `<workbook><sheets>${noms.map((nom, n) => `<sheet name="${xml(nom)}" sheetId="${n + 1}" r:id="rId${n + 1}"/>`).join('')}</sheets></workbook>`,
  );
  fichiers['xl/_rels/workbook.xml.rels'] = strToU8(
    `<Relationships>${noms.map((_, n) => `<Relationship Id="rId${n + 1}" Target="worksheets/sheet${n + 1}.xml"/>`).join('')}</Relationships>`,
  );
  fichiers['xl/sharedStrings.xml'] = strToU8(`<sst>${textes.map((t) => `<si><t>${xml(t)}</t></si>`).join('')}</sst>`);
  return zipSync(fichiers);
}

export const serie = (date: string): number => (Date.parse(date) - Date.UTC(1899, 11, 30)) / 86_400_000;

/** Classeur fictif de même forme que le fichier d'origine. */
export const classeurExemple = (): Uint8Array =>
  classeur({
    'Contrôles techniques': [
      ['Date', 'Passé', 'Défaut majeur', 'Défaut mineur', 'Kilométrage'],
      [serie('2022-01-10'), null, 'N/A', 'N/A', 20_000],
      [serie('2024-01-10'), null, 'Choc & fissure', 'Éclairage', 50_000],
      [serie('2026-12-05'), null, null, null, null],
    ],
    'Entretiens': [
      ['Date', 'Nature', 'Prix', 'Kilométrage'],
      [serie('2023-01-10'), '4 filtres + courroie accessoire', 300.5, null],
      [serie('2025-08-01'), 'N/A', 'N/A', 80_000],
      [serie('2026-02-15'), 'Vidange et liquide de frein', 195.5, 85_000],
      [serie('2026-11-16'), 'Contrôle technique', 75, 96_000],
      [serie('2026-12-28'), null, null, null],
    ],
    'Autres notes': [['Intervention'], ['Bougies']],
  });
