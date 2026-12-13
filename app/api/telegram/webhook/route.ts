import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { placeMarketplaceOrder } from "@/lib/marketplace/place-order";
import { answerTelegramCallback, sendTelegramMessage } from "@/lib/telegram/api";
import {
  balanceMessage,
  confirmOrderMessage,
  formatNairaKobo,
  formatUnitNaira,
  hashLinkCode,
  helpMessage,
  informationalReply,
  isLinkCode,
  isTelegramSecretToken,
  orderHoldKobo,
  parseCommand,
  parseQuantity,
  placedOrderMessage,
  plainText,
  servicesMessage,
  welcomeMessage,
  webhookSecretsMatch,
} from "@/lib/telegram/bot";
import {
  confirmKeyboard,
  offerKeyboard,
  parseCallback,
  platformKeyboard,
  serviceKeyboard,
  type CatalogCallback,
} from "@/lib/telegram/catalog";
import { logServerError, validateTargetLink } from "@/lib/security/http";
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
    message?: { chat: { id: number; type: string } };
  };
};

type ChatState = {
  action?: "marketplace_order";
  step?: "quantity" | "target" | "confirm" | "submitting";
  offer_id?: string;
  offer_name?: string;
  rate_kobo?: string;
  quantity?: number;
  target_link?: string;
  idempotency_key?: string;
  preview_kobo?: number;
};

const UUID_TEXT =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readState(value: unknown): ChatState {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const state = value as ChatState;
  if (state.action && state.action !== "marketplace_order") return {};
  return state;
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

function privateChat(chatType: string, chatId: number, userId: number): boolean {
  return chatType === "private" && String(chatId) === String(userId);
}

async function showPlatforms(admin: Admin, chatId: number, page: number) {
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
    await sendTelegramMessage(chatId, "There are no marketplace services available right now.");
    return;
  }
  await sendTelegramMessage(chatId, keyboard.text, keyboard.keyboard);
}

async function showServices(
  admin: Admin,
  chatId: number,
  platformId: string,
  page: number
) {
  const { data, error } = await admin
    .from("services")
    .select("id, name, offers!inner(id)")
    .eq("platform_id", platformId)
    .eq("is_active", true)
    .eq("offers.is_active", true)
    .order("name");
  if (error) throw new Error(`Could not load services: ${error.message}`);
  const keyboard = serviceKeyboard(
    platformId,
    (data || []).map((row) => ({ id: String(row.id), name: String(row.name) })),
    page
  );
  if (!keyboard) {
    await sendTelegramMessage(
      chatId,
      "That platform has no services right now. Send /order to choose another."
    );
    return;
  }
  await sendTelegramMessage(chatId, keyboard.text, keyboard.keyboard);
}

async function showOffers(
  admin: Admin,
  chatId: number,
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
    await sendTelegramMessage(chatId, "That service is no longer available. Send /order to start again.");
    return;
  }
  const { data, error } = await admin
    .from("offers")
    .select("id, name, rate_kobo")
    .eq("service_id", serviceId)
    .eq("is_active", true)
    .order("rate_kobo")
    .limit(200);
  if (error) throw new Error(`Could not load offers: ${error.message}`);
  const keyboard = offerKeyboard(
    String(service.platform_id),
    serviceId,
    data || [],
    page
  );
  if (!keyboard) {
    await sendTelegramMessage(chatId, "That service has no options right now. Send /order to choose another.");
    return;
  }
  await sendTelegramMessage(chatId, keyboard.text, keyboard.keyboard);
}

async function handleLink(
  admin: Admin,
  chatId: number,
  telegramUserId: string,
  username: string | undefined,
  code: string
) {
  if (!isLinkCode(code)) {
    await sendTelegramMessage(
      chatId,
      "That link code is not valid. Generate a new one from the Telegram page in your Galago dashboard, then send /start followed by the code."
    );
    return;
  }
  // Service role only. anon and authenticated cannot execute link_telegram_account.
  const { data, error } = await admin.rpc("link_telegram_account", {
    p_token_hash: hashLinkCode(code),
    p_telegram_user_id: telegramUserId,
    p_chat_id: String(chatId),
    p_username: username || null,
  });
  if (error) throw new Error(`Could not link Telegram account: ${error.message}`);
  const result = (data || {}) as { ok?: boolean; code?: string };
  if (result.ok) {
    await saveState(admin, telegramUserId, {});
    const already = result.code === "already_linked_same";
    await sendTelegramMessage(
      chatId,
      already
        ? "This chat is already connected to your Galago account. Use /balance or /order."
        : "Your Telegram account is now linked to Galago. Use /balance to check your wallet or /order to place a marketplace order."
    );
    return;
  }
  if (result.code === "telegram_already_linked") {
    await sendTelegramMessage(
      chatId,
      "This Telegram account is already linked to another Galago account. Contact Galago support if you need help."
    );
    return;
  }
  const existing = await loadAccount(admin, telegramUserId, String(chatId));
  await sendTelegramMessage(
    chatId,
    existing
      ? "This chat is already connected to Galago. Use /balance or /order. Generate a new code only if you want to move the connection."
      : "That link code is invalid, expired, or already used. Generate a new code from your Galago dashboard."
  );
}

async function cancelFlow(admin: Admin, chatId: number, telegramUserId: string) {
  const state = await getState(admin, telegramUserId);
  const account = await loadAccount(admin, telegramUserId, String(chatId));
  let released = false;
  let alreadySent = false;

  if (
    account &&
    state.idempotency_key &&
    UUID_TEXT.test(state.idempotency_key)
  ) {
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
        await sendTelegramMessage(
          chatId,
          "That order is being placed. Wait for the result before cancelling."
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
  if (released) {
    await sendTelegramMessage(
      chatId,
      "Order cancelled. The held amount is back in your wallet."
    );
    return;
  }
  if (alreadySent) {
    await sendTelegramMessage(
      chatId,
      "That order was already sent for delivery, so the wallet hold stays. Track it with /orders."
    );
    return;
  }
  await sendTelegramMessage(chatId, "Order flow cancelled. No wallet funds were used.");
}

async function requireAccount(admin: Admin, chatId: number, telegramUserId: string) {
  const account = await loadAccount(admin, telegramUserId, String(chatId));
  if (!account) {
    await sendTelegramMessage(
      chatId,
      "Link your Galago account first. Open the Telegram page in your dashboard, generate a one-time code, then send /start followed by the code."
    );
    return null;
  }
  return account;
}

async function handleCommand(
  admin: Admin,
  chatId: number,
  telegramUserId: string,
  username: string | undefined,
  name: string,
  argument: string
) {
  if (name === "start") {
    if (argument) {
      await handleLink(admin, chatId, telegramUserId, username, argument);
      return;
    }
    const account = await loadAccount(admin, telegramUserId, String(chatId));
    await sendTelegramMessage(chatId, welcomeMessage(Boolean(account)));
    return;
  }
  if (name === "link") {
    await handleLink(admin, chatId, telegramUserId, username, argument);
    return;
  }
  if (name === "help") {
    await sendTelegramMessage(chatId, helpMessage());
    return;
  }
  if (name === "services") {
    await sendTelegramMessage(chatId, servicesMessage());
    return;
  }
  if (name === "cancel") {
    await cancelFlow(admin, chatId, telegramUserId);
    return;
  }

  const account = await requireAccount(admin, chatId, telegramUserId);
  if (!account) return;

  if (name === "balance") {
    const { data, error } = await admin
      .from("wallets")
      .select("balance_kobo")
      .eq("user_id", account.user_id)
      .maybeSingle();
    if (error) throw new Error(`Could not load wallet balance: ${error.message}`);
    await sendTelegramMessage(chatId, balanceMessage(Number(data?.balance_kobo) || 0));
    return;
  }

  if (name === "orders") {
    const { data, error } = await admin
      .from("orders")
      .select("id, status, quantity, amount_kobo")
      .eq("user_id", account.user_id)
      .order("created_at", { ascending: false })
      .limit(5);
    if (error) throw new Error(`Could not load recent orders: ${error.message}`);
    if (!data?.length) {
      await sendTelegramMessage(chatId, "You have no marketplace orders yet. Send /order to browse services.");
      return;
    }
    await sendTelegramMessage(
      chatId,
      `Your recent marketplace orders:\n${data
        .map(
          (order) =>
            `${String(order.id).slice(0, 8)} · ${plainText(String(order.status), 24)} · ${order.quantity} units · ${formatNairaKobo(Number(order.amount_kobo) || 0)}`
        )
        .join("\n")}`
    );
    return;
  }

  if (name === "order") {
    const current = await getState(admin, telegramUserId);
    if (current.step === "confirm" || current.step === "submitting") {
      await sendTelegramMessage(
        chatId,
        "You already have an order waiting. Use the Confirm button, or send /cancel."
      );
      return;
    }
    await saveState(admin, telegramUserId, {});
    await showPlatforms(admin, chatId, 0);
    return;
  }

  await sendTelegramMessage(chatId, "I didn't recognize that. Send /help to see what I can do.");
}

async function handleQuantity(
  admin: Admin,
  chatId: number,
  telegramUserId: string,
  state: ChatState,
  text: string
) {
  const quantity = parseQuantity(text);
  if (!quantity || !state.offer_id || !UUID_TEXT.test(state.offer_id)) {
    await sendTelegramMessage(chatId, "Enter a whole number quantity for the selected option, or send /cancel.");
    return;
  }
  const { data: offer, error } = await admin
    .from("offers")
    .select("min_qty, max_qty, rate_kobo, name, is_active")
    .eq("id", state.offer_id)
    .eq("is_active", true)
    .maybeSingle();
  if (error) throw new Error(`Could not validate offer: ${error.message}`);
  if (!offer || quantity < offer.min_qty || quantity > offer.max_qty) {
    await sendTelegramMessage(
      chatId,
      offer
        ? `Quantity must be between ${offer.min_qty} and ${offer.max_qty}. Send /cancel to stop.`
        : "That option is no longer available. Send /order to choose another."
    );
    if (!offer) await saveState(admin, telegramUserId, {});
    return;
  }
  await saveState(admin, telegramUserId, {
    ...state,
    offer_name: plainText(String(offer.name || state.offer_name || "Order"), 200),
    rate_kobo: String(offer.rate_kobo),
    quantity,
    step: "target",
  });
  await sendTelegramMessage(
    chatId,
    "Send the target URL for this order. It must start with http:// or https://. Send /cancel to stop."
  );
}

async function handleTarget(
  admin: Admin,
  chatId: number,
  telegramUserId: string,
  state: ChatState,
  text: string
) {
  const link = validateTargetLink(text);
  if (!link.ok) {
    await sendTelegramMessage(chatId, `${link.error}. Send /cancel to stop.`);
    return;
  }
  const total = orderHoldKobo(state.rate_kobo, state.quantity || 0);
  if (!total || !state.offer_name || !state.quantity) {
    await saveState(admin, telegramUserId, {});
    await sendTelegramMessage(chatId, "That order expired. Send /order to start again.");
    return;
  }
  const nextState: ChatState = {
    ...state,
    target_link: link.url,
    preview_kobo: total,
    step: "confirm",
  };
  await saveState(admin, telegramUserId, nextState);
  await sendTelegramMessage(
    chatId,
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
  if (!privateChat(chatType, chatId, telegramUser.id)) {
    await sendTelegramMessage(chatId, "For account security, use Galago in a private chat.");
    return;
  }
  const telegramUserId = String(telegramUser.id);
  const limit = rateLimit(`telegram:${telegramUserId}`, 30, 60_000);
  if (!limit.ok) {
    await sendTelegramMessage(chatId, "Slow down a moment, then try that again.");
    return;
  }

  const command = parseCommand(text);
  if (command) {
    await handleCommand(
      admin,
      chatId,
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
    await sendTelegramMessage(
      chatId,
      reply || "I didn't recognize that. Send /help to see what I can do."
    );
    return;
  }

  const account = await requireAccount(admin, chatId, telegramUserId);
  if (!account) return;

  if (state.step === "quantity") {
    await handleQuantity(admin, chatId, telegramUserId, state, text);
    return;
  }
  if (state.step === "target") {
    await handleTarget(admin, chatId, telegramUserId, state, text);
    return;
  }
  if (state.step === "confirm") {
    await sendTelegramMessage(
      chatId,
      "Use the Confirm or Cancel buttons under the order summary, or send /cancel."
    );
    return;
  }
  await sendTelegramMessage(chatId, "Send /order to browse services, or /help to see commands.");
}

async function placeFromState(
  admin: Admin,
  chatId: number,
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
    await sendTelegramMessage(chatId, "Order details expired. Start again with /order.");
    return;
  }

  const { data: offer, error } = await admin
    .from("offers")
    .select("id, name, rate_kobo, min_qty, max_qty")
    .eq("id", state.offer_id)
    .eq("is_active", true)
    .maybeSingle();
  if (error) throw new Error(`Could not refresh offer: ${error.message}`);
  if (!offer || state.quantity < offer.min_qty || state.quantity > offer.max_qty) {
    await saveState(admin, telegramUserId, {});
    await sendTelegramMessage(
      chatId,
      offer
        ? `Quantity must be between ${offer.min_qty} and ${offer.max_qty}. Send /order to start again.`
        : "That option is no longer available. Send /order to choose another."
    );
    return;
  }

  const preview = orderHoldKobo(offer.rate_kobo, state.quantity);
  if (!preview) {
    await saveState(admin, telegramUserId, {});
    await sendTelegramMessage(chatId, "That price is no longer valid. Send /order to start again.");
    return;
  }
  if (state.preview_kobo != null && preview !== state.preview_kobo) {
    await sendTelegramMessage(
      chatId,
      `The price changed. The new total held is ${formatNairaKobo(preview)}. Confirm again if you still want this order.`,
      confirmKeyboard()
    );
    await saveState(admin, telegramUserId, {
      ...state,
      offer_name: plainText(String(offer.name), 200),
      rate_kobo: String(offer.rate_kobo),
      preview_kobo: preview,
    });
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
    await explainOrderFailure(admin, chatId, telegramUserId, state, placed);
    return;
  }

  if (placed.dispatch === "pending") {
    await sendTelegramMessage(
      chatId,
      "That order is already being placed. If you don't get a confirmation shortly, tap Confirm again."
    );
    return;
  }
  if (placed.dispatch === "failed") {
    await saveState(admin, telegramUserId, { ...state, step: "confirm" });
    await sendTelegramMessage(
      chatId,
      `Funds are held, but delivery did not start. Tap Confirm to try delivery again, or send /cancel to return the hold.\nOrder ID: ${placed.orderId.slice(0, 8)}\nAmount held: ${formatNairaKobo(placed.amountKobo)}`
    );
    return;
  }

  await sendTelegramMessage(
    chatId,
    placedOrderMessage({
      orderId: placed.orderId,
      amountKobo: placed.amountKobo,
      sentToProvider: placed.dispatch === "sent",
    })
  );
  await saveState(admin, telegramUserId, {});
}

async function explainOrderFailure(
  admin: Admin,
  chatId: number,
  telegramUserId: string,
  state: ChatState,
  placed: Exclude<Awaited<ReturnType<typeof placeMarketplaceOrder>>, { ok: true }>
) {
  switch (placed.code) {
    case "insufficient_balance":
      await saveState(admin, telegramUserId, { ...state, step: "confirm" });
      await sendTelegramMessage(
        chatId,
        `Insufficient wallet balance. This order needs ${formatNairaKobo(placed.needKobo)} and you have ${formatNairaKobo(placed.balanceKobo)}. Fund your Galago wallet, then tap Confirm again.`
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
      await sendTelegramMessage(
        chatId,
        placed.minQty != null && placed.maxQty != null
          ? `Quantity must be between ${placed.minQty} and ${placed.maxQty}. Send the quantity again, or /cancel.`
          : "That quantity is no longer valid. Send a new quantity, or /cancel."
      );
      return;
    case "invalid_target":
      await saveState(admin, telegramUserId, {
        ...state,
        step: "target",
        target_link: undefined,
        preview_kobo: undefined,
      });
      await sendTelegramMessage(chatId, `${placed.error}. Send a new target URL, or /cancel.`);
      return;
    case "offer_not_found":
      await saveState(admin, telegramUserId, {});
      await sendTelegramMessage(chatId, "That option is no longer available. Send /order to choose another.");
      return;
    case "invalid_request":
    case "rejected":
      await saveState(admin, telegramUserId, {});
      await sendTelegramMessage(chatId, "Could not place this order. Send /order to try again.");
      return;
    default: {
      const _exhaustive: never = placed;
      return _exhaustive;
    }
  }
}

async function selectOffer(
  admin: Admin,
  chatId: number,
  telegramUserId: string,
  offerId: string
) {
  const { data: offer, error } = await admin
    .from("offers")
    .select("id, name, rate_kobo, min_qty, max_qty")
    .eq("id", offerId)
    .eq("is_active", true)
    .maybeSingle();
  if (error) throw new Error(`Could not load selected offer: ${error.message}`);
  if (!offer) {
    await sendTelegramMessage(chatId, "That option is no longer available. Send /order to see current services.");
    return;
  }
  const name = plainText(String(offer.name), 200);
  await saveState(admin, telegramUserId, {
    action: "marketplace_order",
    step: "quantity",
    offer_id: offer.id,
    offer_name: name,
    rate_kobo: String(offer.rate_kobo),
    idempotency_key: randomUUID(),
  });
  await sendTelegramMessage(
    chatId,
    `${name} is ${formatUnitNaira(offer.rate_kobo)} per unit. The order total is rounded up to the next kobo. Send a whole number from ${offer.min_qty} to ${offer.max_qty}, or /cancel.`
  );
}

async function handleCatalog(
  admin: Admin,
  chatId: number,
  action: Exclude<CatalogCallback, { type: "confirm" } | { type: "cancel" } | { type: "offer" } | { type: "unknown" }>
) {
  switch (action.type) {
    case "platforms":
      await showPlatforms(admin, chatId, action.page);
      return;
    case "platform":
      await showServices(admin, chatId, action.id, action.page);
      return;
    case "service":
      await showOffers(admin, chatId, action.id, action.page);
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
  data: string
) {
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

  const account = await loadAccount(admin, telegramUserId, String(chatId));
  if (!account) {
    await answerTelegramCallback(callbackId, "Link your Galago account first.");
    return;
  }

  const action = parseCallback(data);
  switch (action.type) {
    case "confirm": {
      await answerTelegramCallback(callbackId, "Placing your order…");
      const state = await getState(admin, telegramUserId);
      await placeFromState(admin, chatId, telegramUserId, account.user_id, state);
      return;
    }
    case "cancel":
      await answerTelegramCallback(callbackId, "Cancelled");
      await cancelFlow(admin, chatId, telegramUserId);
      return;
    case "offer":
      await answerTelegramCallback(callbackId);
      await selectOffer(admin, chatId, telegramUserId, action.id);
      return;
    case "platforms":
    case "platform":
    case "service":
      await answerTelegramCallback(callbackId);
      await handleCatalog(admin, chatId, action);
      return;
    case "unknown":
      await answerTelegramCallback(callbackId, "This action is no longer available.");
      return;
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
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
        await answerTelegramCallback(query.id);
      } else {
        await handleCallback(
          admin,
          query.id,
          query.from,
          query.message.chat.id,
          query.message.chat.type,
          query.data
        );
      }
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    logServerError("telegram_webhook", error);
    return NextResponse.json({ error: "Could not process Telegram update" }, { status: 500 });
  }
}
