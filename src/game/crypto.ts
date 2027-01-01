import { RotationAngle } from './types';

/** Uniform cryptographic integer in [0, max) using rejection sampling */
export function cryptoInt(max: number): number {
  if (max <= 1) return 0;
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;
  while (true) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) {
      return buf[0] % max;
    }
  }
}

/** Fair Fisher-Yates shuffle backed by crypto.getRandomValues */
export function shuffleCrypto<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = cryptoInt(i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/** Fair 1d6 roll backed by crypto.getRandomValues */
export function rollD6(): number {
  return cryptoInt(6) + 1;
}

/** Fair random tile rotation chosen strictly at flip time */
export function randomRotation(): RotationAngle {
  const angles: RotationAngle[] = [0, 90, 180, 270];
  return angles[cryptoInt(4)];
}
