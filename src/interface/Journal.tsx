import { CircleGauge, Fuel, type LucideIcon, Paperclip, Receipt, Search, Zap } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { ajouterMois, type DateISO, formaterDate } from '../domaine/dates.ts';
import { formaterMontant, formaterNombre } from '../domaine/nombres.ts';
import { CATEGORIES_DEPENSE, categorieOperation, libelleOperation } from '../domaine/operations.ts';
import type { Vehicule } from '../partage/api.ts';
import { ICONES, Kilometrage, nomCourt, type Ouvrir } from './commun.tsx';

type Genre = 'intervention' | 'energie' | 'depense' | 'releve';

interface Entree {
  cle: string;
  genre: Genre;
  v: Vehicule;
  date: DateISO;
  Icone: LucideIcon;
  surtitre: string;
  titre: string;
  km: ReactNode;
  centimes: number | null;
  pieces: number;
  recherche: string;
  ouvrir: () => void;
}

const simplifier = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function entrees(v: Vehicule, ouvrir: Ouvrir): Entree[] {
  const electrique = v.energie === 'electrique';
  return [
    ...v.interventions.map((i): Entree => {
      const type = i.operations[0]?.type ?? 'autre';
      return {
        cle: `i${i.id}`, genre: 'intervention', v, date: i.date, Icone: ICONES[type],
        surtitre: CATEGORIES_DEPENSE[categorieOperation(type)], titre: i.description,
        km: <Kilometrage km={i.kmAffiche} estime={i.kmEstime} />, centimes: i.totalCentimes, pieces: i.pieces.length,
        recherche: [i.description, i.garage, i.notes, ...i.operations.map((o) => libelleOperation(o.type))].join(' '),
        ouvrir: () => ouvrir({ type: 'intervention', v, fiche: i }),
      };
    }),
    ...v.energies.map((e): Entree => ({
      cle: `e${e.id}`, genre: 'energie', v, date: e.date, Icone: electrique ? Zap : Fuel,
      surtitre: electrique ? (e.lieu === 'domicile' ? 'Recharge à domicile' : 'Recharge sur borne publique') : 'Plein de gazole',
      titre: `${formaterNombre(e.quantiteMilliemes / 1000, 2)} ${electrique ? 'kWh' : 'litres'}`,
      km: e.km === null ? null : <Kilometrage km={e.km} estime={false} />, centimes: e.totalCentimes, pieces: 0,
      recherche: electrique ? 'recharge kwh borne domicile' : 'plein gazole carburant litres',
      ouvrir: () => ouvrir({ type: 'energie', v, fiche: e }),
    })),
    ...v.depensesPonctuelles.map((d): Entree => ({
      cle: `d${d.id}`, genre: 'depense', v, date: d.date, Icone: Receipt, surtitre: CATEGORIES_DEPENSE[d.categorie], titre: d.libelle,
      km: null, centimes: d.montantCentimes, pieces: 0, recherche: d.libelle, ouvrir: () => ouvrir({ type: 'depense', v, fiche: d }),
    })),
    ...v.releves.map((r): Entree => ({
      cle: `r${r.id}`, genre: 'releve', v, date: r.date, Icone: CircleGauge, surtitre: 'Relevé kilométrique', titre: r.note || 'Compteur',
      km: <Kilometrage km={r.km} estime={false} />, centimes: null, pieces: 0, recherche: `releve compteur ${r.note}`,
      ouvrir: () => ouvrir({ type: 'releve', v, fiche: r }),
    })),
  ];
}

/** Tout ce qui a été saisi, du plus récent au plus ancien. Un clic ouvre la fiche pour la modifier. */
export function Journal({ vehicules, aujourdhui, ouvrir }: { vehicules: Vehicule[]; aujourdhui: DateISO; ouvrir: Ouvrir }) {
  const [texte, setTexte] = useState('');
  const [code, setCode] = useState('');
  const [genre, setGenre] = useState('');
  const [periode, setPeriode] = useState('');
  const toutes = vehicules.flatMap((v) => entrees(v, ouvrir)).sort((a, b) => b.date.localeCompare(a.date));
  const annees = [...new Set(toutes.map((e) => e.date.slice(0, 4)))];
  const debut12 = ajouterMois(aujourdhui, -12);
  const mots = simplifier(texte).split(/\s+/).filter(Boolean);
  const visibles = toutes.filter((e) =>
    (!code || e.v.code === code) && (!genre || e.genre === genre) &&
    (!periode || (periode === '12' ? e.date > debut12 : e.date.startsWith(periode))) &&
    mots.every((m) => simplifier(e.recherche).includes(m)));
  const total = visibles.reduce((s, e) => s + (e.centimes ?? 0), 0);

  return (
    <section className="carte journal">
      <div className="filtres">
        <label className="recherche">
          <Search size={18} aria-hidden="true" />
          <input type="search" placeholder="Rechercher" aria-label="Rechercher" value={texte} onChange={(e) => setTexte(e.target.value)} />
        </label>
        {vehicules.length > 1 && (
          <select aria-label="Voiture" value={code} onChange={(e) => setCode(e.target.value)}>
            <option value="">Les deux voitures</option>
            {vehicules.map((v) => (
              <option key={v.code} value={v.code}>{nomCourt(v)}</option>
            ))}
          </select>
        )}
        <select aria-label="Type" value={genre} onChange={(e) => setGenre(e.target.value)}>
          <option value="">Tous les types</option>
          <option value="intervention">Entretiens et réparations</option>
          <option value="energie">Carburant et recharge</option>
          <option value="depense">Autres dépenses</option>
          <option value="releve">Relevés</option>
        </select>
        <select aria-label="Période" value={periode} onChange={(e) => setPeriode(e.target.value)}>
          <option value="">Toute la période</option>
          <option value="12">12 derniers mois</option>
          {annees.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
        <p>
          {visibles.length} élément{visibles.length > 1 ? 's' : ''}, <strong>{formaterMontant(total)}</strong>
        </p>
      </div>
      {visibles.length === 0 && (
        <p className="vide">{toutes.length ? 'Aucun résultat pour ces filtres.' : 'Rien pour le moment. Utilise « Ajouter » pour commencer.'}</p>
      )}
      <ul className="lignes">
        {visibles.map((e, n) => {
          const annee = e.date.slice(0, 4);
          return (
            <li key={e.v.code + e.cle}>
              {annee !== visibles[n - 1]?.date.slice(0, 4) && <h3 className="annee">{annee}</h3>}
              <button type="button" className="ligne" onClick={e.ouvrir}>
                <span className="tuile">
                  <e.Icone size={20} />
                </span>
                <span>
                  <small>
                    {e.surtitre}
                    {vehicules.length > 1 && `, ${nomCourt(e.v)}`}
                  </small>
                  <strong>{e.titre}</strong>
                </span>
                <span className="pieces">
                  {e.pieces > 0 && (
                    <>
                      <Paperclip size={15} aria-label="Pièces jointes" /> {e.pieces}
                    </>
                  )}
                </span>
                <span className="droite">
                  {formaterDate(e.date)}
                  <small>{e.km}</small>
                </span>
                <span className="droite montant">
                  {e.centimes !== null ? <strong>{formaterMontant(e.centimes)}</strong> : e.genre === 'intervention' && <small>Prix à saisir</small>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
