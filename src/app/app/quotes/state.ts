import { isExpired, type Quote } from "@/lib/quotes/rules";

/** The label to show: a sent quote may have run out, or still need the owner to send it themselves. */
export const quoteState = (q: Pick<Quote, "status" | "sent_how" | "valid_until">): string => (q.status !== "sent" ? q.status : isExpired(q) ? "expired" : q.sent_how === "manual" ? "unsent" : "sent");
