const crypto = require('crypto');

const KEY_BYTES = 32;
const IV_BYTES = 12;

function masterKey() {
  const value = process.env.MASTER_KEY;
  if (!/^[0-9a-fA-F]{64}$/.test(value || '')) {
    throw new Error('MASTER_KEY phải là 64 ký tự hex (32 byte)');
  }
  return Buffer.from(value, 'hex');
}

function encrypt(data, key = crypto.randomBytes(KEY_BYTES)) {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  return {
    ciphertext: Buffer.concat([cipher.update(data), cipher.final()]),
    key,
    iv,
    authTag: cipher.getAuthTag(),
  };
}

function encryptFile(buffer) {
  const file = encrypt(buffer);
  const wrappedKey = encrypt(file.key, masterKey());
  return {
    ciphertext: file.ciphertext,
    fileIv: file.iv,
    fileAuthTag: file.authTag,
    encryptedKey: wrappedKey.ciphertext,
    keyIv: wrappedKey.iv,
    keyAuthTag: wrappedKey.authTag,
    fileHash: crypto.createHash('sha256').update(buffer).digest('hex'),
  };
}

function decryptFile(encrypted, metadata) {
  const keyCipher = crypto.createDecipheriv('aes-256-gcm', masterKey(), metadata.keyIv);
  keyCipher.setAuthTag(metadata.keyAuthTag);
  const fileKey = Buffer.concat([keyCipher.update(metadata.encryptedKey), keyCipher.final()]);

  const fileCipher = crypto.createDecipheriv('aes-256-gcm', fileKey, metadata.fileIv);
  fileCipher.setAuthTag(metadata.fileAuthTag);
  return Buffer.concat([fileCipher.update(encrypted), fileCipher.final()]);
}

module.exports = { encryptFile, decryptFile };
