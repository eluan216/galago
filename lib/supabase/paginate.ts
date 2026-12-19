/**
 * PostgREST caps unpaginated `.select()` responses at 1,000 rows by default.
 * Catalog cleanup must page with a stable order so later rows are never
 * skipped.
 */

export const PAGE_SIZE = 1000;

export type PageResult<T> = {
  data: T[] | null;
  error: { message: string } | null;
};

export async function fetchAllRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<T>>
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const page = data ?? [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return rows;
}

export function chunkIds(ids: string[], size: number): string[][] {
  const chunks: string[][] = [];
  const width = Math.max(1, Math.floor(size));
  for (let i = 0; i < ids.length; i += width) {
    chunks.push(ids.slice(i, i + width));
  }
  return chunks;
}
