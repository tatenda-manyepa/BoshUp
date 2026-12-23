"use client";
import { useRef, type ReactNode } from "react";
import { CARD_ICONS, CardIcon } from "@/components/business-card";

/** The QR code, full screen, for someone standing in front of you to scan. */
export function ShowQr({ className, name, children }: { className: string; name: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => dialog.current?.showModal()}>
        <CardIcon d={CARD_ICONS.qr} />QR code
      </button>
      <dialog ref={dialog} aria-label="QR code" className="m-auto w-[min(340px,calc(100vw-2rem))] rounded-[28px] bg-white p-6 text-center backdrop:bg-navy-800/90" onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}>
        <p className="font-display text-xl font-extrabold tracking-[-0.03em]">Scan for {name}&apos;s card</p>
        <div className="my-4">{children}</div>
        <button type="button" className="btn-navy w-full" onClick={() => dialog.current?.close()}>Close</button>
      </dialog>
    </>
  );
}
