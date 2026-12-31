import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HomePage } from '../HomePage';
import * as equipeApi from '../../api/equipe';
import * as finaleApi from '../../api/finale';
import * as planningApi from '../../api/planning';
import type { EquipeDto } from '../../api/equipe';
import type { PhaseFinaleDto } from '../../api/finale';
import type { MatchDto, TourCourantDto, TourDto } from '../../api/planning';

vi.mock('../../api/equipe');
vi.mock('../../api/finale');
vi.mock('../../api/planning');

function buildEquipe(overrides: Partial<EquipeDto> = {}): EquipeDto {
  return {
    id: 'equipe-1',
    nom: 'DSI',
    capitaineUserId: 'demo-dsi',
    nbJoueursApprox: 10,
    nbFemininesEnvisage: 3,
    statut: 'inscrite',
    dateInscription: '2026-06-13T00:00:00.000Z',
    ...overrides,
  };
}

function buildTour(overrides: Partial<TourDto> = {}): TourDto {
  return {
    id: 'tour-1',
    numero: 1,
    statut: 'en_cours',
    parametres: {
      nomsTerrains: ['A', 'B'],
      dureeMatchMinutes: 15,
      latenceMinutes: 5,
      delaiDemarrageMinutes: 3,
    },
    equipesBecot: [],
    ...overrides,
  };
}

function buildMatch(overrides: Partial<MatchDto> = {}): MatchDto {
  return {
    id: 'match-1',
    tourId: 'tour-1',
    equipeAId: 'equipe-1',
    equipeBId: 'equipe-2',
    estBye: false,
    terrain: null,
    heureDebutPrevue: null,
    heureFinPrevue: null,
    scoreA: null,
    scoreB: null,
    statut: 'a_jouer',
    ...overrides,
  };
}

function buildTourCourant(overrides: Partial<TourCourantDto> = {}): TourCourantDto {
  return {
    tour: buildTour(),
    matches: [],
    tousLesMatchs: overrides.matches ?? [],
    classement: [],
    resultatsComplets: false,
    ...overrides,
  };
}

function buildPhaseFinale(overrides: Partial<PhaseFinaleDto> = {}): PhaseFinaleDto {
  return {
    demarree: false,
    statut: null,
    demiFinaleA: null,
    demiFinaleB: null,
    finaleCardebat: null,
    finaleLeGall: null,
    ...overrides,
  };
}

function buildQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
}

function renderPage(queryClient = buildQueryClient()) {
  return render(
    <QueryClientProvider client={queryClient}>
      <HomePage />
    </QueryClientProvider>,
  );
}

describe('HomePage', () => {
  beforeEach(() => {
    vi.mocked(equipeApi.listEquipes).mockReset().mockResolvedValue([]);
    vi.mocked(equipeApi.getEnrolementEtat).mockReset().mockResolvedValue({ cloture: false });
    vi.mocked(finaleApi.getPhaseFinaleCourante).mockReset().mockResolvedValue(buildPhaseFinale());
    vi.mocked(planningApi.getTourCourant)
      .mockReset()
      .mockRejectedValue(new Error('Aucun tour en cours'));
  });

  it('renders the tournament title', () => {
    renderPage();

    expect(screen.getByRole('heading', { name: 'Challenge CardeGall' })).toBeInTheDocument();
  });

  it('renders an introductory message', () => {
    renderPage();

    expect(screen.getByText(/Tournoi inter-services Orange Business/i)).toBeInTheDocument();
  });

  it('expose une ancre #statut-tournoi sur la section Statut du tournoi', () => {
    renderPage();

    const statutSection = screen.getByRole('heading', { name: 'Statut du tournoi' }).closest('section');
    expect(statutSection).toHaveAttribute('id', 'statut-tournoi');
  });

  it('affiche un message de chargement pendant la récupération des équipes', () => {
    vi.mocked(equipeApi.listEquipes).mockReturnValue(new Promise(() => {}));

    renderPage();

    const statutSection = screen.getByRole('heading', { name: 'Statut du tournoi' })
      .closest('section') as HTMLElement;
    expect(within(statutSection).getByText('Chargement…')).toBeInTheDocument();
  });

  it('affiche la liste des équipes déjà inscrites triées par date d’inscription croissante', async () => {
    vi.mocked(equipeApi.listEquipes).mockResolvedValue([
      buildEquipe({ id: 'equipe-2', nom: 'Marketing', dateInscription: '2026-06-14T00:00:00.000Z' }),
      buildEquipe({ id: 'equipe-1', nom: 'DSI', dateInscription: '2026-06-13T00:00:00.000Z' }),
    ]);

    renderPage();

    expect(await screen.findByText('Les équipes déjà inscrites sont :')).toBeInTheDocument();

    const statutSection = screen.getByRole('heading', { name: 'Statut du tournoi' })
      .closest('section') as HTMLElement;
    const items = within(statutSection).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['DSI', 'Marketing']);
  });

  it('affiche un message quand aucune équipe n’est inscrite', async () => {
    vi.mocked(equipeApi.listEquipes).mockResolvedValue([]);

    renderPage();

    expect(await screen.findByText('Aucune équipe inscrite pour le moment.')).toBeInTheDocument();
    expect(screen.queryByText('Les équipes déjà inscrites sont :')).not.toBeInTheDocument();
  });

  function prochainsMatchsSection(): HTMLElement {
    return screen.getByRole('heading', { name: 'Prochains matchs' }).closest('section') as HTMLElement;
  }

  it('affiche un message de chargement pendant la récupération du tour courant', () => {
    vi.mocked(planningApi.getTourCourant).mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(within(prochainsMatchsSection()).getByText('Chargement…')).toBeInTheDocument();
  });

  it("affiche le message par défaut quand il n'y a pas de tour en cours", async () => {
    vi.mocked(planningApi.getTourCourant).mockRejectedValue(new Error('Aucun tour en cours'));

    renderPage();

    expect(
      await within(prochainsMatchsSection()).findByText(
        'Aucun match planifié pour le moment — revenez après le lancement du premier tour.',
      ),
    ).toBeInTheDocument();
  });

  it('indique que tous les matchs ont été joués quand le tournoi est terminé', async () => {
    vi.mocked(planningApi.getTourCourant).mockResolvedValue(
      buildTourCourant({
        tour: buildTour({ numero: 3, statut: 'termine' }),
        matches: [buildMatch({ statut: 'termine' })],
      }),
    );
    vi.mocked(finaleApi.getPhaseFinaleCourante).mockResolvedValue(
      buildPhaseFinale({ demarree: true, statut: 'terminee' }),
    );

    renderPage();

    const section = prochainsMatchsSection();
    expect(await within(section).findByText('Tous les matchs ont été joués.')).toBeInTheDocument();
    expect(within(section).queryByText(/Aucun match planifié/)).not.toBeInTheDocument();
  });

  it('affiche les matchs à venir du tour courant avec équipes, terrain et horaire, et exclut les matchs terminés', async () => {
    vi.mocked(equipeApi.listEquipes).mockResolvedValue([
      buildEquipe({ id: 'equipe-1', nom: 'DSI' }),
      buildEquipe({ id: 'equipe-2', nom: 'Marketing' }),
      buildEquipe({ id: 'equipe-3', nom: 'Finance' }),
    ]);
    vi.mocked(planningApi.getTourCourant).mockResolvedValue(
      buildTourCourant({
        matches: [
          buildMatch({
            id: 'match-termine',
            equipeAId: 'equipe-1',
            equipeBId: 'equipe-2',
            terrain: 'A',
            statut: 'termine',
          }),
          buildMatch({
            id: 'match-a-venir',
            equipeAId: 'equipe-3',
            equipeBId: null,
            estBye: true,
            terrain: 'B',
            statut: 'a_jouer',
          }),
        ],
      }),
    );

    renderPage();

    const section = prochainsMatchsSection();
    const item = await within(section).findByText(/Finance vs Becot/);
    expect(item).toBeInTheDocument();
    expect(item.textContent).toContain('B');
    expect(within(section).queryByText(/DSI vs Marketing/)).not.toBeInTheDocument();
  });

  describe('statut du tournoi', () => {
    // Heures très éloignées : pas de faux minuteurs, qui bloqueraient findBy*.
    const HEURE_PASSEE = '2000-01-01T09:00:00.000Z';
    const HEURE_FUTURE = '2999-01-01T09:00:00.000Z';

    const INSCRIPTIONS_OUVERTES =
      "Les inscriptions sont ouvertes. L'enrôlement des équipes et le premier tour démarreront le jour J.";
    const VA_COMMENCER = 'Les enrôlements sont clôturés, le tournoi va commencer.';
    const INDISPONIBLE = "Le statut du tournoi n'est pas disponible pour le moment.";
    const CHARGEMENT = 'Chargement du statut…';

    interface Scenario {
      nom: string;
      attendu: string;
      cloture?: boolean | Error;
      tour?: TourCourantDto | Error;
      finale?: Partial<PhaseFinaleDto> | Error;
    }

    function statutSection(): HTMLElement {
      return screen
        .getByRole('heading', { name: 'Statut du tournoi' })
        .closest('section') as HTMLElement;
    }

    /** Le texte de statut est le premier paragraphe du bloc. */
    function texteStatut(): string | null | undefined {
      return statutSection().querySelector('p')?.textContent;
    }

    function simuler({ cloture = true, tour, finale }: Omit<Scenario, 'nom' | 'attendu'>) {
      vi.mocked(equipeApi.listEquipes).mockResolvedValue([buildEquipe({ nom: 'DSI' })]);

      const enrolementMock = vi.mocked(equipeApi.getEnrolementEtat);
      if (cloture instanceof Error) enrolementMock.mockRejectedValue(cloture);
      else enrolementMock.mockResolvedValue({ cloture });

      const tourMock = vi.mocked(planningApi.getTourCourant);
      if (tour instanceof Error) tourMock.mockRejectedValue(tour);
      else if (tour) tourMock.mockResolvedValue(tour);

      const finaleMock = vi.mocked(finaleApi.getPhaseFinaleCourante);
      if (finale instanceof Error) finaleMock.mockRejectedValue(finale);
      else finaleMock.mockResolvedValue(buildPhaseFinale(finale));
    }

    const tour1AVenir = buildTourCourant({
      matches: [buildMatch({ heureDebutPrevue: HEURE_FUTURE })],
    });
    const tour2EnCours = buildTourCourant({
      tour: buildTour({ numero: 2 }),
      matches: [buildMatch({ heureDebutPrevue: HEURE_FUTURE })],
    });
    const tour3Termine = buildTourCourant({ tour: buildTour({ numero: 3, statut: 'termine' }) });

    const scenarios: Scenario[] = [
      { nom: 'CA1 — non clôturé, aucun tour', cloture: false, attendu: INSCRIPTIONS_OUVERTES },
      {
        nom: 'CA2 — non clôturé, tour 1 provisoire',
        cloture: false,
        tour: tour1AVenir,
        attendu: INSCRIPTIONS_OUVERTES,
      },
      { nom: 'CA3 — tour 1 à venir', tour: tour1AVenir, attendu: VA_COMMENCER },
      { nom: 'CA4 — clôturé, aucun tour', attendu: VA_COMMENCER },
      {
        nom: 'CA4 — match Becot déjà terminé',
        tour: buildTourCourant({
          matches: [
            buildMatch({ id: 'bye', equipeBId: null, estBye: true, statut: 'termine' }),
            buildMatch({ heureDebutPrevue: HEURE_FUTURE }),
          ],
        }),
        attendu: VA_COMMENCER,
      },
      {
        nom: 'CA5 — première heure prévue atteinte',
        tour: buildTourCourant({ matches: [buildMatch({ heureDebutPrevue: HEURE_PASSEE })] }),
        attendu: 'Le tour 1 est en cours.',
      },
      {
        nom: 'CA5 — score saisi',
        tour: buildTourCourant({
          matches: [
            buildMatch({ heureDebutPrevue: HEURE_FUTURE, statut: 'termine', scoreA: 1, scoreB: 0 }),
            buildMatch({ id: 'match-2', heureDebutPrevue: HEURE_FUTURE }),
          ],
        }),
        attendu: 'Le tour 1 est en cours.',
      },
      { nom: 'CA6 — tour 2 sans score', tour: tour2EnCours, attendu: 'Le tour 2 est en cours.' },
      {
        nom: 'CA7 — résultats complets',
        tour: buildTourCourant({
          tour: buildTour({ numero: 2 }),
          matches: [buildMatch({ statut: 'termine' })],
          resultatsComplets: true,
        }),
        attendu: 'Le tour 2 est terminé.',
      },
      {
        nom: 'CA7 — tour terminé sans phase finale',
        tour: tour3Termine,
        attendu: 'Le tour 3 est terminé.',
      },
      {
        nom: 'CA8 — phase finale en cours',
        tour: tour3Termine,
        finale: { demarree: true, statut: 'en_cours' },
        attendu: 'La phase finale est en cours.',
      },
      {
        nom: 'CA9 — phase finale terminée',
        tour: tour3Termine,
        finale: { demarree: true, statut: 'terminee' },
        attendu: 'Le tournoi est terminé.',
      },
      { nom: 'CA11 — clôture en erreur', cloture: new Error('Erreur 500'), attendu: INDISPONIBLE },
      { nom: 'CA12 — tour en erreur', tour: new Error('Erreur 500'), attendu: INDISPONIBLE },
      {
        nom: 'CA13 — phase finale en erreur, tour terminé',
        tour: tour3Termine,
        finale: new Error('Erreur 500'),
        attendu: INDISPONIBLE,
      },
      {
        nom: 'CA13 — phase finale en erreur, tour en cours',
        tour: tour2EnCours,
        finale: new Error('Erreur 500'),
        attendu: 'Le tour 2 est en cours.',
      },
    ];

    it.each(scenarios)('$nom → $attendu, avec la liste des équipes (CA14)', async (scenario) => {
      simuler(scenario);

      renderPage();

      await waitFor(() => expect(texteStatut()).toBe(scenario.attendu));
      expect(await within(statutSection()).findByText('DSI')).toBeInTheDocument();
    });

    it('CA10, CA14 — affiche le chargement, sans texte d’état, et la liste des équipes', async () => {
      simuler({});
      vi.mocked(equipeApi.getEnrolementEtat).mockReturnValue(new Promise(() => {}));

      renderPage();

      expect(texteStatut()).toBe(CHARGEMENT);
      expect(await within(statutSection()).findByText('DSI')).toBeInTheDocument();
      expect(texteStatut()).toBe(CHARGEMENT);
      expect(screen.queryByText(INSCRIPTIONS_OUVERTES)).not.toBeInTheDocument();
    });

    it('CA11 — n’affiche à aucun moment « inscriptions ouvertes » si la clôture échoue', async () => {
      simuler({ cloture: new Error('Erreur 500') });
      const textes = new Set<string | null | undefined>();

      renderPage();
      textes.add(texteStatut());
      const observer = new MutationObserver(() => textes.add(texteStatut()));
      observer.observe(statutSection(), { subtree: true, childList: true, characterData: true });

      await waitFor(() => expect(texteStatut()).toBe(INDISPONIBLE));
      observer.disconnect();
      textes.add(texteStatut());
      expect([...textes]).toEqual([CHARGEMENT, INDISPONIBLE]);
    });

    it('garde les valeurs en cache quand le rafraîchissement échoue', async () => {
      const panne = new Error('Erreur 500');
      simuler({ cloture: panne, tour: panne, finale: panne });
      const queryClient = buildQueryClient();
      queryClient.setQueryData(['enrolement-etat'], { cloture: true });
      queryClient.setQueryData(['phase-finale'], buildPhaseFinale());
      queryClient.setQueryData(['tour-courant'], tour2EnCours);

      renderPage(queryClient);

      await waitFor(() => {
        for (const cle of ['enrolement-etat', 'phase-finale', 'tour-courant']) {
          expect(queryClient.getQueryState([cle])?.status).toBe('error');
        }
      });
      expect(texteStatut()).toBe('Le tour 2 est en cours.');
    });
  });
});
