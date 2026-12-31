import type { EnrolementEtatDto } from '../api/equipe';
import type { PhaseFinaleDto } from '../api/finale';
import type { TourCourantDto } from '../api/planning';

export type Source<T> =
  | { etat: 'chargement' }
  | { etat: 'erreur' }
  | { etat: 'ok'; valeur: T };

export type StatutTournoi =
  | { type: 'chargement' }
  | { type: 'indisponible' }
  | { type: 'inscriptions_ouvertes' }
  | { type: 'va_commencer' }
  | { type: 'tour_en_cours'; numero: number }
  | { type: 'tour_termine'; numero: number }
  | { type: 'phase_finale' }
  | { type: 'termine' };

type TourCourantStatut = Pick<TourCourantDto, 'tour' | 'matches' | 'resultatsComplets'>;

export interface DonneesStatutTournoi {
  phaseFinale: Source<Pick<PhaseFinaleDto, 'demarree' | 'statut'>>;
  enrolement: Source<EnrolementEtatDto>;
  /** `valeur: null` = aucun tour (état normal, pas une panne). */
  tourCourant: Source<TourCourantStatut | null>;
}

/** Sous-ensemble du résultat de useQuery, pour rester indépendant de TanStack Query. */
interface ResultatRequete<T> {
  data: T | undefined;
  error: Error | null;
}

/** Message du 404 de `GET /tours/courant` : le front ne conserve pas le code HTTP. */
export const MESSAGE_AUCUN_TOUR = 'Aucun tour en cours';

/** Une valeur déjà chargée reste utilisée même si le dernier rafraîchissement a échoué. */
export function versSource<T>({ data, error }: ResultatRequete<T>): Source<T> {
  if (data !== undefined) {
    return { etat: 'ok', valeur: data };
  }
  return error ? { etat: 'erreur' } : { etat: 'chargement' };
}

/** « Aucun tour » est une réponse à jour : elle prime sur un ancien tour resté en cache. */
export function versSourceTour<T>(requete: ResultatRequete<T>): Source<T | null> {
  if (requete.error?.message === MESSAGE_AUCUN_TOUR) {
    return { etat: 'ok', valeur: null };
  }
  return versSource(requete);
}

function tour1PasCommence({ tour, matches }: TourCourantStatut, maintenant: number): boolean {
  return (
    tour.numero === 1 &&
    tour.statut !== 'termine' &&
    matches
      .filter((match) => !match.estBye)
      .every(
        (match) =>
          match.statut === 'a_jouer' &&
          (match.heureDebutPrevue === null || Date.parse(match.heureDebutPrevue) > maintenant),
      )
  );
}

export function calculerStatutTournoi(
  { phaseFinale, enrolement, tourCourant }: DonneesStatutTournoi,
  maintenant: number,
): StatutTournoi {
  if (phaseFinale.etat === 'ok' && phaseFinale.valeur.demarree) {
    return { type: phaseFinale.valeur.statut === 'terminee' ? 'termine' : 'phase_finale' };
  }
  if (phaseFinale.etat === 'chargement') {
    return { type: 'chargement' };
  }

  if (enrolement.etat === 'erreur') {
    return { type: 'indisponible' };
  }
  if (enrolement.etat === 'chargement') {
    return { type: 'chargement' };
  }

  // Phase finale inconnue : seul un tour non terminé permet d'exclure qu'elle ait démarré.
  if (phaseFinale.etat === 'erreur') {
    if (tourCourant.etat === 'chargement') {
      return { type: 'chargement' };
    }
    if (tourCourant.etat === 'erreur' || tourCourant.valeur?.tour.statut === 'termine') {
      return { type: 'indisponible' };
    }
  }

  if (!enrolement.valeur.cloture) {
    return { type: 'inscriptions_ouvertes' };
  }

  if (tourCourant.etat === 'chargement') {
    return { type: 'chargement' };
  }
  if (tourCourant.etat === 'erreur') {
    return { type: 'indisponible' };
  }

  const courant = tourCourant.valeur;
  if (courant === null || tour1PasCommence(courant, maintenant)) {
    return { type: 'va_commencer' };
  }

  const { numero, statut } = courant.tour;
  if (statut === 'termine' || courant.resultatsComplets) {
    return { type: 'tour_termine', numero };
  }
  return { type: 'tour_en_cours', numero };
}

export function libelleStatutTournoi(statut: StatutTournoi): string {
  switch (statut.type) {
    case 'chargement':
      return 'Chargement du statut…';
    case 'indisponible':
      return "Le statut du tournoi n'est pas disponible pour le moment.";
    case 'inscriptions_ouvertes':
      return "Les inscriptions sont ouvertes. L'enrôlement des équipes et le premier tour démarreront le jour J.";
    case 'va_commencer':
      return 'Les enrôlements sont clôturés, le tournoi va commencer.';
    case 'tour_en_cours':
      return `Le tour ${statut.numero} est en cours.`;
    case 'tour_termine':
      return `Le tour ${statut.numero} est terminé.`;
    case 'phase_finale':
      return 'La phase finale est en cours.';
    case 'termine':
      return 'Le tournoi est terminé.';
  }
}
