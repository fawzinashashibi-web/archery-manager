const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

type TurnstileVerification = {
  success?: unknown;
  action?: unknown;
  hostname?: unknown;
};

export async function verifySignupChallenge(token: string): Promise<boolean> {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
  const secretKey = process.env.TURNSTILE_SECRET_KEY?.trim();

  // Keep local development usable, but never expose production signup without
  // the configured challenge. Supabase Auth rate limits remain an independent layer.
  if (!siteKey && !secretKey) return process.env.NODE_ENV !== "production";
  if (!siteKey || !secretKey || !token || token.length > 2048) return false;

  let expectedHostname: string | null = null;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (siteUrl) {
    try {
      expectedHostname = new URL(siteUrl).hostname;
    } catch {
      return false;
    }
  }

  try {
    const body = new URLSearchParams({
      secret: secretKey,
      response: token,
    });
    const response = await fetch(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(5_000),
      cache: "no-store",
    });
    if (!response.ok) return false;

    const result = (await response.json()) as TurnstileVerification;
    return (
      result.success === true &&
      result.action === "signup" &&
      typeof result.hostname === "string" &&
      (!expectedHostname || result.hostname === expectedHostname)
    );
  } catch {
    return false;
  }
}
