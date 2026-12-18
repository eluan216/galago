"use client";

import { checkPassword } from "@/lib/auth/password";

export function PasswordChecklist({
  password,
  tone = "dark",
}: {
  password: string;
  tone?: "dark" | "light";
}) {
  const { rules } = checkPassword(password);
  const muted = tone === "dark" ? "text-white/55" : "text-[var(--mu)]";
  const pass = tone === "dark" ? "text-[var(--li)]" : "text-emerald-700";
  const fail = tone === "dark" ? "text-white/45" : "text-[var(--mu)]";

  return (
    <ul className="mt-2 space-y-1" aria-live="polite">
      {rules.map((rule) => (
        <li
          key={rule.id}
          className={`flex items-start gap-2 text-[12px] leading-snug ${
            password ? (rule.ok ? pass : fail) : muted
          }`}
        >
          <span aria-hidden className="mt-[1px] font-bold">
            {password && rule.ok ? "✓" : "○"}
          </span>
          <span>{rule.label}</span>
        </li>
      ))}
    </ul>
  );
}
