export type TargetConfiguration = {
  id: string;
  targetTypeId: string;

  code: string;
  name: string;
  description?: string;

  // imageUrl est conservé pour les références externes historiques.
  // Les images importées dans l'application utilisent imageAssetId.
  imageUrl?: string;
  imageAssetId?: string;

  width?: number;
  height?: number;
  dimensionUnit?: "mm" | "cm" | "m" | "inch";

  properties?: Record<string, unknown>;
  isActive: boolean;

  createdAt: string;
  updatedAt?: string;
};
