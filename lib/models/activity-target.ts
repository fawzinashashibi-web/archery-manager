export type ActivityTargetKind = "simple" | "composite";
export type ActivityTargetCompositeType = "herd" | "field" | "hunter" | "other";

type ActivityTargetBase = {
  id: string;
  activityId: string;

  // Cible numérotée à l'intérieur d'un parcours.
  courseId: string;
  number: string;
  // Nom ou identifiant libre affiché sur le parcours et la feuille de marque.
  name?: string;
  // Informations de terrain conservées depuis le parcours V1.
  category?: string;
  distanceYards?: number;

  // Configuration générale facultative de la cible numérotée.
  targetConfigurationId?: string;
  photoPath?: string;

  createdAt: string;
  updatedAt?: string;
};

/**
 * Une cible simple porte son type physique directement. Une cible composée
 * porte ses types physiques sur ses composants, chacun enregistré séparément.
 */
export type ActivityTarget =
  | (ActivityTargetBase & {
      kind: "simple";
      targetTypeId: string;
      compositeType?: never;
    })
  | (ActivityTargetBase & {
      kind: "composite";
      targetTypeId?: string;
      compositeType?: ActivityTargetCompositeType;
    });
