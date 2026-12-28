import { redirect } from "next/navigation";
import { createClient } from "./server";

export type CurrentAccount = {
  id: string;
  email: string | null;
  status: "active" | "closure_requested" | "suspended" | "closed";
};

export async function getCurrentAccount(): Promise<CurrentAccount | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();

  if (error || !data || typeof data.claims?.sub !== "string") {
    return null;
  }

  const { data: account, error: accountError } = await supabase
    .from("user_accounts")
    .select("id, status")
    .eq("id", data.claims.sub)
    .maybeSingle();

  if (accountError) {
    console.error("[auth] Unable to read authenticated application account", { code: accountError.code, message: accountError.message, details: accountError.details, hint: accountError.hint });
    throw new Error("Unable to read the authenticated application account.");
  }

  if (!account) {
    return null;
  }

  return {
    id: account.id,
    email: typeof data.claims.email === "string" ? data.claims.email : null,
    status: account.status,
  };
}

export async function requireCurrentAccount(): Promise<CurrentAccount> {
  const account = await getCurrentAccount();
  if (!account) {
    redirect("/v2/connexion");
  }
  if (account.status === "suspended" || account.status === "closed") {
    redirect("/v2/compte/veille");
  }
  return account;
}
