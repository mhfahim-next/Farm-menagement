import Link from "./local-link";

/** Links that switch between parts of one page. */
export function LinkTabs({ label, tabs, scroll }: { label: string; /** false: the page stays where it is. */ scroll?: boolean; tabs: { href: string; label: string; active: boolean }[] }) {
  return (
    <nav aria-label={label} className="inline-flex flex-wrap gap-1 rounded-lg border border-stone-300 p-0.5 print:hidden">
      {tabs.map((x) => (
        <Link
          key={x.href}
          href={x.href}
          scroll={scroll}
          aria-current={x.active ? "page" : undefined}
          className={`rounded-md px-3.5 py-2 text-sm font-medium ${x.active ? "bg-emerald-700 text-white" : "text-stone-600 hover:bg-stone-100"}`}
        >
          {x.label}
        </Link>
      ))}
    </nav>
  );
}
