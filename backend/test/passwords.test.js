'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { hashPassword, verifyPassword } = require('../lib/passwords');

test('password hashes are salted and verify only the matching password', async () => {
  const password = 'A-long-demo-passphrase!';
  const first = await hashPassword(password);
  const second = await hashPassword(password);
  assert.notEqual(first, second, 'independent hashes must have distinct salts');
  assert.match(first, /^scrypt\$131072\$8\$1\$/);
  assert.equal(await verifyPassword(password, first), true);
  assert.equal(await verifyPassword('different-password', first), false);
});

test('password hashing rejects short or non-string passwords', async () => {
  await assert.rejects(hashPassword('short'), /12 and 256/);
  await assert.rejects(hashPassword(null), /12 and 256/);
});

test('password verification safely rejects malformed or excessive parameters', async () => {
  assert.equal(await verifyPassword('anything', 'plain-text-password'), false);
  assert.equal(await verifyPassword('anything', 'scrypt$999999999$8$1$abc$def'), false);
});

// Simultaneous logins must queue the memory-heavy KDF rather than exhaust RAM.
test('concurrent password operations preserve every credential', async () => {
  const passwords = ['Concurrent-teacher-2026!', 'Concurrent-student-2026!'];
  const hashes = await Promise.all(passwords.map(hashPassword));
  const results = await Promise.all(hashes.flatMap((hash, i) => [verifyPassword(passwords[i], hash), verifyPassword(passwords[1-i], hash)]));
  assert.deepEqual(results, [true, false, true, false]);
});
