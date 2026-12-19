import type { MetadataRoute } from "next";

/** Lets owners add BoshUp! to their home screen, which phone notifications need (iPhone: iOS 16.4+). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BoshUp!",
    short_name: "BoshUp!",
    description: "Your bookings, diary and assistant, while you work.",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    background_color: "#0d213d",
    theme_color: "#0d213d",
    icons: [
      { src: "/icon.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
