export interface CardProgress {
  cardId: string;             // Clé primaire liée à Card.id
  // État ts-fsrs complet
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps?: number;    // Présent dans ts-fsrs 5.4.2 Card
  reps: number;
  lapses: number;             // Nombre d'échecs
  state: number;              // New, Learning, Review, Relearning
  last_review?: string;
  firstReviewedAt?: string;   // Horodatage ISO de la toute première révision

  // Suivi Points faibles & stats
  isWeakPoint: boolean;       // Passe à true automatiquement dès 3 échecs (tag "Points faibles")
  totalAttempts: number;
  correctAttempts: number;
}
