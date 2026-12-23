import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Keep-alive + health check. Vercel Cron calls this daily (see vercel.json).
// The query below is real database activity, which keeps the Supabase
// free-plan project from being paused for inactivity (7-day low-activity rule).
// RLS means anon sees no rows; that is fine, the query still reaches Postgres.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = await createClient();
    const { error } = await supabase
      .from("shops")
      .select("id", { count: "exact", head: true })
      .limit(1);
    if (error) throw error;
    return NextResponse.json({ ok: true, db: "up", at: new Date().toISOString() });
  } catch (e) {
    return NextResponse.json(
      { ok: false, db: "down", error: (e as Error).message },
      { status: 503 }
    );
  }
}
