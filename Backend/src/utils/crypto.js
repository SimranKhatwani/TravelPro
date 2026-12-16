import crypto from 'node:crypto';

const ALGO = 'aes-256-gcm';

function getEncryptionKey() {
  const raw =
    process.env.CREDENTIALS_ENCRYPTION_KEY ||
    process.env.JWT_SECRET ||
    'travelpro_fallback_dev_encryption_key';
  return crypto.createHash('sha256').update(String(raw)).digest();
}

/**
 * Encrypt a JSON-serializable credentials object using AES-256-GCM.
 * Never store or return raw secrets in API responses or logs.
 * @param {Record<string, any>} payload
 * @returns {string}
 */
export function encryptCredentials(payload) {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const plaintext = JSON.stringify(payload || {});
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypt an AES-256-GCM encrypted credentials string.
 * @param {string} cipherText
 * @returns {Record<string, any>}
 */
export function decryptCredentials(cipherText) {
  if (!cipherText || typeof cipherText !== 'string') return {};
  const parts = cipherText.split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted credential payload');
  }
  const [ivHex, tagHex, dataHex] = parts;
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(ALGO, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString('utf8'));
}
