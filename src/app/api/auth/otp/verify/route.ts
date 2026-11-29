import { NextResponse } from "next/server";
import { z } from "zod";
import { getClinicBySlug, upsertPatient } from "@/server/db/dataSource";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/server/db/supabaseAdmin";
import { AppError, errorResponse } from "@/server/lib/errors";
import {
  PATIENT_SESSION_COOKIE,
  signPatientSession,
} from "@/server/lib/session";

const bodySchema = z.object({
  email: z.string().email(),
  token: z.string().min(4).max(12),
  clinicSlug: z.string().min(1).default("city-care"),
  fullName: z.string().min(1).max(120).optional(),
  phone: z.string().max(40).optional(),
});

export async function POST(req: Request) {
  try {
    const body = bodySchema.parse(await req.json());
    const email = body.email.trim().toLowerCase();
    const clinic = await getClinicBySlug(body.clinicSlug);

    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin();
      const { error } = await sb.auth.verifyOtp({
        email,
        token: body.token.trim(),
        type: "email",
      });
      if (error) {
        throw new AppError("UNAUTHENTICATED", 401, "Wrong code");
      }
    } else if (body.token.trim() !== "123456") {
      throw new AppError("UNAUTHENTICATED", 401, "Wrong code");
    }

    const patient = await upsertPatient({
      clinicId: clinic.id,
      email,
      fullName: body.fullName?.trim() || email.split("@")[0],
      phone: body.phone?.trim(),
      emailVerified: true,
    });

    const sessionToken = signPatientSession({
      patientId: patient.id,
      clinicId: clinic.id,
      email,
    });

    const res = NextResponse.json({ ok: true, patient });
    res.cookies.set(PATIENT_SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24,
    });
    return res;
  } catch (err) {
    return errorResponse(err);
  }
}
