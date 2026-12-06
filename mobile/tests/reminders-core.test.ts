import { groupReminders, type AppReminder } from "@/lib/reminders-core";

const r = (key: string, group?: string, groupTitle?: string): AppReminder => ({ key, kind: "vaccine", group, groupTitle, tone: "amber", days: 0, href: "/", title: key, when: "Today" });

test("reminders go under their headings, the most urgent group first", () => {
  const list = [r("a", "breeding", "প্রজনন"), r("b", "health", "স্বাস্থ্য"), r("c", "breeding", "প্রজনন")];
  expect(groupReminders(list)).toEqual([
    { group: "breeding", title: "প্রজনন", items: [list[0], list[2]] },
    { group: "health", title: "স্বাস্থ্য", items: [list[1]] },
  ]);
});

test("an older server without groups gives one plain list", () => {
  const list = [r("a"), r("b")];
  expect(groupReminders(list)).toEqual([{ group: "", title: null, items: list }]);
});
