import { strFromU8, unzipSync } from 'fflate';

export type Cellule = string | number | null;
export interface Feuille {
  nom: string;
  /** Lignes non vides, chaque ligne étant indexée par lettre de colonne. */
  lignes: Map<string, Cellule>[];
}

const ENTITES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const decoder = (s: string): string =>
  s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (tout, e: string) => {
    if (e[0] !== '#') return ENTITES[e] ?? tout;
    return String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
  });

const attribut = (attributs: string, nom: string): string | undefined => {
  const m = new RegExp(`(?:^|\\s)${nom}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attributs);
  return m ? decoder(m[1] ?? m[2] ?? '') : undefined;
};

const textes = (xml: string): string =>
  [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)]
    .map((m) => decoder(m[1]!))
    .join('');

/** Lit les valeurs d'un classeur .xlsx : texte et nombres, les dates restant des numéros de série. */
export function lireClasseur(octets: Uint8Array): Feuille[] {
  let zip: Record<string, Uint8Array>;
  try {
    zip = unzipSync(octets, { filter: (f) => /\.(xml|rels)$/.test(f.name) && f.originalSize < 50_000_000 });
  } catch {
    throw new Error("Ce fichier n'est pas un classeur Excel (.xlsx) lisible.");
  }
  const lire = (chemin: string): string | null => (zip[chemin] ? strFromU8(zip[chemin]) : null);
  const classeur = lire('xl/workbook.xml');
  const liens = lire('xl/_rels/workbook.xml.rels');
  if (!classeur || !liens) throw new Error("Ce fichier n'est pas un classeur Excel (.xlsx) lisible.");

  const cibles = new Map(
    [...liens.matchAll(/<Relationship\s([^>]*)>/g)].map((m) => [attribut(m[1]!, 'Id'), attribut(m[1]!, 'Target')]),
  );
  const partagees = [...(lire('xl/sharedStrings.xml') ?? '').matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map((m) =>
    textes(m[1]!),
  );

  return [...classeur.matchAll(/<sheet\s([^>]*)>/g)].map((m) => {
    const nom = attribut(m[1]!, 'name') ?? '';
    const cible = cibles.get(attribut(m[1]!, 'r:id')) ?? '';
    const xml = lire(cible.startsWith('/') ? cible.slice(1) : `xl/${cible}`);
    if (xml === null) throw new Error(`La feuille « ${nom} » est illisible.`);
    const lignes: Map<string, Cellule>[] = [];
    for (const l of xml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
      const ligne = new Map<string, Cellule>();
      for (const c of l[1]!.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const colonne = /^[A-Z]+/.exec(attribut(c[1]!, 'r') ?? '')?.[0];
        const type = attribut(c[1]!, 't');
        const contenu = c[2] ?? '';
        const brut = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(contenu)?.[1];
        let valeur: Cellule = null;
        if (type === 'inlineStr') valeur = textes(contenu);
        else if (brut !== undefined) {
          if (type === 's') valeur = partagees[Number(brut)] ?? null;
          else if (type === 'str' || type === 'd' || type === 'e') valeur = decoder(brut);
          else valeur = Number(brut);
        }
        if (typeof valeur === 'string') valeur = valeur.trim() || null;
        if (colonne && valeur !== null) ligne.set(colonne, valeur);
      }
      if (ligne.size > 0) lignes.push(ligne);
    }
    return { nom, lignes };
  });
}
