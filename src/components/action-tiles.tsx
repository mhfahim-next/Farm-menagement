import Link from "@/components/local-link";

const TONES = {
  green: "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100",
  amber: "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100",
  red: "border-red-200 bg-red-50 text-red-700 hover:bg-red-100",
  plain: "border-stone-200 bg-white text-stone-800 hover:bg-stone-50",
};
export type ActionTile = { href: string; icon: string; label: string; tone: keyof typeof TONES };

/** The few things people come to a page to write down, as big buttons under its title. Two in a row on a phone. */
export function ActionTiles({ label, tiles, testId }: { label: string; tiles: ActionTile[]; testId?: string }) {
  return (
    <nav aria-label={label} className={`mb-5 grid grid-cols-2 gap-2 print:hidden ${tiles.length === 3 ? "lg:grid-cols-3" : tiles.length > 3 ? "lg:grid-cols-4" : ""}`} data-testid={testId}>
      {tiles.map((a, i) => (
        <Link key={a.href} href={a.href} className={`flex min-h-14 items-center gap-2.5 rounded-xl border px-3 py-2 font-semibold leading-tight ${TONES[a.tone]} ${tiles.length === 3 && i === 2 ? "max-lg:col-span-2" : ""}`}>
          <span aria-hidden className="shrink-0 text-xl">{a.icon}</span>
          <span className="min-w-0">{a.label}</span>
        </Link>
      ))}
    </nav>
  );
}
