export type ActivityTargetComponent = {
  id: string;

  // Cible numérotée à laquelle appartient ce composant physique.
  activityTargetId: string;

  // Ordre du composant dans la composition.
  order: number;

  // Type et configuration du composant physique.
  targetTypeId: string;
  targetConfigurationId?: string;

  // Informations descriptives facultatives affichées au marqueur.
  name?: string;
  description?: string;

  // Image issue de la bibliothèque locale des médias.
  imageAssetId?: string;
  photoPath?: string;

  createdAt: string;
  updatedAt?: string;
};
