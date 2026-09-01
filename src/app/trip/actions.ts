"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { CURRENCY_CODES, isCurrencyCode } from "@/lib/currencies";
import { parseAmountToMinor } from "@/lib/money";
import { getCurrency } from "@/lib/currencies";

export type FormState = { error?: string; message?: string };

/** Postgres RAISE messages are already written for humans; pass them through. */
function readableError(error: { message: string } | null): string {
  if (!error) return "Something went wrong.";
  return error.message.replace(/^.*?(?:ERROR|error):\s*/, "").trim() || error.message;
}

export async function createTrip(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const name = String(formData.get("name") ?? "").trim();
  const currency = String(formData.get("base_currency") ?? "");
  const displayName = String(formData.get("display_name") ?? "").trim();
  const color = String(formData.get("color") ?? "#FFFFFF");

  if (!name) return { error: "Give the trip a name." };
  if (!displayName) return { error: "Enter the name your partner will see." };
  if (!isCurrencyCode(currency)) {
    return { error: `Pick a base currency (${CURRENCY_CODES.join(" or ")}).` };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_trip", {
    p_name: name,
    p_base_currency: currency,
    p_display_name: displayName,
    p_color: color,
  });

  if (error) return { error: readableError(error) };

  revalidatePath("/", "layout");
  redirect("/home");
}

export async function acceptInvite(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const token = String(formData.get("token") ?? "");
  const displayName = String(formData.get("display_name") ?? "").trim();
  const color = String(formData.get("color") ?? "#FFFFFF");

  if (!token) return { error: "This invite link is not valid." };
  if (!displayName) return { error: "Enter the name your partner will see." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("accept_invite", {
    p_token: token,
    p_display_name: displayName,
    p_color: color,
  });

  if (error) return { error: readableError(error) };

  revalidatePath("/", "layout");
  redirect("/home");
}

export async function createInvite(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const tripId = String(formData.get("trip_id") ?? "");
  const email = String(formData.get("email") ?? "").trim();

  if (!email) return { error: "Enter your partner's email address." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_invite", {
    p_trip_id: tripId,
    p_email: email,
  });

  if (error) return { error: readableError(error) };

  revalidatePath("/settings");
  return { message: "Invite link ready — send it to your partner." };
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

  // The budget field is not currently on the Settings screen (it is not in the
  // Section 4 MVP list). Only touch the column when the form actually sends it,
  // so a save can never silently clear a budget set elsewhere.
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
      if (budgetMinor === null) {
        return { error: "That budget is not a valid amount." };
      }
      update.budget_minor = budgetMinor;
    }
  }

  const supabase = await createClient();
  const { error } = await supabase.from("trips").update(update).eq("id", tripId);

  if (error) return { error: readableError(error) };

  revalidatePath("/", "layout");
  return { message: "Saved." };
}

export async function updateProfile(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const personId = String(formData.get("person_id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const color = String(formData.get("color") ?? "#FFFFFF");

  if (!name) return { error: "Your name cannot be empty." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("people")
    .update({ name, color })
    .eq("id", personId);

  if (error) return { error: readableError(error) };

  revalidatePath("/", "layout");
  return { message: "Saved." };
}
