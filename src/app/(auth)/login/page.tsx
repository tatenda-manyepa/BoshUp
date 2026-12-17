import { redirect } from "next/navigation";

// Logging in now lives on the landing page. Old links to /login land there,
// keeping where the visitor was heading.
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  const safe = typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "";
  redirect(safe ? `/?auth=login&next=${encodeURIComponent(safe)}` : "/?auth=login");
}
