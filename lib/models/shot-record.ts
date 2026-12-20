export type ShotRecord = {
  id: string;

  // Fiche de scores à laquelle appartient le tir.
  scoreSheetId: string;

  // Numéro d'ordre de la flèche dans sa séquence de tir.
  shotNumber: number;

  // Cible numérotée du parcours.
  targetId?: string;

  // Composant physique concerné, si la cible en comporte plusieurs.
  targetComponentId?: string;

  // Position depuis laquelle la flèche est tirée.
  targetPositionId?: string;

  // Zone d'impact réellement observée.
  hitZoneId?: string;

  // Résultat du tir.
  result:
    | "hit"
    | "miss"
    | "not_shot"
    | "penalty";

  // Commentaire éventuel.
  notes?: string;

  createdAt: string;
  updatedAt?: string;
};
