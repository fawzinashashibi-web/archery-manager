/**
 * Browser compatibility for environments that are not considered secure
 * contexts (for example, a local app opened over a private HTTP address).
 *
 * Web Crypto's getRandomValues is available in these contexts, while
 * crypto.randomUUID may be missing. Install the RFC 4122 v4 fallback before
 * the application bundle executes so every client component and dependency
 * sees the same implementation.
 */
if (
  typeof window !== "undefined" &&
  typeof window.crypto !== "undefined" &&
  typeof window.crypto.randomUUID !== "function"
) {
  Object.defineProperty(window.crypto, "randomUUID", {
    configurable: true,
    writable: true,
    value: function randomUUIDFallback(): string {
      const bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    },
  });
}
