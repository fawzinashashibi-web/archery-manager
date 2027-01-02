import assert from "node:assert/strict";
import test from "node:test";
import {
  registerOrganizationDocument,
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
