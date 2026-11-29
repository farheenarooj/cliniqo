import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/server/db/supabaseAdmin";

export async function GET() {
  return NextResponse.json({
    ok: true,
    mode: isSupabaseConfigured() ? "supabase" : "demo",
    timestamp: new Date().toISOString(),
  });
}
