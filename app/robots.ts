import type { MetadataRoute } from "next";
import { siteUrl } from "@/components/seo-content";

const aiAgents = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-User",
  "PerplexityBot",
  "Google-Extended",
  "Applebot-Extended",
  "Bingbot",
];

const disallow = [
  "/dashboard",
  "/dashboard/",
  "/api/",
  "/auth/callback",
  "/auth/signout",
  "/md",
  "/md/",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/llms.txt"],
        disallow,
      },
      ...aiAgents.map((userAgent) => ({
        userAgent,
        allow: ["/", "/llms.txt"],
        disallow,
      })),
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
