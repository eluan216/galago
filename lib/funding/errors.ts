/**
 * User-safe wallet funding errors. Keep provider and database details
 * on the server; show a reason the customer can act on.
 */

export const FIAT_START_FAILED =
  "Could not start the Paystack payment. No charge was made. Try again.";
export const FIAT_RECORD_FAILED =
  "Could not start this naira deposit. No payment was taken. Try again.";
export const FIAT_UNAVAILABLE =
  "Naira deposits are unavailable until Paystack is configured. No payment was started.";
export const FIAT_SETUP_INCOMPLETE =
  "Wallet funding is temporarily unavailable. No payment was started. Try again later.";

export const CRYPTO_START_FAILED =
  "Could not create the crypto invoice. No payment was taken. Try again.";
export const CRYPTO_RECORD_FAILED =
  "Could not start this crypto deposit. No invoice was created. Try again.";
export const CRYPTO_UNAVAILABLE =
  "Crypto deposits are unavailable until NOWPayments is configured. No invoice was created.";
export const CRYPTO_SETUP_INCOMPLETE =
  "Wallet funding is temporarily unavailable. No invoice was created. Try again later.";

export function isMissingServiceRoleError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? "");
  return /SUPABASE_SERVICE_ROLE_KEY|Missing NEXT_PUBLIC_SUPABASE_URL/i.test(
    message
  );
}

export function walletCallbackErrorMessage(
  code: string | null | undefined
): string | null {
  switch (code) {
    case "missing_ref":
      return "Paystack did not return a payment reference. If you were charged, contact support with the time of payment.";
    case "payment_failed":
      return "Paystack did not confirm this payment. No wallet credit was added.";
    case "invalid_meta":
      return "This payment does not match a Galago deposit. Contact support with the Paystack reference.";
    case "amount_mismatch":
      return "The paid amount did not match the deposit. Contact support before trying again.";
    case "credit_failed":
      return "Payment was confirmed, but the wallet was not credited. Contact support with the Paystack reference.";
    case "verify_failed":
      return "Could not verify this Paystack payment. If you were charged, contact support with the reference.";
    case null:
    case undefined:
    case "":
      return null;
    default:
      return "Payment could not be completed. If you were charged, contact support with the payment reference.";
  }
}
