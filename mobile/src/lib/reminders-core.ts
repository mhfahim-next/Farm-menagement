// Pure helpers for the reminders screen (no I/O, so they are easy to test).

export type AppReminder = {
  key: string;
  kind: string;
  /** Health, breeding, …: the heading it goes under, in the app's language. Missing from older servers. */
  group?: string;
  groupTitle?: string;
  tone: "red" | "amber" | "blue";
  days: number;
  href: string;
  title: string;
  when: string;
};

/**
 * The list under headings (Health, Breeding, …), keeping its order: the group
 * with the most urgent reminder comes first. A server that sends no groups
 * gives one untitled section, the plain list as before.
 */
export function groupReminders(list: AppReminder[]): { group: string; title: string | null; items: AppReminder[] }[] {
  const groups = new Map<string, { group: string; title: string | null; items: AppReminder[] }>();
  for (const r of list) {
    const g = r.group ?? "";
    const section = groups.get(g);
    if (section) section.items.push(r);
    else groups.set(g, { group: g, title: r.group ? (r.groupTitle ?? null) : null, items: [r] });
  }
  return [...groups.values()];
}
