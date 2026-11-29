import { NextResponse } from "next/server";
import { getClinicBySlug, getClinicCatalog } from "@/server/db/dataSource";
import { errorResponse } from "@/server/lib/errors";

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const clinic = await getClinicBySlug(slug);
    const catalog = await getClinicCatalog(clinic.id);
    return NextResponse.json({
      clinic,
      doctors: catalog.doctors,
      services: catalog.services,
      doctorServices: catalog.doctorServices,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
