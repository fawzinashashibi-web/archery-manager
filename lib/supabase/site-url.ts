export function getSupabaseSiteOrigin(requestOrigin: string | null): string {
  const configuredOrigin = process.env.NEXT_PUBLIC_SITE_URL;
  const candidate = configuredOrigin || requestOrigin;

  if (!candidate) {
    throw new Error("Set NEXT_PUBLIC_SITE_URL before enabling Supabase email flows.");
  }

  const parsed = new URL(candidate);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("NEXT_PUBLIC_SITE_URL must use HTTP or HTTPS.");
  }

  return parsed.origin;
}
