import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: "https://natuvella.com/", changeFrequency: "monthly", priority: 1 },
    { url: "https://natuvella.com/privacy", changeFrequency: "yearly", priority: 0.3 },
    { url: "https://natuvella.com/terms", changeFrequency: "yearly", priority: 0.3 },
  ];
}
