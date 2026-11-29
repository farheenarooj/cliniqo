import { NextResponse } from "next/server";
import { z } from "zod";
import { getClinicBySlug } from "@/server/db/dataSource";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/server/db/supabaseAdmin";
import { errorResponse } from "@/server/lib/errors";

const bodySchema = z.object({
  email: z.string().email(),
  clinicSlug: z.string().min(1).default("city-care"),
});

export async function POST(req: Request) {
  try {
    const body = bodySchema.parse(await req.json());
    await getClinicBySlug(body.clinicSlug);

    if (isSupabaseConfigured()) {
      const sb = getSupabaseAdmin();
      const { error } = await sb.auth.signInWithOtp({
        email: body.email.trim().toLowerCase(),
        options: { shouldCreateUser: true },
      });
      if (error) throw error;
      return NextResponse.json({ ok: true, mode: "supabase" });
    }

    // Local demo mode: any 6-digit code (e.g. 123456) verifies cleanly.
    return NextResponse.json({
      ok: true,
      mode: "demo",
      hint: "Use code 123456 in local demo mode.",
    });
  } catch (err) {
    return errorResponse(err);
  }
}
