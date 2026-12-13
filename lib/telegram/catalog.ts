import { clipText, formatUnitNaira, plainText } from "@/lib/telegram/bot";

export const CATALOG_PAGE_SIZE = 6;

export type InlineButton = { text: string; callback_data: string };
export type InlineKeyboard = { inline_keyboard: InlineButton[][] };

const PLATFORM_ID = /^[a-z0-9-]{1,40}$/;
const UUID_TEXT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CatalogCallback =
  | { type: "platforms"; page: number }
  | { type: "platform"; id: string; page: number }
  | { type: "service"; id: string; page: number }
  | { type: "offer"; id: string }
  | { type: "confirm" }
  | { type: "cancel" }
  | { type: "unknown" };

export function parseCallback(data: string): CatalogCallback {
  if (data === "ok" || data === "confirm_order") return { type: "confirm" };
  if (data === "no" || data === "cancel_order") return { type: "cancel" };

  const platforms = data.match(/^np:(\d{1,3})$/);
  if (platforms?.[1]) return { type: "platforms", page: Number(platforms[1]) };

  const platform = data.match(/^pf:([a-z0-9-]{1,40}):(\d{1,3})$/);
  if (platform?.[1] && platform[2]) {
    return { type: "platform", id: platform[1], page: Number(platform[2]) };
  }

  const service = data.match(
    /^sv:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):(\d{1,3})$/i
  );
  if (service?.[1] && service[2]) {
    return { type: "service", id: service[1].toLowerCase(), page: Number(service[2]) };
  }

  const offer = data.match(
    /^(?:of:|offer:)([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i
  );
  if (offer?.[1]) return { type: "offer", id: offer[1].toLowerCase() };

  return { type: "unknown" };
}

export function clampPage(page: number, count: number): {
  page: number;
  pages: number;
  start: number;
} {
  const pages = Math.max(1, Math.ceil(count / CATALOG_PAGE_SIZE));
  const safe = Number.isFinite(page)
    ? Math.min(Math.max(0, Math.floor(page)), pages - 1)
    : 0;
  return { page: safe, pages, start: safe * CATALOG_PAGE_SIZE };
}

function navRow(
  previous: string | null,
  next: string | null,
  back: string | null
): InlineButton[][] {
  const row: InlineButton[] = [];
  if (back) row.push({ text: "Back", callback_data: back });
  if (previous) row.push({ text: "Previous", callback_data: previous });
  if (next) row.push({ text: "Next", callback_data: next });
  return row.length ? [row] : [];
}

export function platformKeyboard(
  rows: Array<{ id: string; name: string }>,
  page: number
): { text: string; keyboard: InlineKeyboard } | null {
  const usable = rows.filter((row) => PLATFORM_ID.test(row.id));
  if (!usable.length) return null;
  const window = clampPage(page, usable.length);
  const visible = usable.slice(window.start, window.start + CATALOG_PAGE_SIZE);
  const buttons = visible.map((row) => [
    {
      text: clipText(plainText(row.name, 80), 64),
      callback_data: `pf:${row.id}:0`,
    },
  ]);
  buttons.push(
    ...navRow(
      window.page > 0 ? `np:${window.page - 1}` : null,
      window.page + 1 < window.pages ? `np:${window.page + 1}` : null,
      null
    )
  );
  return {
    text: `Choose a platform (${window.page + 1} of ${window.pages}):`,
    keyboard: { inline_keyboard: buttons },
  };
}

export function serviceKeyboard(
  platformId: string,
  rows: Array<{ id: string; name: string }>,
  page: number
): { text: string; keyboard: InlineKeyboard } | null {
  if (!PLATFORM_ID.test(platformId)) return null;
  const usable = rows.filter((row) => UUID_TEXT.test(row.id));
  if (!usable.length) return null;
  const window = clampPage(page, usable.length);
  const visible = usable.slice(window.start, window.start + CATALOG_PAGE_SIZE);
  const buttons = visible.map((row) => [
    {
      text: clipText(plainText(row.name, 80), 64),
      callback_data: `sv:${row.id.toLowerCase()}:0`,
    },
  ]);
  buttons.push(
    ...navRow(
      window.page > 0 ? `pf:${platformId}:${window.page - 1}` : null,
      window.page + 1 < window.pages ? `pf:${platformId}:${window.page + 1}` : null,
      "np:0"
    )
  );
  return {
    text: `Choose a service (${window.page + 1} of ${window.pages}):`,
    keyboard: { inline_keyboard: buttons },
  };
}

export function offerKeyboard(
  platformId: string,
  serviceId: string,
  rows: Array<{ id: string; name: string; rate_kobo: number | string }>,
  page: number
): { text: string; keyboard: InlineKeyboard } | null {
  if (!PLATFORM_ID.test(platformId) || !UUID_TEXT.test(serviceId)) return null;
  const usable = rows.filter((row) => UUID_TEXT.test(row.id));
  if (!usable.length) return null;
  const window = clampPage(page, usable.length);
  const visible = usable.slice(window.start, window.start + CATALOG_PAGE_SIZE);
  const buttons = visible.map((row) => [
    {
      text: clipText(
        plainText(`${row.name} · ${formatUnitNaira(row.rate_kobo)}/unit`, 120),
        64
      ),
      callback_data: `of:${row.id.toLowerCase()}`,
    },
  ]);
  buttons.push(
    ...navRow(
      window.page > 0 ? `sv:${serviceId.toLowerCase()}:${window.page - 1}` : null,
      window.page + 1 < window.pages
        ? `sv:${serviceId.toLowerCase()}:${window.page + 1}`
        : null,
      `pf:${platformId}:0`
    )
  );
  return {
    text: `Choose an option (${window.page + 1} of ${window.pages}). Prices are per unit, before the order total is rounded up.`,
    keyboard: { inline_keyboard: buttons },
  };
}

export function confirmKeyboard(): InlineKeyboard {
  return {
    inline_keyboard: [
      [
        { text: "Confirm order", callback_data: "ok" },
        { text: "Cancel", callback_data: "no" },
      ],
    ],
  };
}

export function callbackDataFits(data: string): boolean {
  return Buffer.byteLength(data) <= 64 && data.length > 0;
}
