import * as crypto from 'crypto';
import * as bcrypt from 'bcryptjs';

const BCRYPT_ROUNDS = 10;

/**
 * Hashes a user password with bcrypt.
 */
export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

/**
 * Verifies a password against either bcrypt hashes or legacy scrypt seed hashes (`scrypt$<salt>$<hex>`).
 */
export async function verifyPassword(plain: string, storedHash: string): Promise<boolean> {
  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const [, salt, derivedHex] = parts;
    const candidate = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(derivedHex, 'hex');
    if (candidate.length !== expected.length) return false;
    return crypto.timingSafeEqual(candidate, expected);
  }
  return bcrypt.compare(plain, storedHash);
}

/**
 * Deterministic SHA-256 hex digest for storing refresh tokens and API keys safely.
 */
export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function getMasterKeyBuffer(): Buffer {
  const hex =
    process.env.CRYPTO_MASTER_KEY ??
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const buf = Buffer.from(hex, 'hex');
  if (buf.length === 32) return buf;
  return crypto.createHash('sha256').update(hex, 'utf8').digest();
}

/**
 * Encrypts sensitive per-tenant secrets (QR HMAC keys, webhook secrets) using AES-256-GCM.
 */
export function encryptSecret(plaintext: string): string {
  const key = getMasterKeyBuffer();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `gcm1:${iv.toString('hex')}:${tag.toString('hex')}:${ciphertext.toString('hex')}`;
}

/**
 * Decrypts AES-256-GCM secrets. Falls back gracefully to plain hex/string for seeded dev records.
 */
export function decryptSecret(stored: string): string {
  if (!stored.startsWith('gcm1:')) {
    return stored;
  }
  const parts = stored.split(':');
  if (parts.length !== 4) {
    throw new Error('Malformed encrypted secret payload.');
  }
  const [, ivHex, tagHex, dataHex] = parts;
  const key = getMasterKeyBuffer();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return plain.toString('utf8');
}

/**
 * Generates a cryptographically strong random hex secret (default 32 bytes = 64 hex chars).
 */
export function generateHexSecret(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}
