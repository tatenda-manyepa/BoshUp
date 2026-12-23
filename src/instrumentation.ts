import type { Instrumentation } from "next";

/** Any page, action or route that crashes: tell KAI-TEQ by email (at most once an hour per place). */
export const onRequestError: Instrumentation.onRequestError = async (err, _request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const { opsAlert } = await import("@/lib/ops-alert");
  // routePath is the pattern (/pay/[token]), never the real link.
  await opsAlert(`crash:${context.routePath}`, `an error on ${context.routePath}`, err);
};
