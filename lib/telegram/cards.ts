import {
  formatNairaKobo,
  formatStamp,
  formatUnitNaira,
  plainText,
} from "@/lib/telegram/money";

/** Telegram HTML. Only the tags Telegram allows are used by the card builders. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function htmlText(value: string, max = 300): string {
  return escapeHtml(plainText(value, max));
}

function naira(kobo: number): string {
  return escapeHtml(formatNairaKobo(kobo));
}

function unit(rate: number | string): string {
  return escapeHtml(formatUnitNaira(rate));
}

export function balanceMessage(kobo: number): string {
  return [
    "<b>Wallet balance</b>",
    `<b>${naira(kobo)}</b>`,
    "",
    "Available to hold for marketplace orders. Top up on the Galago dashboard.",
  ].join("\n");
}

export function homeMenuCard(kobo: number): string {
  return [
    "<b>Galago</b>",
    "Naira wallet",
    `<b>${naira(kobo)}</b>`,
    "",
    "Place an order, check a balance, or open the Galago app.",
  ].join("\n");
}

export function welcomeCard(): string {
  return [
    "<b>Welcome to Galago</b>",
    "Link your account to check your Naira wallet and place marketplace orders.",
    "",
    "Generate a one-time code on the Telegram page in your dashboard, then send /start followed by that code.",
  ].join("\n");
}

export function welcomeMessage(linked: boolean): string {
  if (linked) {
    return "<b>You're connected to Galago.</b>\nSend /menu for your wallet, or /order to place a marketplace order.";
  }
  return welcomeCard();
}

export function servicesMessage(): string {
  return [
    "<b>Services</b>",
    "On Telegram, Galago shows your Naira wallet and places marketplace orders.",
    "",
    "Airtime, data, and bill payments stay on the Galago website. eSIM plans appear there when that service is available.",
  ].join("\n");
}

export function platformListCard(page: number, pages: number): string {
  return [
    "<b>Choose a platform</b>",
    `${page} of ${pages}`,
    "Popular platforms first.",
  ].join("\n");
}

export function serviceListCard(platformName: string, page: number, pages: number): string {
  return [
    `<b>${htmlText(platformName, 80)}</b>`,
    `Choose a service · ${page} of ${pages}`,
  ].join("\n");
}

export function offerListCard(serviceName: string, page: number, pages: number): string {
  return [
    `<b>${htmlText(serviceName, 80)}</b>`,
    `Choose an option · ${page} of ${pages}`,
    "Prices are Galago totals for the starting quantity.",
  ].join("\n");
}

export function quantityCard(input: {
  name: string;
  rateKobo: number | string;
  min: number;
  max: number;
}): string {
  return [
    `<b>${htmlText(input.name, 160)}</b>`,
    `From <b>${unit(input.rateKobo)}</b>. The order total is shown before you confirm.`,
    "",
    `Send a whole number from <b>${input.min.toLocaleString("en-NG")}</b> to <b>${input.max.toLocaleString("en-NG")}</b>, or tap a quantity.`,
  ].join("\n");
}

export function targetCard(input: { name: string; quantity: number }): string {
  return [
    `<b>${htmlText(input.name, 160)}</b>`,
    `Quantity <b>${input.quantity.toLocaleString("en-NG")}</b>`,
    "",
    "Send the target link. It must start with http:// or https://.",
  ].join("\n");
}

export function confirmOrderMessage(input: {
  name: string;
  quantity: number;
  target: string;
  totalKobo: number;
}): string {
  return [
    "<b>Review order</b>",
    htmlText(input.name, 180),
    `Quantity <b>${input.quantity.toLocaleString("en-NG")}</b>`,
    `Target <code>${htmlText(input.target, 180)}</code>`,
    `Total held <b>${naira(input.totalKobo)}</b>`,
    "",
    "Confirm to place the order. Funds stay on hold until delivery.",
  ].join("\n");
}

export function placedOrderMessage(input: {
  orderId: string;
  amountKobo: number;
  sentToProvider: boolean;
}): string {
  const id = htmlText(input.orderId, 8);
  const amount = naira(input.amountKobo);
  const lead = input.sentToProvider
    ? "Order placed and sent for delivery."
    : "Order placed. Funds are held until delivery.";
  return [
    "<b>Order confirmed</b>",
    lead,
    `Order <code>${id}</code>`,
    `Amount held <b>${amount}</b>`,
    "",
    "Track it with /orders or in your Galago dashboard.",
  ].join("\n");
}

export type OrderLine = {
  id: string;
  status: string;
  quantity: number;
  amountKobo: number;
  createdAt?: string | null;
};

export function ordersCard(orders: OrderLine[]): string {
  if (!orders.length) {
    return "<b>Recent orders</b>\n\nNo marketplace orders yet. Tap New Order to browse services.";
  }
  const lines = orders.slice(0, 5).map((order) => {
    const when = order.createdAt ? formatStamp(order.createdAt) : "";
    const whenText = when ? ` · ${htmlText(when, 32)}` : "";
    return [
      `<code>${htmlText(order.id.slice(0, 8), 8)}</code> · ${htmlText(order.status, 24)}${whenText}`,
      `${order.quantity.toLocaleString("en-NG")} · <b>${naira(order.amountKobo)}</b>`,
    ].join("\n");
  });
  return ["<b>Recent orders</b>", "", lines.join("\n\n")].join("\n");
}

export function priceChangedCard(totalKobo: number): string {
  return [
    "<b>Price updated</b>",
    `The new total held is <b>${naira(totalKobo)}</b>.`,
    "Confirm again if you still want this order.",
  ].join("\n");
}

export function insufficientBalanceCard(needKobo: number, balanceKobo: number): string {
  return [
    "<b>Insufficient balance</b>",
    `This order needs <b>${naira(needKobo)}</b>.`,
    `You have <b>${naira(balanceKobo)}</b>.`,
    "",
    "Fund your Galago wallet, then tap Confirm again.",
  ].join("\n");
}

export function htmlNotice(text: string, max = 700): string {
  return htmlText(text, max);
}
