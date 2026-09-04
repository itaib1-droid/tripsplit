import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type {
  PartnershipMemberRow,
  TripRow,
} from "@/lib/supabase/types";

export type PartnershipContext = {
  userId: string;
  email: string;
  partnershipId: string;
  /** The signed-in user's own member row (shared across every trip). */
  me: PartnershipMemberRow;
  /** The partner, or null while the pairing is waiting for them. */
  partner: PartnershipMemberRow | null;
  members: PartnershipMemberRow[];
};

export type TripContext = PartnershipContext & {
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
 * The signed-in user's partnership (the fixed pairing) with both members.
 * Returns null when signed out or not yet paired.
 */
export async function getPartnershipContext(): Promise<PartnershipContext | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: me } = await supabase
    .from("partnership_members")
    .select("*")
    .eq("auth_user_id", user.id)
    .maybeSingle();
  if (!me) return null;

  const { data: members } = await supabase
    .from("partnership_members")
    .select("*")
    .eq("partnership_id", me.partnership_id)
    .order("member_index");
  if (!members) return null;

  return {
    userId: user.id,
    email: user.email ?? me.email,
    partnershipId: me.partnership_id,
    me,
    partner: members.find((m) => m.id !== me.id) ?? null,
    members,
  };
}

/** Pages under /trips require a pairing: send unpaired users to /pair. */
export async function requirePartnership(): Promise<PartnershipContext> {
  const context = await getPartnershipContext();
  if (context) return context;
  const user = await getUser();
  redirect(user ? "/pair" : "/login");
}

/**
 * A specific trip, scoped to the signed-in user's partnership. Returns null if
 * the trip does not exist or does not belong to the user's partnership — the
 * caller redirects, so one partner can never open the other's… there is no
 * "other", but a stale/invalid id still resolves safely.
 */
export async function getTripContext(tripId: string): Promise<TripContext | null> {
  const partnership = await getPartnershipContext();
  if (!partnership) return null;

  const supabase = await createClient();
  const { data: trip } = await supabase
    .from("trips")
    .select("*")
    .eq("id", tripId)
    .eq("partnership_id", partnership.partnershipId)
    .maybeSingle();
  if (!trip) return null;

  return { ...partnership, trip };
}

/** For trip pages: resolves the trip or redirects to the right place. */
export async function requireTrip(tripId: string): Promise<TripContext> {
  const context = await getTripContext(tripId);
  if (context) return context;

  const partnership = await getPartnershipContext();
  if (!partnership) {
    const user = await getUser();
    redirect(user ? "/pair" : "/login");
  }
  // Signed in and paired, but the trip id is unknown — back to the list.
  redirect("/trips");
}
