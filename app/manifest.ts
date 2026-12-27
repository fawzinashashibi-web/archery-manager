import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/v2",
    name: "Archery Manager",
    short_name: "Archery Manager",
    description: "La plateforme de gestion et de suivi du tir à l’arc.",
    start_url: "/v2",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f4f5f0",
    theme_color: "#244b3d",
    categories: ["sports", "productivity"],
    icons: [
      {
        src: "/archery-manager.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any maskable",
      },
    ],
  };
}
