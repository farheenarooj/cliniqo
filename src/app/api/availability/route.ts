import { NextResponse } from "next/server";
import { z } from "zod";
import { getClinicBySlug } from "@/server/db/dataSource";
import { errorResponse } from "@/server/lib/errors";
import { getSlots } from "@/server/services/availability";

const querySchema = z.object({
  clinicSlug: z.string().min(1).default("city-care"),
  doctorId: z.string().uuid().or(z.literal("any")).default("any"),
  serviceId: z.string().uuid(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const parsed = querySchema.parse({
      clinicSlug: url.searchParams.get("clinicSlug") ?? "city-care",
      doctorId: url.searchParams.get("doctorId") ?? "any",
      serviceId: url.searchParams.get("serviceId"),
      from: url.searchParams.get("from"),
      to: url.searchParams.get("to"),
    });

    const clinic = await getClinicBySlug(parsed.clinicSlug);
    const result = await getSlots({
      clinicId: clinic.id,
      doctorId: parsed.doctorId,
      serviceId: parsed.serviceId,
      from: parsed.from,
      to: parsed.to,
    });

    return NextResponse.json(result);
  } catch (err) {
    return errorResponse(err);
  }
}
