import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Repertório para Missa",
    short_name: "Repertório para Missa",
    description: "Gerenciador de repertório musical para missas católicas",
    start_url: "/",
    display: "standalone",
    background_color: "#FAF8F3",
    theme_color: "#002449",
    orientation: "portrait-primary",
    categories: ["music", "utilities"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icons/icon-512-maskable.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
