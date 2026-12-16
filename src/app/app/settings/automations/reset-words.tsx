"use client";
import { useState, useTransition } from "react";
import { resetAutomationWords } from "../actions";

export function ResetWords() {
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  return (
    <p className="text-sm text-muted">
      {done ? (
        "Back to the words for your trade."
      ) : (
        <button
          type="button"
          className="link"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await resetAutomationWords();
              if (r.ok) setDone(true);
            })
          }
        >
          {pending ? "Resetting…" : "Put the words back to the ones for my trade"}
        </button>
      )}
    </p>
  );
}
