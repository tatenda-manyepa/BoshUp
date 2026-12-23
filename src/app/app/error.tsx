"use client";
import Link from "next/link";
import { Problem } from "@/components/problem";

/** A screen inside the app that fails to load: the menu stays, so the owner can carry on. */
export default function AppErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <Problem
      title="That didn't load"
      actions={
        <>
          <button className="btn-primary" onClick={() => retry()}>Try again</button>
          <Link className="btn-secondary" href="/app">Go to Today</Link>
        </>
      }
    >
      Check your signal and try again. Your bookings and chats are safe. If it keeps happening, email{" "}
      <a className="link" href="mailto:hello@kai-teq.com">hello@kai-teq.com</a>.
    </Problem>
  );
}
