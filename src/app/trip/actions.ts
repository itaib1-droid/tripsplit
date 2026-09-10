"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isCurrencyCode, getCurrency } from "@/lib/currencies";
import { parseAmountToMinor } from "@/lib/money";

export type FormState = { error?: string; message?: string };

/** Postgres RAISE messages are already written for humans; pass them through. */
function readableError(error: { message: string } | null): string {
  if (!error) return "Something went wrong.";
  return error.message.replace(/^.*?(?:ERROR|error):\s*/, "").trim() || error.message;
}

// --- One-time pairing -------------------------------------------------------

export async function createPartnership(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const displayName = String(formData.get("display_name") ?? "").trim();
  const color = String(formData.get("color") ?? "#FFFFFF");
  if (!displayName) return { error: "Enter the name your partner will see." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_partnership", {
    p_display_name: displayName,
    p_color: color,
  });
  if (error) return { error: readableError(error) };

  revalidatePath("/", "layout");
  redirect("/trips");
}

export async function acceptPartnershipInvite(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const token = String(formData.get("token") ?? "");
  const displayName = String(formData.get("display_name") ?? "").trim();
  const color = String(formData.get("color") ?? "#FFFFFF");
  if (!token) return { error: "This invite link is not valid." };
  if (!displayName) return { error: "Enter the name your partner will see." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("accept_partnership_invite", {
    p_token: token,
    p_display_name: displayName,
    p_color: color,
  });
  if (error) return { error: readableError(error) };

  revalidatePath("/", "layout");
  redirect("/trips");
}

export async function createPartnershipInvite(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) return { error: "Enter your partner's email address." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_partnership_invite", {
    p_email: email,
  });
  if (error) return { error: readableError(error) };

  revalidatePath("/", "layout");
  return { message: "Invite link ready — send it to your partner." };
}

// --- Trips ------------------------------------------------------------------

export async function createTrip(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const name = String(formData.get("name") ?? "").trim();
  const currency = String(formData.get("base_currency") ?? "");
  if (!name) return { error: "Give the trip a name." };
  if (!isCurrencyCode(currency)) {
    return { error: `Pick a base currency.` };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_trip", {
    p_name: name,
    p_base_currency: currency,
  });
  if (error) return { error: readableError(error) };

  revalidatePath("/", "layout");
  redirect(`/trips/${data as string}/home`);
}

export async function updateTripSettings(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const tripId = String(formData.get("trip_id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const currency = String(formData.get("base_currency") ?? "");
  const budgetRaw = String(formData.get("budget") ?? "").trim();

  if (!name) return { error: "The trip needs a name." };
  if (!isCurrencyCode(currency)) return { error: "Pick a base currency." };

  const update: {
    name: string;
    base_currency: typeof currency;
    budget_minor?: number | null;
  } = { name, base_currency: currency };

  if (formData.has("budget")) {
    if (budgetRaw === "") {
      update.budget_minor = null;
    } else {
      const budgetMinor = parseAmountToMinor(
        budgetRaw,
        getCurrency(currency).decimals,
      );
      if (budgetMinor === null) return { error: "That budget is not a valid amount." };
      update.budget_minor = budgetMinor;
    }
  }

  const supabase = await createClient();
  const { error } = await supabase.from("trips").update(update).eq("id", tripId);
  if (error) return { error: readableError(error) };

  revalidatePath("/", "layout");
  return { message: "Saved." };
}

export async function deleteTrip(tripId: string): Promise<void> {
  if (!tripId) return;

  const supabase = await createClient();
  await supabase.rpc("delete_trip", { p_trip_id: tripId });

  // Caller navigates client-side to the Trip List; no server redirect, so the
  // just-deleted trip's layout is never re-rendered.
  revalidatePath("/", "layout");
}

// --- Profile (account-level, shared across trips) ---------------------------

export async function updateProfile(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const memberId = String(formData.get("person_id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const color = String(formData.get("color") ?? "#FFFFFF");
  if (!name) return { error: "Your name cannot be empty." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("partnership_members")
    .update({ name, color })
    .eq("id", memberId);
  if (error) return { error: readableError(error) };

  revalidatePath("/", "layout");
  return { message: "Saved." };
}
