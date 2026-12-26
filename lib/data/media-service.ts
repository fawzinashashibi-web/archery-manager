import type { Activity, ActivityCourseSnapshot, ActivityRulesetSnapshot, ActivityTarget, ActivityTargetComponent, MediaAsset, Organization, TargetConfiguration } from "@/lib/models";
import { ensureCourseDataReady } from "@/lib/data/course-service";
import { requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";
import { getRecordByKey } from "@/lib/data/repository";

/**
 * Génère un UUID compatible avec les navigateurs mobiles en HTTP local.
 */
function createCompatibleId(): string {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === "function") return cryptoApi.randomUUID();
  if (typeof cryptoApi?.getRandomValues !== "function") {
    throw new Error("Ce navigateur ne permet pas de générer un identifiant sécurisé. Ouvrez l'application dans un navigateur à jour.");
  }
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024;
export const SUPPORTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
const objectUrls = new Set<string>();

function hasSignature(type: string, bytes: Uint8Array): boolean {
  if (type === "image/png") return bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
  if (type === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === "image/gif") return bytes.length >= 6 && new TextDecoder().decode(bytes.slice(0, 6)).startsWith("GIF8");
  if (type === "image/webp") return bytes.length >= 12 && new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" && new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP";
  return false;
}

export async function importImageFile(file: File): Promise<MediaAsset> {
  await ensureCourseDataReady();
  if (!(SUPPORTED_IMAGE_TYPES as readonly string[]).includes(file.type)) throw new Error("Choisissez une image JPEG, PNG, WebP ou GIF.");
  if (file.size < 1 || file.size > MAX_IMAGE_SIZE_BYTES) throw new Error("L'image doit peser moins de 10 Mo.");
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!hasSignature(file.type, bytes)) throw new Error("Le contenu du fichier ne correspond pas à son type d'image.");
  const now = new Date().toISOString();
  const asset: MediaAsset = { id: createCompatibleId(), fileName: file.name, mimeType: file.type, sizeBytes: file.size, blob: file.slice(0, file.size, file.type), createdAt: now };
  await withAppTransaction(["mediaAssets"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("mediaAssets").add(asset));
  });
  return asset;
}

export async function getMediaAsset(id: string): Promise<MediaAsset | undefined> {
  await ensureCourseDataReady();
  return getRecordByKey("mediaAssets", id);
}

/** Returned URLs are temporary browser resources and must be revoked by the caller. */
export async function createMediaObjectUrl(id: string): Promise<{ url: string; revoke: () => void } | undefined> {
  const asset = await getMediaAsset(id);
  if (!asset) return undefined;
  const url = URL.createObjectURL(asset.blob);
  objectUrls.add(url);
  let revoked = false;
  return {
    url,
    revoke: () => {
      if (revoked) return;
      revoked = true;
      objectUrls.delete(url);
      URL.revokeObjectURL(url);
    },
  };
}

export function revokeAllMediaObjectUrls(): void {
  for (const url of objectUrls) URL.revokeObjectURL(url);
  objectUrls.clear();
}

export async function deleteMediaAssetIfUnreferenced(id: string): Promise<boolean> {
  await ensureCourseDataReady();
  return withAppTransaction(["mediaAssets", "targetConfigurations", "activityTargets", "activityTargetComponents", "activityRulesetSnapshots", "activityCourseSnapshots", "organizations", "activities"], "readwrite", async (tx) => {
    const [configs, targets, components, rulesetSnapshots, courseSnapshots, organizations, activities] = await Promise.all([
      requestToPromise(tx.objectStore("targetConfigurations").getAll()) as Promise<TargetConfiguration[]>,
      requestToPromise(tx.objectStore("activityTargets").getAll()) as Promise<ActivityTarget[]>,
      requestToPromise(tx.objectStore("activityTargetComponents").getAll()) as Promise<ActivityTargetComponent[]>,
      requestToPromise(tx.objectStore("activityRulesetSnapshots").getAll()) as Promise<ActivityRulesetSnapshot[]>,
      requestToPromise(tx.objectStore("activityCourseSnapshots").getAll()) as Promise<ActivityCourseSnapshot[]>,
      requestToPromise(tx.objectStore("organizations").getAll()) as Promise<Organization[]>,
      requestToPromise(tx.objectStore("activities").getAll()) as Promise<Activity[]>,
    ]);
    const referenced = configs.some((item) => item.imageAssetId === id)
      || targets.some((item) => item.imageAssetId === id)
      || components.some((item) => item.imageAssetId === id)
      || rulesetSnapshots.some((item) => item.configuration.targetConfigurations?.some((config) => config.imageAssetId === id))
      || courseSnapshots.some((snapshot) => snapshot.targets.some((target) => target.target.imageAssetId === id || target.targetConfiguration?.imageAssetId === id || target.components.some((component) => component.component.imageAssetId === id || component.targetConfiguration?.imageAssetId === id)))
      || organizations.some((organization) => organization.logoMediaAssetId === id)
      || activities.some((activity) => activity.organizerLogoMediaAssetId === id);
    if (referenced) return false;
    await requestToPromise(tx.objectStore("mediaAssets").delete(id));
    return true;
  });
}

export async function deleteUnreferencedMediaAssets(excludedAssetIds: readonly string[] = []): Promise<number> {
  await ensureCourseDataReady();
  const excluded = new Set(excludedAssetIds);
  const assets = await withAppTransaction(["mediaAssets"], "readonly", (tx) => requestToPromise(tx.objectStore("mediaAssets").getAll()) as Promise<MediaAsset[]>);
  let removed = 0;
  for (const asset of assets) {
    if (!excluded.has(asset.id) && await deleteMediaAssetIfUnreferenced(asset.id)) removed += 1;
  }
  return removed;
}
