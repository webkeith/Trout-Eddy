import { NextResponse } from "next/server";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Newsletter sign-up endpoint ("Stay in the Current").
 * Connect your email provider where marked. Accepts JSON (fetch) or a plain form POST (no-JS).
 */
export async function POST(request: Request) {
  const type = request.headers.get("content-type") ?? "";
  let email = "";
  if (type.includes("application/json")) {
    const body = (await request.json().catch(() => ({}))) as { email?: unknown };
    email = typeof body.email === "string" ? body.email.trim() : "";
  } else {
    const form = await request.formData();
    const value = form.get("email");
    email = typeof value === "string" ? value.trim() : "";
  }

  const isForm = !type.includes("application/json");
  if (!EMAIL.test(email)) {
    if (isForm) return NextResponse.redirect(new URL("/?newsletter=invalid#newsletter", request.url), 303);
    return NextResponse.json({ ok: false, error: "Please enter a valid email address." }, { status: 400 });
  }

  // TODO: send `email` to your provider (Klaviyo, Mailchimp, ConvertKit, Shopify Customer API…).

  if (isForm) return NextResponse.redirect(new URL("/?newsletter=ok#newsletter", request.url), 303);
  return NextResponse.json({ ok: true });
}
