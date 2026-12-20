export type ActivityTargetKind = "simple" | "composite";
export type ActivityTargetCompositeType = "herd" | "field" | "hunter" | "other";

type ActivityTargetBase = {
  id: string;
  activityId: string;

  // Cible numérotée à l'intérieur d'un parcours.
  courseId: string;
  number: string;

  // Configuration générale facultative de la cible numérotée.
  targetConfigurationId?: string;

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
