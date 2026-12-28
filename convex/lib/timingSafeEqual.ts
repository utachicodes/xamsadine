import { timingSafeEqual as cryptoTimingSafeEqual } from "node:crypto";

/**
 * Constant-time string comparison. Both inputs are hashed to fixed-length
 * SHA-256 digests before comparison so the check does not leak input length
 * and crypto.timingSafeEqual always receives equal-length buffers.
 */
export async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [digestA, digestB] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  return cryptoTimingSafeEqual(new Uint8Array(digestA), new Uint8Array(digestB));
}
