import "server-only";
import { storedMedia } from "@/lib/media";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Message } from "@/lib/types";
import { captionFrom, jobForPhoto, type JobPhoto, type PhotoJob } from "./job-photo-rules";

type Job = PhotoJob & { customer_id: string | null; quotes: { photos: string[] | null } | null };

/**
 * The photos and videos customers sent about these jobs, by booking id, oldest first.
 * `bookingIds` must already be ones this person may see; everything is limited to their business.
 * Read with the server's key because team members can't read quotes, only the photos on them.
 * Never throws: a page of jobs still shows if the photos can't be read.
 */
export async function loadJobPhotos(businessId: string, bookingIds: string[]): Promise<Record<string, JobPhoto[]>> {
  if (!bookingIds.length) return {};
  try {
    const db = createAdminClient();
    const { data: shown, error } = await db.from("bookings").select("customer_id").eq("business_id", businessId).in("id", bookingIds).not("customer_id", "is", null).returns<{ customer_id: string }[]>();
    if (error) throw error;
    const customers = [...new Set((shown ?? []).map((b) => b.customer_id))];
    if (!customers.length) return {};
    const [jobs, sent] = await Promise.all([
      db.from("bookings").select("id, customer_id, created_at, ends_at, status, quotes(photos)").eq("business_id", businessId).in("customer_id", customers).neq("status", "cancelled").returns<Job[]>(),
      // By customer, not by chat, so photos sent on WhatsApp reach a job booked by phone or by the owner.
      db
        .from("messages")
        .select("body, meta, created_at, conversations!inner(customer_id)")
        .eq("business_id", businessId)
        .eq("direction", "in")
        .in("meta->media->>kind", ["image", "video"])
        .in("conversations.customer_id", customers)
        .order("created_at", { ascending: false })
        .limit(400)
        .returns<(Pick<Message, "body" | "meta" | "created_at"> & { conversations: { customer_id: string } })[]>(),
    ]);
    if (jobs.error ?? sent.error) throw jobs.error ?? sent.error;

    const wanted = new Set(bookingIds);
    const out: Record<string, JobPhoto[]> = {};
    for (const m of (sent.data ?? []).reverse()) {
      const media = storedMedia(m.meta);
      if (!media || (media.kind !== "image" && media.kind !== "video")) continue;
      const theirs = (jobs.data ?? []).filter((j) => j.customer_id === m.conversations.customer_id).map((j) => ({ ...j, photos: j.quotes?.photos }));
      const photo: JobPhoto = { path: media.path, kind: media.kind, at: m.created_at, caption: captionFrom(m.body) };
      const job = jobForPhoto(photo, theirs);
      if (job && wanted.has(job)) (out[job] ??= []).push(photo);
    }
    return out;
  } catch (err) {
    console.error("Job photos not loaded", businessId, err);
    return {};
  }
}
