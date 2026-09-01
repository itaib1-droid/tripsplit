import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { PersonRow, TripRow } from "@/lib/supabase/types";

export type TripContext = {
  userId: string;
  email: string;
  /** The signed-in user's own person row on this trip. */
  me: PersonRow;
  /** The other member, or null while the trip is waiting for them. */
  partner: PersonRow | null;
  people: PersonRow[];
  trip: TripRow;
};

/** The signed-in user, or null. Never throws when Supabase is unconfigured. */
export async function getUser() {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    return data.user ?? null;
  } catch {
    return null;
  }
}

/**
 * Loads the trip the signed-in user belongs to, with both people.
 * Returns null when signed out or not yet on a trip.
 */
export async function getTripContext(): Promise<TripContext | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: me } = await supabase
    .from("people")
    .select("*")
    .eq("auth_user_id", user.id)
    .maybeSingle();
  if (!me) return null;

  const [{ data: trip }, { data: people }] = await Promise.all([
    supabase.from("trips").select("*").eq("id", me.trip_id).single(),
    supabase
      .from("people")
      .select("*")
      .eq("trip_id", me.trip_id)
      .order("member_index"),
  ]);
  if (!trip || !people) return null;

  return {
    userId: user.id,
    email: user.email ?? me.email,
    me,
    partner: people.find((p) => p.id !== me.id) ?? null,
    people,
    trip,
  };
}

/** For pages that require a trip: sends the user wherever they actually belong. */
export async function requireTripContext(): Promise<TripContext> {
  const context = await getTripContext();
  if (context) return context;

  const user = await getUser();
  redirect(user ? "/setup" : "/login");
}
