"use server";
import { revalidatePath } from "next/cache";
import { requireBusiness } from "@/lib/auth";
import { calendarToken } from "@/lib/calendar-feed";
import { createAdminClient } from "@/lib/supabase/admin";

/** A new private calendar link; the old one stops working (e.g. if it was shared by mistake). */
export async function resetCalendarLink(): Promise<{ ok: boolean }> {
  const { business, userId } = await requireBusiness();
  const token = await calendarToken(createAdminClient(), business.id, userId, true);
  revalidatePath("/app/diary");
  return { ok: Boolean(token) };
}
