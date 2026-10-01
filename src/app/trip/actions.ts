"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrency } from "@/lib/currencies";
import { parseAmountToMinor } from "@/lib/money";
import {
  inviteSchema,
  joinSchema,
  pairingSchema,
  parseForm,
  profileSchema,
  tripCreateSchema,
  tripSettingsSchema,
} from "@/lib/validation";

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
  const parsed = parseForm(pairingSchema, formData);
  if (!parsed.success) return { error: parsed.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_partnership", {
    p_display_name: parsed.data.display_name,
    p_color: parsed.data.color ?? "#FFFFFF",
  });
  if (error) return { error: readableError(error) };

  revalidatePath("/", "layout");
  redirect("/trips");
}

export async function acceptPartnershipInvite(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = parseForm(joinSchema, formData);
  if (!parsed.success) return { error: parsed.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("accept_partnership_invite", {
    p_token: parsed.data.token,
    p_display_name: parsed.data.display_name,
    p_color: parsed.data.color ?? "#FFFFFF",
  });
  if (error) return { error: readableError(error) };

  revalidatePath("/", "layout");
  redirect("/trips");
}

export async function createPartnershipInvite(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = parseForm(inviteSchema, formData);
  if (!parsed.success) return { error: parsed.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_partnership_invite", {
    p_email: parsed.data.email,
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
  const parsed = parseForm(tripCreateSchema, formData);
  if (!parsed.success) return { error: parsed.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_trip", {
    p_name: parsed.data.name,
    p_base_currency: parsed.data.base_currency,
  });
  if (error) return { error: readableError(error) };

  revalidatePath("/", "layout");
  redirect(`/trips/${data as string}/home`);
}

export async function updateTripSettings(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = parseForm(tripSettingsSchema, formData);
  if (!parsed.success) return { error: parsed.error };
  const tripId = parsed.data.trip_id;
  const name = parsed.data.name;
  const currency = parsed.data.base_currency;
  const budgetRaw = (parsed.data.budget ?? "").trim();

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
  const parsed = parseForm(profileSchema, formData);
  if (!parsed.success) return { error: parsed.error };

  const supabase = await createClient();
  const { error } = await supabase
    .from("partnership_members")
    .update({ name: parsed.data.name, color: parsed.data.color ?? "#FFFFFF" })
    .eq("id", parsed.data.person_id);
  if (error) return { error: readableError(error) };

  revalidatePath("/", "layout");
  return { message: "Saved." };
}
