import type { MetadataRoute } from "next";
import { siteUrl } from "@/components/seo-content";

const lastModified = new Date("2026-12-10");

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: siteUrl,
      lastModified,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${siteUrl}/auth/signup`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${siteUrl}/auth/signin`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${siteUrl}/legal`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.5,
    },
  ];
}
