import { relativeTime } from "@/lib/dates";
import type { ActivityRow, PersonRow } from "@/lib/supabase/types";

/**
 * Lightweight feed of what changed — written by database triggers, so a change
 * cannot happen without appearing here, and both people see the same history.
 */
export default function ActivityFeed({
  activity,
  people,
}: {
  activity: ActivityRow[];
  people: PersonRow[];
}) {
  if (activity.length === 0) return null;

  return (
    <section>
      <h2 className="mb-2 text-sm text-gray-300">Activity</h2>
      <div className="liquid-glass rounded-xl">
        <ul className="divide-y divide-white/10">
          {activity.map((entry) => {
            const actor = people.find((p) => p.id === entry.actor_person_id);
            return (
              <li key={entry.id} className="flex items-start gap-3 px-3 py-2.5">
                <span
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: actor?.color ?? "#6b7280" }}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 text-sm text-gray-300">
                  {entry.summary}
                </span>
                <span className="shrink-0 text-xs text-gray-500">
                  {relativeTime(entry.created_at)}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
