/**
 * Shared Galago transactional email layout.
 *
 * Table-based HTML with inline CSS so it renders consistently in Gmail,
 * Apple Mail, Outlook and on mobile. Used by app-sent email (ops alerts)
 * and to generate the Supabase Auth templates in supabase/templates/.
 */

export const EMAIL_SITE_URL = "https://galagong.com";
export const EMAIL_ICON_URL = `${EMAIL_SITE_URL}/email-icon.png`;
export const EMAIL_SUPPORT = "support@galagong.com";
export const EMAIL_BRAND_COLOR = "#2a1bf7";

const FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO =
  "ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,'Liberation Mono',monospace";

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export type EmailParagraph = string; // may contain trusted inline HTML (already escaped where needed)

export type EmailButton = {
  label: string;
  href: string; // may contain template variables such as {{ .TokenHash }}
  /** Show the raw URL under the button as a fallback. Default true. */
  showFallback?: boolean;
};

export type EmailCode = {
  label: string;
  value: string;
};

export type EmailDetailRow = {
  label: string;
  value: string; // plain text, escaped
  mono?: boolean;
};

export type EmailTable = {
  columns: string[];
  rows: string[][]; // plain text cells, escaped
  note?: string;
};

export type EmailLayoutInput = {
  title: string;
  preheader: string;
  heading: string;
  paragraphs?: EmailParagraph[];
  button?: EmailButton;
  code?: EmailCode;
  details?: EmailDetailRow[];
  table?: EmailTable;
  /** Small print under the content, e.g. "If you didn't request this…" */
  footnotes?: EmailParagraph[];
};

function paragraph(html: EmailParagraph, extra = ""): string {
  return `<p style="margin:0 0 16px;font-family:${FONT};font-size:15px;line-height:24px;color:#374151;${extra}">${html}</p>`;
}

function buttonBlock(button: EmailButton): string {
  const href = button.href;
  const fallback =
    button.showFallback === false
      ? ""
      : `
                      <p style="margin:20px 0 0;font-family:${FONT};font-size:13px;line-height:20px;color:#6B7280;">If the button doesn't work, copy and paste this link into your browser:</p>
                      <p style="margin:6px 0 0;font-family:${MONO};font-size:12px;line-height:18px;word-break:break-all;"><a href="${href}" target="_blank" style="color:${EMAIL_BRAND_COLOR};text-decoration:underline;">${href}</a></p>`;
  return `
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;">
                        <tr>
                          <td align="center" bgcolor="${EMAIL_BRAND_COLOR}" style="border-radius:10px;background-color:${EMAIL_BRAND_COLOR};">
                            <a href="${href}" target="_blank" style="display:inline-block;padding:13px 28px;font-family:${FONT};font-size:15px;font-weight:600;line-height:20px;color:#FFFFFF;text-decoration:none;border-radius:10px;background-color:${EMAIL_BRAND_COLOR};border:1px solid ${EMAIL_BRAND_COLOR};">${escapeHtml(button.label)}</a>
                          </td>
                        </tr>
                      </table>${fallback}`;
}

function codeBlock(code: EmailCode): string {
  return `
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;">
                        <tr>
                          <td align="center" bgcolor="#F8FAFC" style="padding:22px 16px;background-color:#F8FAFC;border:1px solid #E5E7EB;border-radius:12px;">
                            <p style="margin:0 0 8px;font-family:${FONT};font-size:12px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#6B7280;">${escapeHtml(code.label)}</p>
                            <p style="margin:0;font-family:${MONO};font-size:32px;line-height:40px;font-weight:700;letter-spacing:0.18em;color:#0f0b3b;">${code.value}</p>
                          </td>
                        </tr>
                      </table>`;
}

function detailsBlock(rows: EmailDetailRow[]): string {
  const body = rows
    .map(
      (row, i) => `
                          <tr>
                            <td style="padding:12px 16px;font-family:${FONT};font-size:13px;line-height:20px;color:#6B7280;white-space:nowrap;${i ? "border-top:1px solid #E5E7EB;" : ""}">${escapeHtml(row.label)}</td>
                            <td align="right" style="padding:12px 16px;font-family:${row.mono ? MONO : FONT};font-size:13px;line-height:20px;color:#111827;font-weight:600;word-break:break-all;${i ? "border-top:1px solid #E5E7EB;" : ""}">${escapeHtml(row.value)}</td>
                          </tr>`
    )
    .join("");
  return `
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F8FAFC" style="margin:4px 0 24px;background-color:#F8FAFC;border:1px solid #E5E7EB;border-radius:12px;">${body}
                      </table>`;
}

function tableBlock(table: EmailTable): string {
  const head = table.columns
    .map(
      (c, i) =>
        `<th align="${i === 0 ? "left" : "right"}" style="padding:10px 12px;font-family:${FONT};font-size:11px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:#6B7280;border-bottom:1px solid #E5E7EB;">${escapeHtml(c)}</th>`
    )
    .join("");
  const rows = table.rows
    .map(
      (cells) =>
        `<tr>${cells
          .map(
            (cell, i) =>
              `<td align="${i === 0 ? "left" : "right"}" style="padding:10px 12px;font-family:${i === 0 ? MONO : FONT};font-size:12px;line-height:18px;color:#111827;border-bottom:1px solid #F1F2F4;word-break:break-all;">${escapeHtml(cell)}</td>`
          )
          .join("")}</tr>`
    )
    .join("");
  const note = table.note
    ? `<p style="margin:10px 0 0;font-family:${FONT};font-size:13px;line-height:20px;color:#6B7280;">${escapeHtml(table.note)}</p>`
    : "";
  return `
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 8px;border:1px solid #E5E7EB;border-radius:12px;border-collapse:separate;overflow:hidden;">
                        <tr bgcolor="#F8FAFC">${head}</tr>
                        ${rows}
                      </table>
                      ${note}
                      <div style="height:16px;line-height:16px;">&nbsp;</div>`;
}

export function renderEmailLayout(input: EmailLayoutInput): string {
  const content = [
    `<h1 style="margin:0 0 16px;font-family:${FONT};font-size:22px;line-height:30px;font-weight:700;letter-spacing:-0.01em;color:#0f0b3b;">${escapeHtml(input.heading)}</h1>`,
    ...(input.paragraphs ?? []).map((p) => paragraph(p)),
    input.details?.length ? detailsBlock(input.details) : "",
    input.table ? tableBlock(input.table) : "",
    input.code ? codeBlock(input.code) : "",
    input.button ? buttonBlock(input.button) : "",
    ...(input.footnotes ?? []).map((f) =>
      paragraph(
        f,
        "margin:16px 0 0;padding-top:16px;border-top:1px solid #F1F2F4;font-size:13px;line-height:20px;color:#6B7280;"
      )
    ),
  ]
    .filter(Boolean)
    .join("\n                      ");

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="x-apple-disable-message-reformatting" />
    <meta name="color-scheme" content="light" />
    <meta name="supported-color-schemes" content="light" />
    <title>${escapeHtml(input.title)}</title>
    <!--[if mso]>
    <noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
    <![endif]-->
    <style>
      :root { color-scheme: light; supported-color-schemes: light; }
      @media only screen and (max-width: 600px) {
        .g-card-pad { padding: 28px 22px !important; }
        .g-outer-pad { padding: 24px 12px !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;background-color:#F4F5F7;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(input.preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F4F5F7" style="background-color:#F4F5F7;">
      <tr>
        <td align="center" class="g-outer-pad" style="padding:40px 16px;">
          <!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
            <tr>
              <td style="padding:0 4px 20px;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td style="vertical-align:middle;padding-right:12px;">
                      <a href="${EMAIL_SITE_URL}" target="_blank" style="text-decoration:none;">
                        <img src="${EMAIL_ICON_URL}" width="44" height="44" alt="Galago" style="display:block;width:44px;height:44px;border:0;outline:none;border-radius:11px;" />
                      </a>
                    </td>
                    <td style="vertical-align:middle;">
                      <a href="${EMAIL_SITE_URL}" target="_blank" style="font-family:${FONT};font-size:20px;line-height:24px;font-weight:700;letter-spacing:-0.02em;color:#0f0b3b;text-decoration:none;">Galago</a>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td class="g-card-pad" bgcolor="#FFFFFF" style="padding:36px 36px 32px;background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:16px;">
                      ${content}
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:24px 8px 0;">
                <p style="margin:0 0 4px;font-family:${FONT};font-size:12px;line-height:18px;color:#6B7280;">Galago &middot; <a href="${EMAIL_SITE_URL}" target="_blank" style="color:#6B7280;text-decoration:underline;">galagong.com</a> &middot; <a href="mailto:${EMAIL_SUPPORT}" style="color:#6B7280;text-decoration:underline;">${EMAIL_SUPPORT}</a></p>
                <p style="margin:0;font-family:${FONT};font-size:12px;line-height:18px;color:#9CA3AF;">Digital services, bills and wallet payments in Nigeria.</p>
              </td>
            </tr>
          </table>
          <!--[if mso]></td></tr></table><![endif]-->
        </td>
      </tr>
    </table>
  </body>
</html>
`;
}
