import { createHash, timingSafeEqual } from "node:crypto";

const hash = (value: string) => createHash("sha256").update(value).digest();

// Whether a request comes from our own scheduler. A normal === stops at the first wrong letter, and how long it takes
// could tell a patient attacker how many were right. Hashing first makes both sides the same length.
export function hasJobSecret(authorization: string | null, secret: string): boolean {
  return timingSafeEqual(hash(authorization ?? ""), hash(`Bearer ${secret}`));
}
