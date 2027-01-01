/**
 * Creates an RFC 4122 version 4 UUID using the Web Crypto random-value API.
 *
 * getRandomValues is supported in browsers even when the application is
 * served from a private HTTP address, without relying on a secure-context-only UUID shortcut.
 */
export function createUuid(): string {
  const cryptoApi = globalThis.crypto;

  if (!cryptoApi || typeof cryptoApi.getRandomValues !== "function") {
    throw new Error("Un générateur aléatoire sécurisé est indisponible dans cet environnement.");
  }

  const bytes = new Uint8Array(16);
  cryptoApi.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
