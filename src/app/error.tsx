"use client";
import { Problem } from "@/components/problem";

/** Any page outside the app that fails to load. */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <Problem title="That didn't load" actions={<button className="btn-primary" onClick={() => retry()}>Try again</button>}>
        Something went wrong on our side and we&apos;ve been told. Try again in a moment, or email{" "}
        <a className="link" href="mailto:hello@kai-teq.com">hello@kai-teq.com</a>.
      </Problem>
    </main>
  );
}
