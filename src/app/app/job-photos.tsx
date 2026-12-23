"use client";
import { useEffect, useRef, useState } from "react";
import type { JobPhoto } from "@/lib/job-photo-rules";

const src = (p: string) => `/api/media?path=${encodeURIComponent(p)}`;
const SHOWN = 4;

/** What the customer sent about this job: small pictures on the job, full size when tapped. */
export function JobPhotos({ photos, customer }: { photos?: JobPhoto[]; customer?: string | null }) {
  const [at, setAt] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const open = at !== null;

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  if (!photos?.length) return null;
  const from = customer || "the customer";
  const extra = photos.length - SHOWN;
  const now = at === null ? null : photos[at];
  const step = (by: number) => setAt((i) => (i === null ? i : (i + by + photos.length) % photos.length));
  const arrow = "absolute top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-xl font-bold text-ink shadow-lg transition duration-300 hover:bg-white";

  return (
    <div className="mt-2">
      <p className="text-xs text-muted">{photos.length === 1 ? "1 picture" : `${photos.length} pictures`} from {from}</p>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {photos.slice(0, SHOWN).map((p, i) => (
          <button
            key={p.path}
            type="button"
            onClick={() => setAt(i)}
            aria-label={`Open picture ${i + 1} of ${photos.length} from ${from}`}
            className="group relative h-16 w-16 overflow-hidden rounded-xl border border-line bg-canvas"
          >
            {p.kind === "video" ? (
              <span className="grid h-full w-full place-items-center bg-brand-700 text-white" aria-hidden="true">▶</span>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- private, signed storage link
              <img src={src(p.path)} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 ease-smooth group-hover:scale-105" />
            )}
            {i === SHOWN - 1 && extra > 0 && <span className="absolute inset-0 grid place-items-center bg-brand-700/65 text-sm font-bold text-white">+{extra + 1}</span>}
          </button>
        ))}
      </div>

      {now && at !== null && (
        <dialog
          ref={dialog}
          aria-label={`Pictures from ${from}`}
          onClose={() => setAt(null)}
          onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") step(1);
            if (e.key === "ArrowLeft") step(-1);
          }}
          className="m-auto w-[min(94vw,56rem)] animate-pop overflow-hidden rounded-[22px] bg-white p-0 shadow-2xl backdrop:bg-navy-900/70 backdrop:backdrop-blur-sm"
        >
          <div className="relative grid min-h-48 place-items-center bg-navy-900">
            {now.kind === "video" ? (
              <video key={now.path} controls playsInline preload="metadata" src={src(now.path)} className="max-h-[72vh] w-full" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- private, signed storage link
              <img key={now.path} src={src(now.path)} alt={now.caption ?? `Picture from ${from}`} className="max-h-[72vh] w-auto max-w-full animate-pop object-contain" />
            )}
            {photos.length > 1 && (
              <>
                <button type="button" aria-label="Previous picture" className={`${arrow} left-3`} onClick={() => step(-1)}>‹</button>
                <button type="button" aria-label="Next picture" className={`${arrow} right-3`} onClick={() => step(1)}>›</button>
              </>
            )}
          </div>
          <div className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
            <p className="min-w-0 text-ink [overflow-wrap:anywhere]">
              {now.caption ?? `From ${from}`}
              {photos.length > 1 && <span className="ml-2 text-muted">{at + 1} of {photos.length}</span>}
            </p>
            <button type="button" className="btn-secondary px-3 py-1.5" onClick={() => dialog.current?.close()}>Close</button>
          </div>
        </dialog>
      )}
    </div>
  );
}
