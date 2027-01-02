import { isValidSupportedDocumentFile, type SupportedDocumentFile } from "@/lib/v2/shared/file-signature-validation";

/** Compatibility wrapper for the Organization inventory attachment workflow. */
export function isValidOrganizationInventoryAttachmentFile(file: SupportedDocumentFile): boolean {
  return isValidSupportedDocumentFile(file);
}
