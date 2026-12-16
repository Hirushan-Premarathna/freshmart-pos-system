// AES-256-GCM Backup Encryption & Decryption (M-02, M-07)

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 100_000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptBackupJson(plainJson: string, password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plainJson)
  );
  return JSON.stringify(
    {
      format: 'freshmart-pos-encrypted-v2',
      alg: 'AES-256-GCM',
      salt: toBase64(salt),
      iv: toBase64(iv),
      payload: toBase64(new Uint8Array(cipher)),
    },
    null,
    2
  );
}

export async function decryptBackupJson(rawText: string, password: string): Promise<string> {
  const parsed = JSON.parse(rawText) as {
    format?: string;
    salt?: string;
    iv?: string;
    payload?: string;
  };
  if (parsed.format !== 'freshmart-pos-encrypted-v2' || !parsed.salt || !parsed.iv || !parsed.payload) {
    return rawText; // Plain unencrypted backup
  }
  const salt = fromBase64(parsed.salt);
  const iv = fromBase64(parsed.iv);
  const payload = fromBase64(parsed.payload);
  const key = await deriveKey(password, salt);
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    payload as BufferSource
  );
  return new TextDecoder().decode(plainBuf);
}
