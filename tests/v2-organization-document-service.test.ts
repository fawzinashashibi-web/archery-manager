import assert from "node:assert/strict";
import test from "node:test";
import {
  registerOrganizationDocument,
  deleteOrganizationInternalDocumentAndStorage,
  OrganizationDocumentError,
} from "../lib/v2/organizations/organization-document-service";

const organizationId = "52000000-0000-4000-8000-000000000001";
const documentId = "52000000-0000-4000-8000-000000000002";

function client(data: unknown = documentId) {
  const calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  return {
    calls,
    rpc: async (name: string, args?: Record<string, unknown>) => {
      calls.push({ name, args });
      return { data, error: null };
    },
  };
}

const input = {
  organizationId,
  documentId,
  scope: "internal" as const,
  title: "Règlement intérieur",
  originalFilename: "reglement.pdf",
  contentType: "application/pdf",
  byteSize: 1024,
};

test("registers an Organization document with a supported content type", async () => {
  const rpc = client();
  await registerOrganizationDocument(rpc, input);
  assert.deepEqual(rpc.calls, [{
    name: "create_organization_document_metadata",
    args: {
      p_organization_id: organizationId,
      p_document_id: documentId,
      p_scope: "internal",
      p_title: "Règlement intérieur",
      p_description: null,
      p_original_filename: "reglement.pdf",
      p_content_type: "application/pdf",
      p_byte_size: 1024,
      p_recipient_account_id: null,
    },
  }]);
});

test("rejects unsupported content types before calling Supabase", async () => {
  const rpc = client();
  await assert.rejects(
    registerOrganizationDocument(rpc, { ...input, contentType: "text/html" }),
    OrganizationDocumentError,
  );
  assert.equal(rpc.calls.length, 0);
});

test("deletes document metadata before attempting private Storage cleanup", async () => {
  const events: string[] = [];
  const rpc = {
    rpc: async (name: string) => {
      events.push(`rpc:${name}`);
      return { data: true, error: null };
    },
  };
  const storage = {
    from: (bucket: string) => ({
      remove: async (paths: string[]) => {
        events.push(`storage:${bucket}:${paths.join(",")}`);
        return { error: null };
      },
    }),
  };

  await deleteOrganizationInternalDocumentAndStorage(
    rpc, storage, organizationId, documentId, `${organizationId}/${documentId}`,
  );
  assert.deepEqual(events, [
    "rpc:delete_organization_internal_document",
    `storage:organization-documents:${organizationId}/${documentId}`,
  ]);
});

test("does not touch Storage when metadata deletion is denied", async () => {
  let storageTouched = false;
  const rpc = {
    rpc: async () => ({ data: null, error: { message: "permission denied", code: "42501" } }),
  };
  const storage = {
    from: () => ({
      remove: async () => {
        storageTouched = true;
        return { error: null };
      },
    }),
  };

  await assert.rejects(
    deleteOrganizationInternalDocumentAndStorage(
      rpc, storage, organizationId, documentId, `${organizationId}/${documentId}`,
    ),
    OrganizationDocumentError,
  );
  assert.equal(storageTouched, false);
});

test("reports a private orphan for deferred cleanup after metadata deletion", async () => {
  const events: string[] = [];
  const rpc = {
    rpc: async () => {
      events.push("metadata-deleted");
      return { data: true, error: null };
    },
  };
  const storage = {
    from: () => ({
      remove: async () => {
        events.push("storage-removal-failed");
        return { error: { message: "temporary storage failure" } };
      },
    }),
  };

  await assert.rejects(
    deleteOrganizationInternalDocumentAndStorage(
      rpc, storage, organizationId, documentId, `${organizationId}/${documentId}`,
    ),
    (error: unknown) => error instanceof OrganizationDocumentError
      && error.code === "storage_cleanup_pending",
  );
  assert.deepEqual(events, ["metadata-deleted", "storage-removal-failed"]);
});

test("rejects a forged Storage path before deleting metadata", async () => {
  let rpcCalled = false;
  const rpc = { rpc: async () => { rpcCalled = true; return { data: true, error: null }; } };
  const storage = { from: () => ({ remove: async () => ({ error: null }) }) };

  await assert.rejects(
    deleteOrganizationInternalDocumentAndStorage(rpc, storage, organizationId, documentId, "other-org/file"),
    OrganizationDocumentError,
  );
  assert.equal(rpcCalled, false);
});
