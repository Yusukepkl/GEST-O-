import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return { name: "Gestão da Ótica", short_name: "Ótica", start_url: "/", display: "standalone", background_color: "#e9edf1", theme_color: "#e9edf1",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }] };
}
