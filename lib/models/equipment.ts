/**
 * Modèles de gestion du matériel et de la méthode de tir.
 * Les champs descriptifs restent facultatifs lorsqu'ils sont inconnus.
 */

export type BowFamily = "recurve" | "compound" | "longbow" | "traditional" | "historical" | "other";
export type Handedness = "right" | "left" | "ambidextrous";
export type BowConstructionType = "one_piece" | "takedown" | "longbow" | "historical" | "hybrid" | "other";

export interface EquipmentAccessories {
  releaseAidUsed?: boolean;
  releaseAidBrandModel?: string;
  sightUsed?: boolean;
  sightType?: "single_point" | "four_five_points" | "other";
  sightBrandModel?: string;
  arrowRestUsed?: boolean;
  arrowRestBrandModel?: string;
  arrowRestOperation?: "fixed" | "drop_away" | "berger_button" | "other";
  arrowRestHeightCompliance?: "compliant" | "non_compliant" | "not_checked";
  arrowShelfUsed?: boolean;
  stabilizerUsed?: boolean;
  stabilizerBrandModel?: string;
  bergerButtonUsed?: boolean;
  bergerButtonBrandModel?: string;
}

export interface ShootingMethod {
  stringGrip?: "mediterranean" | "three_under" | "thumb" | "other";
  stringWalking?: boolean;
  faceWalking?: boolean;
}

export interface Bow {
  id: string;
  archerProfileId: string;
  family: BowFamily;
  manufacturerDeclaredType?: string;
  brand?: string;
  model?: string;
  acquisitionYear?: number;
  serialNumber?: string;
  photo?: string;
  handedness?: Handedness;
  bowLengthInches?: number;
  nominalDrawWeightAt28InchesLbs?: number;
  braceHeightInches?: number;
  constructionType?: BowConstructionType | string;
  compoundDrawLengthInches?: number;
  axleToAxleInches?: number;
  /** Réglages habituels, proposés par défaut lors d'une déclaration d'activité. */
  defaultAccessories?: EquipmentAccessories;
  defaultShootingMethod?: ShootingMethod;
  createdAt: string;
  updatedAt?: string;
}

export type ArrowShaftMaterial = "wood" | "bamboo" | "aluminium" | "carbon" | "aluminium_carbon" | "other";
export type ArrowFletchingType = "natural_feathers" | "plastic_vanes" | "other";

export interface ArrowSet {
  id: string;
  archerProfileId: string;
  name: string;
  brand?: string;
  model?: string;
  shaftMaterial?: ArrowShaftMaterial | string;
  lengthInches?: number;
  spine?: string;
  diameterMm?: number;
  approximateMassGrains?: number;
  pointType?: string;
  fletchingType?: ArrowFletchingType | string;
  nockType?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ArrowSpeedMeasurement {
  id: string;
  bowId: string;
  arrowSetId?: string;
  speedFps: number;
  drawLengthInches?: number;
  compoundDrawWeightLbs?: number;
  measuredAt: string;
  deviceOrMethod?: string;
  notes?: string;
  createdAt: string;
}

/** Copie des réglages réellement déclarés pour une activité donnée. */
export interface ActivityEquipmentDeclaration {
  id: string;
  activityId: string;
  archerProfileId: string;
  bowId: string;
  arrowSetId?: string;
  accessories: EquipmentAccessories;
  shootingMethod: ShootingMethod;
  compoundDrawWeightLbs?: number;
  declaredAt: string;
}
