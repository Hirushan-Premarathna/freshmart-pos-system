import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);

const SCRYPT_KEYLEN = 64;

/**
 * OWASP-compliant salted scrypt hashing using Node.js native OpenSSL crypto.
 * Stored format: `scrypt$<saltHex>$<derivedKeyHex>`
 */
export async function hashSecret(plainText: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = (await scryptAsync(plainText, salt, SCRYPT_KEYLEN)) as Buffer;
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

/**
 * Constant-time verification against a stored scrypt hash.
 */
export async function verifySecret(plainText: string, storedHash: string | null | undefined): Promise<boolean> {
  if (!storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;

  const [, salt, expectedHex] = parts;
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const derivedBuf = (await scryptAsync(plainText, salt, expectedBuf.length)) as Buffer;
  if (derivedBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(derivedBuf, expectedBuf);
}

/**
 * Deterministic SHA-256 hex digest for high-entropy tokens (refresh tokens, device secrets, override grants).
 */
export function sha256Hex(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Cryptographically strong opaque token (default 32 bytes = 64 hex chars).
 */
export function generateSecureToken(bytes = 32): string {
  return randomBytes(bytes).toString('hex');
}
