"use client";

import { useEffect, useState, type FormEvent } from "react";

type Status = "idle" | "sending" | "ok" | "error";

/** Compact newsletter sign-up. Posts to /api/newsletter; works as a plain form without JS. */
export default function NewsletterForm() {
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("newsletter");
    if (result === "ok") {
      setStatus("ok");
      setMessage("You're in. Watch your inbox for the next issue.");
    } else if (result === "invalid") {
      setStatus("error");
      setMessage("Please enter a valid email address.");
    }
  }, []);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email") ?? "");
    setStatus("sending");
    try {
      const res = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
      setStatus("ok");
      setMessage("You're in. Watch your inbox for the next issue.");
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    }
  }

  return (
    <form id="newsletter" className="newsletter" action="/api/newsletter" method="post" onSubmit={onSubmit} noValidate>
      <div className="newsletter__copy">
        <h2 className="newsletter__title">Stay in the Current</h2>
        <p>Seasonal lake reports, hatch notes and new waters — once a month.</p>
      </div>
      {status === "ok" ? (
        <p className="newsletter__status" role="status">
          {message}
        </p>
      ) : (
        <div className="newsletter__row">
          <label htmlFor="newsletter-email" className="visually-hidden">
            Email address
          </label>
          <input id="newsletter-email" name="email" type="email" autoComplete="email" required placeholder="you@example.com" aria-describedby="newsletter-msg" />
          <button type="submit" className="btn btn--primary" disabled={status === "sending"}>
            {status === "sending" ? "Joining…" : "Subscribe"}
          </button>
        </div>
      )}
      <p id="newsletter-msg" className="newsletter__error" role="alert">
        {status === "error" ? message : ""}
      </p>
    </form>
  );
}
