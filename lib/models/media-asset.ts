/**
 * Média local conservé dans IndexedDB.
 * Le Blob est stocké directement : aucune URL temporaire de navigateur
 * (URL.createObjectURL) n'est persistée dans les modèles métier.
 */
export type MediaAsset = {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
  createdAt: string;
  updatedAt?: string;
};
