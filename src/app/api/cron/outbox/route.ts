import { NextResponse } from "next/server";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  // Outbox processor stub: ready for Google Calendar & Resend email workers.
  return NextResponse.json({ ok: true, processed: 0 });
}
