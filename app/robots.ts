import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    // Rooms are private links; the API is not content.
    rules: { userAgent: "*", allow: "/", disallow: ["/room/", "/api/"] },
    sitemap: "https://natuvella.com/sitemap.xml",
  };
}
