import { NextResponse } from "next/server";
import { getClinicById, getClinicCatalog } from "@/server/db/dataSource";
import { errorResponse } from "@/server/lib/errors";
import { getAppointmentByManageToken } from "@/server/services/booking";

export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const appointment = await getAppointmentByManageToken(token);
    const [clinic, catalog] = await Promise.all([
      getClinicById(appointment.clinic_id),
      getClinicCatalog(appointment.clinic_id),
    ]);
    const doctor = catalog.doctors.find((d) => d.id === appointment.doctor_id) ?? null;
    const service = catalog.services.find((s) => s.id === appointment.service_id) ?? null;

    return NextResponse.json({
      appointment,
      clinic,
      doctor,
      service,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
