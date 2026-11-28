"use client";
import { useTransition } from "react";
import { removeTimeOff } from "../actions";

export function RemoveTimeOff({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <button className="text-sm text-red-700" disabled={pending} onClick={() => start(async () => void (await removeTimeOff(id)))}>
      Remove
    </button>
  );
}
