export type Organization = {
  id: string;
  name: string;
  shortName?: string;
  city?: string;
  countryCode: string;
  organizationType: string;
  legalStatus?: string;
  description?: string;
  /** Identifiant du média du logo, conservé dans IndexedDB. */
  logoMediaAssetId?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
};
