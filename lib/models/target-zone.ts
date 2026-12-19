export type TargetZone = {
  id: string;

  targetTypeId: string;

  // Identifiant de la zone : par exemple kill, vital, zone 1, etc.
  code: string;

  name: string;
  description?: string;

  // Ordre d'affichage sur la représentation de la cible.
  order: number;

  createdAt: string;
  updatedAt?: string;
};
