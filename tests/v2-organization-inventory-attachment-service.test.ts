import assert from "node:assert/strict";
import test from "node:test";
import {
  deleteOrganizationInventoryAttachment,
  listOrganizationInventoryAttachments,
  registerOrganizationInventoryAttachment,
  OrganizationInventoryAttachmentError,
} from "../lib/v2/organizations/organization-inventory-attachment-service";

const organizationId = "52000000-0000-4000-8000-000000000001";
const itemId = "52000000-0000-4000-8000-000000000002";
const attachmentId = "52000000-0000-4000-8000-000000000003";
const storagePath = `${organizationId}/${itemId}/${attachmentId}`;
const row = {
  attachment_id: attachmentId,
  title: "Notice technique",
  original_filename: "notice.pdf",
  content_type: "application/pdf",
  byte_size: 2048,
  storage_path: storagePath,
  created_at: "2027-01-01T10:00:00.000Z",
};

function client(data: unknown = attachmentId) {
  const calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  return {
    calls,
    rpc: async (name: string, args?: Record<string, unknown>) => {
      calls.push({ name, args });
      return { data, error: null };
    },
  };
}

test("lists and maps attachment metadata returned by the authorized RPC", async () => {
  const rpc = client([row]);
  assert.deepEqual(await listOrganizationInventoryAttachments(rpc, organizationId, itemId), [{
    attachmentId,
    title: "Notice technique",
    originalFilename: "notice.pdf",
    contentType: "application/pdf",
    byteSize: 2048,
    storagePath,
    createdAt: row.created_at,
  }]);
  assert.deepEqual(rpc.calls, [{
    name: "list_organization_inventory_attachments",
    args: { p_organization_id: organizationId, p_item_id: itemId },
  }]);
});

test("rejects attachment metadata whose Storage path does not match its identifiers", async () => {
  const rpc = client([{ ...row, storage_path: `${organizationId}/other/${attachmentId}` }]);
  await assert.rejects(
    listOrganizationInventoryAttachments(rpc, organizationId, itemId),
    OrganizationInventoryAttachmentError,
  );
});

test("rejects unsupported content types before registering metadata", async () => {
  const rpc = client();
  await assert.rejects(
    registerOrganizationInventoryAttachment(rpc, {
      organizationId, itemId, attachmentId, title: "Fichier",
      originalFilename: "payload.html", contentType: "text/html", byteSize: 20,
    }),
    OrganizationInventoryAttachmentError,
  );
  assert.equal(rpc.calls.length, 0);
});

test("registers validated attachment metadata through the restricted RPC", async () => {
  const rpc = client(attachmentId);
  await registerOrganizationInventoryAttachment(rpc, {
    organizationId, itemId, attachmentId, title: " Notice ",
    originalFilename: " notice.pdf ", contentType: "application/pdf", byteSize: 2048,
  });
  assert.deepEqual(rpc.calls, [{
    name: "create_organization_inventory_attachment",
    args: {
      p_organization_id: organizationId,
      p_item_id: itemId,
      p_attachment_id: attachmentId,
      p_title: "Notice",
      p_original_filename: "notice.pdf",
      p_content_type: "application/pdf",
      p_byte_size: 2048,
    },
  }]);
});

test("deletes attachment metadata only through the organization-scoped RPC", async () => {
  const rpc = client(true);
  await deleteOrganizationInventoryAttachment(rpc, organizationId, attachmentId);
  assert.deepEqual(rpc.calls, [{
    name: "delete_organization_inventory_attachment",
    args: { p_organization_id: organizationId, p_attachment_id: attachmentId },
  }]);
});

test("rejects an unconfirmed attachment deletion", async () => {
  const rpc = client(false);
  await assert.rejects(
    deleteOrganizationInventoryAttachment(rpc, organizationId, attachmentId),
    OrganizationInventoryAttachmentError,
  );
});
