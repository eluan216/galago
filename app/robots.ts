import type { MetadataRoute } from "next";
import { siteUrl } from "@/components/seo-content";

// Search engines plus AI answer engines that cite sources.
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

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/legal", "/auth/signin", "/auth/signup", "/llms.txt"],
        disallow: [
          "/dashboard",
          "/dashboard/",
          "/admin",
          "/admin/",
          "/api/",
          "/auth/callback",
          "/auth/signout",
          "/auth/forgot-password",
          "/auth/reset-password",
          "/auth/set-password",
          "/auth/resend-confirmation",
          "/auth/magic-link",
        ],
      },
      ...aiAgents.map((userAgent) => ({
        userAgent,
        allow: ["/", "/legal", "/llms.txt"],
        disallow: [
          "/dashboard",
          "/admin",
          "/api/",
          "/auth/callback",
          "/auth/signout",
          "/auth/forgot-password",
          "/auth/reset-password",
          "/auth/set-password",
          "/auth/resend-confirmation",
          "/auth/magic-link",
        ],
      })),
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
