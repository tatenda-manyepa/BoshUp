import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";

/** A short address for a booking's payment link, for messages after a call. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/paid?missing=1");
  const { data } = await createAdminClient().from("bookings").select("deposit_status, deposit_url, status").eq("id", id).maybeSingle<{ deposit_status: string; deposit_url: string | null; status: string }>();
  const open = data?.deposit_status === "requested" && data.deposit_url?.startsWith("https://") && data.status !== "cancelled";
  redirect(open ? data.deposit_url! : data?.deposit_status === "paid" ? `/paid?b=${id}` : "/paid?missing=1");
}
