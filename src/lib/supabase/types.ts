/**
 * Hand-written to match supabase/migrations. Keep in step with the SQL — or
 * regenerate with `supabase gen types typescript` once the CLI is linked.
 */
import type { CategoryId } from "@/lib/categories";
import type { CurrencyCode } from "@/lib/currencies";
import type { SplitMethod } from "@/lib/split";

export type SettlementMethod = "cash" | "bank_transfer" | "other";
export type InviteStatus = "pending" | "accepted" | "expired";
export type ActivityAction =
  | "added_expense"
  | "edited_expense"
  | "deleted_expense"
  | "settled";

export type TripRow = {
  id: string;
  partnership_id: string;
  name: string;
  base_currency: CurrencyCode;
  budget_minor: number | null;
  created_at: string;
};

export type PartnershipRow = {
  id: string;
  created_at: string;
};

export type PartnershipMemberRow = {
  id: string;
  partnership_id: string;
  auth_user_id: string;
  email: string;
  name: string;
  color: string;
  member_index: number;
  created_at: string;
};

/** Back-compat alias — members were once per-trip "people". */
export type PersonRow = PartnershipMemberRow;

export type PartnershipInviteRow = {
  id: string;
  partnership_id: string;
  invited_email: string;
  token: string;
  status: InviteStatus;
  created_at: string;
  accepted_at: string | null;
};

export type ExpenseRow = {
  id: string;
  trip_id: string;
  description: string;
  category: CategoryId;
  amount_minor: number;
  currency: CurrencyCode;
  exchange_rate: string | number | null;
  converted_amount_minor: number | null;
  rate_approximate: boolean;
  paid_by: string;
  split_method: SplitMethod;
  date: string;
  note: string | null;
  receipt_url: string | null;
  client_token: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ExpenseSplitRow = {
  id: string;
  expense_id: string;
  person_id: string;
  share_minor: number;
};

export type SettlementRow = {
  id: string;
  trip_id: string;
  from_person: string;
  to_person: string;
  amount_minor: number;
  currency: CurrencyCode;
  method: SettlementMethod;
  date: string;
  client_token: string | null;
  created_at: string;
};

export type ActivityRow = {
  id: string;
  trip_id: string;
  actor_person_id: string | null;
  action: ActivityAction;
  summary: string;
  created_at: string;
};

export type CurrencyRow = {
  code: string;
  symbol: string;
  name: string;
  decimals: number;
};

/** An expense with its splits attached, as the app reads it. */
export type ExpenseWithSplits = ExpenseRow & {
  expense_splits: ExpenseSplitRow[];
};

export type PartnershipInvitePreview = {
  inviter_name: string | null;
  invited_email: string;
  status: InviteStatus;
  is_full: boolean;
};

/**
 * supabase-js matches its generic schema shape structurally: each table needs
 * Row / Insert / Update / Relationships or the whole schema degrades to never.
 * Inserts are `never` on purpose — every write goes through an RPC in
 * supabase/migrations/0005_rpc.sql.
 */
type ReadOnlyTable<Row> = {
  Row: Row;
  Insert: never;
  Update: never;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      trips: {
        Row: TripRow;
        Insert: never;
        Update: Partial<Pick<TripRow, "name" | "budget_minor" | "base_currency">>;
        Relationships: [];
      };
      partnerships: ReadOnlyTable<PartnershipRow>;
      partnership_members: {
        Row: PartnershipMemberRow;
        Insert: never;
        Update: Partial<Pick<PartnershipMemberRow, "name" | "color">>;
        Relationships: [];
      };
      partnership_invites: ReadOnlyTable<PartnershipInviteRow>;
      expenses: ReadOnlyTable<ExpenseRow>;
      expense_splits: {
        Row: ExpenseSplitRow;
        Insert: never;
        Update: never;
        // Declared so `select("*, expense_splits(*)")` on expenses resolves to
        // ExpenseSplitRow[] rather than a SelectQueryError.
        Relationships: [
          {
            foreignKeyName: "expense_splits_expense_id_fkey";
            columns: ["expense_id"];
            isOneToOne: false;
            referencedRelation: "expenses";
            referencedColumns: ["id"];
          },
        ];
      };
      settlements: ReadOnlyTable<SettlementRow>;
      activity_log: ReadOnlyTable<ActivityRow>;
      currencies: ReadOnlyTable<CurrencyRow>;
    };
    Views: { [_ in never]: never };
    Functions: {
      create_partnership: {
        Args: { p_display_name: string; p_color?: string };
        Returns: string;
      };
      create_partnership_invite: {
        Args: { p_email: string };
        Returns: string;
      };
      partnership_invite_preview: {
        Args: { p_token: string };
        Returns: PartnershipInvitePreview[];
      };
      accept_partnership_invite: {
        Args: { p_token: string; p_display_name: string; p_color?: string };
        Returns: string;
      };
      create_trip: {
        Args: { p_name: string; p_base_currency: string };
        Returns: string;
      };
      delete_trip: {
        Args: { p_trip_id: string };
        Returns: undefined;
      };
      my_partnership_id: { Args: Record<string, never>; Returns: string | null };
      add_expense: {
        Args: {
          p_trip_id: string;
          p_description: string;
          p_category: string;
          p_amount_minor: number;
          p_currency: string;
          p_paid_by: string;
          p_split_method: string;
          p_splits: { person_id: string; share_minor: number }[];
          p_date?: string;
          p_note?: string | null;
          p_exchange_rate?: string | null;
          p_converted_amount_minor?: number | null;
          p_rate_approximate?: boolean;
          p_client_token?: string | null;
        };
        Returns: string;
      };
      update_expense: {
        Args: {
          p_expense_id: string;
          p_description: string;
          p_category: string;
          p_amount_minor: number;
          p_currency: string;
          p_paid_by: string;
          p_split_method: string;
          p_splits: { person_id: string; share_minor: number }[];
          p_date: string;
          p_note?: string | null;
          p_exchange_rate?: string | null;
          p_converted_amount_minor?: number | null;
          p_rate_approximate?: boolean;
        };
        Returns: string;
      };
      delete_expense: {
        Args: { p_expense_id: string };
        Returns: undefined;
      };
      restore_expense: {
        Args: { p_expense_id: string };
        Returns: undefined;
      };
      add_settlement: {
        Args: {
          p_trip_id: string;
          p_from_person: string;
          p_to_person: string;
          p_amount_minor: number;
          p_method: SettlementMethod;
          p_date?: string;
          p_client_token?: string | null;
        };
        Returns: string;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
