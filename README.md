# Galago

Galago is my Nigeria-focused digital services marketplace. It brings wallet
funding, supported bill payments, eSIM plans, and service-order tracking into
one account.

The project is built with Next.js, TypeScript, Tailwind CSS, and Supabase. It
uses provider integrations for payment and service fulfilment; provider
availability and delivery times can vary.

## What is available

- Supabase email and Google authentication, including password reset, confirmation resend, and magic-link sign-in.
- A naira wallet and transaction ledger.
- Wallet funding through Paystack and NOWPayments, when configured.
- VTpass airtime, data, electricity, TV, and education purchases.
- A service marketplace with hold, settle, and release flows for eligible
  orders.
- An eSIM catalogue, order tracking, profile delivery, usage lookup, and
  eligible cancellation workflows.
- Currency display conversion using Frankfurter reference rates.

Some provider operations are configuration-gated. Bill purchases require
VTpass live credentials in production, and eSIM purchases remain disabled
until live provider access and funding are confirmed.

## Run locally

### Requirements

- Node.js compatible with Next.js 15.
- A Supabase project.
- Provider credentials for whichever payment or service integrations you want
  to test.

### Setup

```bash
git clone https://github.com/eluan216/galago.git
cd galago
npm install
cp .env.example .env.local
```

Fill in the environment variables you need in `.env.local`, then start the
development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Environment variables

Start with [.env.example](./.env.example). Keep secret values server-side and
never commit `.env.local`, provider credentials, or service-role keys.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public Supabase key used by the app |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only privileged database operations |
| `NEXT_PUBLIC_APP_URL` | Public app URL used for provider callbacks |
| `NEXT_PUBLIC_HOLIDAY_THEME` | Optional seasonal display. Unset or `auto` shows Christmas from Dec 15 through Jan 2 UTC. `christmas` forces it on; `off` hides it. Inlined at build time |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Google web client id for sign-in on this site. When unset, Google sign-in uses Supabase's hosted OAuth redirect |
| `PAYSTACK_SECRET_KEY` | Paystack wallet funding |
| `PAYSTACK_PUBLIC_KEY` | Paystack public key, if required by the client |
| `NOWPAYMENTS_API_KEY` | NOWPayments invoice creation |
| `NOWPAYMENTS_IPN_SECRET` | Verify NOWPayments payment notifications |
| `VTPASS_API_KEY` | VTpass API key |
| `VTPASS_PUBLIC_KEY` | VTpass public key |
| `VTPASS_SECRET_KEY` | VTpass secret key |
| `VTPASS_ENVIRONMENT` | `sandbox` or `live`; production purchases require `live` |
| `ESIM_ACCESS_CODE` | eSIM Access code; keep server-side |
| `ESIM_ACCESS_PURCHASES_ENABLED` | Must be `true` to enable eSIM purchases; defaults to `false` |
| `TELEGRAM_BOT_TOKEN` | Telegram bot token from BotFather; server-side only |
| `TELEGRAM_WEBHOOK_SECRET` | Random webhook secret configured with Telegram's `setWebhook` |
| `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` | Optional bot username without `@`, for dashboard links |
| `GALAGO_ORDER_PROFIT_NGN` | Silent flat marketplace profit per order, in naira. Default `1000` |
| `GALAGO_PROVIDER_BALANCE_ALERT_NGN` | Admin alert threshold for the fulfilment wallet. Default `5000` |
| `CRON_SECRET` | Bearer secret for `GET /api/cron/orders-sync`. Required in production |
| `ADMIN_API_SECRET` | Value for the `x-galago-admin-secret` header on ops routes |
| `ADMIN_USER_IDS` | Comma-separated bootstrap operator user ids. Initial operator: `fa41432f-e7c1-4e61-8766-402efefae23d` |
| `STUCK_HELD_MINUTES` | Age before a held order with no provider dispatch is reported. Default `15` |
| `RESEND_API_KEY` | Optional. Sends the stuck-order email when set |
| `OPS_ALERT_EMAIL` | Optional stuck-order recipient. Defaults to `support@galagong.com` |
| `OPS_ALERT_FROM` | Optional Resend sender. Defaults to `Galago <support@galagong.com>` |
| `TELEGRAM_ADMIN_CHAT_ID` | Optional Telegram chat id for the same stuck-order alert |

Set production secrets in your hosting provider's environment-variable
settings, not in source files or `NEXT_PUBLIC_*` variables.

The Christmas display adds a light snowfall overlay, header lights, a Santa
hat on the Galago mark, and a dismissible greeting on the landing page and
dashboard. Snow and lights ignore pointer events, and snowfall stays off when
the visitor prefers reduced motion. After the holidays, leave
`NEXT_PUBLIC_HOLIDAY_THEME` unset so the date window turns it off, or set
`NEXT_PUBLIC_HOLIDAY_THEME=off` and redeploy.

`CRON_SECRET` and `ADMIN_API_SECRET` are required on Vercel Production.
Vercel Cron calls `/api/cron/orders-sync` on the schedule in `vercel.json`
(`0 2 * * *`, once a day) and sends `Authorization: Bearer <CRON_SECRET>`
only when `CRON_SECRET` is set. Without that secret the route returns 401,
so provider sync and stuck-order alerts do not run. The same route accepts
`x-galago-admin-secret`.

Orders that stay `held` with no `provider_order_id` for at least
`STUCK_HELD_MINUTES` are included in the cron JSON as `stuck_held` and are
logged. `GET /api/admin/orders/stuck` lists them for an operator
(`x-galago-admin-secret`, a signed-in id in `ADMIN_USER_IDS`, or a signed-in user whose `profiles.role` is `admin`). When
`RESEND_API_KEY` or both `TELEGRAM_BOT_TOKEN` and `TELEGRAM_ADMIN_CHAT_ID`
are set, the cron also sends one ops alert. Missing alert settings are
skipped. A failed alert does not fail the sync. The committed cron schedule
is daily, so a 15-minute threshold is evaluated when that job runs; call the
admin route to inspect sooner, or shorten the Vercel schedule on a plan that
allows it.

### Google sign-in

Sign-in and sign-up use [Google Identity Services](https://developers.google.com/identity/gsi/web/guides/overview) when `NEXT_PUBLIC_GOOGLE_CLIENT_ID` is set. The button runs on galagong.com and exchanges Google's ID token with `supabase.auth.signInWithIdToken`. Google's consent screen then shows the Galago app and `galagong.com`, instead of the Supabase project host. Each attempt generates a nonce, sends the SHA-256 hex digest to Google, and sends the raw nonce to Supabase, so nonce verification stays on.

When the variable is missing, the pages keep the previous Supabase OAuth redirect. Previews and existing deployments keep working until the variable is added. It is a public value, and Next.js inlines it at build time, so changing it requires a redeploy.

Google Cloud Console (Web client):

1. On the Google Auth Platform branding page, set the app name to Galago, the home page to `https://galagong.com`, the privacy policy to `https://galagong.com/legal#privacy`, and the terms to `https://galagong.com/legal#terms`. Add `galagong.com` as an authorized domain.
2. Create or select a **Web application** client. Under **Authorized JavaScript origins**, add `https://galagong.com`. For local development, also add `http://localhost:3000`.
3. Under **Authorized redirect URIs**, keep `https://<project-ref>.supabase.co/auth/v1/callback` so the fallback OAuth flow can return. JavaScript origins and redirect URIs are different lists.
4. Copy the client id (it ends in `.apps.googleusercontent.com`).

Supabase and hosting:

1. In Supabase, open Authentication → Providers → Google. Enable it, set the client id and client secret from that web client, and leave **Skip nonce check** off. If client ids are a comma-separated list, put the web client id first. If there is a separate Client IDs allowlist, include the same web client id so the ID token audience is accepted.
2. Set `NEXT_PUBLIC_GOOGLE_CLIENT_ID` to that client id in the hosting environment (Vercel Production, and Preview if those deployments should use the same button) and redeploy.

After a successful Google sign-in, Galago still follows a same-site `next` path when the sign-in page has one, and otherwise opens `/dashboard`.

### Password policy

Signup, password reset, and the in-app account form share one validator:
at least 10 characters, one uppercase letter, one lowercase letter, one
number, and one symbol, with no leading or trailing spaces, and not a
common or trivial password. `/auth/signin` still accepts an existing
user's current password so older accounts are not locked out.

Match that policy in the Supabase dashboard:

1. Open **Authentication → Sign In / Providers → Email**.
2. Set **Minimum password length** to `10`.
3. Set **Password requirements** to **Lowercase, uppercase letters, digits and symbols**.
4. On the Pro plan or above, turn on **Prevent use of leaked passwords**.
5. Optionally enable **Require current password when changing password**.

Existing users can still sign in after those dashboard settings change.
New passwords, resets, and in-app password changes must meet the stronger
rules.

### Admin dashboard

`/admin` is available to a signed-in user when either their user id is in
`ADMIN_USER_IDS` or `public.profiles.role` is `admin`. The check runs on
the server for every page load and `/api/admin/*` call. If neither matches,
the request is denied. The initial bootstrap operator is
`fa41432f-e7c1-4e61-8766-402efefae23d`; set that id in `ADMIN_USER_IDS` and
apply `supabase/migrations/20261218233000_credit_wallet_idempotency_and_admin_audit.sql`
so the same account also has `profiles.role = 'admin'`.

Admins can promote another user to `admin` or demote an `admin` back to
`user` from the Users tab. Self-demotion and demotion of a bootstrap
`ADMIN_USER_IDS` account are blocked. Role writes use the service-role
client because `profiles.role` can only be changed by `service_role`.

On `/auth/signup`, the Google Identity Services button uses `text: "signup_with"` and the fallback button is labeled **Sign up with Google**. `/auth/signin` uses `signin_with` and **Sign in with Google**.

### Email templates and `/auth/callback`

`/auth/callback` accepts a PKCE `code` (Google OAuth and other redirects) and email `token_hash` + `type` links. It verifies email links with `supabase.auth.verifyOtp({ token_hash, type })` for `signup`, `recovery`, `magiclink`, `invite`, `email_change`, and `email`. A same-site `next` path is honored when present. Recovery and invite links with no `next` open `/auth/reset-password` so the signed-in user can choose a password. Other types open `/dashboard`.

Password reset starts at `/auth/forgot-password`. The reset email uses `redirectTo` `${origin}/auth/callback?next=/auth/reset-password`. After the callback signs the user in, `/auth/reset-password` stays available even though they now have a session. `/auth/set-password` opens the same page.

If a signup confirmation email is lost or expires, `/auth/resend-confirmation` requests a new link. Existing accounts can request a one-time sign-in email at `/auth/magic-link`. Public signup stays open, so Galago does not add an in-app invite form; invite emails sent from the Supabase dashboard still land on `/auth/reset-password`.

In Supabase, open Authentication → URL Configuration and allow:

- Site URL: `https://galagong.com`
- Redirect URLs: `https://galagong.com/auth/callback`, `https://galagong.com/auth/callback?*`, and the matching localhost URLs for local development.

Then open Authentication → Email Templates and set each message's link to the matching URL. Replace `https://galagong.com` with the deployed origin (`NEXT_PUBLIC_APP_URL`). Keep `{{ .TokenHash }}` exactly as shown.

**Confirm signup**

```
https://galagong.com/auth/callback?token_hash={{ .TokenHash }}&type=signup
```

**Reset Password** (`recovery`)

```
https://galagong.com/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/auth/reset-password
```

**Magic Link** (`magiclink`)

```
https://galagong.com/auth/callback?token_hash={{ .TokenHash }}&type=magiclink
```

**Invite User** (`invite`)

```
https://galagong.com/auth/callback?token_hash={{ .TokenHash }}&type=invite&next=/auth/reset-password
```

**Change Email Address** (`email_change`)

```
https://galagong.com/auth/callback?token_hash={{ .TokenHash }}&type=email_change
```

If a template still uses `{{ .ConfirmationURL }}`, replace that href with the `token_hash` URL above so the app callback can finish the session. Update these templates after this change is merged and deployed.

### Telegram bot

Create the bot with Telegram's `@BotFather`, then set `TELEGRAM_BOT_TOKEN`,
`TELEGRAM_WEBHOOK_SECRET`, `NEXT_PUBLIC_APP_URL`, and
`NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` (without `@`) in the deployment environment.
The webhook secret is 1–256 characters and may contain only letters, digits,
underscores, and hyphens. Apply `supabase/migrations/20261120140000_telegram_bot.sql`
and `supabase/migrations/20261213120000_telegram_bot_hardening.sql` through the
established database migration workflow. Keep the bot token and webhook secret
private.

Telegram is available in the dashboard unless
`NEXT_PUBLIC_FEATURE_TELEGRAM=false`. Linking, balance, and orders use the
service-role Supabase client. `link_telegram_account` is not executable by
`anon` or `authenticated`.

After the app is deployed, register the webhook, commands, and profile text
from a shell that has those variables:

```bash
npm run telegram:register
```

That calls `setWebhook` (`secret_token`, updates `message` and
`callback_query`), `setMyCommands`, `setMyDescription`,
`setMyShortDescription`, and `setChatMenuButton`. The menu button and the
inline **Open Galago App** button open `${NEXT_PUBLIC_APP_URL}` when that URL
is https. `/telegram-app` redirects to `/` so an older button still lands on
the real site. The same
`setWebhook` call without the script:

```bash
curl --fail-with-body -X POST \
  "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook" \
  -H "Content-Type: application/json" \
  -d "{\"url\":\"${NEXT_PUBLIC_APP_URL}/api/telegram/webhook\",\"secret_token\":\"${TELEGRAM_WEBHOOK_SECRET}\",\"allowed_updates\":[\"message\",\"callback_query\"]}"
```

Users connect from **Dashboard → Telegram**. The page creates a one-time code
and a `https://t.me/<bot>?start=<code>` link. The bot accepts `/start <code>`
(and `/link <code>`). It can show the Naira wallet balance, list recent
marketplace orders, and place marketplace orders. Airtime, bills, and eSIM
purchases stay on the website.

BotFather About (short description):

```
Check your Galago Naira wallet and place marketplace orders in Telegram.
```

BotFather description:

```
Galago on Telegram. Link this bot from your Galago dashboard with a one-time code, then check your Naira wallet balance and place marketplace orders in a private chat.

Airtime, data, and bill payments stay on the Galago website. This bot will never ask for your password or card details.
```

BotFather commands (`command - description`):

```
start - Open home menu
help - Help & guide
balance - Check wallet balance
order - Place an order
orders - Recent orders
services - Available services
cancel - Cancel current order
```

## Provider setup

### VTpass

Begin with sandbox credentials and `VTPASS_ENVIRONMENT=sandbox`. Verify
catalogue, purchase, and status-requery behavior before requesting live access.
Production purchases are blocked unless `VTPASS_ENVIRONMENT=live`.

### eSIM Access and exchange rates

eSIM Access does not provide a sandbox. Keep
`ESIM_ACCESS_PURCHASES_ENABLED=false` until reseller access, Nigeria merchant
eligibility, provider funding, and a live test are confirmed. The app does not
mark an eSIM order delivered until a usable provider profile is confirmed.

eSIM prices are converted to naira using Frankfurter reference rates and the
current 10% markup. The rates are not real-time market quotes. The wallet stays
naira-denominated; display-currency selection does not change the stored
balance.

### Payment providers

Paystack confirms naira deposits through its callback flow. NOWPayments
confirms crypto deposits through its signed webhook. A deposit is not credited
until its provider confirmation is accepted.

## How wallet and order flows work

Amounts are stored as integer kobo. Eligible marketplace orders reserve wallet
funds and settle or release them after the order outcome is confirmed. VTpass
bills and eSIM purchases use provider-specific debit, status, and refund
workflows; they do not all use the same hold flow.

An uncertain provider result remains pending for reconciliation. Do not retry
a pending purchase until its status is resolved.

## Database migrations

Supabase migrations live in [`supabase/migrations`](./supabase/migrations).
They use PostgreSQL syntax. This repository has known differences between
local and remote migration history, so do not run `supabase db push` until the
histories are reconciled. Review and apply migrations through the established
deployment workflow.

### VS Code SQL diagnostics

If VS Code reports syntax errors such as `Incorrect syntax near 'public'` or
complains about `uuid`, row-level security, or `create or replace function`
in these migrations, check that the files are being parsed as PostgreSQL, not
SQL Server (T-SQL). Do not rewrite valid Supabase migrations to satisfy a
T-SQL parser.

## Checks

Run these before submitting changes:

```bash
npm test
npx tsc --noEmit
npm run build
```

## Project layout

| Path | Contents |
| --- | --- |
| `app/` | Pages, layouts, and API route handlers |
| `components/` | Shared UI components |
| `lib/` | Provider clients, pricing, and Supabase helpers |
| `supabase/migrations/` | PostgreSQL schema and wallet operations |
| `tests/` | Focused tests for service and payment logic |

## Pages

| Route | Purpose |
| --- | --- |
| `/` | Public landing page |
| `/legal` | Privacy, terms, refund, and contact information |
| `/auth/signin`, `/auth/signup` | Account access. Signup requires accepting the terms and privacy policy |
| `/auth/forgot-password` | Request a password reset email |
| `/auth/reset-password` | Choose a password after a recovery or invite link |
| `/auth/set-password` | Alias that opens `/auth/reset-password` |
| `/auth/resend-confirmation` | Request a new signup confirmation email |
| `/auth/magic-link` | Request a one-time email sign-in link for an existing account |
| `/dashboard` | User overview |
| `/dashboard/wallet` | Wallet funding, balance, and ledger |
| `/dashboard/orders` | Marketplace order history |
| `/dashboard/telegram` | Link the Telegram bot |
| `/telegram-app` | Redirects to `/` so older Telegram buttons open the real site |
| `/dashboard/orders/new` | Create an eligible marketplace order |
| `/dashboard/bills` | VTpass catalogue, verification, purchases, and status |
| `/dashboard/esim` | eSIM destinations, packages, orders, and profiles |
| `/dashboard/account` | Change the signed-in user's password |
| `/admin` | Operator overview, orders, deposits, users, roles, and vendor flags |

The `/api/fiat`, `/api/crypto`, `/api/orders`, `/api/vtpass`, `/api/esim`,
`/api/telegram`, and `/api/currency` route handlers implement the related
server-side operations.

## Legal and operational notes

The `/legal` page is Galago's published privacy policy, terms and conditions,
and refund information for the current application. It is not a substitute for
legal advice. Keep its retention, contact, and refund details aligned with
actual business practices, and review it under Nigerian law when those
practices change. Signup requires the user to accept the terms and privacy
policy.
