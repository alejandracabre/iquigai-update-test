const CRC_TABLE = makeCrcTable();

export function storeZip(files: { name: string; data: Uint8Array }[], now = new Date()): Uint8Array {
  const stamp = dosStamp(now);
  const locals: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = new TextEncoder().encode(file.name);
    const crc = crc32(file.data);
    const local = header(0x04034b50, 30 + name.length, stamp, crc, file.data.length, name.length, 0);
    local.set(name, 30);
    locals.push(local, file.data);
    const directory = header(0x02014b50, 46 + name.length, stamp, crc, file.data.length, name.length, offset);
    directory.set(name, 46);
    central.push(directory);
    offset += local.length + file.data.length;
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const view = new DataView(end.buffer);
  view.setUint32(0, 0x06054b50, true);
  view.setUint16(8, files.length, true);
  view.setUint16(10, files.length, true);
  view.setUint32(12, centralSize, true);
  view.setUint32(16, offset, true);
  return concat([...locals, ...central, end]);
}

export function csvTable(rows: Record<string, unknown>[]): string {
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const lines = [columns.join(",")];
  for (const row of rows) lines.push(columns.map((column) => csvCell(row[column])).join(","));
  return `${lines.join("\n")}\n`;
}

export function jsonTable(rows: unknown[]): string {
  return `${JSON.stringify(rows, (_key, value) => (typeof value === "bigint" ? value.toString() : value), 2)}\n`;
}

export function databaseSizeLabel(bytes: number | null): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "Database size is unavailable.";
  const used = bytes / (1024 * 1024);
  const shown = used < 10 ? used.toFixed(1) : String(Math.round(used));
  return `${shown} MB of 1,024 MB`;
}

const SECRET_FIELD = /^(accessToken|refreshToken|idToken|auth|p256dh|secret|password|apiKey|api_key|token|mcpToken|mcp_token)$/;

export function scrubSecrets(rows: Record<string, unknown>[]): { rows: Record<string, unknown>[]; fields: string[] } {
  const fields = new Set<string>();
  const next = rows.map((row) => {
    const copy: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
      if (SECRET_FIELD.test(key)) {
        fields.add(key);
        continue;
      }
      copy[key] = value;
    }
    return copy;
  });
  return { rows: next, fields: [...fields].sort() };
}

export function exclusionNote(fields: string[]): string {
  const lines = [
    "Excluded from this backup",
    "",
    "GoogleToken is left out. It holds the Google access token and refresh token.",
    "Push subscription keys (auth and p256dh) are left out.",
    "Fields named like a token, secret, or password are left out.",
    "No MCP token table is stored in this database.",
  ];
  if (fields.length) lines.push("", `Secret fields removed from other tables: ${fields.join(", ")}.`);
  return `${lines.join("\n")}\n`;
}

export function backupsToDrop(items: { pathname: string; uploadedAt: string }[], keep = 8): string[] {
  return [...items]
    .sort((left, right) => right.uploadedAt.localeCompare(left.uploadedAt))
    .slice(keep)
    .map((item) => item.pathname);
}

function csvCell(value: unknown): string {
  if (value == null) return "";
  const text = value instanceof Date ? value.toISOString() : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function makeCrcTable(): Uint32Array {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[index] = value >>> 0;
  }
  return table;
}

function dosStamp(date: Date): { time: number; day: number } {
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    day: ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

function header(signature: number, length: number, stamp: { time: number; day: number }, crc: number, size: number, nameLength: number, offset: number): Uint8Array {
  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, signature, true);
  if (signature === 0x02014b50) {
    view.setUint16(4, 20, true);
    view.setUint16(6, 20, true);
    view.setUint16(12, stamp.time, true);
    view.setUint16(14, stamp.day, true);
    view.setUint32(16, crc, true);
    view.setUint32(20, size, true);
    view.setUint32(24, size, true);
    view.setUint16(28, nameLength, true);
    view.setUint32(42, offset, true);
    return bytes;
  }
  view.setUint16(4, 20, true);
  view.setUint16(10, stamp.time, true);
  view.setUint16(12, stamp.day, true);
  view.setUint32(14, crc, true);
  view.setUint32(18, size, true);
  view.setUint32(22, size, true);
  view.setUint16(26, nameLength, true);
  return bytes;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const part of parts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}
