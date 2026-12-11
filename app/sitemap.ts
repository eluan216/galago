import type { MetadataRoute } from "next";
import { site, siteUrl } from "@/components/seo-content";
import { indexableRoutes } from "@/lib/public-routes";

const lastModified = new Date(site.updated);

export default function sitemap(): MetadataRoute.Sitemap {
  return indexableRoutes().map((route) => ({
    url: route.path === "/" ? siteUrl : `${siteUrl}${route.path}`,
    lastModified,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
}
