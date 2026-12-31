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

function decrypt(data, key, iv, authTag) {
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(data), decipher.final()]);
  } catch (cause) {
    // Node không gắn mã lỗi khi GCM phát hiện dữ liệu bị sửa, nên tự gắn để nơi gọi nhận ra.
    throw Object.assign(new Error('Không giải mã được tệp', { cause }), { code: 'DECRYPT_FAILED' });
  }
}

function decryptFile(encrypted, metadata) {
  const fileKey = decrypt(metadata.encryptedKey, masterKey(), metadata.keyIv, metadata.keyAuthTag);
  return decrypt(encrypted, fileKey, metadata.fileIv, metadata.fileAuthTag);
}

module.exports = { encryptFile, decryptFile };
