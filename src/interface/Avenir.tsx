import { Pencil } from 'lucide-react';
import { useState } from 'react';
import type { DateISO } from '../domaine/dates.ts';
import { formaterMontant, lireNombre, versCentimes } from '../domaine/nombres.ts';
import { type LigneCout, simulerRemplacement } from '../domaine/remplacement.ts';
import type { Vehicule } from '../partage/api.ts';
import { nomCourt, type Ouvrir, PastilleOrigine, Segments } from './commun.tsx';

const DUREES = ['1', '2', '3', '5'] as const;
const ans = (n: number): string => (n === 1 ? 'un an' : `${n} ans`);
/** Au multiple de 10 € le plus proche : la précision au centime serait trompeuse. */
const arrondi = (centimes: number): string => formaterMontant(Math.round(centimes / 1000) * 1000).replace(',00', '');

export function Avenir({ v, aujourdhui, ouvrir }: { v: Vehicule; aujourdhui: DateISO; ouvrir: Ouvrir }) {
  const [duree, setDuree] = useState<(typeof DUREES)[number]>('3');
  const [devis, setDevis] = useState('');
  if (v.rythme.kmParAn <= 0) return <p className="carte vide">Il faut un kilométrage annuel pour faire cette simulation.</p>;
  const n = Number(duree);
  const s = simulerRemplacement(v, aujourdhui, n);
  const nom = nomCourt(v);
  const habituelles = (s.reparationsParAn?.valeur ?? 0) * n;
  const lu = lireNombre(devis);
  const max = Math.max(s.totalGarder + habituelles, s.totalRemplacer);

  return (
    <>
      <div className="barre-filtres">
        <Segments nom="Durée" valeur={duree} changer={setDuree} choix={DUREES.map((d) => [d, d === '1' ? '1 an' : `${d} ans`] as const)} />
      </div>

      <div className="grille-3-2">
        <section className="carte">
          <h2>Jusqu'où réparer la {nom} ?</h2>
          {s.seuil > 0 ? (
            <div>
              <p className="chiffre">≈ {arrondi(s.seuil)}</p>
              <p>
                de réparations en {ans(n)} : au-delà, la remplacer revient moins cher.
                {n > 1 && <span className="discret"> Soit {arrondi(s.seuil / n)} par an.</span>}
              </p>
            </div>
          ) : (
            <div>
              <p className="chiffre">Remplacer</p>
              <p>Sur {ans(n)}, la remplacer revient déjà {arrondi(-s.seuil)} moins cher, même sans réparation.</p>
            </div>
          )}
          <div className="barres-avenir">
            <Total nom={`Garder la ${nom}`} code={v.code} total={s.totalGarder + habituelles} reparations={habituelles} max={max} />
            <Total nom="La remplacer" code="autre" total={s.totalRemplacer} reparations={0} max={max} />
          </div>
          <p className="discret">
            {s.reparationsParAn
              ? `La partie estompée compte tes réparations habituelles : ${formaterMontant(s.reparationsParAn.valeur)} par an en moyenne.`
              : 'Ton historique couvre moins de deux ans : les réparations habituelles ne sont pas comptées.'}
          </p>
        </section>

        <section className="carte">
          <h2>Tester un devis</h2>
          <label className="champ">
            <span>Réparation proposée par le garage</span>
            <span className="avec-suffixe">
              <input inputMode="decimal" className="grand" value={devis} onChange={(e) => setDevis(e.target.value)} />
              <i>€</i>
            </span>
          </label>
          <div role="status">
            {lu === null ? (
              <p className="discret">
                {s.marge > 0
                  ? `Avec tes réparations habituelles, la ${nom} peut encore absorber environ ${arrondi(s.marge)} d'imprévu en ${ans(n)}.`
                  : `Avec tes réparations habituelles, la ${nom} revient déjà plus cher qu'une remplaçante sur ${ans(n)}.`}
              </p>
            ) : Number.isNaN(lu) ? <p className="erreur">« {devis} » n'est pas un montant lisible.</p> : (
              <Verdict ecart={s.marge - versCentimes(lu)} nom={nom} n={n} />
            )}
          </div>
          <p className="discret">Ce montant n'est pas enregistré. Le calcul suppose que tu gardes la voiture {ans(n)} après la réparation.</p>
        </section>
      </div>

      {s.manques.length > 0 && (
        <section className="carte avertissement">
          <h2>Estimation à affiner</h2>
          <ul>{s.manques.map((m) => <li key={m}>{m}</li>)}</ul>
          <button type="button" onClick={() => ouvrir({ type: 'avenir', v })}>
            <Pencil size={16} /> Préciser les valeurs
          </button>
        </section>
      )}

      <div className="grille-2">
        <Detail titre={`Garder la ${nom}`} lignes={s.garder} total={s.totalGarder} note="Sans les réparations" />
        <Detail titre="La remplacer" lignes={s.remplacer} total={s.totalRemplacer} note={v.remplacement.location ? 'En location' : 'En achat'}>
          <button type="button" onClick={() => ouvrir({ type: 'avenir', v })}>
            <Pencil size={16} /> Modifier
          </button>
        </Detail>
      </div>
    </>
  );
}

function Verdict({ ecart, nom, n }: { ecart: number; nom: string; n: number }) {
  return ecart >= 0
    ? <p><strong>Réparer reste plus économique</strong>, d'environ {arrondi(ecart)} sur {ans(n)}.</p>
    : <p><strong>Remplacer la {nom} est plus économique</strong>, d'environ {arrondi(-ecart)} sur {ans(n)}.</p>;
}

function Total({ nom, code, total, reparations, max }: { nom: string; code: string; total: number; reparations: number; max: number }) {
  return (
    <div className={`total-avenir ${code}`}>
      <p>
        <span>{nom}</span> <strong>{formaterMontant(total)}</strong>
      </p>
      <div aria-hidden="true">
        <i style={{ width: `${((total - reparations) / max) * 100}%` }} />
        {reparations > 0 && <i className="reparations" style={{ width: `${(reparations / max) * 100}%` }} />}
      </div>
    </div>
  );
}

function Detail({ titre, lignes, total, note, children }: { titre: string; lignes: LigneCout[]; total: number; note: string; children?: React.ReactNode }) {
  return (
    <section className="carte">
      <header>
        <div>
          <h2>{titre}</h2>
          <p className="discret">{note}</p>
        </div>
        {children}
      </header>
      <ul className="lignes bases">
        {lignes.map((l) => (
          <li key={l.libelle}>
            <span>
              <strong>{l.libelle}</strong>
              <small>{l.detail}</small>
            </span>
            {l.origine ? <PastilleOrigine origine={l.origine} /> : <span className="origine defaut">Supposé identique</span>}
            <strong>{formaterMontant(l.centimes)}</strong>
          </li>
        ))}
        <li>
          <strong>Total</strong>
          <span />
          <strong>{formaterMontant(total)}</strong>
        </li>
      </ul>
    </section>
  );
}
