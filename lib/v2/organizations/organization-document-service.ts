type RpcClient = {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_CONTENT_TYPES = new Set([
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

export class OrganizationDocumentError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "OrganizationDocumentError";
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

async function call(client: RpcClient, name: string, args?: Record<string, unknown>): Promise<unknown> {
  const result = await client.rpc(name, args);
  if (result.error) throw new OrganizationDocumentError(result.error.message, result.error.code);
  return result.data;
}

export interface OrganizationDocument {
  documentId: string;
  scope: "internal" | "issued_to_archer";
  title: string;
  description: string | null;
  originalFilename: string;
  contentType: string;
  byteSize: number;
  recipientAccountId: string | null;
  issuedAt: string | null;
  createdAt: string;
  storagePath: string;
}

export interface ArcherIssuedDocument {
  documentId: string;
  organizationId: string;
  organizationName: string;
  title: string;
  description: string | null;
  originalFilename: string;
  contentType: string;
  byteSize: number;
  issuedAt: string;
  storagePath: string;
}

function parseDocument(item: unknown): OrganizationDocument {
  if (!isRecord(item) ||
    typeof item.document_id !== "string" || !UUID.test(item.document_id) ||
    (item.scope !== "internal" && item.scope !== "issued_to_archer") ||
    typeof item.title !== "string" ||
    !(item.description === null || typeof item.description === "string") ||
    typeof item.original_filename !== "string" ||
    typeof item.content_type !== "string" ||
    typeof item.byte_size !== "number" ||
    !(item.recipient_account_id === null || (typeof item.recipient_account_id === "string" && UUID.test(item.recipient_account_id))) ||
    !(item.issued_at === null || typeof item.issued_at === "string") ||
    typeof item.created_at !== "string" ||
    typeof item.storage_path !== "string") {
    throw new OrganizationDocumentError("Les métadonnées d’un document sont invalides.");
  }
  return {
    documentId: item.document_id,
    scope: item.scope,
    title: item.title,
    description: item.description,
    originalFilename: item.original_filename,
    contentType: item.content_type,
    byteSize: item.byte_size,
    recipientAccountId: item.recipient_account_id,
    issuedAt: item.issued_at,
    createdAt: item.created_at,
    storagePath: item.storage_path,
  };
}

export async function listOrganizationDocuments(client: RpcClient, organizationId: string): Promise<OrganizationDocument[]> {
  if (!UUID.test(organizationId)) throw new OrganizationDocumentError("Identifiant d’Organisation invalide.");
  const result = await call(client, "list_organization_documents", { p_organization_id: organizationId });
  if (!Array.isArray(result)) throw new OrganizationDocumentError("La liste des documents est invalide.");
  return result.map(parseDocument);
}

export async function registerOrganizationDocument(
  client: RpcClient,
  input: {
    organizationId: string;
    documentId: string;
    scope: "internal" | "issued_to_archer";
    title: string;
    description?: string | null;
    originalFilename: string;
    contentType: string;
    byteSize: number;
    recipientAccountId?: string | null;
  },
): Promise<void> {
  if (!UUID.test(input.organizationId) || !UUID.test(input.documentId)) {
    throw new OrganizationDocumentError("Identifiant de document ou d’Organisation invalide.");
  }
  const title = input.title.trim();
  const description = input.description?.trim() || null;
  const filename = input.originalFilename.trim();
  if (!title || title.length > 180) throw new OrganizationDocumentError("Le titre est obligatoire (180 caractères maximum).");
  if (description && description.length > 2000) throw new OrganizationDocumentError("La description dépasse 2 000 caractères.");
  if (!filename || filename.length > 255) throw new OrganizationDocumentError("Le nom du fichier est invalide.");
  if (!ALLOWED_CONTENT_TYPES.has(input.contentType)) throw new OrganizationDocumentError("Le format du document n’est pas pris en charge.");
  if (!Number.isInteger(input.byteSize) || input.byteSize < 1 || input.byteSize > 20 * 1024 * 1024) {
    throw new OrganizationDocumentError("Le fichier doit peser au maximum 20 Mo.");
  }
  if (input.scope === "issued_to_archer" && (!input.recipientAccountId || !UUID.test(input.recipientAccountId))) {
    throw new OrganizationDocumentError("Sélectionnez un archer destinataire.");
  }
  if (input.scope === "internal" && input.recipientAccountId) {
    throw new OrganizationDocumentError("Un document interne ne peut pas avoir de destinataire personnel.");
  }
  const result = await call(client, "create_organization_document_metadata", {
    p_organization_id: input.organizationId,
    p_document_id: input.documentId,
    p_scope: input.scope,
    p_title: title,
    p_description: description,
    p_original_filename: filename,
    p_content_type: input.contentType,
    p_byte_size: input.byteSize,
    p_recipient_account_id: input.recipientAccountId ?? null,
  });
  if (result !== input.documentId) throw new OrganizationDocumentError("L’enregistrement du document n’a pas été confirmé.");
}

export async function deleteOrganizationInternalDocument(
  client: RpcClient,
  organizationId: string,
  documentId: string,
): Promise<void> {
  if (!UUID.test(organizationId) || !UUID.test(documentId)) {
    throw new OrganizationDocumentError("Identifiant de document ou d’Organisation invalide.");
  }
  const result = await call(client, "delete_organization_internal_document", {
    p_organization_id: organizationId,
    p_document_id: documentId,
  });
  if (result !== true) throw new OrganizationDocumentError("La suppression du document interne n’a pas été confirmée.");
}

type OrganizationDocumentStorage = {
  from(bucket: string): {
    remove(paths: string[]): PromiseLike<{ error: { message: string } | null }>;
  };
};

/**
 * Removes metadata before the Storage object. If Storage cleanup fails, the
 * metadata is already gone, so the object is private and inaccessible rather
 * than leaving a visible document whose file has been destroyed.
 */
export async function deleteOrganizationInternalDocumentAndStorage(
  client: RpcClient,
  storage: OrganizationDocumentStorage,
  organizationId: string,
  documentId: string,
  storagePath: string,
): Promise<void> {
  if (storagePath !== `${organizationId}/${documentId}`) {
    throw new OrganizationDocumentError("Chemin de document invalide.");
  }

  await deleteOrganizationInternalDocument(client, organizationId, documentId);
  const removal = await storage.from("organization-documents").remove([storagePath]);
  if (removal.error) {
    throw new OrganizationDocumentError(
      "Le document est supprimé de l’espace, mais son fichier privé nécessite un nettoyage différé.",
      "storage_cleanup_pending",
    );
  }
}

export async function listMyIssuedOrganizationDocuments(client: RpcClient): Promise<ArcherIssuedDocument[]> {
  const result = await call(client, "list_my_issued_organization_documents");
  if (!Array.isArray(result)) throw new OrganizationDocumentError("La liste personnelle des documents est invalide.");
  return result.map((item): ArcherIssuedDocument => {
    if (!isRecord(item) ||
      typeof item.document_id !== "string" || !UUID.test(item.document_id) ||
      typeof item.organization_id !== "string" || !UUID.test(item.organization_id) ||
      typeof item.organization_name !== "string" ||
      typeof item.title !== "string" ||
      !(item.description === null || typeof item.description === "string") ||
      typeof item.original_filename !== "string" ||
      typeof item.content_type !== "string" ||
      typeof item.byte_size !== "number" ||
      typeof item.issued_at !== "string" ||
      typeof item.storage_path !== "string") {
      throw new OrganizationDocumentError("Un document personnel contient des données invalides.");
    }
    return {
      documentId: item.document_id,
      organizationId: item.organization_id,
      organizationName: item.organization_name,
      title: item.title,
      description: item.description,
      originalFilename: item.original_filename,
      contentType: item.content_type,
      byteSize: item.byte_size,
      issuedAt: item.issued_at,
      storagePath: item.storage_path,
    };
  });
}
