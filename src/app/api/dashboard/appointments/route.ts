import { NextResponse } from "next/server";
import { getClinicBySlug, getClinicCatalog, listAppointmentsForClinic } from "@/server/db/dataSource";
import { errorResponse } from "@/server/lib/errors";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const clinicSlug = url.searchParams.get("clinicSlug") ?? "city-care";
    const clinic = await getClinicBySlug(clinicSlug);
    const [appointments, catalog] = await Promise.all([
      listAppointmentsForClinic(clinic.id),
      getClinicCatalog(clinic.id),
    ]);
    return NextResponse.json({
      clinic,
      appointments,
      doctors: catalog.doctors,
      services: catalog.services,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
