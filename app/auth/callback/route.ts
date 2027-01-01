import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseSiteOrigin } from "@/lib/supabase/site-url";
import { createClient } from "@/lib/supabase/server";

function safeNextPath(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return "/v2/compte";
  }
  return value;
}

export async function GET(request: NextRequest) {
  const origin = getSupabaseSiteOrigin(request.headers.get("origin"));
  const code = request.nextUrl.searchParams.get("code");
  const nextPath = safeNextPath(request.nextUrl.searchParams.get("next"));

  if (!code) {
    return NextResponse.redirect(new URL("/v2/connexion?erreur=confirmation", origin));
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(new URL("/v2/connexion?erreur=confirmation", origin));
  }

  return NextResponse.redirect(new URL(nextPath, origin));
}
