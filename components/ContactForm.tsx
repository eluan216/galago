"use client";

import { FormEvent, useState } from "react";
import { supportSubjects } from "@/lib/support-ticket";
import { site, supportReplyAim } from "@/components/seo-content";

type Status = "idle" | "submitting" | "sent" | "error";

const fieldClass =
  "w-full rounded-xl border-2 border-[var(--ink)]/15 bg-white px-3.5 py-3 text-[15px] text-[var(--ink)] focus:outline-none focus:border-[var(--bl)]";

export function ContactForm() {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("submitting");
    setError(null);
    const form = event.currentTarget;
    const data = new FormData(form);
    const payload = {
      name: String(data.get("name") || ""),
      email: String(data.get("email") || ""),
      subject: String(data.get("subject") || ""),
      message: String(data.get("message") || ""),
      website: String(data.get("website") || ""),
    };

    try {
      const response = await fetch("/api/support/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) {
        throw new Error(body?.error || "Could not send your message.");
      }
      setEmail(payload.email.trim());
      setStatus("sent");
      form.reset();
    } catch (submitError) {
      setStatus("error");
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Could not send your message."
      );
    }
  }

  if (status === "sent") {
    return (
      <div
        role="status"
        className="rounded-[24px] bg-white p-6 sm:p-8 shadow-[0_10px_30px_rgba(42,27,247,0.08)]"
      >
        <h2 className="text-2xl font-black uppercase tracking-tight m-0">
          Message saved
        </h2>
        <p className="mt-3 mb-0 leading-relaxed">
          Galago has your request{email ? ` for ${email}` : ""}. {supportReplyAim}{" "}
          If you need to follow up sooner, email{" "}
          <a className="text-[var(--bl)] font-bold underline" href={`mailto:${site.supportEmail}`}>
            {site.supportEmail}
          </a>{" "}
          from the same address and include the transaction reference.
        </p>
        <button
          type="button"
          className="btn-galago btn-galago-sm mt-6"
          style={{ background: "var(--bl)", color: "#fff", borderColor: "var(--ink)" }}
          onClick={() => setStatus("idle")}
        >
          Send another message
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className="relative rounded-[24px] bg-white p-6 sm:p-8 shadow-[0_10px_30px_rgba(42,27,247,0.08)] space-y-4"
      noValidate
    >
      <div>
        <label htmlFor="support-name" className="block text-sm font-bold mb-1.5">
          Name
        </label>
        <input id="support-name" name="name" autoComplete="name" required maxLength={120} className={fieldClass} />
      </div>
      <div>
        <label htmlFor="support-email" className="block text-sm font-bold mb-1.5">
          Email
        </label>
        <input
          id="support-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={320}
          className={fieldClass}
        />
      </div>
      <div>
        <label htmlFor="support-subject" className="block text-sm font-bold mb-1.5">
          Subject
        </label>
        <select id="support-subject" name="subject" required defaultValue="" className={fieldClass}>
          <option value="" disabled>
            Choose a subject
          </option>
          {supportSubjects.map((subject) => (
            <option key={subject} value={subject}>
              {subject}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="support-message" className="block text-sm font-bold mb-1.5">
          How can we help?
        </label>
        <textarea
          id="support-message"
          name="message"
          required
          minLength={10}
          maxLength={4000}
          rows={6}
          className={fieldClass}
          placeholder="Account email, transaction reference, and what happened."
        />
      </div>
      <div className="absolute left-[-9999px] h-0 w-0 overflow-hidden" aria-hidden="true">
        <label htmlFor="support-website">Website</label>
        <input id="support-website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      {error && (
        <p role="alert" className="m-0 rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-800">
          {error} You can also email{" "}
          <a className="underline" href={`mailto:${site.supportEmail}`}>
            {site.supportEmail}
          </a>
          .
        </p>
      )}
      <button type="submit" className="btn-galago" disabled={status === "submitting"}>
        {status === "submitting" ? "Sending…" : "Send message"}
      </button>
    </form>
  );
}
