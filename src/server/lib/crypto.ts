import crypto from "node:crypto";
import { AppError } from "./errors";

const DEFAULT_SLOT_SECRET = "dev-slot-secret-change-me";

function getSlotSecret(): string {
  return process.env.SLOT_TOKEN_SECRET || DEFAULT_SLOT_SECRET;
}

export interface SlotTokenPayload {
  clinicId: string;
  doctorId: string;
  serviceId: string;
  startsAt: string;
  exp: number; // unix ms
}

/**
 * Signs a slot payload with HMAC-SHA256 and a 10-minute TTL so the AI agent
 * can only book slots that were genuinely offered by the availability service.
 */
export function signSlot(
  slot: { doctorId: string; serviceId: string; startsAt: string },
  clinicId: string,
  ttlMs = 10 * 60 * 1000
): string {
  const payload: SlotTokenPayload = {
    clinicId,
    doctorId: slot.doctorId,
    serviceId: slot.serviceId,
    startsAt: slot.startsAt,
    exp: Date.now() + ttlMs,
  };
  const data = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSlotSecret())
    .update(data)
    .digest("base64url");
  return `${data}.${sig}`;
}

export function verifySlot(token: string, expectedClinicId: string): SlotTokenPayload {
  const parts = token.split(".");
  if (parts.length !== 2) {
    throw new AppError("VALIDATION_ERROR", 400, "Invalid slot token.");
  }
  const [data, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSlotSecret())
    .update(data)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    throw new AppError("VALIDATION_ERROR", 400, "Invalid slot token signature.");
  }

  let payload: SlotTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
  } catch {
    throw new AppError("VALIDATION_ERROR", 400, "Malformed slot token.");
  }

  if (payload.clinicId !== expectedClinicId) {
    throw new AppError("FORBIDDEN", 403, "Slot token clinic mismatch.");
  }
  if (Date.now() > payload.exp) {
    throw new AppError("SLOT_UNAVAILABLE", 409, "Slot offer expired. Please check times again.");
  }

  return payload;
}

export function newManageToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(32).toString("base64url");
  return { token, hash: hashManageToken(token) };
}

export function hashManageToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/**
 * Encrypts a string using AES-256-GCM (used for Google OAuth tokens).
 */
export function encryptSecret(plaintext: string): string {
  const keyB64 = process.env.TOKEN_ENCRYPTION_KEY;
  if (!keyB64) {
    throw new Error("TOKEN_ENCRYPTION_KEY is not configured.");
  }
  const key = Buffer.from(keyB64, "base64");
  if (key.length !== 32) {
    throw new Error("TOKEN_ENCRYPTION_KEY must decode to 32 bytes.");
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptSecret(ciphertext: string): string {
  const keyB64 = process.env.TOKEN_ENCRYPTION_KEY;
  if (!keyB64) {
    throw new Error("TOKEN_ENCRYPTION_KEY is not configured.");
  }
  const key = Buffer.from(keyB64, "base64");
  const [ivStr, tagStr, dataStr] = ciphertext.split(".");
  if (!ivStr || !tagStr || !dataStr) {
    throw new Error("Invalid encrypted token format.");
  }
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivStr, "base64url")
  );
  decipher.setAuthTag(Buffer.from(tagStr, "base64url"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataStr, "base64url")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}
