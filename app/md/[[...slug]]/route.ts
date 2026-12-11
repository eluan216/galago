import { markdownForPath } from "@/lib/agent-markdown";

export const dynamic = "force-static";

export function generateStaticParams() {
  return [
    { slug: [] as string[] },
    ...[
      "about",
      "contact",
      "faq",
      "legal",
      "hold-and-release",
      "pay-bills-with-usdt",
      "airtime-data-bills",
      "airtime-data-bills/mtn",
      "airtime-data-bills/airtel",
      "airtime-data-bills/glo",
      "airtime-data-bills/9mobile",
      "airtime-data-bills/electricity",
      "airtime-data-bills/cable-tv",
      "auth/signin",
      "auth/signup",
    ].map((path) => ({ slug: path.split("/") })),
  ];
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug?: string[] }> }
) {
  const { slug } = await context.params;
  const path = !slug || slug.length === 0 ? "/" : `/${slug.join("/")}`;
  const body = markdownForPath(path);
  if (!body) {
    return new Response("Not found\n", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  return new Response(body, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "cache-control": "public, max-age=3600",
      vary: "Accept",
    },
  });
}
