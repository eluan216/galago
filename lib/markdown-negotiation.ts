type MediaRange = { type: string; q: number };

export function parseAccept(header: string | null): MediaRange[] {
  if (!header) return [];
  return header
    .split(",")
    .map((part) => {
      const [rawType, ...params] = part
        .trim()
        .split(";")
        .map((piece) => piece.trim())
        .filter(Boolean);
      if (!rawType) return null;
      let q = 1;
      for (const param of params) {
        const [key, value] = param.split("=").map((piece) => piece.trim());
        if (key === "q") {
          const parsed = Number(value);
          if (Number.isFinite(parsed)) q = parsed;
        }
      }
      return { type: rawType.toLowerCase(), q };
    })
    .filter((item): item is MediaRange => item !== null);
}

function quality(ranges: MediaRange[], type: string): number | null {
  const match = ranges.find((range) => range.type === type);
  return match ? match.q : null;
}

/**
 * True when the client explicitly prefers text/markdown over text/html.
 * Browsers send text/html and stay on the HTML page.
 */
export function prefersMarkdown(accept: string | null): boolean {
  const ranges = parseAccept(accept);
  const markdown = quality(ranges, "text/markdown");
  if (markdown === null || markdown <= 0) return false;
  const html = quality(ranges, "text/html");
  if (html !== null && html > markdown) return false;
  return true;
}
