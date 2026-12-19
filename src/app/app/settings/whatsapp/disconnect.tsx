"use client";
import { useTransition } from "react";
import { disconnectWhatsApp } from "../actions";

export function Disconnect({ assistant = "Jo" }: { assistant?: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      className="btn-danger"
      disabled={pending}
      onClick={() => {
        if (confirm(`Disconnect WhatsApp? ${assistant} will stop replying to customers.`)) start(async () => void (await disconnectWhatsApp()));
      }}
    >
      Disconnect
    </button>
  );
}
