import { type ReactNode, useState } from 'react';
import { ajouterMois, type DateISO, formaterDate, formaterDateCourte, formaterMois, joursEntre } from '../domaine/dates.ts';
import { formaterKm, formaterMontant, formaterNombre } from '../domaine/nombres.ts';
import { CATEGORIES_DEPENSE, type CategorieDepense } from '../domaine/operations.ts';
import type { Depense, Vehicule } from '../partage/api.ts';
import { Crans, useLargeur } from './commun.tsx';

const HAUTEUR = 240;
const MARGE = { haut: 26, droite: 10, bas: 28, gauche: 62 };

const CATEGORIES = Object.entries(CATEGORIES_DEPENSE) as [CategorieDepense, string][];

function graduations(max: number, nombre = 4): number[] {
  if (max <= 0) return [0, 50, 100];
  const brut = max / nombre;
  const dix = 10 ** Math.floor(Math.log10(brut));
  const pas = [1, 2, 2.5, 5, 10].map((m) => m * dix).find((p) => p >= brut)!;
  return Array.from({ length: Math.ceil(max / pas) + 1 }, (_, i) => i * pas);
}

export const clesMois = (debut: DateISO, n: number): string[] => Array.from({ length: n }, (_, i) => ajouterMois(debut, i).slice(0, 7));

export function clesAnnees(depenses: readonly Depense[], annee: number): string[] {
  const debut = Math.max(Math.min(annee - 2, ...depenses.map((d) => Number(d.date.slice(0, 4)))), annee - 7);
  return Array.from({ length: annee - debut + 1 }, (_, i) => String(debut + i));
}

/** Colonnes empilées, une par mois (« 2027-01 ») ou une par année (« 2027 »). */
export function HistogrammeDepenses({ depenses, cles, repere }: {
  depenses: Depense[]; cles: string[]; repere?: { centimes: number; nom: string } | undefined;
}) {
  const [ref, largeur] = useLargeur<HTMLDivElement>();
  const [actif, setActif] = useState<string | null>(null);
  const parAnnee = cles[0]!.length === 4;
  const long = cles.length > 12;
  const colonnes = cles.map((cle) => {
    const siennes = depenses.filter((d) => d.date.startsWith(cle));
    const parts = CATEGORIES.map(([c]) => siennes.filter((d) => d.categorie === c).reduce((s, d) => s + d.centimes, 0));
    return { cle, parts, total: parts.reduce((s, p) => s + p, 0) };
  });
  const nom = (cle: string) => (parAnnee ? cle : formaterMois(`${cle}-01`));
  const abrege = (cle: string) => {
    if (parAnnee) return cle;
    const court = formaterDateCourte(`${cle}-01`, false);
    return long ? (/-(01|07)$/.test(cle) ? court : '') : court.split(' ')[0]!;
  };
  const presentes = CATEGORIES.map((c, i) => ({ nom: c[1], i })).filter(({ i }) => colonnes.some((c) => c.parts[i]! > 0));
  const ticks = graduations(Math.max(repere?.centimes ?? 0, ...colonnes.map((c) => c.total)) / 100);
  const max = ticks.at(-1)! * 100;
  const h = HAUTEUR - MARGE.haut - MARGE.bas;
  const y = (c: number) => MARGE.haut + h - (c / max) * h;
  const bande = Math.max(0, largeur - MARGE.gauche - MARGE.droite) / cles.length;
  const epaisseur = Math.min(24, bande * 0.5);
  const survol = colonnes.find((c) => c.cle === actif);

  return (
    <div className="graphique" ref={ref}>
      <ul className="legende">
        {presentes.map(({ nom: n, i }) => (
          <li key={n}>
            <i className={`fond serie-${i}`} />
            {n}
          </li>
        ))}
        {repere && (
          <li>
            <i className="trait tirets repere-budget" />
            {repere.nom} : {formaterMontant(Math.round(repere.centimes))}
          </li>
        )}
        {presentes.length === 0 && <li>Aucune dépense sur cette période</li>}
      </ul>
      {largeur > 0 && (
        <svg width={largeur} height={HAUTEUR} role="group" aria-label={parAnnee ? 'Dépenses par année' : 'Dépenses par mois'}>
          {ticks.map((t) => (
            <g key={t}>
              <line className="grille" x1={MARGE.gauche} x2={largeur - MARGE.droite} y1={y(t * 100)} y2={y(t * 100)} />
              <text className="axe" x={MARGE.gauche - 10} y={y(t * 100) + 4} textAnchor="end">
                {formaterNombre(t)} €
              </text>
            </g>
          ))}
          {repere && <line className="ligne-repere" x1={MARGE.gauche} x2={largeur - MARGE.droite} y1={y(repere.centimes)} y2={y(repere.centimes)} />}
          {colonnes.map((colonne, n) => {
            const cx = MARGE.gauche + bande * (n + 0.5);
            let bas = 0;
            const segments = colonne.parts.flatMap((p, i) => (p > 0 ? [{ p, i }] : []));
            return (
              <g key={colonne.cle} className={actif !== null && actif !== colonne.cle ? 'attenue' : ''}>
                {segments.map(({ p, i }, k) => {
                  const y1 = y(bas);
                  bas += p;
                  const dernier = k === segments.length - 1;
                  const haut = dernier ? y(bas) : y(bas) + 2;
                  const hauteur = Math.max(y1 - haut, 1);
                  const r = dernier ? Math.min(4, hauteur) : 0;
                  const [x0, x1] = [cx - epaisseur / 2, cx + epaisseur / 2];
                  return (
                    <path
                      key={i}
                      className={`remplit serie-${i}`}
                      d={`M${x0} ${y1}V${haut + r}Q${x0} ${haut} ${x0 + r} ${haut}H${x1 - r}Q${x1} ${haut} ${x1} ${haut + r}V${y1}Z`}
                    />
                  );
                })}
                <text className="axe" x={cx} y={HAUTEUR - 8} textAnchor="middle">
                  {abrege(colonne.cle)}
                </text>
                <rect
                  className="cible"
                  x={cx - bande / 2} y={0} width={bande} height={HAUTEUR}
                  tabIndex={0} role="img" aria-label={`${nom(colonne.cle)} : ${formaterMontant(colonne.total)}`}
                  onMouseEnter={() => setActif(colonne.cle)} onMouseLeave={() => setActif(null)}
                  onFocus={() => setActif(colonne.cle)} onBlur={() => setActif(null)}
                />
              </g>
            );
          })}
        </svg>
      )}
      {survol && (
        <Bulle x={MARGE.gauche + bande * (cles.indexOf(survol.cle) + 0.5)} largeur={largeur}>
          <strong>{formaterMontant(survol.total)}</strong> en {nom(survol.cle)}
          {survol.parts.map((p, i) =>
            p > 0 ? (
              <span key={i}>
                <i className={`fond serie-${i}`} /> {CATEGORIES[i]![1]} : {formaterMontant(p)}
              </span>
            ) : null,
          )}
        </Bulle>
      )}
    </div>
  );
}

/** Anneau et liste : la part de chaque catégorie dans le total. */
export function Repartition({ depenses }: { depenses: Depense[] }) {
  const total = depenses.reduce((s, d) => s + d.centimes, 0);
  const parts = CATEGORIES.map(([c, nom], i) => ({
    nom, i, centimes: depenses.filter((d) => d.categorie === c).reduce((s, d) => s + d.centimes, 0),
  })).filter((p) => p.centimes > 0);
  if (total === 0) return <p className="vide">Aucune dépense sur cette période.</p>;
  const ecart = parts.length > 1 ? 0.8 : 0;
  let debut = 0;
  return (
    <div className="repartition">
      <div className="anneau">
        <svg viewBox="0 0 200 200" aria-hidden="true">
          {parts.map((p) => {
            const part = (p.centimes / total) * 100;
            const arc = (
              <circle
                key={p.nom} className={`arc serie-${p.i}`} cx="100" cy="100" r="86" pathLength={100}
                strokeDasharray={`${Math.max(part - ecart, 0.4)} 100`} strokeDashoffset={-debut} transform="rotate(-90 100 100)"
              />
            );
            debut += part;
            return arc;
          })}
        </svg>
        <p>
          <strong>{formaterMontant(total)}</strong>
          <span>Total</span>
        </p>
      </div>
      <ul>
        {[...parts].sort((a, b) => b.centimes - a.centimes).map((p) => (
          <li key={p.nom} title={formaterMontant(p.centimes)}>
            <span>{p.nom}</span>
            <Crans part={p.centimes / total} className={`serie-${p.i}`} />
            <strong>{((p.centimes / total) * 100).toFixed(0)} %</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Bulle({ x, largeur, children }: { x: number; largeur: number; children: ReactNode }) {
  const aGauche = x > largeur / 2;
  return (
    <div className="bulle" role="status" style={aGauche ? { right: largeur - x + 18 } : { left: x + 18 }}>
      {children}
    </div>
  );
}

export function CourbeKilometrage({ v, aujourdhui }: { v: Vehicule; aujourdhui: DateISO }) {
  const [ref, largeur] = useLargeur<HTMLDivElement>();
  const [actif, setActif] = useState<number | null>(null);
  const points = v.points.map((r) => ({ ...r, estime: false }));
  if (v.kmDuJour?.estime) points.push({ date: aujourdhui, km: v.kmDuJour.km, estime: true });
  if (v.points.length < 2) {
    return <p className="vide">La courbe apparaîtra dès le deuxième relevé de la {v.nom}.</p>;
  }
  const debut = points[0]!.date;
  const duree = joursEntre(debut, points.at(-1)!.date);
  const pas = [1000, 2000, 5000, 10_000, 20_000, 50_000].find((p) => (points.at(-1)!.km - points[0]!.km) / p <= 4) ?? 100_000;
  const min = Math.floor(points[0]!.km / pas) * pas;
  const max = Math.ceil(points.at(-1)!.km / pas) * pas;
  const ticks = Array.from({ length: (max - min) / pas + 1 }, (_, i) => min + i * pas);
  const l = largeur - MARGE.gauche - MARGE.droite;
  const h = HAUTEUR - MARGE.haut - MARGE.bas;
  const x = (d: DateISO) => MARGE.gauche + (joursEntre(debut, d) / duree) * l;
  const y = (km: number) => MARGE.haut + h - ((km - min) / (max - min)) * h;
  const chemin = (ps: typeof points) => ps.map((p, i) => `${i ? 'L' : 'M'}${x(p.date)} ${y(p.km)}`).join('');
  const releves = points.filter((p) => !p.estime);
  const annees = Array.from({ length: 30 }, (_, i) => `${Number(debut.slice(0, 4)) + 1 + i}-01-01`).filter((d) => d < aujourdhui);
  const survol = actif === null ? undefined : points[actif];

  function suivre(clientX: number, cadre: DOMRect) {
    const px = clientX - cadre.left;
    let proche = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.date) - px) < Math.abs(x(points[proche]!.date) - px)) proche = i;
    });
    setActif(proche);
  }

  return (
    <div className="graphique" ref={ref}>
      <ul className="legende">
        <li>
          <i className="trait" /> Relevé
        </li>
        {points.at(-1)!.estime && (
          <li>
            <i className="trait tirets" /> Estimé
          </li>
        )}
      </ul>
      {largeur > 0 && (
        <svg
          width={largeur} height={HAUTEUR} tabIndex={0} role="img"
          aria-label={`Kilométrage relevé, de ${formaterKm(releves[0]!.km)} à ${formaterKm(releves.at(-1)!.km)}`}
          onMouseMove={(ev) => suivre(ev.clientX, ev.currentTarget.getBoundingClientRect())}
          onMouseLeave={() => setActif(null)} onBlur={() => setActif(null)}
          onKeyDown={(ev) => {
            const sens = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
            if (sens) setActif((a) => Math.min(points.length - 1, Math.max(0, (a ?? points.length) + sens)));
          }}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line className="grille" x1={MARGE.gauche} x2={largeur - MARGE.droite} y1={y(t)} y2={y(t)} />
              <text className="axe" x={MARGE.gauche - 10} y={y(t) + 4} textAnchor="end">
                {formaterNombre(t)}
              </text>
            </g>
          ))}
          {annees.map((d) => (
            <text key={d} className="axe" x={x(d)} y={HAUTEUR - 8} textAnchor="middle">
              {d.slice(0, 4)}
            </text>
          ))}
          <path className="aire" d={`${chemin(points)}V${y(min)}H${MARGE.gauche}Z`} />
          <path className="courbe" d={chemin(releves)} />
          {points.at(-1)!.estime && <path className="courbe tirets" d={chemin(points.slice(-2))} />}
          {survol && <line className="viseur" x1={x(survol.date)} x2={x(survol.date)} y1={MARGE.haut} y2={MARGE.haut + h} />}
          {points.map((p, i) => (
            <circle
              key={p.date} cx={x(p.date)} cy={y(p.km)} r={i === actif ? 6 : 4}
              className={p.estime ? 'marque estimee' : 'marque'}
            />
          ))}
          <text className="valeur" x={x(points.at(-1)!.date) - 10} y={y(points.at(-1)!.km) - 12} textAnchor="end">
            {points.at(-1)!.estime && '≈ '}
            {formaterKm(points.at(-1)!.km)}
          </text>
        </svg>
      )}
      {survol && (
        <Bulle x={x(survol.date)} largeur={largeur}>
          <strong>
            {survol.estime && '≈ '}
            {formaterKm(survol.km)}
          </strong>{' '}
          {survol.estime ? 'estimés' : 'relevés'} le {formaterDate(survol.date)}
        </Bulle>
      )}
    </div>
  );
}
