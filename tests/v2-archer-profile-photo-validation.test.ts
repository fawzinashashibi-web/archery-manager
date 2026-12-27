import assert from "node:assert/strict";
import test from "node:test";
import { isValidProfilePhotoFile } from "../lib/v2/archer/profile-photo-validation";

const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0x00]);
const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const webp = Uint8Array.from([
  0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50,
]);

test("accepts supported image formats when their binary signatures match", () => {
  assert.equal(isValidProfilePhotoFile("image/jpeg", jpeg.length, jpeg), true);
  assert.equal(isValidProfilePhotoFile("image/png", png.length, png), true);
  assert.equal(isValidProfilePhotoFile("image/webp", webp.length, webp), true);
});

test("rejects a MIME type that does not match the actual file signature", () => {
  assert.equal(isValidProfilePhotoFile("image/png", jpeg.length, jpeg), false);
  assert.equal(isValidProfilePhotoFile("image/webp", png.length, png), false);
  assert.equal(isValidProfilePhotoFile("image/jpeg", webp.length, webp), false);
});

test("rejects unsupported, empty, oversized, and truncated files", () => {
  assert.equal(isValidProfilePhotoFile("image/svg+xml", jpeg.length, jpeg), false);
  assert.equal(isValidProfilePhotoFile("image/jpeg", 0, new Uint8Array()), false);
  assert.equal(isValidProfilePhotoFile("image/jpeg", 5 * 1024 * 1024 + 1, jpeg), false);
  assert.equal(isValidProfilePhotoFile("image/png", png.length + 1, png), false);
  assert.equal(isValidProfilePhotoFile("image/png", png.length, png.slice(0, 4)), false);
});
