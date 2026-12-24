export type AdmissionCriterionType =
  | "license_required"
  | "federation_accepted"
  | "independent_archer_allowed"
  | "membership_required"
  | "age_requirement"
  | "category_restriction"
  | "other";

export type AdmissionCriterion = {
  id: string;

  // Activité concernée.
  activityId: string;

  // Nature de la condition d'admission.
  type: AdmissionCriterionType;

  // Condition obligatoire ou facultative.
  isMandatory: boolean;

  // Paramètres de la condition.
  // Leur structure dépend du type de critère.
  parameters?: Record<string, unknown>;

  // Explication affichable aux participants.
  description?: string;

  // Ordre d'affichage.
  order: number;

  isActive: boolean;

  createdAt: string;
  updatedAt?: string;
};
