/**
 * Constant-time string comparison for secrets (bearer keys, signatures).
 *
 * Both inputs are hashed to fixed-length SHA-256 digests, so length does not
 * leak, then compared with an XOR accumulator that never exits early.
 *
 * Web Crypto only: HTTP actions run in Convex's default runtime, which cannot
 * import `node:crypto` (it breaks `convex deploy`, though Vitest passes).
 */
export async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [digestA, digestB] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  const bytesA = new Uint8Array(digestA);
  const bytesB = new Uint8Array(digestB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) diff |= bytesA[i] ^ bytesB[i];
  return diff === 0;
}
