"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createUuid } from "@/lib/uuid";
import { isValidSupportedDocumentFile } from "@/lib/v2/shared/file-signature-validation";
import { createClient } from "@/lib/supabase/server";
import { deleteOrganizationInternalDocumentAndStorage, OrganizationDocumentError, registerOrganizationDocument } from "@/lib/v2/organizations/organization-document-service";

const BUCKET = "organization-documents";
const MAX_BYTES = 20 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.oasis.opendocument.text",
  "application/vnd.oasis.opendocument.spreadsheet",
]);

function documentsUrl(organizationId: string, status: string): string {
  return `/v2/organisations/${encodeURIComponent(organizationId)}/documents?etat=${status}`;
}

export async function uploadOrganizationDocumentAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  const scope = String(formData.get("scope") ?? "");
  const title = String(formData.get("title") ?? "");
  const description = String(formData.get("description") ?? "");
  const recipientAccountId = String(formData.get("recipient_account_id") ?? "") || null;
  const file = formData.get("document_file");
  if (!(file instanceof File) || file.size < 1 || file.size > MAX_BYTES ||
    !ALLOWED_TYPES.has(file.type) || (scope !== "internal" && scope !== "issued_to_archer")) {
    redirect(documentsUrl(organizationId, "fichier-invalide"));
  }

  const supabase = await createClient();
  const documentId = createUuid();
  const storagePath = `${organizationId}/${documentId}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isValidSupportedDocumentFile({ filename: file.name, contentType: file.type, byteSize: file.size, bytes })) {
    redirect(documentsUrl(organizationId, "fichier-invalide"));
  }
  const upload = await supabase.storage.from(BUCKET).upload(storagePath, bytes, {
    upsert: false,
    contentType: file.type,
    cacheControl: "3600",
  });
  if (upload.error) redirect(documentsUrl(organizationId, "erreur-envoi"));

  try {
    await registerOrganizationDocument(supabase, {
      organizationId,
      documentId,
      scope,
      title,
      description,
      originalFilename: file.name,
      contentType: file.type,
      byteSize: file.size,
      recipientAccountId,
    });
  } catch {
    await supabase.storage.from(BUCKET).remove([storagePath]);
    redirect(documentsUrl(organizationId, "erreur-enregistrement"));
  }

  revalidatePath(`/v2/organisations/${organizationId}/documents`);
  if (scope === "issued_to_archer" && recipientAccountId) {
    revalidatePath("/v2/archer/documents");
  }
  redirect(documentsUrl(organizationId, scope === "issued_to_archer" ? "emis" : "ajoute"));
}

export async function deleteOrganizationInternalDocumentAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  const documentId = String(formData.get("document_id") ?? "");
  const storagePath = String(formData.get("storage_path") ?? "");
  if (storagePath !== `${organizationId}/${documentId}`) {
    redirect(documentsUrl(organizationId, "erreur-suppression"));
  }
  const supabase = await createClient();
  let cleanupPending = false;
  try {
    await deleteOrganizationInternalDocumentAndStorage(
      supabase,
      supabase.storage,
      organizationId,
      documentId,
      storagePath,
    );
  } catch (error) {
    if (error instanceof OrganizationDocumentError && error.code === "storage_cleanup_pending") {
      cleanupPending = true;
    } else {
      redirect(documentsUrl(organizationId, "erreur-suppression"));
    }
  }
  revalidatePath(`/v2/organisations/${organizationId}/documents`);
  redirect(documentsUrl(organizationId, cleanupPending ? "supprime-nettoyage-a-reprendre" : "supprime"));
}
