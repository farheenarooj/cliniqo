import crypto from "node:crypto";
import { cookies } from "next/headers";

const COOKIE_NAME = "cliniqo_patient_session";
const DEFAULT_SECRET = "dev-session-secret-change-me";

function getSecret(): string {
  return process.env.SLOT_TOKEN_SECRET || DEFAULT_SECRET;
}

export interface PatientSession {
  patientId: string;
  clinicId: string;
  email: string;
  exp: number;
}

export function signPatientSession(session: Omit<PatientSession, "exp">): string {
  const payload: PatientSession = {
    ...session,
    exp: Date.now() + 24 * 60 * 60 * 1000,
  };
  const data = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(data)
    .digest("base64url");
  return `${data}.${sig}`;
}

export function verifyPatientSession(token: string): PatientSession | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto
    .createHmac("sha256", getSecret())
    .update(data)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (
    sigBuf.length !== expBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expBuf)
  ) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(data, "base64url").toString("utf8")
    ) as PatientSession;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getPatientSessionFromCookies(): Promise<PatientSession | null> {
  const store = await cookies();
  const raw = store.get(COOKIE_NAME)?.value;
  if (!raw) return null;
  return verifyPatientSession(raw);
}

export const PATIENT_SESSION_COOKIE = COOKIE_NAME;
