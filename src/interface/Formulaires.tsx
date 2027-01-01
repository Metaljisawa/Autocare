import { ExternalLink, Paperclip, Trash2, X } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { type DateISO, formaterDate } from '../domaine/dates.ts';
import { formaterKm, formaterMontant, lireNombre, versCentimes } from '../domaine/nombres.ts';
import { coutAux100 } from '../domaine/energie.ts';
import { CATEGORIES_DEPENSE, type CategorieDepense, libelleOperation, operationsPour, type TypeOperation } from '../domaine/operations.ts';
import { ESSIEUX, type Essieu, essieuxDuLibelle, marqueDuLibelle, profondeurConseillee, SAISONS, type Saison } from '../domaine/pneus.ts';
import type { Saisies, TypeSuppression, Vehicule } from '../partage/api.ts';
import { estimerAnnee, perteAnnuelle } from '../domaine/projection.ts';
import { type Demande, ICONES, libelleCategorie, nomCourt, Segments } from './commun.tsx';

interface Commun {
  aujourdhui: DateISO;
  vehicules: Vehicule[];
  /** Ferme le panneau après un enregistrement ou une suppression, puis relit les données. */
  terminer: (message: string) => void;
  /** Relit les données sans fermer. */
  relire: () => Promise<void>;
  fermer: () => void;
}
type Props<T extends Demande['type']> = Commun & { d: Extract<Demande, { type: T }> };

export function Formulaire({ d, ...c }: Commun & { d: Demande }) {
  switch (d.type) {
    case 'releve': return <Releve d={d} {...c} />;
    case 'intervention': return <Entretien d={d} {...c} />;
    case 'energie': return <Energie d={d} {...c} />;
    case 'depense': return <Depense d={d} {...c} />;
    case 'recurrence': return <Contrat d={d} {...c} />;
    case 'garantie': return <Garantie d={d} {...c} />;
    case 'regle': return <RegleEntretien d={d} {...c} />;
    case 'vehicule': return <FicheVoiture d={d} {...c} />;
    case 'budget': return <BudgetAnnuel d={d} {...c} />;
    case 'hypotheses': return <Hypotheses d={d} {...c} />;
    case 'reserve': return <Reserve d={d} {...c} />;
    case 'export': return <ExportPdf d={d} {...c} />;
    case 'pneus': return <PairePneus d={d} {...c} />;
    case 'mesures': return <MesuresPneus d={d} {...c} />;
    case 'avenir': return <ValeurEtRemplacante d={d} {...c} />;
  }
}

// ---- Lecture des champs

const messageErreur = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const decimal = (n: number | null | undefined, diviseur = 1): string =>
  n == null ? '' : String(n / diviseur).replace('.', ',');

function nombre(texte: string, nom: string): number | null {
  const n = lireNombre(texte);
  if (Number.isNaN(n)) throw new Error(`${nom} : « ${texte} » n'est pas un nombre lisible.`);
  return n;
}
function entier(texte: string, nom: string): number | null {
  const n = nombre(texte, nom);
  if (n !== null && !Number.isInteger(n)) throw new Error(`${nom} : saisis un nombre sans virgule.`);
  return n;
}
const montant = (texte: string, nom: string): number | null => {
  const n = nombre(texte, nom);
  return n === null ? null : versCentimes(n);
};
function requis(n: number | null, nom: string): number {
  if (n === null) throw new Error(`${nom} : ce champ est à remplir.`);
  return n;
}

/** Champs texte d'un formulaire, avec de quoi les relier aux contrôles. */
function useChamps<C extends Record<string, string>>(initial: C) {
  const [champs, setChamps] = useState(initial);
  const lier = (nom: keyof C & string) => ({
    value: champs[nom] ?? '',
    onChange: (e: { target: { value: string } }) => setChamps((c) => ({ ...c, [nom]: e.target.value })),
  });
  return { champs, lier, fixer: (nom: keyof C & string, valeur: string) => setChamps((c) => ({ ...c, [nom]: valeur })) };
}

// ---- Cadre commun

function Champ({ nom, aide, suffixe, children }: { nom: string; aide?: ReactNode; suffixe?: string; children: ReactNode }) {
  return (
    <label className="champ">
      <span>{nom}</span>
      <span className={suffixe ? 'avec-suffixe' : ''}>
        {children}
        {suffixe && <i>{suffixe}</i>}
      </span>
      {aide && <small>{aide}</small>}
    </label>
  );
}

function Cadre({ titre, action = 'Enregistrer', valider, supprimer, extra, terminer, fermer, children }: Pick<Commun, 'terminer' | 'fermer'> & {
  titre: string;
  action?: string;
  /** null : rien n'a été fait, le panneau reste ouvert. */
  valider: () => Promise<string | void | null>;
  supprimer?: { type: TypeSuppression; id: number } | false;
  extra?: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const [touche, setTouche] = useState(false);
  useEffect(() => ref.current?.showModal(), []);

  async function executer(faire: () => Promise<string | void | null>) {
    setEnCours(true);
    setErreur(null);
    try {
      const texte = await faire();
      if (texte === null) setEnCours(false);
      else terminer(texte || 'Enregistré');
    } catch (e) {
      setErreur(messageErreur(e));
      setEnCours(false);
    }
  }
  function envoyer(e: FormEvent) {
    e.preventDefault();
    void executer(valider);
  }

  return (
    <dialog
      ref={ref} className="panneau" aria-label={titre} onCancel={(e) => { e.preventDefault(); fermer(); }}
      onMouseDown={(e) => e.target === ref.current && !touche && fermer()}
    >
      <form onSubmit={envoyer} onChange={() => setTouche(true)}>
        <header>
          <h2>{titre}</h2>
          <button type="button" className="rond" onClick={fermer} aria-label="Fermer sans enregistrer">
            <X size={18} />
          </button>
        </header>
        <div className="champs">{children}</div>
        <footer>
          {erreur && <p className="erreur" role="alert">{erreur}</p>}
          <button type="submit" className="principal" disabled={enCours}>{action}</button>
          {extra}
          {supprimer && (
            <button
              type="button" className="danger" disabled={enCours}
              onClick={() => confirmer
                ? void executer(async () => { await window.autocare.supprimer(supprimer.type, supprimer.id); return 'Supprimé'; })
                : setConfirmer(true)}
            >
              <Trash2 size={16} /> {confirmer ? 'Confirmer la suppression' : 'Supprimer'}
            </button>
          )}
        </footer>
      </form>
    </dialog>
  );
}

function ChoixVoiture({ vehicules, v, changer, fige }: { vehicules: Vehicule[]; v: Vehicule; changer: (v: Vehicule) => void; fige: boolean }) {
  if (fige) return <p className="discret">{v.nom}</p>;
  return (
    <Segments
      nom="Voiture" valeur={v.code} choix={vehicules.map((x) => [x.code, nomCourt(x)] as const)}
      changer={(code) => changer(vehicules.find((x) => x.code === code)!)}
    />
  );
}

const aideKm = (v: Vehicule) => {
  const dernier = v.points.at(-1);
  return dernier ? `Dernier connu : ${formaterKm(dernier.km)} le ${formaterDate(dernier.date)}` : undefined;
};

// ---- Formulaires

function Releve({ d, aujourdhui, vehicules, ...c }: Props<'releve'>) {
  const [v, setV] = useState(d.v);
  const { champs, lier } = useChamps({ date: d.fiche?.date ?? aujourdhui, km: decimal(d.fiche?.km), note: d.fiche?.note ?? '' });
  // Un seul relevé par jour : une nouvelle valeur corrige celle du jour, et le panneau le dit avant d'enregistrer.
  const remplace = d.fiche ? undefined : v.releves.find((r) => r.date === champs.date);
  return (
    <Cadre
      {...c} titre={d.fiche ? 'Modifier le relevé' : 'Ajouter un relevé'} supprimer={d.fiche && { type: 'releve', id: d.fiche.id }}
      valider={async () => void (await window.autocare.enregistrer('releve', d.fiche?.id ?? remplace?.id ?? null, {
        vehiculeId: v.id, date: champs.date, km: requis(entier(champs.km, 'Kilométrage'), 'Kilométrage'),
        note: champs.note || (remplace?.note ?? ''),
      }))}
    >
      <ChoixVoiture vehicules={vehicules} v={v} changer={setV} fige={!!d.fiche} />
      <Champ nom="Kilométrage au compteur" suffixe="km" aide={aideKm(v)}>
        <input inputMode="numeric" autoFocus className="grand" {...lier('km')} />
      </Champ>
      <Champ nom="Date" aide={remplace && `Remplacera le relevé de ${formaterKm(remplace.km)} déjà saisi ce jour-là.`}>
        <input type="date" max={aujourdhui} {...lier('date')} />
      </Champ>
      <Champ nom="Note (facultatif)">
        <input {...lier('note')} />
      </Champ>
    </Cadre>
  );
}

type Detail = Partial<Record<TypeOperation, { pieces: string; oeuvre: string }>>;

function Entretien({ d, aujourdhui, vehicules, relire, ...c }: Props<'intervention'>) {
  const f = d.fiche;
  const [v, setV] = useState(d.v);
  const [choisies, setChoisies] = useState<TypeOperation[]>(f?.operations.map((o) => o.type) ?? (d.operation ? [d.operation] : []));
  const [detail, setDetail] = useState<Detail>(() => Object.fromEntries(
    f?.operations.map((o) => [o.type, { pieces: decimal(o.piecesCentimes, 100), oeuvre: decimal(o.mainOeuvreCentimes, 100) }]) ?? [],
  ));
  const [pieces, setPieces] = useState(f?.pieces ?? []);
  const [aRetirer, setARetirer] = useState<number | null>(null);
  const [erreurPiece, setErreurPiece] = useState<string | null>(null);
  // Si l'ajout du fichier échoue après l'enregistrement, un nouvel essai modifie la fiche au lieu de la dupliquer.
  const idCree = useRef<number | null>(f?.id ?? null);
  const { champs, lier } = useChamps({
    date: f?.date ?? aujourdhui, km: decimal(f?.km), garage: f?.garage ?? '', total: decimal(f?.totalCentimes, 100),
    description: f?.description ?? '', notes: f?.notes ?? '',
  });
  const garages = [...new Set(vehicules.flatMap((x) => x.interventions.map((i) => i.garage)).filter(Boolean))];
  const proposees = [...new Set([...choisies, ...operationsPour(v.energie)])].sort(
    (a, b) => operationsPour(v.energie).indexOf(a) - operationsPour(v.energie).indexOf(b),
  );

  const basculer = (t: TypeOperation) =>
    setChoisies((l) => (l.includes(t) ? l.filter((x) => x !== t) : [...l, t]));
  const noter = (t: TypeOperation, cle: 'pieces' | 'oeuvre', valeur: string) =>
    setDetail((x) => ({ ...x, [t]: { pieces: '', oeuvre: '', ...x[t], [cle]: valeur } }));

  async function enregistrer(): Promise<number> {
    const id = await window.autocare.enregistrer('intervention', idCree.current, {
      vehiculeId: v.id, date: champs.date, km: entier(champs.km, 'Kilométrage'), description: champs.description, garage: champs.garage,
      totalCentimes: montant(champs.total, 'Total'), notes: champs.notes,
      operations: choisies.map((type) => ({
        type,
        piecesCentimes: montant(detail[type]?.pieces ?? '', `Pièces, ${libelleOperation(type)}`),
        mainOeuvreCentimes: montant(detail[type]?.oeuvre ?? '', `Main-d'œuvre, ${libelleOperation(type)}`),
      })),
    });
    idCree.current = id;
    return id;
  }

  async function surPiece(action: () => Promise<unknown>) {
    setErreurPiece(null);
    try {
      await action();
    } catch (e) {
      setErreurPiece(messageErreur(e));
    }
  }

  return (
    <Cadre
      {...c} titre={f ? "Modifier l'entretien" : 'Ajouter un entretien'} supprimer={f && { type: 'intervention', id: f.id }}
      valider={async () => void (await enregistrer())}
      extra={!f && <JoindreApres enregistrer={enregistrer} terminer={c.terminer} signaler={setErreurPiece} relire={relire} />}
    >
      <ChoixVoiture vehicules={vehicules} v={v} fige={!!f} changer={(x) => { setV(x); setChoisies((l) => l.filter((t) => operationsPour(x.energie).includes(t))); }} />
      <fieldset>
        <legend>Opérations</legend>
        <div className="choix">
          {proposees.map((t) => {
            const Icone = ICONES[t];
            return (
              <button key={t} type="button" aria-pressed={choisies.includes(t)} onClick={() => basculer(t)}>
                <Icone size={16} /> {libelleOperation(t)}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="deux">
        <Champ nom="Date">
          <input type="date" max={aujourdhui} {...lier('date')} />
        </Champ>
        <Champ nom="Kilométrage" suffixe="km">
          <input inputMode="numeric" {...lier('km')} />
        </Champ>
        <Champ nom="Total de la facture" suffixe="€">
          <input inputMode="decimal" {...lier('total')} />
        </Champ>
        <Champ nom="Garage">
          <input list="garages" {...lier('garage')} />
          <datalist id="garages">{garages.map((g) => <option key={g} value={g} />)}</datalist>
        </Champ>
      </div>
      {choisies.length > 0 && (
        <details open={f?.operations.some((o) => o.piecesCentimes !== null || o.mainOeuvreCentimes !== null)}>
          <summary>Détailler pièces et main-d'œuvre</summary>
          {choisies.map((t) => (
            <div key={t} className="detail">
              <span>{libelleOperation(t)}</span>
              <Champ nom="Pièces" suffixe="€">
                <input inputMode="decimal" value={detail[t]?.pieces ?? ''} onChange={(e) => noter(t, 'pieces', e.target.value)} />
              </Champ>
              <Champ nom="Main-d'œuvre" suffixe="€">
                <input inputMode="decimal" value={detail[t]?.oeuvre ?? ''} onChange={(e) => noter(t, 'oeuvre', e.target.value)} />
              </Champ>
            </div>
          ))}
        </details>
      )}
      <Champ nom="Description" aide="Laisse vide pour reprendre le nom des opérations.">
        <input {...lier('description')} />
      </Champ>
      <Champ nom="Notes">
        <textarea rows={3} {...lier('notes')} />
      </Champ>
      {erreurPiece && <p className="erreur" role="alert">{erreurPiece}</p>}
      {f && (
        <fieldset>
          <legend>Factures et photos</legend>
          <ul className="fichiers">
            {pieces.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => void surPiece(() => window.autocare.ouvrirPiece(p.id))}>
                  <ExternalLink size={16} /> <span>{p.nom}</span>
                </button>
                <button
                  type="button" className={aRetirer === p.id ? 'danger' : ''} aria-label={`Retirer ${p.nom}`}
                  onClick={() => void surPiece(async () => {
                    if (aRetirer !== p.id) return setARetirer(p.id);
                    await window.autocare.supprimer('piece', p.id);
                    setPieces((l) => l.filter((x) => x.id !== p.id));
                    await relire();
                  })}
                >
                  <Trash2 size={16} /> {aRetirer === p.id && 'Confirmer'}
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => void surPiece(async () => {
              if ((await window.autocare.joindre(f.id)) === null) return;
              const etat = await window.autocare.lireEtat();
              setPieces(etat.vehicules.flatMap((x) => x.interventions).find((i) => i.id === f.id)?.pieces ?? []);
              await relire();
            })}
          >
            <Paperclip size={16} /> Joindre un fichier
          </button>
        </fieldset>
      )}
    </Cadre>
  );
}

function JoindreApres({ enregistrer, terminer, signaler, relire }: Pick<Commun, 'terminer' | 'relire'> & {
  enregistrer: () => Promise<number>; signaler: (m: string | null) => void;
}) {
  const [enCours, setEnCours] = useState(false);
  return (
    <button
      type="button" disabled={enCours}
      onClick={async () => {
        setEnCours(true);
        signaler(null);
        try {
          const joints = await window.autocare.joindre(await enregistrer());
          terminer(joints ? 'Enregistré avec sa facture' : 'Enregistré, sans fichier joint');
        } catch (e) {
          signaler(messageErreur(e));
          setEnCours(false);
          await relire();
        }
      }}
    >
      <Paperclip size={16} /> Enregistrer et joindre la facture
    </button>
  );
}

function Energie({ d, aujourdhui, vehicules, ...c }: Props<'energie'>) {
  const f = d.fiche;
  const [v, setV] = useState(d.v);
  const [lieu, setLieu] = useState<'domicile' | 'borne_publique'>(f?.lieu ?? 'domicile');
  const { champs, lier } = useChamps({
    date: f?.date ?? aujourdhui, quantite: decimal(f?.quantiteMilliemes, 1000), total: decimal(f?.totalCentimes, 100), km: decimal(f?.km),
  });
  const electrique = v.energie === 'electrique';
  const nom = electrique ? 'Énergie' : 'Quantité';
  return (
    <Cadre
      {...c} titre={`${f ? 'Modifier' : 'Ajouter'} ${electrique ? 'une recharge' : 'un plein'}`} supprimer={f && { type: 'energie', id: f.id }}
      valider={async () => void (await window.autocare.enregistrer('energie', f?.id ?? null, {
        vehiculeId: v.id, date: champs.date, quantiteMilliemes: Math.round(requis(nombre(champs.quantite, nom), nom) * 1000),
        totalCentimes: requis(montant(champs.total, 'Prix payé'), 'Prix payé'), km: entier(champs.km, 'Kilométrage'), lieu: electrique ? lieu : null,
      }))}
    >
      <ChoixVoiture vehicules={vehicules} v={v} changer={setV} fige={!!f} />
      {electrique && (
        <Segments nom="Lieu" valeur={lieu} changer={setLieu} choix={[['domicile', 'À domicile'], ['borne_publique', 'Borne publique']]} />
      )}
      <div className="deux">
        <Champ nom={nom} suffixe={electrique ? 'kWh' : 'L'}>
          <input inputMode="decimal" autoFocus {...lier('quantite')} />
        </Champ>
        <Champ nom="Prix payé" suffixe="€">
          <input inputMode="decimal" {...lier('total')} />
        </Champ>
        <Champ nom="Kilométrage" suffixe="km" aide={aideKm(v)}>
          <input inputMode="numeric" {...lier('km')} />
        </Champ>
        <Champ nom="Date">
          <input type="date" max={aujourdhui} {...lier('date')} />
        </Champ>
      </div>
    </Cadre>
  );
}

function Depense({ d, aujourdhui, vehicules, ...c }: Props<'depense'>) {
  const f = d.fiche;
  const [v, setV] = useState(d.v);
  const [categorie, setCategorie] = useState<Saisies['depense']['categorie']>(f?.categorie ?? 'autre');
  const { champs, lier } = useChamps({ date: f?.date ?? aujourdhui, libelle: f?.libelle ?? '', montant: decimal(f?.montantCentimes, 100) });
  return (
    <Cadre
      {...c} titre={f ? 'Modifier la dépense' : 'Ajouter une dépense'} supprimer={f && { type: 'depense', id: f.id }}
      valider={async () => void (await window.autocare.enregistrer('depense', f?.id ?? null, {
        vehiculeId: v.id, date: champs.date, categorie, libelle: champs.libelle, montantCentimes: requis(montant(champs.montant, 'Montant'), 'Montant'),
      }))}
    >
      <ChoixVoiture vehicules={vehicules} v={v} changer={setV} fige={!!f} />
      <Champ nom="Montant" suffixe="€">
        <input inputMode="decimal" autoFocus className="grand" {...lier('montant')} />
      </Champ>
      <Champ nom="Libellé" aide="Par exemple : péage, stationnement, accessoire.">
        <input {...lier('libelle')} />
      </Champ>
      <Champ nom="Date">
        <input type="date" max={aujourdhui} {...lier('date')} />
      </Champ>
      <Segments nom="Catégorie" valeur={categorie} changer={setCategorie} choix={[['autre', 'Autre'], ['assurance', 'Assurance']]} />
      <p className="discret">Pour une assurance ou une mensualité qui revient, ajoute plutôt un contrat depuis la fiche de la voiture.</p>
    </Cadre>
  );
}

function Contrat({ d, aujourdhui, vehicules, ...c }: Props<'recurrence'>) {
  const f = d.fiche;
  const [v, setV] = useState(d.v);
  const [categorie, setCategorie] = useState<Saisies['recurrence']['categorie']>(f?.categorie ?? d.categorie ?? 'assurance');
  const { champs, lier } = useChamps({
    libelle: f?.libelle ?? '', montant: decimal(f?.montantCentimes, 100), periodicite: String(f?.periodiciteMois ?? 1),
    debut: f?.debut ?? aujourdhui, fin: f?.fin ?? '', km: decimal(f?.kmContrat), option: decimal(f?.optionAchatCentimes, 100), note: f?.note ?? '',
  });
  const [optionLevee, setOptionLevee] = useState(f?.optionLevee ?? false);
  const financement = categorie === 'financement';
  return (
    <Cadre
      {...c} titre={f ? 'Modifier le contrat' : 'Ajouter un contrat'} supprimer={f && { type: 'recurrence', id: f.id }}
      valider={async () => void (await window.autocare.enregistrer('recurrence', f?.id ?? null, {
        vehiculeId: v.id, categorie, libelle: champs.libelle, montantCentimes: requis(montant(champs.montant, 'Montant'), 'Montant'),
        periodiciteMois: Number(champs.periodicite), debut: champs.debut, fin: champs.fin || null,
        kmContrat: financement ? entier(champs.km, 'Kilométrage prévu') : null,
        optionAchatCentimes: financement ? montant(champs.option, "Option d'achat") : null,
        optionLevee: financement && optionLevee, note: champs.note,
      }))}
    >
      <ChoixVoiture vehicules={vehicules} v={v} changer={setV} fige={!!f} />
      <Segments
        nom="Catégorie" valeur={categorie} changer={setCategorie}
        choix={[['assurance', 'Assurance'], ['financement', 'Location ou crédit'], ['entretien', 'Entretien']]}
      />
      <Champ nom="Libellé">
        <input autoFocus {...lier('libelle')} />
      </Champ>
      <div className="deux">
        <Champ nom="Montant" suffixe="€">
          <input inputMode="decimal" {...lier('montant')} />
        </Champ>
        <Champ nom="Prélèvement">
          <select {...lier('periodicite')}>
            {[[1, 'Tous les mois'], [3, 'Tous les 3 mois'], [6, 'Tous les 6 mois'], [12, 'Tous les ans']].map(([n, t]) => (
              <option key={n} value={n}>{t}</option>
            ))}
          </select>
        </Champ>
        <Champ nom="Premier prélèvement">
          <input type="date" {...lier('debut')} />
        </Champ>
        <Champ nom="Fin (facultatif)">
          <input type="date" {...lier('fin')} />
        </Champ>
        {financement && (
          <>
            <Champ nom="Kilométrage prévu" suffixe="km">
              <input inputMode="numeric" {...lier('km')} />
            </Champ>
            <Champ nom="Option d'achat" suffixe="€">
              <input inputMode="decimal" {...lier('option')} />
            </Champ>
          </>
        )}
      </div>
      {financement && (
        <Case coche={optionLevee} changer={setOptionLevee}>Compter l'achat en fin de contrat dans la projection</Case>
      )}
      <Champ nom="Notes">
        <textarea rows={2} {...lier('note')} />
      </Champ>
    </Cadre>
  );
}

function Garantie({ d, aujourdhui: _a, vehicules, ...c }: Props<'garantie'>) {
  const f = d.fiche;
  const [v, setV] = useState(d.v);
  const { champs, lier } = useChamps({ nom: f?.nom ?? '', duree: decimal(f?.dureeMois), km: decimal(f?.limiteKm), note: f?.note ?? '' });
  return (
    <Cadre
      {...c} titre={f ? 'Modifier la garantie' : 'Ajouter une garantie'} supprimer={f && { type: 'garantie', id: f.id }}
      valider={async () => void (await window.autocare.enregistrer('garantie', f?.id ?? null, {
        vehiculeId: v.id, nom: champs.nom, dureeMois: requis(entier(champs.duree, 'Durée'), 'Durée'), limiteKm: entier(champs.km, 'Limite'), note: champs.note,
      }))}
    >
      <ChoixVoiture vehicules={vehicules} v={v} changer={setV} fige={!!f} />
      <Champ nom="Nom">
        <input autoFocus {...lier('nom')} />
      </Champ>
      <div className="deux">
        <Champ nom="Durée depuis l'immatriculation" suffixe="mois">
          <input inputMode="numeric" {...lier('duree')} />
        </Champ>
        <Champ nom="Limite (facultatif)" suffixe="km">
          <input inputMode="numeric" {...lier('km')} />
        </Champ>
      </div>
      <Champ nom="Notes">
        <textarea rows={2} {...lier('note')} />
      </Champ>
    </Cadre>
  );
}

function RegleEntretien({ d, aujourdhui, vehicules: _v, ...c }: Props<'regle'>) {
  const r = d.fiche;
  const { champs, lier } = useChamps({
    km: decimal(r.intervalleKm), mois: decimal(r.intervalleMois), seuilKm: decimal(r.seuilKm), seuilJours: decimal(r.seuilJours),
    source: r.source, cout: decimal(r.coutCentimes, 100), reportDate: r.reportDate ?? '', reportKm: decimal(r.reportKm),
  });
  const [kmConfirme, setKmConfirme] = useState(r.kmConfirme);
  const [moisConfirme, setMoisConfirme] = useState(r.moisConfirme);
  const [active, setActive] = useState(r.active);
  const e = r.echeance;
  return (
    <Cadre
      {...c} titre={r.libelle}
      valider={async () => void (await window.autocare.enregistrer('regle', r.id, {
        intervalleKm: entier(champs.km, 'Intervalle en km'), kmConfirme, intervalleMois: entier(champs.mois, 'Intervalle en mois'), moisConfirme,
        seuilKm: requis(entier(champs.seuilKm, "Seuil d'alerte en km"), "Seuil d'alerte en km"),
        seuilJours: requis(entier(champs.seuilJours, "Seuil d'alerte en jours"), "Seuil d'alerte en jours"),
        source: champs.source, coutCentimes: montant(champs.cout, 'Coût estimé'), reportDate: champs.reportDate || null, reportKm: entier(champs.reportKm, 'Report en km'), active,
      }))}
    >
      <p className="discret">
        {d.v.nom}.{' '}
        {r.derniere
          ? `Dernière réalisation le ${formaterDate(r.derniere.date)}.`
          : d.v.historiqueComplet ? 'Jamais réalisé.' : 'Dernière réalisation inconnue : ajoute un entretien pour la renseigner.'}
      </p>
      <fieldset>
        <legend>Intervalle</legend>
        <p className="discret">Le premier des deux atteint déclenche l'alerte. Laisse vide si tu ne connais pas la valeur.</p>
        <div className="deux">
          <div>
            <Champ nom="Distance" suffixe="km">
              <input inputMode="numeric" autoFocus {...lier('km')} />
            </Champ>
            <Case coche={kmConfirme} changer={setKmConfirme}>Confirmé par le constructeur</Case>
          </div>
          <div>
            <Champ nom="Durée" suffixe="mois">
              <input inputMode="numeric" {...lier('mois')} />
            </Champ>
            <Case coche={moisConfirme} changer={setMoisConfirme}>Confirmé par le constructeur</Case>
          </div>
        </div>
      </fieldset>
      <Champ nom="Source">
        <input {...lier('source')} />
      </Champ>
      <Champ
        nom="Coût estimé" suffixe="€"
        aide={r.cout?.origine === 'historique' ? `Vide : ${formaterMontant(r.cout.valeur)}, d'après ton historique.` : 'Utilisé dans la projection des dépenses.'}
      >
        <input inputMode="decimal" {...lier('cout')} />
      </Champ>
      <fieldset>
        <legend>Me prévenir</legend>
        <div className="deux">
          <Champ nom="Distance avant" suffixe="km">
            <input inputMode="numeric" {...lier('seuilKm')} />
          </Champ>
          <Champ nom="Délai avant" suffixe="jours">
            <input inputMode="numeric" {...lier('seuilJours')} />
          </Champ>
        </div>
      </fieldset>
      {r.parPneus && <p className="discret">L'échéance vient du suivi des pneus. Saisis un intervalle ici pour le remplacer par une règle fixe.</p>}
      {!r.parPneus && e.statut !== 'a_renseigner' && (
        <fieldset>
          <legend>Reporter cette échéance</legend>
          <div className="deux">
            {e.dateLimite && (
              <Champ nom="Nouvelle date">
                <input type="date" min={aujourdhui} {...lier('reportDate')} />
              </Champ>
            )}
            {e.kmLimite !== null && (
              <Champ nom="Nouveau kilométrage" suffixe="km">
                <input inputMode="numeric" {...lier('reportKm')} />
              </Champ>
            )}
          </div>
          <p className="discret">Le report s'efface de lui-même quand l'entretien est fait.</p>
        </fieldset>
      )}
      <Case coche={active} changer={setActive}>Suivre cet entretien</Case>
    </Cadre>
  );
}

function Case({ coche, changer, children }: { coche: boolean; changer: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="case">
      <input type="checkbox" checked={coche} onChange={(e) => changer(e.target.checked)} />
      {children}
    </label>
  );
}

function FicheVoiture({ d, aujourdhui, vehicules: _v, ...c }: Props<'vehicule'>) {
  const { v } = d;
  const [auJour, setAuJour] = useState(v.immatriculationPrecision === 'jour');
  const { champs, lier } = useChamps({
    version: v.version, date: v.immatriculationDate, km: decimal(v.kmAnnuelEstime), financement: v.financement,
  });
  return (
    <Cadre
      {...c} titre={v.nom}
      valider={async () => void (await window.autocare.enregistrer('vehicule', v.id, {
        version: champs.version, immatriculationDate: champs.date, immatriculationPrecision: auJour ? 'jour' : 'mois',
        kmAnnuelEstime: requis(entier(champs.km, 'Estimation annuelle'), 'Estimation annuelle'), financement: champs.financement,
      }))}
    >
      <Champ nom="Version">
        <input autoFocus {...lier('version')} />
      </Champ>
      <Champ nom="Première immatriculation">
        <input type="date" max={aujourdhui} {...lier('date')} />
      </Champ>
      <Case coche={auJour} changer={setAuJour}>Le jour est exact, pas seulement le mois</Case>
      <Champ nom="Estimation annuelle" suffixe="km" aide="Utilisée tant que les relevés couvrent moins de 90 jours.">
        <input inputMode="numeric" {...lier('km')} />
      </Champ>
      <Champ nom="Financement">
        <input {...lier('financement')} />
      </Champ>
    </Cadre>
  );
}

const CATEGORIES = Object.keys(CATEGORIES_DEPENSE) as CategorieDepense[];

function BudgetAnnuel({ d, aujourdhui, vehicules: _v, ...c }: Props<'budget'>) {
  const { v, annee } = d;
  const actuels = v.budgets.filter((b) => b.annee === annee);
  const { champs, lier, fixer } = useChamps(
    Object.fromEntries(CATEGORIES.map((k) => [k, decimal(actuels.find((b) => b.categorie === k)?.centimes, 100)])) as Record<CategorieDepense, string>,
  );
  const estimations = estimerAnnee(v, annee, aujourdhui);
  const lisibles = CATEGORIES.map((k) => lireNombre(champs[k])).filter((n): n is number => n !== null && !Number.isNaN(n));
  return (
    <Cadre
      {...c} titre={`Budget ${annee}, ${nomCourt(v)}`}
      valider={async () => void (await window.autocare.enregistrer('budget', null, {
        vehiculeId: v.id, annee, montants: Object.fromEntries(CATEGORIES.map((k) => [k, montant(champs[k], CATEGORIES_DEPENSE[k])])),
      }))}
    >
      <p className="discret">Montants pour toute l'année. Laisse vide une catégorie que tu ne veux pas suivre.</p>
      <div>
        <button
          type="button"
          onClick={() => {
            for (const k of CATEGORIES) if (estimations[k]) fixer(k, String(Math.ceil(estimations[k] / 1000) * 10));
          }}
        >
          Remplir avec les prévisions
        </button>
      </div>
      <div className="deux">
        {CATEGORIES.map((k) => (
          <Champ
            key={k} nom={libelleCategorie(k, [v])} suffixe="€"
            aide={estimations[k] ? `Prévision : ${formaterMontant(estimations[k])}` : undefined}
          >
            <input inputMode="decimal" {...lier(k)} />
          </Champ>
        ))}
      </div>
      <p>
        Total : <strong>{formaterMontant(versCentimes(lisibles.reduce((s, n) => s + n, 0)))}</strong>
      </p>
    </Cadre>
  );
}

function Hypotheses({ d, aujourdhui: _a, vehicules: _v, ...c }: Props<'hypotheses'>) {
  const { v } = d;
  const { consommation, prixEnergie, decoteAnnuelle } = v.hypotheses;
  const saisie = (e: typeof consommation) => (e.origine === 'saisi' ? decimal(e.valeur, 1000) : '');
  const { champs, lier } = useChamps({ conso: saisie(consommation), prix: saisie(prixEnergie), decote: decimal(decoteAnnuelle, 100) });
  const unite = v.energie === 'diesel' ? 'L' : 'kWh';
  const millieme = (t: string, nom: string) => {
    const n = nombre(t, nom);
    return n === null ? null : Math.round(n * 1000);
  };
  const actuelle = (e: typeof consommation, suffixe: string) =>
    e.origine === 'saisi' ? 'Vide : retour à ton historique ou à la valeur par défaut.' : `Vide : ${decimal(e.valeur, 1000)} ${suffixe}. ${e.detail}.`;
  const loue = v.recurrences.some((r) => r.categorie === 'financement');
  return (
    <Cadre
      {...c} titre={`Énergie et valeur, ${nomCourt(v)}`}
      valider={async () => void (await window.autocare.enregistrer('hypotheses', null, {
        vehiculeId: v.id, consommation: millieme(champs.conso, 'Consommation'), prixEnergie: millieme(champs.prix, 'Prix'),
        decoteAnnuelle: montant(champs.decote, 'Perte de valeur'),
      }))}
    >
      <p className="discret">
        Ces valeurs servent à la projection et au comparatif. Aujourd'hui : {formaterMontant(Math.round(coutAux100(consommation.valeur, prixEnergie.valeur)))}{' '}
        d'énergie aux 100 km.
      </p>
      <Champ nom="Consommation aux 100 km" suffixe={unite} aide={actuelle(consommation, unite)}>
        <input inputMode="decimal" autoFocus {...lier('conso')} />
      </Champ>
      <Champ nom={`Prix du ${unite === 'L' ? 'litre' : 'kWh'}`} suffixe="€" aide={actuelle(prixEnergie, '€')}>
        <input inputMode="decimal" {...lier('prix')} />
      </Champ>
      {!loue && (
        <Champ
          nom="Perte de valeur par an (facultatif)" suffixe="€"
          aide="Ce que la voiture perd à la revente chaque année. Sert seulement au coût total du comparatif."
        >
          <input inputMode="decimal" {...lier('decote')} />
        </Champ>
      )}
    </Cadre>
  );
}

function Reserve({ d, aujourdhui: _a, vehicules: _v, ...c }: Props<'reserve'>) {
  const { champs, lier } = useChamps({ pourcent: d.reserve.origine === 'saisi' ? decimal(d.reserve.valeur) : '' });
  return (
    <Cadre
      {...c} titre="Réserve pour imprévus"
      valider={async () => void (await window.autocare.enregistrer('reserve', null, { pourcent: entier(champs.pourcent, 'Réserve') }))}
    >
      <p className="discret">Ce pourcentage s'ajoute aux dépenses prévues des deux voitures, pour absorber une panne ou une hausse de prix.</p>
      <Champ nom="Réserve" suffixe="%" aide="Vide : 10 %, la valeur de départ.">
        <input inputMode="numeric" autoFocus className="grand" {...lier('pourcent')} />
      </Champ>
    </Cadre>
  );
}

function ExportPdf({ d, aujourdhui: _a, vehicules: _v, ...c }: Props<'export'>) {
  const [masquer, setMasquer] = useState(false);
  return (
    <Cadre
      {...c} titre={`Carnet PDF, ${nomCourt(d.v)}`} action="Créer le PDF"
      valider={async () => {
        const fichier = await window.autocare.exporterCarnet(d.v.id, masquer);
        return fichier && `Carnet enregistré : ${fichier}`;
      }}
    >
      <p>Le carnet contient l'identité de la voiture, ses entretiens du plus ancien au plus récent, ses relevés et la liste des factures jointes.</p>
      <Case coche={masquer} changer={setMasquer}>Masquer les coûts, pour une revente</Case>
      <p className="discret">
        Avec cette option, ni les montants ni le financement n'apparaissent. Les notes et descriptions restent telles que tu les as écrites.
      </p>
    </Cadre>
  );
}

const dixiemes = (texte: string, nom: string): number | null => {
  const n = nombre(texte, nom);
  return n === null ? null : Math.round(n * 10);
};

function PairePneus({ d, aujourdhui, vehicules: _v, ...c }: Props<'pneus'>) {
  const { v, fiche: f, facture } = d;
  const devines = facture ? essieuxDuLibelle(facture.description) : null;
  const [cote, setCote] = useState<Essieu | 'deux'>(f?.essieu ?? (devines?.length === 1 ? devines[0]! : 'deux'));
  const [saison, setSaison] = useState<Saison | ''>(f?.saison ?? '');
  const { champs, lier } = useChamps({
    marque: f?.marque ?? (facture ? marqueDuLibelle(facture.description) : ''), dimension: f?.dimension ?? '',
    pose: f?.pose ?? facture?.date ?? (d.origine ? v.immatriculationDate : aujourdhui),
    neuve: decimal(f?.profondeurNeuve, 10), prix: decimal(f?.prixCentimes, 100), note: f?.note ?? (d.origine ? "Pneus d'origine" : ''),
  });
  // Si la seconde paire est refusée, un nouvel essai ne recrée pas la première.
  const creees = useRef<Partial<Record<Essieu, number>>>({});
  return (
    <Cadre
      {...c} titre={f ? `Pneus ${ESSIEUX[f.essieu].toLowerCase()}` : 'Ajouter des pneus'} supprimer={f && { type: 'pneus', id: f.id }}
      valider={async () => {
        for (const essieu of cote === 'deux' ? (['avant', 'arriere'] as const) : [cote]) {
          creees.current[essieu] = await window.autocare.enregistrer('pneus', f?.id ?? creees.current[essieu] ?? null, {
            vehiculeId: v.id, essieu, marque: champs.marque, dimension: champs.dimension, saison: saison || null, pose: champs.pose,
            profondeurNeuve: dixiemes(champs.neuve, 'Profondeur à neuf'), prixCentimes: montant(champs.prix, 'Prix de remplacement'),
            interventionId: f?.interventionId ?? facture?.id ?? null, note: champs.note,
          });
        }
      }}
    >
      {facture && <p className="discret">D'après la facture « {facture.description} » du {formaterDate(facture.date)}.</p>}
      <Segments
        nom="Position à la pose" valeur={cote} changer={setCote}
        choix={[...(f ? [] : [['deux', 'Les quatre'] as const]), ['avant', 'Avant'], ['arriere', 'Arrière']]}
      />
      <div className="deux">
        <Champ nom="Marque et modèle">
          <input autoFocus {...lier('marque')} />
        </Champ>
        <Champ nom="Dimension (facultatif)" aide="Gravée sur le flanc, par exemple 205/50 R17.">
          <input {...lier('dimension')} />
        </Champ>
        <Champ nom="Date de pose">
          <input type="date" max={aujourdhui} {...lier('pose')} />
        </Champ>
        <Champ nom="Type">
          <select value={saison} onChange={(e) => setSaison(e.target.value as Saison | '')}>
            <option value="">Non précisé</option>
            {Object.entries(SAISONS).map(([cle, nom]) => <option key={cle} value={cle}>{nom}</option>)}
          </select>
        </Champ>
        <Champ nom="Profondeur à neuf (facultatif)" suffixe="mm" aide="Affine l'usure dès la première mesure.">
          <input inputMode="decimal" {...lier('neuve')} />
        </Champ>
        <Champ nom="Prix de remplacement, la paire" suffixe="€" aide={f?.prix?.origine === 'historique' ? `Vide : ${formaterMontant(f.prix.valeur)}, payé la dernière fois.` : 'Vide : prix de la facture, si elle est connue.'}>
          <input inputMode="decimal" {...lier('prix')} />
        </Champ>
      </div>
      <Champ nom="Notes">
        <textarea rows={2} {...lier('note')} />
      </Champ>
      {!f && <p className="discret">La paire montée avant sur le même essieu sera considérée comme remplacée à cette date.</p>}
    </Cadre>
  );
}

function MesuresPneus({ d, aujourdhui, vehicules: _v, ...c }: Props<'mesures'>) {
  const montes = d.v.pneus.filter((p) => p.essieuActuel !== null).sort((a, b) => (a.essieuActuel === 'avant' ? -1 : 1) - (b.essieuActuel === 'avant' ? -1 : 1));
  const { champs, lier } = useChamps<Record<string, string>>({ date: aujourdhui });
  return (
    <Cadre
      {...c} titre="Mesurer l'usure"
      valider={async () => void (await window.autocare.enregistrer('mesures', null, {
        date: champs.date!,
        valeurs: montes.flatMap((p) => {
          const n = dixiemes(champs[p.id] ?? '', ESSIEUX[p.essieuActuel!]);
          return n === null ? [] : [{ pneusId: p.id, dixiemes: n }];
        }),
      }))}
    >
      <p className="discret">Mesure la profondeur des rainures au centre du pneu, avec une jauge. Note la plus faible des deux roues.</p>
      {montes.map((p, n) => (
        <Champ
          key={p.id} nom={`${ESSIEUX[p.essieuActuel!]}${p.marque && `, ${p.marque}`}`} suffixe="mm"
          aide={`${p.mesures[0] ? `Dernière mesure : ${decimal(p.mesures[0].dixiemes, 10)} mm. ` : ''}Minimum légal 1,6 mm, remplacement conseillé à ${profondeurConseillee(p.saison) / 10} mm.`}
        >
          <input inputMode="decimal" autoFocus={n === 0} className="grand" {...lier(String(p.id))} />
        </Champ>
      ))}
      <Champ nom="Date">
        <input type="date" max={aujourdhui} {...lier('date')} />
      </Champ>
    </Cadre>
  );
}

function ValeurEtRemplacante({ d, aujourdhui: _a, vehicules, ...c }: Props<'avenir'>) {
  const { v } = d;
  const r = v.remplacement;
  const saisie = (e: typeof r.prixAchat, diviseur: number) => (e.origine === 'saisi' ? decimal(e.valeur, diviseur) : '');
  const [location, setLocation] = useState(r.location);
  const { champs, lier, fixer } = useChamps({
    valeur: decimal(v.hypotheses.valeur, 100), prix: saisie(r.prixAchat, 100), decote: saisie(r.decotePourcent, 1),
    mensualite: decimal(r.mensualite, 100), apport: decimal(r.apport, 100), energie: decimal(r.energieAux100, 100),
    assurance: decimal(r.assuranceAnnuelle, 100), entretien: decimal(r.entretienAnnuel, 100),
  });
  const aux100 = (x: Vehicule) => Math.round(coutAux100(x.hypotheses.consommation.valeur, x.hypotheses.prixEnergie.valeur));
  const pareil = `Vide : comme la ${nomCourt(v)}.`;
  const vide = (e: typeof r.prixAchat, valeur: string) => (e.origine === 'saisi' ? 'Vide : retour à la valeur par défaut.' : `Vide : ${valeur}. ${e.detail}.`);
  return (
    <Cadre
      {...c} titre="Valeur et remplaçante"
      valider={async () => void (await window.autocare.enregistrer('avenir', null, {
        vehiculeId: v.id, valeur: montant(champs.valeur, 'Valeur actuelle'), location, prixAchat: montant(champs.prix, "Prix d'achat"),
        decotePourcent: entier(champs.decote, 'Perte de valeur'), mensualite: montant(champs.mensualite, 'Mensualité'),
        apport: montant(champs.apport, 'Apport'), energieAux100: montant(champs.energie, 'Énergie'),
        assuranceAnnuelle: montant(champs.assurance, 'Assurance'), entretienAnnuel: montant(champs.entretien, 'Entretien'),
      }))}
    >
      <Champ
        nom={`Valeur actuelle de la ${nomCourt(v)}`} suffixe="€"
        aide={perteAnnuelle(v)?.origine === 'saisi' ? 'Ta perte de valeur annuelle, saisie dans le comparatif, reste utilisée.' : 'Ce que tu en tirerais aujourd\'hui. Regarde des annonces de même année et de même kilométrage.'}
      >
        <input inputMode="decimal" autoFocus {...lier('valeur')} />
      </Champ>
      <fieldset>
        <legend>La remplaçante</legend>
        <Segments nom="Financement" valeur={location ? 'location' : 'achat'} changer={(x) => setLocation(x === 'location')} choix={[['achat', 'Achat'], ['location', 'Location']]} />
        <div className="deux">
          {location ? (
            <>
              <Champ nom="Mensualité" suffixe="€">
                <input inputMode="decimal" {...lier('mensualite')} />
              </Champ>
              <Champ nom="Apport (facultatif)" suffixe="€">
                <input inputMode="decimal" {...lier('apport')} />
              </Champ>
            </>
          ) : (
            <>
              <Champ nom="Prix d'achat" suffixe="€" aide={vide(r.prixAchat, formaterMontant(r.prixAchat.valeur))}>
                <input inputMode="decimal" {...lier('prix')} />
              </Champ>
              <Champ nom="Perte de valeur par an" suffixe="%" aide={vide(r.decotePourcent, `${r.decotePourcent.valeur} %`)}>
                <input inputMode="numeric" {...lier('decote')} />
              </Champ>
            </>
          )}
        </div>
      </fieldset>
      <fieldset>
        <legend>Ses frais</legend>
        <Champ nom="Énergie aux 100 km" suffixe="€" aide={`Vide : comme la ${nomCourt(v)}, ${formaterMontant(aux100(v))}.`}>
          <input inputMode="decimal" {...lier('energie')} />
        </Champ>
        <div className="choix">
          {vehicules.filter((x) => x.id !== v.id).map((x) => (
            <button key={x.id} type="button" onClick={() => fixer('energie', decimal(aux100(x), 100))}>
              Comme l'{nomCourt(x)} : {formaterMontant(aux100(x))}
            </button>
          ))}
        </div>
        <div className="deux">
          <Champ nom="Assurance par an" suffixe="€" aide={pareil}>
            <input inputMode="decimal" {...lier('assurance')} />
          </Champ>
          <Champ nom="Entretien et réparations par an" suffixe="€" aide={pareil.replace('.', ', sans ses réparations.')}>
            <input inputMode="decimal" {...lier('entretien')} />
          </Champ>
        </div>
      </fieldset>
    </Cadre>
  );
}
