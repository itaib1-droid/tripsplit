/**
 * Zod schemas — the first gate on every server action. They validate the SHAPE
 * of user input (presence, length, enum membership, id format). Business rules
 * and money integrity remain enforced in the database (constraints + the
 * balance/split engine); Zod is the first gate, never the only one.
 *
 * Types are derived with z.infer so a schema is the single definition.
 */
import { z } from "zod";
import { isCurrencyCode } from "./currencies";
import { isCategoryId } from "./categories";
import { isSplitMethod } from "./split";

// Version-proof uuid (avoids z.uuid() API churn across Zod majors).
const uuid = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    "Something went wrong — please try again.",
  );
const optionalToken = z.union([uuid, z.literal("")]).optional();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a valid date.");
const amountStr = z.string().trim().min(1, "Enter an amount.");
const colorHex = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, "Pick a colour.")
  .optional();

export const expenseInputSchema = z.object({
  trip_id: uuid,
  description: z
    .string()
    .trim()
    .min(1, "Give the expense a description.")
    .max(120, "That description is too long."),
  category: z.string().refine(isCategoryId, "Pick a category."),
  currency: z.string().refine(isCurrencyCode, "Pick a currency."),
  paid_by: uuid,
  split_method: z.string().refine(isSplitMethod, "Pick a split method."),
  date: isoDate,
  amount: amountStr,
  note: z.string().max(500, "That note is too long.").optional(),
  exchange_rate: z.string().optional(),
  client_token: optionalToken,
});
export type ExpenseInput = z.infer<typeof expenseInputSchema>;

export const settlementInputSchema = z.object({
  trip_id: uuid,
  from_person: uuid,
  to_person: uuid,
  amount: amountStr,
  method: z.enum(["cash", "bank_transfer", "other"], {
    message: "Pick how it was paid.",
  }),
  date: isoDate,
  client_token: optionalToken,
});
export type SettlementInput = z.infer<typeof settlementInputSchema>;

export const tripCreateSchema = z.object({
  name: z.string().trim().min(1, "Give the trip a name.").max(80, "That name is too long."),
  base_currency: z.string().refine(isCurrencyCode, "Pick a base currency."),
});

export const tripSettingsSchema = z.object({
  trip_id: uuid,
  name: z.string().trim().min(1, "The trip needs a name.").max(80, "That name is too long."),
  base_currency: z.string().refine(isCurrencyCode, "Pick a base currency."),
  budget: z.string().optional(),
});

export const profileSchema = z.object({
  person_id: uuid,
  name: z.string().trim().min(1, "Your name cannot be empty.").max(40, "That name is too long."),
  color: colorHex,
});

export const pairingSchema = z.object({
  display_name: z
    .string()
    .trim()
    .min(1, "Enter the name your partner will see.")
    .max(40, "That name is too long."),
  color: colorHex,
});

export const inviteSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
});

export const joinSchema = z.object({
  token: z.string().min(1, "This invite link is not valid."),
  display_name: z
    .string()
    .trim()
    .min(1, "Enter the name your partner will see.")
    .max(40, "That name is too long."),
  color: colorHex,
});

export const credentialsSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(8, "Use at least 8 characters for your password."),
});

export const resetRequestSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
});

export const newPasswordSchema = z
  .object({
    password: z.string().min(8, "Use at least 8 characters for your password."),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    message: "Those two passwords do not match.",
    path: ["confirm"],
  });

/**
 * Parse a FormData against a schema. Unknown keys (e.g. per-person split_<id>
 * fields) are stripped and read separately by the caller. Returns the first
 * human-readable error, or the typed data.
 */
export type ParseResult<T> =
  | { success: true; data: T }
  | { success: false; error: string };

export function parseForm<T extends z.ZodType>(
  schema: T,
  formData: FormData,
): ParseResult<z.infer<T>> {
  const obj: Record<string, unknown> = {};
  for (const [k, v] of formData.entries()) {
    if (typeof v === "string") obj[k] = v;
  }
  const result = schema.safeParse(obj);
  if (!result.success) {
    return { success: false, error: result.error.issues[0]?.message ?? "Please check the form." };
  }
  return { success: true, data: result.data };
}
