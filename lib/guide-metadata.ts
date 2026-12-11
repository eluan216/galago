import type { Metadata } from "next";
import type { Guide } from "@/lib/guides";

export function guideMetadata(guide: Guide): Metadata {
  return {
    title: guide.title,
    description: guide.description,
    alternates: { canonical: guide.path },
    openGraph: {
      type: "article",
      url: guide.path,
      title: `${guide.h1} · Galago`,
      description: guide.description,
    },
  };
}
