import type { Metadata } from "next";
import { requireBusiness } from "@/lib/auth";
import type { Service } from "@/lib/types";
import { ServiceEditor } from "./service-editor";

export const metadata: Metadata = { title: "Services" };

export default async function ServicesPage() {
  const { supabase, business } = await requireBusiness();
  const { data } = await supabase.from("services").select("*").eq("business_id", business.id).eq("active", true).order("sort").order("created_at");
  return (
    <>
      <p className="mb-4 text-sm text-muted">{business.agent_name || "Jo"} only offers and prices what&apos;s listed here.</p>
      <ServiceEditor
        services={(data ?? []) as Service[]}
        worksBothWays={business.work_mode === "both"}
        assistant={business.agent_name || "Jo"}
        trades={(business.trade ?? "").split(/\s*(?:&|,)\s*/).map((t) => t.trim()).filter(Boolean)}
      />
    </>
  );
}
