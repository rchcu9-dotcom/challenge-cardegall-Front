import { describe, it, expect } from 'vitest';
import type { MatchDto, TourCourantDto, TourDto } from '../../api/planning';
import {
  MESSAGE_AUCUN_TOUR,
  calculerStatutTournoi,
  libelleStatutTournoi,
  versSource,
  versSourceTour,
  type DonneesStatutTournoi,
  type StatutTournoi,
} from '../statutTournoi';

const MAINTENANT = Date.parse('2026-06-20T09:00:00.000Z');
const AVANT = '2026-06-20T08:59:59.999Z';
const PILE = '2026-06-20T09:00:00.000Z';
const APRES = '2026-06-20T09:00:00.001Z';

const CHARGEMENT = { etat: 'chargement' } as const;
const ERREUR = { etat: 'erreur' } as const;

type SourceTour = DonneesStatutTournoi['tourCourant'];
type SourcePhaseFinale = DonneesStatutTournoi['phaseFinale'];

function buildMatch(overrides: Partial<MatchDto> = {}): MatchDto {
  return {
    id: 'match-1',
    tourId: 'tour-1',
    equipeAId: 'equipe-1',
    equipeBId: 'equipe-2',
    estBye: false,
    terrain: 'A',
    heureDebutPrevue: APRES,
    heureFinPrevue: null,
    scoreA: null,
    scoreB: null,
    statut: 'a_jouer',
    ...overrides,
  };
}

function sourceTour(
  tour: Partial<TourDto> = {},
  matches: MatchDto[] = [buildMatch()],
  resultatsComplets: TourCourantDto['resultatsComplets'] = false,
): SourceTour {
  return {
    etat: 'ok',
    valeur: {
      tour: {
        id: 'tour-1',
        numero: 1,
        statut: 'en_cours',
        parametres: {
          nomsTerrains: ['A'],
          dureeMatchMinutes: 15,
          latenceMinutes: 5,
          delaiDemarrageMinutes: 3,
        },
        equipesBecot: [],
        ...tour,
      },
      matches,
      resultatsComplets,
    },
  };
}

const AUCUN_TOUR: SourceTour = { etat: 'ok', valeur: null };
const FINALE_NON_DEMARREE: SourcePhaseFinale = {
  etat: 'ok',
  valeur: { demarree: false, statut: null },
};
const FINALE_EN_COURS: SourcePhaseFinale = {
  etat: 'ok',
  valeur: { demarree: true, statut: 'en_cours' },
};
const FINALE_TERMINEE: SourcePhaseFinale = {
  etat: 'ok',
  valeur: { demarree: true, statut: 'terminee' },
};

function enrolement(cloture: boolean): DonneesStatutTournoi['enrolement'] {
  return { etat: 'ok', valeur: { cloture } };
}

/** Par défaut : enrôlements clôturés, phase finale non démarrée, tour 1 à venir. */
function calculer(donnees: Partial<DonneesStatutTournoi> = {}): StatutTournoi {
  return calculerStatutTournoi(
    {
      phaseFinale: FINALE_NON_DEMARREE,
      enrolement: enrolement(true),
      tourCourant: sourceTour(),
      ...donnees,
    },
    MAINTENANT,
  );
}

describe('calculerStatutTournoi', () => {
  describe('phase finale (CA8, CA9)', () => {
    const contextes: [string, Partial<DonneesStatutTournoi>][] = [
      ['un tour en cours', { tourCourant: sourceTour({ numero: 3 }) }],
      ['un tour terminé', { tourCourant: sourceTour({ numero: 3, statut: 'termine' }, [], true) }],
      ['des enrôlements non clôturés', { enrolement: enrolement(false) }],
      ['les autres données en erreur', { enrolement: ERREUR, tourCourant: ERREUR }],
      ['les autres données en chargement', { enrolement: CHARGEMENT, tourCourant: CHARGEMENT }],
    ];

    it.each(contextes)('est prioritaire avec %s', (_nom, contexte) => {
      expect(calculer({ ...contexte, phaseFinale: FINALE_EN_COURS })).toEqual({
        type: 'phase_finale',
      });
      expect(calculer({ ...contexte, phaseFinale: FINALE_TERMINEE })).toEqual({ type: 'termine' });
    });
  });

  describe('inscriptions ouvertes (CA1, CA2)', () => {
    const tours: [string, SourceTour][] = [
      ['aucun tour', AUCUN_TOUR],
      ['un tour 1 provisoire à venir', sourceTour()],
      [
        'un tour 1 provisoire dont l’heure est passée',
        sourceTour({}, [buildMatch({ heureDebutPrevue: AVANT })]),
      ],
      ['le tour en chargement', CHARGEMENT],
      ['le tour en erreur', ERREUR],
    ];

    it.each(tours)('avec %s', (_nom, tourCourant) => {
      expect(calculer({ enrolement: enrolement(false), tourCourant })).toEqual({
        type: 'inscriptions_ouvertes',
      });
    });
  });

  describe('le tournoi va commencer (CA3, CA4)', () => {
    const tours: [string, SourceTour][] = [
      ['aucun tour', AUCUN_TOUR],
      ['un tour 1 sans score avant l’heure prévue', sourceTour()],
      ['un tour 1 au statut planifie', sourceTour({ statut: 'planifie' })],
      ['un match sans heure prévue', sourceTour({}, [buildMatch({ heureDebutPrevue: null })])],
      [
        'un match Becot déjà terminé à une heure passée',
        sourceTour({}, [
          buildMatch({ id: 'bye', estBye: true, statut: 'termine', heureDebutPrevue: AVANT }),
          buildMatch(),
        ]),
      ],
    ];

    it.each(tours)('avec %s', (_nom, tourCourant) => {
      expect(calculer({ tourCourant })).toEqual({ type: 'va_commencer' });
    });
  });

  describe('tour en cours (CA5, CA6)', () => {
    const matchs: [string, Partial<MatchDto>][] = [
      ['une heure prévue dépassée', { heureDebutPrevue: AVANT }],
      ['une heure prévue égale à l’heure courante', { heureDebutPrevue: PILE }],
      ['un score saisi avant l’heure prévue', { statut: 'termine', scoreA: 2, scoreB: 1 }],
      ['un match en cours avant l’heure prévue', { statut: 'en_cours' }],
    ];

    it.each(matchs)('tour 1 dès qu’un seul match a %s', (_nom, match) => {
      const tourCourant = sourceTour({}, [buildMatch(), buildMatch({ id: 'match-2', ...match })]);
      expect(calculer({ tourCourant })).toEqual({ type: 'tour_en_cours', numero: 1 });
    });

    it('tour 2 sans score et avant l’heure prévue', () => {
      expect(calculer({ tourCourant: sourceTour({ numero: 2 }) })).toEqual({
        type: 'tour_en_cours',
        numero: 2,
      });
    });
  });

  describe('tour terminé (CA7)', () => {
    it.each([1, 3])('tour %i en_cours avec tous les résultats', (numero) => {
      const tourCourant = sourceTour({ numero }, [buildMatch({ statut: 'termine' })], true);
      expect(calculer({ tourCourant })).toEqual({ type: 'tour_termine', numero });
    });

    it.each([1, 3])('tour %i au statut termine sans phase finale démarrée', (numero) => {
      const tourCourant = sourceTour({ numero, statut: 'termine' });
      expect(calculer({ tourCourant })).toEqual({ type: 'tour_termine', numero });
    });
  });

  describe('chargement (CA10)', () => {
    const cas: [string, Partial<DonneesStatutTournoi>][] = [
      ['toutes les données', { phaseFinale: CHARGEMENT, enrolement: CHARGEMENT, tourCourant: CHARGEMENT }],
      ['la phase finale', { phaseFinale: CHARGEMENT, enrolement: enrolement(false) }],
      ['la clôture', { enrolement: CHARGEMENT }],
      ['le tour, après clôture', { tourCourant: CHARGEMENT }],
      [
        'le tour, phase finale en erreur',
        { phaseFinale: ERREUR, enrolement: enrolement(false), tourCourant: CHARGEMENT },
      ],
    ];

    it.each(cas)('attend %s', (_nom, donnees) => {
      expect(calculer(donnees)).toEqual({ type: 'chargement' });
    });
  });

  describe('erreurs (CA11, CA12, CA13)', () => {
    const indisponibles: [string, Partial<DonneesStatutTournoi>][] = [
      ['la clôture est en erreur', { enrolement: ERREUR }],
      ['la clôture et la phase finale sont en erreur', { enrolement: ERREUR, phaseFinale: ERREUR }],
      ['le tour est en erreur après clôture', { tourCourant: ERREUR }],
      [
        'la phase finale est en erreur et le tour terminé',
        { phaseFinale: ERREUR, tourCourant: sourceTour({ numero: 3, statut: 'termine' }) },
      ],
      [
        'la phase finale et le tour sont en erreur, même sans clôture',
        { phaseFinale: ERREUR, tourCourant: ERREUR, enrolement: enrolement(false) },
      ],
    ];

    it.each(indisponibles)('statut indisponible quand %s', (_nom, donnees) => {
      expect(calculer(donnees)).toEqual({ type: 'indisponible' });
    });

    const tranchables: [string, Partial<DonneesStatutTournoi>, StatutTournoi][] = [
      ['inscriptions ouvertes', { enrolement: enrolement(false) }, { type: 'inscriptions_ouvertes' }],
      ['aucun tour', { tourCourant: AUCUN_TOUR }, { type: 'va_commencer' }],
      [
        'tour en cours',
        { tourCourant: sourceTour({ numero: 2 }) },
        { type: 'tour_en_cours', numero: 2 },
      ],
      [
        'tour en_cours aux résultats complets',
        { tourCourant: sourceTour({ numero: 2 }, [], true) },
        { type: 'tour_termine', numero: 2 },
      ],
    ];

    it.each(tranchables)(
      'une phase finale en erreur ne bloque pas : %s',
      (_nom, donnees, attendu) => {
        expect(calculer({ ...donnees, phaseFinale: ERREUR })).toEqual(attendu);
      },
    );
  });
});

describe('versSource', () => {
  it('renvoie chargement sans donnée ni erreur', () => {
    expect(versSource({ data: undefined, error: null })).toEqual({ etat: 'chargement' });
  });

  it('renvoie erreur sans donnée', () => {
    expect(versSource({ data: undefined, error: new Error('Erreur 500') })).toEqual({
      etat: 'erreur',
    });
  });

  it('renvoie la donnée chargée', () => {
    expect(versSource({ data: 42, error: null })).toEqual({ etat: 'ok', valeur: 42 });
  });

  it('garde la donnée en cache si le rafraîchissement échoue', () => {
    expect(versSource({ data: 42, error: new Error('Erreur 500') })).toEqual({
      etat: 'ok',
      valeur: 42,
    });
  });
});

describe('versSourceTour', () => {
  it.each([undefined, 42])('« Aucun tour en cours » vaut aucun tour (cache : %s)', (data) => {
    expect(versSourceTour({ data, error: new Error(MESSAGE_AUCUN_TOUR) })).toEqual({
      etat: 'ok',
      valeur: null,
    });
  });

  it('traite toute autre erreur comme une panne', () => {
    expect(versSourceTour({ data: undefined, error: new Error('Erreur 404') })).toEqual({
      etat: 'erreur',
    });
  });

  it('garde le tour en cache pour une autre erreur', () => {
    expect(versSourceTour({ data: 42, error: new Error('Erreur 500') })).toEqual({
      etat: 'ok',
      valeur: 42,
    });
  });

  it('reste en chargement sans donnée ni erreur', () => {
    expect(versSourceTour({ data: undefined, error: null })).toEqual({ etat: 'chargement' });
  });
});

describe('libelleStatutTournoi', () => {
  const libelles: [StatutTournoi, string][] = [
    [{ type: 'chargement' }, 'Chargement du statut…'],
    [{ type: 'indisponible' }, "Le statut du tournoi n'est pas disponible pour le moment."],
    [
      { type: 'inscriptions_ouvertes' },
      "Les inscriptions sont ouvertes. L'enrôlement des équipes et le premier tour démarreront le jour J.",
    ],
    [{ type: 'va_commencer' }, 'Les enrôlements sont clôturés, le tournoi va commencer.'],
    [{ type: 'tour_en_cours', numero: 2 }, 'Le tour 2 est en cours.'],
    [{ type: 'tour_termine', numero: 3 }, 'Le tour 3 est terminé.'],
    [{ type: 'phase_finale' }, 'La phase finale est en cours.'],
    [{ type: 'termine' }, 'Le tournoi est terminé.'],
  ];

  it.each(libelles)('%o → %s', (statut, libelle) => {
    expect(libelleStatutTournoi(statut)).toBe(libelle);
  });
});
