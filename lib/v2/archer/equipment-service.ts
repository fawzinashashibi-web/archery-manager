export type ArcherEquipmentType = "bow" | "arrow_set" | "accessory";
export interface ArcherEquipmentItem {
  id: string;
  item_type: ArcherEquipmentType;
  label: string;
  details: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}
export interface ArcherEquipmentRpcClient {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{data: unknown; error: {message: string; code?: string} | null}>;
}
export class ArcherEquipmentServiceError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) { super(message); this.name = "ArcherEquipmentServiceError"; this.code = code; }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
export async function listMyArcherEquipment(client: ArcherEquipmentRpcClient): Promise<ArcherEquipmentItem[]> {
  const result = await client.rpc("get_my_archer_equipment");
  if (result.error) throw new ArcherEquipmentServiceError(result.error.message, result.error.code);
  if (!Array.isArray(result.data)) throw new ArcherEquipmentServiceError("Invalid equipment list");
  return result.data.map((item) => {
    if (!record(item) || typeof item.id !== "string" || !UUID.test(item.id) ||
      (item.item_type !== "bow" && item.item_type !== "arrow_set") ||
      typeof item.label !== "string" || !record(item.details) ||
      typeof item.created_at !== "string" || typeof item.updated_at !== "string") {
      throw new ArcherEquipmentServiceError("Invalid equipment item");
    }
    return item as unknown as ArcherEquipmentItem;
  });
}
export async function saveMyArcherEquipmentItem(
  client: ArcherEquipmentRpcClient,
  input: { itemType: ArcherEquipmentType; label: string; details: Record<string, unknown>; itemId?: string },
): Promise<string> {
  const label = input.label.trim();
  if (label.length < 1 || label.length > 120 || !["bow", "arrow_set"].includes(input.itemType) ||
    (input.itemId !== undefined && !UUID.test(input.itemId)) ||
    JSON.stringify(input.details).length > 10000) {
    throw new ArcherEquipmentServiceError("Invalid equipment item");
  }
  const result = await client.rpc("save_my_archer_equipment_item", {
    p_item_type: input.itemType, p_label: label, p_details: input.details, p_item_id: input.itemId ?? null,
  });
  if (result.error) throw new ArcherEquipmentServiceError(result.error.message, result.error.code);
  if (typeof result.data !== "string" || !UUID.test(result.data)) throw new ArcherEquipmentServiceError("Invalid saved equipment identifier");
  return result.data;
}
export async function deleteMyArcherEquipmentItem(client: ArcherEquipmentRpcClient, itemId: string): Promise<void> {
  if (!UUID.test(itemId)) throw new ArcherEquipmentServiceError("Invalid equipment identifier");
  const result = await client.rpc("delete_my_archer_equipment_item", {p_item_id:itemId});
  if (result.error) throw new ArcherEquipmentServiceError(result.error.message, result.error.code);
}
