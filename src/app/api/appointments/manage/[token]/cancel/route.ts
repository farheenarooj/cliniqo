import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/server/lib/errors";
import {
  cancelAppointment,
  getAppointmentByManageToken,
} from "@/server/services/booking";

const bodySchema = z
  .object({
    reason: z.string().max(200).optional(),
  })
  .optional();

export async function POST(
  req: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const raw = await req.text();
    const parsed = raw ? bodySchema.parse(JSON.parse(raw)) : undefined;
    const appt = await getAppointmentByManageToken(token);
    const updated = await cancelAppointment(appt.id, { reason: parsed?.reason });
    return NextResponse.json({ appointment: updated });
  } catch (err) {
    return errorResponse(err);
  }
}
