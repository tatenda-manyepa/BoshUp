"use server";
import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth";
import { disconnectGoogle } from "@/lib/google-calendar";
import { createAdminClient } from "@/lib/supabase/admin";

export async function disconnectGoogleCalendar(): Promise<void> {
  const { business } = await requireOwner();
  await disconnectGoogle(createAdminClient(), business.id);
  revalidatePath("/app/settings/hours");
}
