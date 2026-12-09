"use client";
import { useEffect, useRef, useState } from "react";

/**
 * The product site's three hero clips, played one after another behind the
 * login and sign-up headline. Each clip starts fading into the next a little
 * before it ends, so there is never a jump or a pause when it loops.
 * Phones and anyone who prefers reduced motion get the still image only.
 */
const CLIPS = [
  { src: "/videos/hero-1b.mp4", poster: "/videos/hero-1b.jpg", focus: "74% 20%" },
  { src: "/videos/hero-2.mp4", poster: "/videos/hero-2.jpg", focus: "86% 30%" },
  { src: "/videos/hero-3.mp4", poster: "/videos/hero-3.jpg", focus: "80% 40%" },
];
const LEAD = 1.4; // seconds before the end that the next clip starts fading in

export function HeroVideos() {
  const refs = useRef<(HTMLVideoElement | null)[]>([]);
  const [active, setActive] = useState(0);
  const [play, setPlay] = useState(false);

  // Only play on screens where the panel shows, and only when motion is welcome.
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 768px)");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPlay(wide.matches && !calm.matches);
    update();
    wide.addEventListener("change", update);
    calm.addEventListener("change", update);
    return () => {
      wide.removeEventListener("change", update);
      calm.removeEventListener("change", update);
    };
  }, []);

  // Start the active clip from the beginning, and warm up the next one.
  useEffect(() => {
    if (!play) return;
    const v = refs.current[active];
    const next = refs.current[(active + 1) % CLIPS.length];
    if (next && next.preload !== "auto") {
      next.preload = "auto";
      next.load();
    }
    if (!v) return;
    v.currentTime = 0;
    v.play().catch(() => {});
    let moved = false;
    const advance = () => {
      if (moved) return;
      moved = true;
      setActive((a) => (a + 1) % CLIPS.length);
    };
    const onTime = () => {
      if (Number.isFinite(v.duration) && v.currentTime >= v.duration - LEAD) advance();
    };
    v.addEventListener("timeupdate", onTime);
    v.addEventListener("ended", advance);
    return () => {
      v.removeEventListener("timeupdate", onTime);
      v.removeEventListener("ended", advance);
    };
  }, [active, play]);

  return (
    <div className="absolute inset-0" aria-hidden="true">
      {CLIPS.map((c, i) => (
        <video
          key={c.src}
          ref={(el) => {
            refs.current[i] = el;
          }}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-[1400ms] ease-in-out ${i === active ? "opacity-100" : "opacity-0"}`}
          style={{ objectPosition: c.focus }}
          src={play ? c.src : undefined}
          poster={c.poster}
          muted
          playsInline
          preload={i === 0 ? "auto" : "none"}
        />
      ))}
    </div>
  );
}
