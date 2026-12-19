import { clipText, formatUnitNaira, plainText } from "@/lib/telegram/money";
import { platformButtonLabel, sortPlatforms } from "@/lib/telegram/platforms";

/** 4 rows × 2 columns. Compact enough for a phone without a long scroll. */
export const CATALOG_PAGE_SIZE = 8;

export type CallbackButton = { text: string; callback_data: string };
export type UrlButton = { text: string; url: string };
export type WebAppButton = { text: string; web_app: { url: string } };
export type InlineButton = CallbackButton | UrlButton | WebAppButton;
export type InlineKeyboard = { inline_keyboard: InlineButton[][] };

const PLATFORM_ID = /^[a-z0-9-]{1,40}$/;
const UUID_TEXT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CatalogCallback =
  | { type: "platforms"; page: number }
  | { type: "platform"; id: string; page: number }
  | { type: "service"; id: string; page: number }
  | { type: "offer"; id: string }
  | { type: "quantity"; quantity: number }
  | { type: "back_quantity" }
  | { type: "confirm" }
  | { type: "cancel" }
  | { type: "home" }
  | { type: "balance" }
  | { type: "orders" }
  | { type: "services" }
  | { type: "unknown" };

export function parseCallback(data: string): CatalogCallback {
  if (data === "ok" || data === "confirm_order") return { type: "confirm" };
  if (data === "no" || data === "cancel_order") return { type: "cancel" };
  if (data === "home" || data === "m:home") return { type: "home" };
  if (data === "bal") return { type: "balance" };
  if (data === "ords") return { type: "orders" };
  if (data === "svcs") return { type: "services" };
  if (data === "bq") return { type: "back_quantity" };

  const quantity = data.match(/^qn:([1-9]\d{0,9})$/);
  if (quantity?.[1]) {
    const value = Number(quantity[1]);
    if (Number.isSafeInteger(value) && value <= 1_000_000_000) {
      return { type: "quantity", quantity: value };
    }
  }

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

export function pairButtons(buttons: CallbackButton[]): CallbackButton[][] {
  const rows: CallbackButton[][] = [];
  for (let index = 0; index < buttons.length; index += 2) {
    const row = buttons.slice(index, index + 2);
    if (row.length) rows.push(row);
  }
  return rows;
}

function pagerRow(
  callbackFor: (page: number) => string,
  page: number,
  pages: number
): CallbackButton[] {
  const previous = page > 0 ? page - 1 : page;
  const next = page + 1 < pages ? page + 1 : page;
  return [
    { text: "◀ Prev", callback_data: callbackFor(previous) },
    { text: `${page + 1}/${pages}`, callback_data: callbackFor(page) },
    { text: "Next ▶", callback_data: callbackFor(next) },
  ];
}

function chromeRow(back: string): CallbackButton[] {
  return [
    { text: "← Back", callback_data: back },
    { text: "🏠 Menu", callback_data: "home" },
    { text: "✖ Cancel", callback_data: "no" },
  ];
}

function buttonLabel(text: string): string {
  return clipText(plainText(text, 80), 64);
}

export function platformKeyboard(
  rows: Array<{ id: string; name: string }>,
  page: number
): { text: string; keyboard: InlineKeyboard } | null {
  const usable = sortPlatforms(rows.filter((row) => PLATFORM_ID.test(row.id)));
  if (!usable.length) return null;
  const window = clampPage(page, usable.length);
  const visible = usable.slice(window.start, window.start + CATALOG_PAGE_SIZE);
  const buttons = visible.map((row) => ({
    text: buttonLabel(platformButtonLabel(row.id, row.name)),
    callback_data: `pf:${row.id}:0`,
  }));
  return {
    text: "",
    keyboard: {
      inline_keyboard: [
        ...pairButtons(buttons),
        pagerRow((next) => `np:${next}`, window.page, window.pages),
        chromeRow("home"),
      ],
    },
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
  const buttons = visible.map((row) => ({
    text: buttonLabel(row.name),
    callback_data: `sv:${row.id.toLowerCase()}:0`,
  }));
  return {
    text: "",
    keyboard: {
      inline_keyboard: [
        ...pairButtons(buttons),
        pagerRow(
          (next) => `pf:${platformId}:${next}`,
          window.page,
          window.pages
        ),
        chromeRow("np:0"),
      ],
    },
  };
}

export function offerKeyboard(
  platformId: string,
  serviceId: string,
  rows: Array<{ id: string; name: string; starting_total_kobo: number | string }>,
  page: number
): { text: string; keyboard: InlineKeyboard } | null {
  if (!PLATFORM_ID.test(platformId) || !UUID_TEXT.test(serviceId)) return null;
  const usable = rows.filter((row) => UUID_TEXT.test(row.id));
  if (!usable.length) return null;
  const window = clampPage(page, usable.length);
  const visible = usable.slice(window.start, window.start + CATALOG_PAGE_SIZE);
  const buttons = visible.map((row) => ({
    text: buttonLabel(`${row.name} · ${formatUnitNaira(row.starting_total_kobo)}`),
    callback_data: `of:${row.id.toLowerCase()}`,
  }));
  return {
    text: "",
    keyboard: {
      inline_keyboard: [
        ...pairButtons(buttons),
        pagerRow(
          (next) => `sv:${serviceId.toLowerCase()}:${next}`,
          window.page,
          window.pages
        ),
        chromeRow(`pf:${platformId}:0`),
      ],
    },
  };
}

export function quantityKeyboard(
  min: number,
  max: number,
  back: string
): InlineKeyboard {
  const presets = quantityPresets(min, max);
  const rows: CallbackButton[][] = [];
  if (presets.length) {
    rows.push(
      ...pairButtons(
        presets.map((quantity) => ({
          text: buttonLabel(quantityLabel(quantity, min, max)),
          callback_data: `qn:${quantity}`,
        }))
      )
    );
  }
  rows.push(chromeRow(back));
  return { inline_keyboard: rows };
}

function quantityPresets(min: number, max: number): number[] {
  const values = [min, 1000, max];
  const unique: number[] = [];
  for (const value of values) {
    if (!Number.isInteger(value) || value < min || value > max) continue;
    if (!unique.includes(value)) unique.push(value);
  }
  return unique.slice(0, 3);
}

function quantityLabel(quantity: number, min: number, max: number): string {
  const formatted = quantity.toLocaleString("en-NG");
  if (quantity === min && quantity === max) return formatted;
  if (quantity === min) return `Min ${formatted}`;
  if (quantity === max) return `Max ${formatted}`;
  return formatted;
}

export function targetKeyboard(): InlineKeyboard {
  return {
    inline_keyboard: [chromeRow("bq")],
  };
}

export function confirmKeyboard(): InlineKeyboard {
  return {
    inline_keyboard: [
      [
        { text: "✅ Confirm", callback_data: "ok" },
        { text: "✖ Cancel", callback_data: "no" },
      ],
      [
        { text: "← Back", callback_data: "bq" },
        { text: "🏠 Menu", callback_data: "home" },
      ],
    ],
  };
}

export function homeKeyboard(options: {
  webAppUrl: string | null;
  pendingConfirm: boolean;
}): InlineKeyboard {
  const rows: InlineButton[][] = [
    [
      { text: "🛒 New Order", callback_data: "np:0" },
      { text: "💰 Balance", callback_data: "bal" },
    ],
    [
      { text: "📦 My Orders", callback_data: "ords" },
      { text: "⚡ Services", callback_data: "svcs" },
    ],
  ];
  if (options.webAppUrl) {
    rows.push([{ text: "✨ Open Galago App", web_app: { url: options.webAppUrl } }]);
  }
  if (options.pendingConfirm) {
    rows.push([
      { text: "✅ Confirm order", callback_data: "ok" },
      { text: "✖ Cancel", callback_data: "no" },
    ]);
  }
  return { inline_keyboard: rows };
}

export function welcomeKeyboard(dashboardUrl: string | null): InlineKeyboard {
  if (!dashboardUrl) return { inline_keyboard: [] };
  return {
    inline_keyboard: [[{ text: "Connect Galago account", url: dashboardUrl }]],
  };
}

export function menuKeyboard(): InlineKeyboard {
  return {
    inline_keyboard: [
      [
        { text: "🛒 New Order", callback_data: "np:0" },
        { text: "🏠 Menu", callback_data: "home" },
      ],
    ],
  };
}

export function callbackDataFits(data: string): boolean {
  return Buffer.byteLength(data) <= 64 && data.length > 0;
}

export function isCallbackButton(button: InlineButton): button is CallbackButton {
  return "callback_data" in button;
}
