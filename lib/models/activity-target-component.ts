export type ActivityTargetComponent = {
  id: string;

  // Cible numérotée à laquelle appartient ce composant.
  activityTargetId: string;

  // Ordre du composant dans la composition.
  order: number;

  // Type de cible physique : 3D, cible papier animale,
  // blason Hunter, blason Field, etc.
  targetTypeId: string;

  // Configuration particulière de ce composant.
  targetConfigurationId?: string;

  createdAt: string;
  updatedAt?: string;
};
