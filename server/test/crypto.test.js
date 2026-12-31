const test = require('node:test');
const assert = require('node:assert/strict');
const { encryptFile, decryptFile } = require('../src/utils/crypto');

test('AES-256-GCM file encryption round-trips and hashes the original bytes', () => {
  const previousKey = process.env.MASTER_KEY;
  process.env.MASTER_KEY = Buffer.alloc(32, 7).toString('hex');
  try {
    const source = Buffer.from('medical record sample');
    const encrypted = encryptFile(source);
    assert.notDeepEqual(encrypted.ciphertext, source);
    assert.equal(encrypted.fileHash, require('node:crypto').createHash('sha256').update(source).digest('hex'));
    assert.deepEqual(decryptFile(encrypted.ciphertext, encrypted), source);
  } finally {
    if (previousKey === undefined) delete process.env.MASTER_KEY;
    else process.env.MASTER_KEY = previousKey;
  }
});

test('AES-256-GCM rejects a modified encrypted file', () => {
  const previousKey = process.env.MASTER_KEY;
  process.env.MASTER_KEY = Buffer.alloc(32, 9).toString('hex');
  try {
    const encrypted = encryptFile(Buffer.from('original'));
    const modified = Buffer.from(encrypted.ciphertext);
    modified[0] ^= 0xff;
    assert.throws(() => decryptFile(modified, encrypted), { code: 'DECRYPT_FAILED' });
  } finally {
    if (previousKey === undefined) delete process.env.MASTER_KEY;
    else process.env.MASTER_KEY = previousKey;
  }
});
