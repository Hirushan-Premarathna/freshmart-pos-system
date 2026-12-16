import { randomBytes } from 'node:crypto';

let lastTimestampMs = 0;
let monotonicSeq = 0;

/**
 * Generates an RFC 9562 time-ordered UUIDv7 string.
 * Advantages for commercial PostgreSQL POS:
 *  - Globally unique across offline terminals without server coordination
 *  - Monotonically increasing by timestamp -> zero B-tree index fragmentation
 */
export function uuidv7(): string {
  const nowMs = Date.now();

  if (nowMs === lastTimestampMs) {
    monotonicSeq = (monotonicSeq + 1) & 0xfff;
  } else {
    lastTimestampMs = nowMs;
    const rand = randomBytes(2);
    monotonicSeq = ((rand[0] << 8) | rand[1]) & 0xfff;
  }

  const bytes = randomBytes(16);

  // 48-bit big-endian Unix timestamp in milliseconds
  const tsBig = BigInt(nowMs);
  bytes[0] = Number((tsBig >> 40n) & 0xffn);
  bytes[1] = Number((tsBig >> 32n) & 0xffn);
  bytes[2] = Number((tsBig >> 24n) & 0xffn);
  bytes[3] = Number((tsBig >> 16n) & 0xffn);
  bytes[4] = Number((tsBig >> 8n) & 0xffn);
  bytes[5] = Number(tsBig & 0xffn);

  // Version 7 (0111) + 12-bit monotonic sequence
  bytes[6] = 0x70 | ((monotonicSeq >> 8) & 0x0f);
  bytes[7] = monotonicSeq & 0xff;

  // Variant RFC 4122/9562 (10xx)
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertValidUuid(value: string, label = 'UUID'): string {
  if (!UUID_REGEX.test(value)) {
    throw new Error(`Invalid ${label} format.`);
  }
  return value.toLowerCase();
}
