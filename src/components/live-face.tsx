"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Penny's or the Gaffer's moving portrait: a short silent loop that fades in over the photo.
 * It only plays while it's on screen. The photo stays for anyone who has asked for less motion or is
 * saving data, and if the video can't play (e.g. an iPhone on low power).
 */
export function LiveFace({ photo, video, className = "" }: { photo: string; video: string; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saving || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const seen = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) v.play().catch(() => undefined);
      else v.pause();
    });
    seen.observe(v);
    return () => seen.disconnect();
  }, []);

  return (
    <span className={`relative block shrink-0 overflow-hidden rounded-full ring-2 ring-sun-500/70 ${className}`} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo} alt="" className="h-full w-full object-cover" />
      <video
        ref={ref}
        src={video}
        muted
        loop
        playsInline
        preload="none"
        disablePictureInPicture
        tabIndex={-1}
        onPlaying={() => setPlaying(true)}
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ease-smooth ${playing ? "opacity-100" : "opacity-0"}`}
      />
    </span>
  );
}
