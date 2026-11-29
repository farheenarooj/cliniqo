import { NextResponse } from "next/server";
import { z } from "zod";
import { getClinicBySlug, upsertPatient } from "@/server/db/dataSource";
import { AppError, errorResponse } from "@/server/lib/errors";
import { getPatientSessionFromCookies } from "@/server/lib/session";
import { createAppointment } from "@/server/services/booking";

const bodySchema = z.object({
  clinicSlug: z.string().min(1).default("city-care"),
  doctorId: z.string().uuid(),
  serviceId: z.string().uuid(),
  startsAt: z.string().datetime(),
  reason: z.string().max(200).optional(),
  patient: z
    .object({
      fullName: z.string().min(1).max(120),
      phone: z.string().max(40).optional(),
    })
    .optional(),
});

export async function POST(req: Request) {
  try {
    const session = await getPatientSessionFromCookies();
    if (!session) {
      throw new AppError("UNAUTHENTICATED", 401, "Verify email code first.");
    }

    const body = bodySchema.parse(await req.json());
    const clinic = await getClinicBySlug(body.clinicSlug);
    if (session.clinicId !== clinic.id) {
      throw new AppError("FORBIDDEN", 403, "Session clinic mismatch.");
    }

    if (body.patient) {
      await upsertPatient({
        clinicId: clinic.id,
        email: session.email,
        fullName: body.patient.fullName,
        phone: body.patient.phone,
      });
    }

    const idempotencyKey = req.headers.get("Idempotency-Key") ?? undefined;
    const { appointment, manageToken } = await createAppointment({
      clinicId: clinic.id,
      doctorId: body.doctorId,
      serviceId: body.serviceId,
      patientId: session.patientId,
      startsAt: body.startsAt,
      reason: body.reason,
      source: "manual",
      idempotencyKey,
    });

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    return NextResponse.json(
      {
        appointment,
        manageToken,
        manageUrl: `${appUrl}/manage/${manageToken}`,
      },
      { status: 201 }
    );
  } catch (err) {
    return errorResponse(err);
  }
}
