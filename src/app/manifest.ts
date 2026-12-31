import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Daily Tracker",
    short_name: "Daily Tracker",
    description: "Daily food, skincare, and 1-10 hand flare-up trigger tracker.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f6f8f7",
    theme_color: "#0f766e",
    icons: [
      {
        src: "/api/icon",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/api/icon",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/api/icon",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
