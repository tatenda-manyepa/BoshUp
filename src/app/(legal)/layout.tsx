import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/ui";
import { LegalFooter } from "@/components/legal-footer";

/** Terms and privacy: plain, readable pages in the app's style. */
export default function LegalLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 md:py-12">
      <Link href="/"><Logo /></Link>
      <article className="legal mt-8 animate-rise">{children}</article>
      <LegalFooter />
    </main>
  );
}
