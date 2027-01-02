export type SupportedDocumentFile = {
  filename: string;
  contentType: string;
  byteSize: number;
  bytes: Uint8Array;
};

const signatures: Record<string, { extensions: string[]; matches: (bytes: Uint8Array) => boolean }> = {
  "application/pdf": { extensions: ["pdf"], matches: (bytes) => ascii(bytes, 0, "%PDF-") },
  "image/jpeg": { extensions: ["jpg", "jpeg"], matches: (bytes) => bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
  "image/png": { extensions: ["png"], matches: (bytes) => bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value) },
  "image/webp": { extensions: ["webp"], matches: (bytes) => bytes.length >= 12 && ascii(bytes, 0, "RIFF") && ascii(bytes, 8, "WEBP") },
  "application/msword": { extensions: ["doc"], matches: ole },
  "application/vnd.ms-excel": { extensions: ["xls"], matches: ole },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { extensions: ["docx"], matches: zip },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { extensions: ["xlsx"], matches: zip },
  "application/vnd.oasis.opendocument.text": { extensions: ["odt"], matches: zip },
  "application/vnd.oasis.opendocument.spreadsheet": { extensions: ["ods"], matches: zip },
};

function ascii(bytes: Uint8Array, offset: number, value: string): boolean {
  return [...value].every((character, index) => bytes[offset + index] === character.charCodeAt(0));
}

function zip(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b
    && [0x03, 0x05, 0x07].includes(bytes[2])
    && [0x04, 0x06, 0x08].includes(bytes[3]);
}

function ole(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
    .every((value, index) => bytes[index] === value);
}

/** Checks declared MIME type, filename extension, payload size and file signature. */
export function isValidSupportedDocumentFile(file: SupportedDocumentFile): boolean {
  const rule = signatures[file.contentType];
  if (!rule || !Number.isInteger(file.byteSize) || file.byteSize < 1
    || file.byteSize > 20 * 1024 * 1024 || file.byteSize !== file.bytes.byteLength) {
    return false;
  }
  const extension = file.filename.trim().split(".").pop()?.toLowerCase();
  return Boolean(extension && rule.extensions.includes(extension) && rule.matches(file.bytes));
}
