import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return { name: "Gestão da Ótica", short_name: "Ótica", start_url: "/", display: "standalone", background_color: "#f3f6f5", theme_color: "#f3f6f5",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }] };
}
