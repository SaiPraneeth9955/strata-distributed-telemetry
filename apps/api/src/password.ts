import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const derive = promisify(scrypt);

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const result = await derive(password, salt, 64) as Buffer;
  return salt + ':' + result.toString('hex');
}

export async function matchPassword(password: string, encoded: string) {
  const [salt, digest] = encoded.split(':');
  const expected = Buffer.from(digest, 'hex');
  const actual = await derive(password, salt, expected.length) as Buffer;
  return timingSafeEqual(actual, expected);
}
