import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { placeMarketplaceOrder } from "@/lib/marketplace/place-order";
import {
  answerTelegramCallback,
  presentTelegramCard,
} from "@/lib/telegram/api";
import { formatNairaKobo } from "@/lib/telegram/money";
import {
  dashboardTelegramLink,
  hashLinkCode,
  helpMessage,
  informationalReply,
  isLinkCode,
  isTelegramSecretToken,
  orderHoldKobo,
  parseCommand,
  parseQuantity,
  plainText,
  telegramMiniAppUrl,
  webhookSecretsMatch,
} from "@/lib/telegram/bot";
import {
  balanceMessage,
  confirmOrderMessage,
  escapeHtml,
  homeMenuCard,
  htmlNotice,
  htmlText,
  insufficientBalanceCard,
  offerListCard,
  ordersCard,
  placedOrderMessage,
  platformListCard,
  priceChangedCard,
  quantityCard,
  serviceListCard,
  servicesMessage,
  targetCard,
  welcomeCard,
} from "@/lib/telegram/cards";
import {
  CATALOG_PAGE_SIZE,
  confirmKeyboard,
  homeKeyboard,
  menuKeyboard,
  offerKeyboard,
  parseCallback,
  platformKeyboard,
  quantityKeyboard,
  serviceKeyboard,
  targetKeyboard,
  welcomeKeyboard,
  type CatalogCallback,
} from "@/lib/telegram/catalog";
import { logServerError, validateTargetLink } from "@/lib/security/http";
import {

  offerStartingTotalKobo,
} from "@/lib/marketplace/pricing";
import { telegramSupportedType, normalizeServiceType } from "@/lib/marketplace/service-types";
import { sanitizeCatalogText } from "@/lib/marketplace/whitelabel";
import { rateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 30;

type Admin = ReturnType<typeof createAdminClient>;

type TelegramUser = { id: number; username?: string };

type TelegramUpdate = {
  message?: {
    chat: { id: number; type: string };
    from?: TelegramUser;
    text?: string;
  };
  callback_query?: {
    id: string;
    from: TelegramUser;
    data?: string;
    message?: { message_id?: number; chat: { id: number; type: string } };
  };
};

type ChatState = {
  action?: "marketplace_order";
  step?: "quantity" | "target" | "confirm" | "submitting";
  offer_id?: string;
  offer_name?: string;
  rate_kobo?: string;
  service_type?: string;
  quantity?: number;
  target_link?: string;
  idempotency_key?: string;
  preview_kobo?: number;
  card_message_id?: number;
  service_id?: string;
};

type CardView = { chatId: number; messageId?: number };

const UUID_TEXT =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readState(value: unknown): ChatState {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const state = value as ChatState;
  if (state.action && state.action !== "marketplace_order") return {};
  if (
    state.card_message_id != null &&
    (!Number.isInteger(state.card_message_id) || state.card_message_id <= 0)
  ) {
    delete state.card_message_id;
  }
  if (state.service_id && !UUID_TEXT.test(state.service_id)) delete state.service_id;
  return state;
}

function viewFor(chatId: number, messageId?: number, state?: ChatState): CardView {
  return {
    chatId,
    messageId: messageId ?? state?.card_message_id,
  };
}

async function present(view: CardView, text: string, replyMarkup?: unknown) {
  return presentTelegramCard(view.chatId, text, replyMarkup, view.messageId);
}

async function loadAccount(admin: Admin, telegramUserId: string, chatId: string) {
  const { data, error } = await admin
    .from("telegram_accounts")
    .select("user_id, chat_id")
    .eq("telegram_user_id", telegramUserId)
    .maybeSingle();
  if (error) throw new Error(`Could not load Telegram account: ${error.message}`);
  if (!data) return null;
  if (data.chat_id !== chatId) {
    const { error: updateError } = await admin
      .from("telegram_accounts")
      .update({ chat_id: chatId })
      .eq("telegram_user_id", telegramUserId);
    if (updateError) {
      throw new Error(`Could not update Telegram chat: ${updateError.message}`);
    }
  }
  return data;
}

async function getState(admin: Admin, telegramUserId: string): Promise<ChatState> {
  const { data, error } = await admin
    .from("telegram_chat_sessions")
    .select("state")
    .eq("telegram_user_id", telegramUserId)
    .maybeSingle();
  if (error) throw new Error(`Could not load Telegram chat state: ${error.message}`);
  return readState(data?.state);
}

async function saveState(admin: Admin, telegramUserId: string, state: ChatState) {
  const { error } = await admin.from("telegram_chat_sessions").upsert({
    telegram_user_id: telegramUserId,
    state,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(`Could not save Telegram chat state: ${error.message}`);
}

async function renderFlow(
  admin: Admin,
  telegramUserId: string,
  state: ChatState,
  view: CardView,
  text: string,
  replyMarkup?: unknown
) {
  const messageId = await present(view, text, replyMarkup);
  const next: ChatState = {
    ...state,
    card_message_id: messageId ?? state.card_message_id ?? view.messageId,
  };
  await saveState(admin, telegramUserId, next);
  return next;
}

function privateChat(chatType: string, chatId: number, userId: number): boolean {
  return chatType === "private" && String(chatId) === String(userId);
}

function isPending(state: ChatState): boolean {
  return state.step === "confirm" || state.step === "submitting";
}

async function walletKobo(admin: Admin, userId: string): Promise<number> {
  const { data, error } = await admin
    .from("wallets")
    .select("balance_kobo")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`Could not load wallet balance: ${error.message}`);
  return Number(data?.balance_kobo) || 0;
}

async function showHome(
  admin: Admin,
  view: CardView,
  userId: string,
  pending: boolean
) {
  const balance = await walletKobo(admin, userId);
  await present(
    view,
    homeMenuCard(balance),
    homeKeyboard({ webAppUrl: telegramMiniAppUrl(), pendingConfirm: pending })
  );
}

async function showWelcome(view: CardView) {
  const link = dashboardTelegramLink();
  const keyboard = welcomeKeyboard(link);
  await present(
    view,
    welcomeCard(),
    keyboard.inline_keyboard.length ? keyboard : undefined
  );
}

async function showPlatforms(admin: Admin, view: CardView, page: number) {
  const { data: services, error: serviceError } = await admin
    .from("services")
    .select("platform_id")
    .eq("is_active", true);
  if (serviceError) throw new Error(`Could not load services: ${serviceError.message}`);
  const platformIds = new Set(
    (services || []).map((row) => String(row.platform_id || "")).filter(Boolean)
  );
  const { data: platforms, error } = await admin
    .from("platforms")
    .select("id, name")
    .eq("is_active", true)
    .order("sort_order")
    .order("name");
  if (error) throw new Error(`Could not load platforms: ${error.message}`);
  const visible = (platforms || []).filter((row) => platformIds.has(String(row.id)));
  const keyboard = platformKeyboard(visible, page);
  if (!keyboard) {
    await present(view, htmlNotice("There are no marketplace services available right now."), menuKeyboard());
    return;
  }
  const pages = keyboard.keyboard.inline_keyboard.length
    ? pageCount(visible.length)
    : 1;
  await present(view, platformListCard(Math.min(page, pages - 1) + 1, pages), keyboard.keyboard);
}

function pageCount(count: number): number {
  return Math.max(1, Math.ceil(count / CATALOG_PAGE_SIZE));
}

async function showServices(
  admin: Admin,
  view: CardView,
  platformId: string,
  page: number
) {
  const [{ data, error }, platformResult] = await Promise.all([
    admin
      .from("services")
      .select("id, name, offers!inner(id)")
      .eq("platform_id", platformId)
      .eq("is_active", true)
      .eq("offers.is_active", true)
      .order("name"),
    admin.from("platforms").select("name").eq("id", platformId).maybeSingle(),
  ]);
  if (error) throw new Error(`Could not load services: ${error.message}`);
  const rows = (data || []).map((row) => ({ id: String(row.id), name: String(row.name) }));
  const keyboard = serviceKeyboard(platformId, rows, page);
  if (!keyboard) {
    await present(
      view,
      htmlNotice("That platform has no services right now."),
      menuKeyboard()
    );
    return;
  }
  const pages = pageCount(rows.length);
  await present(
    view,
    serviceListCard(String(platformResult.data?.name || "Services"), Math.min(page, pages - 1) + 1, pages),
    keyboard.keyboard
  );
}

async function showOffers(
  admin: Admin,
  view: CardView,
  serviceId: string,
  page: number
) {
  const { data: service, error: serviceError } = await admin
    .from("services")
    .select("id, platform_id, name")
    .eq("id", serviceId)
    .eq("is_active", true)
    .maybeSingle();
  if (serviceError) throw new Error(`Could not load service: ${serviceError.message}`);
  if (!service) {
    await present(view, htmlNotice("That service is no longer available."), menuKeyboard());
    return;
  }
  const { data, error } = await admin
    .from("offers")
    .select("id, name, rate_ngn, rate_usd, metadata, min_qty, service_type")
    .eq("service_id", serviceId)
    .eq("is_active", true)
    .order("rate_ngn")
    .limit(200);
  if (error) throw new Error(`Could not load offers: ${error.message}`);
  const rows = (data || []).map((row) => ({
    id: String(row.id),
    name: sanitizeCatalogText(String(row.name || "Option")),
    starting_total_kobo: offerStartingTotalKobo({
      ...row,
      service_type: String(row.service_type || "Default"),
    }),
  }));
  const keyboard = offerKeyboard(String(service.platform_id), serviceId, rows, page);
  if (!keyboard) {
    await present(view, htmlNotice("That service has no options right now."), menuKeyboard());
    return;
  }
  const pages = pageCount(rows.length);
  await present(
    view,
    offerListCard(String(service.name), Math.min(page, pages - 1) + 1, pages),
    keyboard.keyboard
  );
}

async function showBalance(admin: Admin, view: CardView, userId: string, pending: boolean) {
  const balance = await walletKobo(admin, userId);
  await present(
    view,
    balanceMessage(balance),
    homeKeyboard({ webAppUrl: null, pendingConfirm: pending })
  );
}

async function showOrders(admin: Admin, view: CardView, userId: string, pending: boolean) {
  const { data, error } = await admin
    .from("orders")
    .select("id, status, quantity, amount_kobo, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(5);
  if (error) throw new Error(`Could not load recent orders: ${error.message}`);
  await present(
    view,
    ordersCard(
      (data || []).map((order) => ({
        id: String(order.id),
        status: String(order.status),
        quantity: Number(order.quantity) || 0,
        amountKobo: Number(order.amount_kobo) || 0,
        createdAt: typeof order.created_at === "string" ? order.created_at : null,
      }))
    ),
    homeKeyboard({ webAppUrl: null, pendingConfirm: pending })
  );
}

async function handleLink(
  admin: Admin,
  view: CardView,
  telegramUserId: string,
  username: string | undefined,
  code: string
) {
  if (!isLinkCode(code)) {
    await present(
      view,
      htmlNotice(
        "That link code is not valid. Generate a new one from the Telegram page in your Galago dashboard, then send /start followed by the code."
      ),
      welcomeKeyboard(dashboardTelegramLink()).inline_keyboard.length
        ? welcomeKeyboard(dashboardTelegramLink())
        : undefined
    );
    return;
  }
  const { data, error } = await admin.rpc("link_telegram_account", {
    p_token_hash: hashLinkCode(code),
    p_telegram_user_id: telegramUserId,
    p_chat_id: String(view.chatId),
    p_username: username || null,
  });
  if (error) throw new Error(`Could not link Telegram account: ${error.message}`);
  const result = (data || {}) as { ok?: boolean; code?: string };
  if (result.ok) {
    await saveState(admin, telegramUserId, {});
    const account = await loadAccount(admin, telegramUserId, String(view.chatId));
    if (account) {
      await showHome(admin, view, account.user_id, false);
      return;
    }
    await present(view, "<b>You're connected to Galago.</b>\nSend /menu for your wallet.");
    return;
  }
  if (result.code === "telegram_already_linked") {
    await present(
      view,
      htmlNotice(
        "This Telegram account is already linked to another Galago account. Contact Galago support if you need help."
      )
    );
    return;
  }
  const existing = await loadAccount(admin, telegramUserId, String(view.chatId));
  if (existing) {
    await showHome(admin, view, existing.user_id, false);
    return;
  }
  await present(
    view,
    htmlNotice(
      "That link code is invalid, expired, or already used. Generate a new code from your Galago dashboard."
    )
  );
}

async function cancelFlow(admin: Admin, view: CardView, telegramUserId: string) {
  const state = await getState(admin, telegramUserId);
  const account = await loadAccount(admin, telegramUserId, String(view.chatId));
  let released = false;
  let alreadySent = false;

  if (account && state.idempotency_key && UUID_TEXT.test(state.idempotency_key)) {
    const { data: order, error } = await admin
      .from("orders")
      .select("id, status, provider_order_id, metadata")
      .eq("user_id", account.user_id)
      .eq("idempotency_key", state.idempotency_key)
      .maybeSingle();
    if (error) throw new Error(`Could not load order to cancel: ${error.message}`);
    const claimValue =
      order?.metadata &&
      typeof order.metadata === "object" &&
      !Array.isArray(order.metadata)
        ? (order.metadata as { dispatch_claimed_at?: unknown }).dispatch_claimed_at
        : null;
    if (state.step === "submitting" && order && !order.provider_order_id) {
      const claimAt = Date.parse(typeof claimValue === "string" ? claimValue : "");
      if (Number.isFinite(claimAt) && Date.now() - claimAt < 120_000) {
        await present(
          view,
          htmlNotice("That order is being placed. Wait for the result before cancelling."),
          confirmKeyboard()
        );
        return;
      }
    }
    if (order && order.status === "held" && !order.provider_order_id) {
      const { data: releasedOrder, error: releaseError } = await admin.rpc(
        "release_order",
        {
          p_user_id: account.user_id,
          p_order_id: order.id,
        }
      );
      if (releaseError) {
        throw new Error(`Could not release held order: ${releaseError.message}`);
      }
      released = (releasedOrder as { ok?: boolean } | null)?.ok === true;
    } else if (order?.provider_order_id) {
      alreadySent = true;
    }
  }

  await saveState(admin, telegramUserId, {});
  const text = released
    ? "<b>Order cancelled</b>\nThe held amount is back in your wallet."
    : alreadySent
      ? "<b>Already sent</b>\nThat order was already sent for delivery, so the wallet hold stays. Track it with /orders."
      : "<b>Cancelled</b>\nNo wallet funds were used.";
  await present(viewFor(view.chatId, view.messageId), text, menuKeyboard());
}

async function requireAccount(admin: Admin, view: CardView, telegramUserId: string) {
  const account = await loadAccount(admin, telegramUserId, String(view.chatId));
  if (!account) {
    await showWelcome(view);
    return null;
  }
  return account;
}

async function beginOrder(admin: Admin, view: CardView, telegramUserId: string) {
  const current = await getState(admin, telegramUserId);
  if (isPending(current)) {
    await present(
      view,
      "<b>Order waiting</b>\nUse the Confirm button, or send /cancel.",
      confirmKeyboard()
    );
    return;
  }
  await saveState(admin, telegramUserId, {});
  await showPlatforms(admin, view, 0);
}

async function handleCommand(
  admin: Admin,
  view: CardView,
  telegramUserId: string,
  username: string | undefined,
  name: string,
  argument: string
) {
  if (name === "start") {
    if (argument) {
      await handleLink(admin, view, telegramUserId, username, argument);
      return;
    }
    const account = await loadAccount(admin, telegramUserId, String(view.chatId));
    if (!account) {
      await showWelcome(view);
      return;
    }
    const state = await getState(admin, telegramUserId);
    await showHome(admin, view, account.user_id, isPending(state));
    return;
  }
  if (name === "menu") {
    const account = await loadAccount(admin, telegramUserId, String(view.chatId));
    if (!account) {
      await showWelcome(view);
      return;
    }
    const state = await getState(admin, telegramUserId);
    if (!isPending(state) && state.action) await saveState(admin, telegramUserId, {});
    await showHome(admin, view, account.user_id, isPending(state));
    return;
  }
  if (name === "link") {
    await handleLink(admin, view, telegramUserId, username, argument);
    return;
  }
  if (name === "help") {
    await present(view, helpMessage(), menuKeyboard());
    return;
  }
  if (name === "services") {
    await present(view, servicesMessage(), menuKeyboard());
    return;
  }
  if (name === "cancel") {
    await cancelFlow(admin, view, telegramUserId);
    return;
  }

  const account = await requireAccount(admin, view, telegramUserId);
  if (!account) return;

  if (name === "balance") {
    const state = await getState(admin, telegramUserId);
    await showBalance(admin, view, account.user_id, isPending(state));
    return;
  }

  if (name === "orders") {
    const state = await getState(admin, telegramUserId);
    await showOrders(admin, view, account.user_id, isPending(state));
    return;
  }

  if (name === "order") {
    await beginOrder(admin, view, telegramUserId);
    return;
  }

  await present(view, htmlNotice("I didn't recognize that. Send /help to see what I can do."));
}

async function loadActiveOffer(admin: Admin, offerId: string) {
  const { data, error } = await admin
    .from("offers")
    .select(
      "id, name, rate_ngn, rate_usd, metadata, min_qty, max_qty, service_id, service_type, is_active"
    )
    .eq("id", offerId)
    .eq("is_active", true)
    .maybeSingle();
  if (error) throw new Error(`Could not load offer: ${error.message}`);
  if (!data) return null;
  const serviceId = typeof data.service_id === "string" ? data.service_id.toLowerCase() : "";
  return {
    id: String(data.id),
    name: sanitizeCatalogText(String(data.name || "Order")),
    rate_kobo: data.rate_ngn as number | string,
    rate_usd: data.rate_usd as number | string | null,
    metadata: data.metadata as unknown,
    min_qty: Number(data.min_qty),
    max_qty: Number(data.max_qty),
    service_type: String(data.service_type || "Default"),
    service_id: UUID_TEXT.test(serviceId) ? serviceId : undefined,
  };
}

async function showQuantity(
  admin: Admin,
  view: CardView,
  telegramUserId: string,
  state: ChatState
) {
  if (!state.offer_id || !UUID_TEXT.test(state.offer_id)) {
    await saveState(admin, telegramUserId, {});
    await present(view, htmlNotice("That order expired. Send /order to start again."), menuKeyboard());
    return;
  }
  const offer = await loadActiveOffer(admin, state.offer_id);
  if (!offer) {
    await saveState(admin, telegramUserId, {});
    await present(view, htmlNotice("That option is no longer available. Send /order to choose another."), menuKeyboard());
    return;
  }
  const serviceType = normalizeServiceType(offer.service_type) || "Default";
  if (!telegramSupportedType(serviceType)) {
    await present(
      view,
      htmlNotice("This option needs extra details. Open the Galago app to place it."),
      menuKeyboard()
    );
    return;
  }
  if (serviceType === "Package") {
    const next: ChatState = {
      ...state,
      action: "marketplace_order",
      step: "target",
      offer_id: offer.id,
      offer_name: plainText(offer.name, 200),
      rate_kobo: String(offer.rate_kobo),
      service_type: serviceType,
      service_id: offer.service_id,
      quantity: offer.min_qty,
      target_link: undefined,
      preview_kobo: undefined,
    };
    await renderFlow(
      admin,
      telegramUserId,
      next,
      view,
      targetCard({ name: offer.name, quantity: offer.min_qty }),
      targetKeyboard()
    );
    return;
  }
  const next: ChatState = {
    ...state,
    action: "marketplace_order",
    step: "quantity",
    offer_id: offer.id,
    offer_name: plainText(offer.name, 200),
    rate_kobo: String(offer.rate_kobo),
    service_type: serviceType,
    service_id: offer.service_id,
    quantity: undefined,
    target_link: undefined,
    preview_kobo: undefined,
  };
  const back = offer.service_id ? `sv:${offer.service_id}:0` : "np:0";
  await renderFlow(
    admin,
    telegramUserId,
    next,
    view,
    quantityCard({
      name: offer.name,
      rateKobo: offerStartingTotalKobo({
        rate_ngn: offer.rate_kobo,
        rate_usd: offer.rate_usd,
        metadata: offer.metadata,
        min_qty: offer.min_qty,
        service_type: offer.service_type,
      }),
      min: offer.min_qty,
      max: offer.max_qty,
    }),
    quantityKeyboard(offer.min_qty, offer.max_qty, back)
  );
}

async function applyQuantity(
  admin: Admin,
  view: CardView,
  telegramUserId: string,
  state: ChatState,
  quantity: number
) {
  if (!state.offer_id || !UUID_TEXT.test(state.offer_id)) {
    await present(view, htmlNotice("Enter a whole number quantity for the selected option, or send /cancel."), menuKeyboard());
    return;
  }
  const offer = await loadActiveOffer(admin, state.offer_id);
  if (!offer || quantity < offer.min_qty || quantity > offer.max_qty) {
    if (!offer) {
      await saveState(admin, telegramUserId, {});
      await present(view, htmlNotice("That option is no longer available. Send /order to choose another."), menuKeyboard());
      return;
    }
    await present(
      viewFor(view.chatId, view.messageId, state),
      htmlNotice(`Quantity must be between ${offer.min_qty} and ${offer.max_qty}.`),
      quantityKeyboard(offer.min_qty, offer.max_qty, offer.service_id ? `sv:${offer.service_id}:0` : "np:0")
    );
    return;
  }
  const next: ChatState = {
    ...state,
    action: "marketplace_order",
    offer_name: plainText(offer.name, 200),
    rate_kobo: String(offer.rate_kobo),
    service_type: offer.service_type,
    service_id: offer.service_id,
    quantity,
    step: "target",
  };
  await renderFlow(
    admin,
    telegramUserId,
    next,
    viewFor(view.chatId, view.messageId, state),
    targetCard({ name: offer.name, quantity }),
    targetKeyboard()
  );
}

async function handleTarget(
  admin: Admin,
  view: CardView,
  telegramUserId: string,
  state: ChatState,
  text: string
) {
  const link = validateTargetLink(text);
  if (!link.ok) {
    await present(
      viewFor(view.chatId, view.messageId, state),
      htmlNotice(`${link.error}. Send /cancel to stop.`),
      targetKeyboard()
    );
    return;
  }
  const pricedOffer = state.offer_id
    ? await loadActiveOffer(admin, state.offer_id)
    : null;
  const total = pricedOffer
    ? orderHoldKobo(
        pricedOffer,
        state.quantity || 0,
        pricedOffer.service_type || "Default"
      )
    : null;
  if (!total || !state.offer_name || !state.quantity) {
    await saveState(admin, telegramUserId, {});
    await present(view, htmlNotice("That order expired. Send /order to start again."), menuKeyboard());
    return;
  }
  const nextState: ChatState = {
    ...state,
    target_link: link.url,
    preview_kobo: total,
    step: "confirm",
  };
  await renderFlow(
    admin,
    telegramUserId,
    nextState,
    viewFor(view.chatId, view.messageId, state),
    confirmOrderMessage({
      name: state.offer_name,
      quantity: state.quantity,
      target: link.url,
      totalKobo: total,
    }),
    confirmKeyboard()
  );
}

async function handleMessage(
  admin: Admin,
  chatId: number,
  telegramUser: TelegramUser,
  text: string,
  chatType: string
) {
  const view: CardView = { chatId };
  if (!privateChat(chatType, chatId, telegramUser.id)) {
    await present(view, htmlNotice("For account security, use Galago in a private chat."));
    return;
  }
  const telegramUserId = String(telegramUser.id);
  const limit = rateLimit(`telegram:${telegramUserId}`, 30, 60_000);
  if (!limit.ok) {
    await present(view, htmlNotice("Slow down a moment, then try that again."));
    return;
  }

  const command = parseCommand(text);
  if (command) {
    await handleCommand(
      admin,
      view,
      telegramUserId,
      telegramUser.username,
      command.name,
      command.argument
    );
    return;
  }

  const state = await getState(admin, telegramUserId);
  if (state.action !== "marketplace_order") {
    const reply = informationalReply(text);
    await present(
      view,
      htmlNotice(reply || "I didn't recognize that. Send /help to see what I can do.")
    );
    return;
  }

  const account = await requireAccount(admin, view, telegramUserId);
  if (!account) return;

  if (state.step === "quantity") {
    const quantity = parseQuantity(text);
    if (!quantity) {
      await present(
        viewFor(chatId, undefined, state),
        htmlNotice("Enter a whole number quantity for the selected option, or send /cancel.")
      );
      return;
    }
    await applyQuantity(admin, view, telegramUserId, state, quantity);
    return;
  }
  if (state.step === "target") {
    await handleTarget(admin, view, telegramUserId, state, text);
    return;
  }
  if (state.step === "confirm") {
    await present(
      viewFor(chatId, undefined, state),
      htmlNotice("Use the Confirm or Cancel buttons under the order summary, or send /cancel."),
      confirmKeyboard()
    );
    return;
  }
  await present(view, htmlNotice("Send /order to browse services, or /help to see commands."), menuKeyboard());
}

async function placeFromState(
  admin: Admin,
  view: CardView,
  telegramUserId: string,
  userId: string,
  state: ChatState
) {
  if (
    state.action !== "marketplace_order" ||
    (state.step !== "confirm" && state.step !== "submitting") ||
    !state.offer_id ||
    !UUID_TEXT.test(state.offer_id) ||
    !state.quantity ||
    !state.idempotency_key ||
    !UUID_TEXT.test(state.idempotency_key) ||
    !state.target_link
  ) {
    await present(view, htmlNotice("Order details expired. Start again with /order."), menuKeyboard());
    return;
  }

  const offer = await loadActiveOffer(admin, state.offer_id);
  if (!offer || state.quantity < offer.min_qty || state.quantity > offer.max_qty) {
    await saveState(admin, telegramUserId, {});
    await present(
      view,
      htmlNotice(
        offer
          ? `Quantity must be between ${offer.min_qty} and ${offer.max_qty}. Send /order to start again.`
          : "That option is no longer available. Send /order to choose another."
      ),
      menuKeyboard()
    );
    return;
  }

  const preview = orderHoldKobo(offer, state.quantity, offer.service_type);
  if (!preview) {
    await saveState(admin, telegramUserId, {});
    await present(view, htmlNotice("That price is no longer valid. Send /order to start again."), menuKeyboard());
    return;
  }
  if (state.preview_kobo != null && preview !== state.preview_kobo) {
    await renderFlow(
      admin,
      telegramUserId,
      {
        ...state,
        offer_name: plainText(offer.name, 200),
        rate_kobo: String(offer.rate_kobo),
        service_type: offer.service_type,
        preview_kobo: preview,
        step: "confirm",
      },
      view,
      priceChangedCard(preview),
      confirmKeyboard()
    );
    return;
  }

  await saveState(admin, telegramUserId, { ...state, step: "submitting" });
  const placed = await placeMarketplaceOrder({
    userId,
    offerId: state.offer_id,
    quantity: state.quantity,
    targetLink: state.target_link,
    idempotencyKey: state.idempotency_key,
  });

  if (!placed.ok) {
    await explainOrderFailure(admin, view, telegramUserId, state, placed);
    return;
  }

  if (placed.dispatch === "pending") {
    await present(
      view,
      htmlNotice("That order is already being placed. If you don't get a confirmation shortly, tap Confirm again."),
      confirmKeyboard()
    );
    return;
  }
  if (placed.dispatch === "failed") {
    await saveState(admin, telegramUserId, { ...state, step: "confirm" });
    await present(
      view,
      [
        "<b>Delivery did not start</b>",
        "Funds are held. Tap Confirm to try delivery again, or send /cancel to return the hold.",
        `Order <code>${htmlText(placed.orderId, 8)}</code>`,
        `Amount held <b>${escapeHtml(formatNairaKobo(placed.amountKobo))}</b>`,
      ].join("\n"),
      confirmKeyboard()
    );
    return;
  }

  await present(
    view,
    placedOrderMessage({
      orderId: placed.orderId,
      amountKobo: placed.amountKobo,
      sentToProvider: placed.dispatch === "sent",
    }),
    menuKeyboard()
  );
  await saveState(admin, telegramUserId, {});
}

async function explainOrderFailure(
  admin: Admin,
  view: CardView,
  telegramUserId: string,
  state: ChatState,
  placed: Exclude<Awaited<ReturnType<typeof placeMarketplaceOrder>>, { ok: true }>
) {
  switch (placed.code) {
    case "insufficient_balance":
      await saveState(admin, telegramUserId, { ...state, step: "confirm" });
      await present(
        view,
        insufficientBalanceCard(placed.needKobo, placed.balanceKobo),
        confirmKeyboard()
      );
      return;
    case "invalid_quantity":
      await saveState(admin, telegramUserId, {
        ...state,
        step: "quantity",
        quantity: undefined,
        preview_kobo: undefined,
        target_link: undefined,
      });
      await present(
        view,
        htmlNotice(
          placed.minQty != null && placed.maxQty != null
            ? `Quantity must be between ${placed.minQty} and ${placed.maxQty}. Send the quantity again, or /cancel.`
            : "That quantity is no longer valid. Send a new quantity, or /cancel."
        )
      );
      return;
    case "invalid_target":
      await saveState(admin, telegramUserId, {
        ...state,
        step: "target",
        target_link: undefined,
        preview_kobo: undefined,
      });
      await present(view, htmlNotice(`${placed.error}. Send a new target URL, or /cancel.`), targetKeyboard());
      return;
    case "offer_not_found":
      await saveState(admin, telegramUserId, {});
      await present(view, htmlNotice("That option is no longer available. Send /order to choose another."), menuKeyboard());
      return;
    case "invalid_request":
    case "rejected":
      await saveState(admin, telegramUserId, {});
      await present(view, htmlNotice("Could not place this order. Send /order to try again."), menuKeyboard());
      return;
    default: {
      const _exhaustive: never = placed;
      return _exhaustive;
    }
  }
}

async function selectOffer(
  admin: Admin,
  view: CardView,
  telegramUserId: string,
  offerId: string
) {
  const current = await getState(admin, telegramUserId);
  if (isPending(current)) {
    await present(
      view,
      "<b>Order waiting</b>\nUse the Confirm button, or send /cancel.",
      confirmKeyboard()
    );
    return;
  }
  const offer = await loadActiveOffer(admin, offerId);
  if (!offer) {
    await present(view, htmlNotice("That option is no longer available."), menuKeyboard());
    return;
  }
  await showQuantity(
    admin,
    view,
    telegramUserId,
    {
      action: "marketplace_order",
      step: "quantity",
      offer_id: offer.id,
      offer_name: plainText(offer.name, 200),
      rate_kobo: String(offer.rate_kobo),
      service_type: offer.service_type,
      service_id: offer.service_id,
      idempotency_key: randomUUID(),
      card_message_id: view.messageId,
    }
  );
}

async function handleCatalog(
  admin: Admin,
  view: CardView,
  telegramUserId: string,
  action: Extract<CatalogCallback, { type: "platforms" | "platform" | "service" }>
) {
  const state = await getState(admin, telegramUserId);
  if (isPending(state)) {
    await present(
      view,
      "<b>Order waiting</b>\nFinish it with Confirm, or send /cancel.",
      confirmKeyboard()
    );
    return;
  }
  if (state.action) await saveState(admin, telegramUserId, {});
  switch (action.type) {
    case "platforms":
      await showPlatforms(admin, view, action.page);
      return;
    case "platform":
      await showServices(admin, view, action.id, action.page);
      return;
    case "service":
      await showOffers(admin, view, action.id, action.page);
      return;
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
}

async function handleCallback(
  admin: Admin,
  callbackId: string,
  telegramUser: TelegramUser,
  chatId: number,
  chatType: string,
  data: string,
  messageId?: number
) {
  const view: CardView = { chatId, messageId };
  if (!privateChat(chatType, chatId, telegramUser.id)) {
    await answerTelegramCallback(callbackId, "Use the bot in a private chat.");
    return;
  }
  const telegramUserId = String(telegramUser.id);
  const limit = rateLimit(`telegram:${telegramUserId}`, 30, 60_000);
  if (!limit.ok) {
    await answerTelegramCallback(callbackId, "Slow down a moment, then try again.");
    return;
  }

  const action = parseCallback(data);
  if (action.type === "unknown") {
    await answerTelegramCallback(callbackId, "This action is no longer available.");
    return;
  }

  // Show the card before answering. An empty answerCallbackQuery closes the
  // tap on iOS, and a later editMessageText of the home card (the one that
  // also has the web_app button) never appears — the button looks dead.
  let answered = false;
  const reply = async (text?: string) => {
    if (answered) return;
    answered = true;
    try {
      await answerTelegramCallback(callbackId, text);
    } catch (error) {
      logServerError("telegram_callback_answer", error);
    }
  };

  try {
    const account = await loadAccount(admin, telegramUserId, String(chatId));
    if (!account && action.type !== "home") {
      await showWelcome(view);
      await reply("Link your Galago account first.");
      return;
    }

    switch (action.type) {
      case "home":
        if (!account) {
          await showWelcome(view);
          await reply();
          return;
        }
        {
          const state = await getState(admin, telegramUserId);
          if (!isPending(state) && state.action) await saveState(admin, telegramUserId, {});
          await showHome(admin, view, account.user_id, isPending(state));
        }
        await reply();
        return;
      case "balance":
        if (!account) {
          await reply("Link your Galago account first.");
          return;
        }
        await showBalance(
          admin,
          view,
          account.user_id,
          isPending(await getState(admin, telegramUserId))
        );
        await reply();
        return;
      case "orders":
        if (!account) {
          await reply("Link your Galago account first.");
          return;
        }
        await showOrders(
          admin,
          view,
          account.user_id,
          isPending(await getState(admin, telegramUserId))
        );
        await reply();
        return;
      case "services":
        await present(
          view,
          servicesMessage(),
          homeKeyboard({
            webAppUrl: null,
            pendingConfirm: account
              ? isPending(await getState(admin, telegramUserId))
              : false,
          })
        );
        await reply();
        return;
      case "confirm": {
        await reply("Placing your order…");
        if (!account) return;
        const state = await getState(admin, telegramUserId);
        await placeFromState(admin, view, telegramUserId, account.user_id, state);
        return;
      }
      case "cancel":
        await cancelFlow(admin, view, telegramUserId);
        await reply("Cancelled");
        return;
      case "offer":
        if (!account) {
          await reply("Link your Galago account first.");
          return;
        }
        await selectOffer(admin, view, telegramUserId, action.id);
        await reply();
        return;
      case "quantity":
        if (!account) {
          await reply("Link your Galago account first.");
          return;
        }
        {
          const state = await getState(admin, telegramUserId);
          if (state.step !== "quantity") {
            await present(view, htmlNotice("Choose an option again with /order."), menuKeyboard());
            await reply();
            return;
          }
          await applyQuantity(admin, view, telegramUserId, state, action.quantity);
        }
        await reply();
        return;
      case "back_quantity":
        if (!account) {
          await reply("Link your Galago account first.");
          return;
        }
        {
          const state = await getState(admin, telegramUserId);
          if (state.step === "submitting") {
            await present(view, htmlNotice("That order is being placed. Wait for the result."));
            await reply();
            return;
          }
          if (!state.offer_id) {
            await showPlatforms(admin, view, 0);
            await reply();
            return;
          }
          await showQuantity(admin, view, telegramUserId, state);
        }
        await reply();
        return;
      case "platforms":
      case "platform":
      case "service":
        if (!account) {
          await reply("Link your Galago account first.");
          return;
        }
        await handleCatalog(admin, view, telegramUserId, action);
        await reply();
        return;
      default: {
        const _exhaustive: never = action;
        await reply("This action is no longer available.");
        return _exhaustive;
      }
    }
  } catch (error) {
    logServerError("telegram_callback", error);
    if (!answered) {
      await reply("Something went wrong. Try again.");
      return;
    }
    throw error;
  }
}

export async function POST(request: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET || "";
  if (!isTelegramSecretToken(secret)) {
    console.error("TELEGRAM_WEBHOOK_SECRET is missing or not a valid Telegram secret token");
    return NextResponse.json({ error: "Telegram webhook is not configured" }, { status: 503 });
  }
  if (!webhookSecretsMatch(request.headers.get("x-telegram-bot-api-secret-token"), secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return NextResponse.json({ ok: true });
  }

  try {
    const admin = createAdminClient();
    if (update.message?.from && typeof update.message.text === "string") {
      await handleMessage(
        admin,
        update.message.chat.id,
        update.message.from,
        update.message.text,
        update.message.chat.type
      );
    } else if (update.callback_query?.id) {
      const query = update.callback_query;
      if (!query.from || !query.message?.chat || !query.data) {
        await answerTelegramCallback(query.id, "This button is no longer available.");
      } else {
        await handleCallback(
          admin,
          query.id,
          query.from,
          query.message.chat.id,
          query.message.chat.type,
          query.data,
          query.message.message_id
        );
      }
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    logServerError("telegram_webhook", error);
    return NextResponse.json({ error: "Could not process Telegram update" }, { status: 500 });
  }
}
