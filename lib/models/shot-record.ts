export type ShotResult = "hit" | "miss" | "not_shot" | "penalty";

export type ShotRecord = {
  id: string;

  // Feuille de marque à laquelle appartient le tir.
  scoreSheetId: string;

  // Numéro d'ordre de la flèche dans sa séquence de tir.
  shotNumber: number;

  // Cible numérotée et éléments physiques concernés.
  targetId: string;
  targetComponentId?: string;
  targetPositionId?: string;

  // Zone d'impact observée. Absente pour un tir manqué ou non effectué.
  hitZoneId?: string;

  result: ShotResult;

  // Marquage du spot distinct du score de la zone.
  isSpot?: boolean;

  /** @deprecated Index de composant utilisé par les anciennes feuilles locales. */
  componentIndex?: number;

  notes?: string;
  createdAt: string;
  updatedAt?: string;
};
