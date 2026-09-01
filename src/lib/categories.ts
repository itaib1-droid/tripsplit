/**
 * Category registry — the ONE place to add a category.
 * `icon` keys into the monochrome icon set in components/CategoryIcon.tsx.
 */
export type CategoryId =
  | "food"
  | "groceries"
  | "transport"
  | "lodging"
  | "activities"
  | "shopping"
  | "other";

export type Category = {
  id: CategoryId;
  label: string;
  icon: CategoryId;
};

export const CATEGORIES: Record<CategoryId, Category> = {
  food: { id: "food", label: "Food & drink", icon: "food" },
  groceries: { id: "groceries", label: "Groceries", icon: "groceries" },
  transport: { id: "transport", label: "Transport", icon: "transport" },
  lodging: { id: "lodging", label: "Lodging", icon: "lodging" },
  activities: { id: "activities", label: "Activities", icon: "activities" },
  shopping: { id: "shopping", label: "Shopping", icon: "shopping" },
  other: { id: "other", label: "Other", icon: "other" },
};

export const CATEGORY_IDS = Object.keys(CATEGORIES) as CategoryId[];

export const DEFAULT_CATEGORY: CategoryId = "food";

export function isCategoryId(value: string): value is CategoryId {
  return value in CATEGORIES;
}

export function categoryLabel(value: string): string {
  return isCategoryId(value) ? CATEGORIES[value].label : value;
}
