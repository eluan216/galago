import { escapeHtml, renderEmailLayout } from "./layout";

/**
 * Supabase Auth email templates, rendered with the shared Galago layout.
 * Links use the token_hash callback URLs documented in README.md
 * ("Email templates and /auth/callback") so /auth/callback can finish the session.
 */

const CB = "https://galagong.com/auth/callback";

export type AuthEmailTemplate = {
  /** File name under supabase/templates/ */
  file: string;
  /** Supabase dashboard template name */
  name: string;
  subject: string;
  html: string;
};

export const AUTH_EMAIL_TEMPLATES: AuthEmailTemplate[] = [
  {
    file: "confirm-signup.html",
    name: "Confirm signup",
    subject: "Confirm your email to finish signing up for Galago",
    html: renderEmailLayout({
      title: "Confirm your email",
      preheader: "Confirm your email address to activate your Galago account.",
      heading: "Confirm your email address",
      paragraphs: [
        "Thanks for signing up for Galago. Confirm this email address to activate your account and start using your wallet.",
      ],
      button: {
        label: "Confirm email address",
        href: `${CB}?token_hash={{ .TokenHash }}&amp;type=signup`,
      },
      footnotes: [
        "This link expires soon and can only be used once. If you didn't create a Galago account, you can safely ignore this email.",
      ],
    }),
  },
  {
    file: "reset-password.html",
    name: "Reset Password",
    subject: "Reset your Galago password",
    html: renderEmailLayout({
      title: "Reset your password",
      preheader: "Use this link to choose a new password for your Galago account.",
      heading: "Reset your password",
      paragraphs: [
        "We received a request to reset the password for your Galago account. Click the button below to choose a new one.",
      ],
      button: {
        label: "Reset password",
        href: `${CB}?token_hash={{ .TokenHash }}&amp;type=recovery&amp;next=/auth/reset-password`,
      },
      footnotes: [
        "If you didn't request a password reset, you can safely ignore this email. Your password will stay the same.",
      ],
    }),
  },
  {
    file: "magic-link.html",
    name: "Magic Link",
    subject: "Your Galago sign-in link",
    html: renderEmailLayout({
      title: "Your sign-in link",
      preheader: "Use this one-time link to sign in to Galago.",
      heading: "Sign in to Galago",
      paragraphs: [
        "Click the button below to sign in to your Galago account. This link works once and expires soon.",
      ],
      button: {
        label: "Sign in to Galago",
        href: `${CB}?token_hash={{ .TokenHash }}&amp;type=magiclink`,
      },
      footnotes: [
        "If you didn't request this link, you can safely ignore this email.",
      ],
    }),
  },
  {
    file: "change-email.html",
    name: "Change Email Address",
    subject: "Confirm your new Galago email address",
    html: renderEmailLayout({
      title: "Confirm your new email address",
      preheader: "Confirm the new email address for your Galago account.",
      heading: "Confirm your new email address",
      paragraphs: [
        `We received a request to change the email address on your Galago account from <strong style="color:#111827;">{{ .Email }}</strong> to <strong style="color:#111827;">{{ .NewEmail }}</strong>. Confirm the change with the button below.`,
      ],
      button: {
        label: "Confirm new email address",
        href: `${CB}?token_hash={{ .TokenHash }}&amp;type=email_change`,
      },
      footnotes: [
        "If you didn't request this change, don't click the link and contact support right away.",
      ],
    }),
  },
  {
    file: "invite-user.html",
    name: "Invite user",
    subject: "You're invited to Galago",
    html: renderEmailLayout({
      title: "You're invited to Galago",
      preheader: "Accept your invitation and set up your Galago account.",
      heading: "You're invited to Galago",
      paragraphs: [
        "You've been invited to create a Galago account. Accept the invitation to set your password and get started.",
      ],
      button: {
        label: "Accept invitation",
        href: `${CB}?token_hash={{ .TokenHash }}&amp;type=invite&amp;next=/auth/reset-password`,
      },
      footnotes: [
        "If you weren't expecting this invitation, you can safely ignore this email.",
      ],
    }),
  },
  {
    file: "reauthentication.html",
    name: "Reauthentication",
    subject: "{{ .Token }} is your Galago verification code",
    html: renderEmailLayout({
      title: "Your verification code",
      preheader: "Your Galago verification code.",
      heading: "Your verification code",
      paragraphs: [
        "Enter this code to confirm it's you and continue with the change on your Galago account.",
      ],
      code: { label: "Verification code", value: "{{ .Token }}" },
      footnotes: [
        "This code expires soon. Never share it with anyone. Galago will never ask you for it. If you didn't request it, you can ignore this email.",
      ],
    }),
  },
];

export { escapeHtml };
