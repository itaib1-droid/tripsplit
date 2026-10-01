"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { credentialsSchema, newPasswordSchema, parseForm } from "@/lib/validation";

export type AuthState = {
  error?: string;
  message?: string;
};

function safeNext(raw: FormDataEntryValue | null): string | null {
  const value = typeof raw === "string" ? raw : "";
  // Only ever redirect within this app.
  return value.startsWith("/") && !value.startsWith("//") ? value : null;
}

export async function signUp(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const parsed = parseForm(credentialsSchema, formData);
  if (!parsed.success) return { error: parsed.error };
  const { email, password } = parsed.data;
  const next = safeNext(formData.get("next"));

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password });

  if (error) return { error: error.message };

  // With email confirmation switched on there is no session yet.
  if (!data.session) {
    return {
      message:
        "Check your email for a confirmation link, then log in to carry on.",
    };
  }

  revalidatePath("/", "layout");
  redirect(next ?? "/pair");
}

export async function logIn(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const parsed = parseForm(credentialsSchema, formData);
  if (!parsed.success) return { error: parsed.error };
  const { email, password } = parsed.data;
  const next = safeNext(formData.get("next"));

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  // "/" routes on to /app or /setup depending on whether a trip exists.
  redirect(next ?? "/");
}

export async function logOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}

export async function changePassword(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const parsed = parseForm(newPasswordSchema, formData);
  if (!parsed.success) return { error: parsed.error };
  const { password } = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });

  if (error) return { error: error.message };
  return { message: "Password updated." };
}
