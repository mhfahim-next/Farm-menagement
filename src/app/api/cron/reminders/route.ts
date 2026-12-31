import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { farmClock } from "@/lib/format";
import { runDueDeletions } from "@/lib/account-deletion";
import { runFeedJob } from "@/lib/feed-stock-data";
import { runReminderJob } from "@/lib/reminder-job";
import { serviceClient } from "@/lib/supabase/service";

// Called by Vercel Cron (vercel.json) at 7:00 and 20:00 Bangladesh time (the
// morning run also takes the cattle's daily feed off the stock on farms whose
// owner allowed it, and deletes the accounts whose 30 days are up), with
// "Authorization: Bearer <CRON_SECRET>". Any other scheduler can call it the
// same way, with ?slot=morning|evening.
export const maxDuration = 300;

function authorised(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return given.length === want.length && timingSafeEqual(given, want);
}

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET?.trim()) return NextResponse.json({ error: "CRON_SECRET is not set." }, { status: 503 });
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const asked = new URL(request.url).searchParams.get("slot");
  const slot = asked === "morning" || asked === "evening" ? asked : farmClock().hour < 12 ? "morning" : "evening";
  // First, so a low stock is already in this morning's reminders.
  const feed = slot === "morning" ? await runFeedJob() : null;
  // Today's database and file size, for the growth on /admin/usage. Never holds up the reminders.
  if (slot === "morning") await serviceClient()?.rpc("record_supabase_size").then(({ error }) => error && console.error("supabase size:", error.message), () => {});
  const result = await runReminderJob(slot);
  if ("error" in result) return NextResponse.json(result, { status: 503 });
  // Once a day, the accounts whose 30 days are up are deleted too (also callable alone: /api/cron/deletions).
  const deletions = slot === "morning" ? await runDueDeletions("schedule") : null;
  return NextResponse.json({ ...result, ...(feed && { feed }), ...(deletions && { deletions }) });
}
