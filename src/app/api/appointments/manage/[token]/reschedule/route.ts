import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/server/lib/errors";
import {
  getAppointmentByManageToken,
  rescheduleAppointment,
} from "@/server/services/booking";

const bodySchema = z.object({
  startsAt: z.string().datetime(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const body = bodySchema.parse(await req.json());
    const appt = await getAppointmentByManageToken(token);
    const { appointment, manageToken } = await rescheduleAppointment(
      appt.id,
      body.startsAt
    );
    return NextResponse.json({
      appointment,
      manageToken,
      manageUrl: `/manage/${manageToken}`,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
