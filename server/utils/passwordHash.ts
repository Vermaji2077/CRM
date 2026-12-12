import crypto from 'crypto';
import bcrypt from 'bcryptjs';

const SCRYPT_PREFIX = 'scrypt$';
const SCRYPT_PARAMS = { N: 4096, r: 8, p: 1 };
const KEY_LEN = 32;
const VERIFY_CACHE_TTL_MS = 60_000;
const VERIFY_CACHE_MAX = 500;
const EPHEMERAL_VERIFY_KEY = crypto.randomBytes(32);
const verifiedPasswordCache = new Map<string, { digest: Buffer; expiresAt: number }>();

function computeVerifyDigest(password: string, storedHash: string): Buffer {
  return crypto
    .createHmac('sha256', EPHEMERAL_VERIFY_KEY)
    .update(storedHash)
    .update('\0')
    .update(password)
    .digest();
}

function getCachedVerification(password: string, storedHash: string): boolean {
  const entry = verifiedPasswordCache.get(storedHash);
  if (!entry) return false;
  if (Date.now() > entry.expiresAt) {
    verifiedPasswordCache.delete(storedHash);
    return false;
  }
  const candidate = computeVerifyDigest(password, storedHash);
  return candidate.length === entry.digest.length && crypto.timingSafeEqual(candidate, entry.digest);
}

function cacheVerifiedPassword(password: string, storedHash: string): void {
  if (verifiedPasswordCache.size >= VERIFY_CACHE_MAX) {
    const oldest = verifiedPasswordCache.keys().next().value;
    if (oldest) verifiedPasswordCache.delete(oldest);
  }
  verifiedPasswordCache.set(storedHash, {
    digest: computeVerifyDigest(password, storedHash),
    expiresAt: Date.now() + VERIFY_CACHE_TTL_MS,
  });
}

function scryptAsync(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, KEY_LEN, SCRYPT_PARAMS, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

/**
 * Hash a password synchronously (used for fast test/seed setup) using native OpenSSL scrypt.
 */
export function hashPasswordSync(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, KEY_LEN, SCRYPT_PARAMS);
  return `${SCRYPT_PREFIX}${salt}$${derived.toString('hex')}`;
}

/**
 * Hash a password asynchronously using native OpenSSL scrypt (~5-12ms vs ~100ms+ pure-JS bcrypt).
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt);
  return `${SCRYPT_PREFIX}${salt}$${derived.toString('hex')}`;
}

/**
 * Verify a plaintext password against either native scrypt hashes or legacy bcrypt hashes.
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return false;
  if (getCachedVerification(password, storedHash)) {
    return true;
  }

  let matched = false;
  if (storedHash.startsWith(SCRYPT_PREFIX)) {
    const rest = storedHash.slice(SCRYPT_PREFIX.length);
    const sepIdx = rest.indexOf('$');
    if (sepIdx <= 0) return false;
    const salt = rest.slice(0, sepIdx);
    const expectedHex = rest.slice(sepIdx + 1);
    const derived = await scryptAsync(password, salt);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expectedBuf.length) return false;
    matched = crypto.timingSafeEqual(derived, expectedBuf);
  } else {
    matched = await bcrypt.compare(password, storedHash);
  }

  if (matched) {
    cacheVerifiedPassword(password, storedHash);
  }
  return matched;
}
