import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const sessionMaxAge = 8 * 60 * 60;

function sign(timestamp: string, secret: string) {
  return createHmac("sha256", secret).update(`admin-session:${timestamp}`).digest();
}

export function createAdminSession(secret: string) {
  const timestamp = Date.now().toString();
  return `${timestamp}.${sign(timestamp, secret).toString("hex")}`;
}

export async function hasAdminSession() {
  const secret = process.env.ADMIN_SESSION_SECRET;
  const token = (await cookies()).get("admin_session")?.value;
  const match = token?.match(/^(\d{13})\.([a-f0-9]{64})$/);
  if (!secret || !match) return false;

  const [, timestamp, signature] = match;
  const age = Date.now() - Number(timestamp);
  return age >= 0 && age < sessionMaxAge * 1000 &&
    timingSafeEqual(sign(timestamp, secret), Buffer.from(signature, "hex"));
}
