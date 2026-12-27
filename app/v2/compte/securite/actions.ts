"use server";

import { redirect } from "next/navigation";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export async function changePassword(formData: FormData): Promise<void> {
  const account = await requireCurrentAccount();
  const currentPassword = String(formData.get("current_password") ?? "");
  const newPassword = String(formData.get("new_password") ?? "");
  const confirmation = String(formData.get("new_password_confirmation") ?? "");

  if (!currentPassword || newPassword.length < 8 || newPassword !== confirmation) {
    redirect("/v2/compte/securite?erreur=formulaire");
  }
  if (currentPassword === newPassword) {
    redirect("/v2/compte/securite?erreur=identique");
  }

  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  const email = userData.user?.email;
  if (userError || !email || userData.user?.id !== account.id) {
    redirect("/v2/compte/securite?erreur=session");
  }

  const { error: authenticationError } = await supabase.auth.signInWithPassword({
    email,
    password: currentPassword,
  });
  if (authenticationError) {
    redirect("/v2/compte/securite?erreur=mot-de-passe-actuel");
  }

  const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
  if (updateError) {
    redirect("/v2/compte/securite?erreur=modification");
  }

  redirect("/v2/compte/securite?modifie=1");
}
