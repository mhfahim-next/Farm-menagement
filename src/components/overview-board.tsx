"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { saveLayout } from "@/app/(app)/dashboard/layout-actions";
import { lonelyHalves, moveWidget, WIDGETS, type WidgetId, type WidgetSize } from "@/lib/widgets";
import { useFarmChanged } from "./farm-tab";
import { useI18n } from "./i18n-provider";
import { useToast } from "./toast";
import { Button, buttonClass, EmptyState, PageHeader } from "./ui";

export type WidgetChoice = { id: WidgetId; label: string; group: string; groupLabel: string };
const SPAN: Record<WidgetSize, string> = { half: "", full: "col-span-2", wide: "col-span-2 lg:col-span-4" };
const familyOf = (id: WidgetId) => (WIDGETS[id] as { family?: string }).family;
const tool = "grid size-11 place-items-center rounded-lg border border-stone-300 bg-white text-lg text-stone-700 hover:bg-stone-50 disabled:opacity-40";

/** The overview: this person's widgets in their own order, and a mode to add, remove and move them. */
export function OverviewBoard({
  title,
  description,
  initial,
  starting,
  choices,
  widgets,
  canArrange,
}: {
  title: string;
  description: string;
  initial: WidgetId[];
  starting: WidgetId[];
  /** Everything this person may have, group by group. */
  choices: WidgetChoice[];
  /** The drawn widgets of the saved layout, by name. */
  widgets: Partial<Record<WidgetId, ReactNode>>;
  canArrange: boolean;
}) {
  const { t } = useI18n();
  const { toast } = useToast();
  const farmChanged = useFarmChanged();
  const [order, setOrder] = useState(initial);
  const [arranging, setArranging] = useState(false);
  const [said, setSaid] = useState("");
  const [dragged, setDragged] = useState<WidgetId | null>(null);
  const label = new Map(choices.map((c) => [c.id, c.label]));

  // Saves follow each other; when several changes wait, only the last one is sent.
  const waiting = useRef<{ layout: WidgetId[] | null } | null>(null);
  const saving = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [unsaved, setUnsaved] = useState(false);
  const send = async () => {
    clearTimeout(timer.current);
    if (saving.current) return;
    saving.current = true;
    while (waiting.current) {
      const job = waiting.current;
      waiting.current = null;
      const other = farmChanged();
      if (other) {
        toast("error", other);
        break;
      }
      const ok = await saveLayout(job.layout).then((result) => Boolean(result?.success), () => false);
      setUnsaved(!ok);
      if (!ok) {
        // Kept for the next try, unless something newer is waiting already.
        waiting.current ??= job;
        break;
      }
    }
    saving.current = false;
  };
  const change = (next: WidgetId[], message: string, now = false, reset = false) => {
    setOrder(next);
    setSaid(message);
    waiting.current = { layout: reset ? null : next };
    clearTimeout(timer.current);
    if (now) void send();
    else timer.current = setTimeout(send, 800);
  };
  const latest = useRef(send);
  useEffect(() => {
    latest.current = send;
  });
  useEffect(() => {
    // Leaving the page, or closing the app right after a change, still saves it.
    const hidden = () => document.visibilityState === "hidden" && waiting.current && void latest.current();
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      void latest.current();
    };
  }, []);

  // The button pressed keeps the focus after its widget has moved.
  const focus = useRef<string | null>(null);
  useEffect(() => {
    if (focus.current) document.getElementById(focus.current)?.focus();
    focus.current = null;
  }, [order, arranging]);

  const move = (from: number, to: number, button?: string) => {
    if (button) focus.current = button;
    change(moveWidget(order, from, to), t("widget.moved", { name: label.get(order[from]) ?? "" }));
  };
  const drop = (id: WidgetId) => change(order.filter((x) => x !== id), t("widget.removed", { name: label.get(id) ?? "" }));
  const swap = (id: WidgetId, by: WidgetChoice) => change(order.map((x) => (x === id ? by.id : x)), t("widget.changed", { name: by.label }), true);
  const append = (c: WidgetChoice) => change([...order, c.id], t("widget.added", { name: c.label }), true);
  const finish = () => {
    if (waiting.current) void send();
    setSaid("");
    focus.current = "arrange-widgets";
    setArranging(false);
  };

  // Dragging by the handle, with a mouse or a finger: the others make room as it passes over them.
  const live = useRef(order);
  useEffect(() => {
    live.current = order;
  }, [order]);
  const drag = (id: WidgetId) => (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const before = live.current;
    let over: string | null = null;
    let y = e.clientY;
    setDragged(id);
    // Near the top or the bottom of the screen the page rolls along.
    const roll = setInterval(() => {
      if (y < 130) window.scrollBy(0, -12);
      else if (y > window.innerHeight - 70) window.scrollBy(0, 12);
    }, 16);
    const onMove = (m: PointerEvent) => {
      y = m.clientY;
      const hit = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLElement>("[data-widget]")?.dataset.widget ?? null;
      if (hit === id) over = null;
      if (!hit || hit === id || hit === over) return;
      over = hit;
      const list = live.current;
      const next = moveWidget(list, list.indexOf(id), list.indexOf(hit as WidgetId));
      live.current = next;
      setOrder(next);
    };
    const onEnd = () => {
      clearInterval(roll);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      setDragged(null);
      if (live.current.join() !== before.join()) change(live.current, t("widget.moved", { name: label.get(id) ?? "" }));
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  };
  const spare = choices.filter((c) => !order.includes(c.id));

  const lonely = lonelyHalves(order);

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        action={
          <span className="flex gap-2 print:hidden">
            {!arranging && (
              <Button variant="secondary" data-testid="print-overview" onClick={() => window.print()}>
                <span aria-hidden>🖨</span>
                {t("period.print")}
              </Button>
            )}
            {!arranging && canArrange && (
              <Button
                id="arrange-widgets"
                variant="secondary"
                data-testid="arrange"
                onClick={() => {
                  focus.current = "arranging-done";
                  setArranging(true);
                }}
              >
                <WidgetsIcon />
                {t("widget.arrange")}
              </Button>
            )}
          </span>
        }
      />
      {/* Stays in sight however far down one is: what just happened, and the way out. */}
      {arranging && (
        <div className="sticky top-16 z-20 mb-3 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 shadow-md print:hidden">
          <p aria-live="polite">{said || t("widget.how")}</p>
          <Button id="arranging-done" type="button" className="shrink-0" data-testid="done" onClick={finish}>
            <span aria-hidden>✓</span>
            {t("widget.done")}
          </Button>
        </div>
      )}
      {unsaved && (
        <div role="alert" data-testid="unsaved" className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 print:hidden">
          <p>{t("widget.unsaved")}</p>
          <Button type="button" variant="secondary" className="shrink-0" onClick={() => void send()}>{t("widget.retry")}</Button>
        </div>
      )}

      {order.length === 0 && !arranging && <EmptyState title={t("widget.none")}>{t("widget.noneBody")}</EmptyState>}

      <div className="grid grid-cols-2 gap-3 [print-color-adjust:exact] sm:gap-4 lg:grid-cols-4 print:grid-cols-4 print:gap-2.5" data-testid="overview-board">
        {order.map((id, i) => {
          const name = label.get(id) ?? "";
          const half = WIDGETS[id].size === "half"; // these sit side by side
          const family = familyOf(id);
          const same = family ? choices.filter((c) => familyOf(c.id) === family) : [];
          return (
            <div
              key={id}
              data-testid={`widget-${id}`}
              // The writing buttons are of no use on paper.
              className={`flex min-w-0 break-inside-avoid flex-col ${id === "quick" ? "print:hidden" : ""} ${lonely.has(id) ? "max-lg:col-span-2 print:col-span-1" : SPAN[WIDGETS[id].size]} ${arranging ? `rounded-xl border-2 border-dashed p-2 ${dragged === id ? "border-emerald-700 bg-emerald-50 opacity-70" : "border-stone-300"}` : ""}`}
              data-widget={id}
            >
              {arranging && (
                <div className="mb-2 grid gap-2 print:hidden">
                  <div className="flex items-center gap-1.5">
                    {/* Only the handle takes the finger; everywhere else the page scrolls as usual. The arrows do the same by keyboard. */}
                    <span aria-hidden onPointerDown={drag(id)} data-testid={`drag-${id}`} className="grid size-9 shrink-0 cursor-grab touch-none select-none place-items-center rounded-lg text-xl text-stone-500 hover:bg-stone-100 active:cursor-grabbing">⠿</span>
                    <p className="min-w-0 truncate text-sm font-semibold text-stone-800">{name}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button id={`up-${id}`} type="button" className={tool} disabled={i === 0} aria-label={t("widget.up", { name })} onClick={() => move(i, i - 1, `${i === 1 ? "down" : "up"}-${id}`)}>{half ? "←" : "↑"}</button>
                    <button id={`down-${id}`} type="button" className={tool} disabled={i === order.length - 1} aria-label={t("widget.down", { name })} onClick={() => move(i, i + 1, `${i === order.length - 2 ? "up" : "down"}-${id}`)}>{half ? "→" : "↓"}</button>
                    <button type="button" className={`${tool} text-red-600`} aria-label={t("widget.remove", { name })} data-testid={`remove-${id}`} onClick={() => drop(id)}>✕</button>
                  </div>
                  {same.length > 1 && (
                    <div role="group" aria-label={t("widget.howLong")} className="flex flex-wrap gap-1.5">
                      {same.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          aria-pressed={c.id === id}
                          // One of the others that is on the page already can't be there twice.
                          disabled={c.id !== id && order.includes(c.id)}
                          data-testid={`span-${c.id}`}
                          onClick={() => c.id !== id && swap(id, c)}
                          className={`min-h-10 rounded-lg border px-3 text-sm font-medium disabled:opacity-40 ${c.id === id ? "border-emerald-700 bg-emerald-700 text-white" : "border-stone-300 bg-white text-stone-700"}`}
                        >
                          {t(`widget.span.${c.id.replace(/\D/g, "") as "7"}`)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {/* While arranging, a tap must not open the page behind a widget. */}
              <div inert={arranging} className="flex-1 [&>*]:h-full">{widgets[id] ?? <WidgetLoading />}</div>
            </div>
          );
        })}
      </div>

      {arranging && <AddPanel spare={spare} onAdd={append} onReset={() => change(starting, t("widget.wasReset"), true, true)} />}
    </>
  );
}

/** Three cards and a plus: rearrange the page, add to it. */
function WidgetsIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 text-emerald-700" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
      <path d="M17.25 14v6.5M14 17.25h6.5" />
    </svg>
  );
}

/** What can still be added, group by group, and the way back to the starting layout. */
function AddPanel({ spare, onAdd, onReset }: { spare: WidgetChoice[]; onAdd: (c: WidgetChoice) => void; onReset: () => void }) {
  const { t } = useI18n();
  return (
    <section className="mt-8 print:hidden" data-testid="add-widgets">
      <h2 className="mb-1 text-lg font-bold text-stone-900">+ {t("widget.add")}</h2>
      {spare.length === 0 && <p className="text-sm text-stone-500">{t("widget.allAdded")}</p>}
      {[...new Set(spare.map((c) => c.group))].map((g) => (
        <div key={g} className="mt-3">
          <h3 className="mb-1.5 text-sm font-semibold text-stone-600">{spare.find((c) => c.group === g)!.groupLabel}</h3>
          <div className="flex flex-wrap gap-2">
            {spare
              .filter((c) => c.group === g)
              .map((c) => (
                <button key={c.id} type="button" data-testid={`add-${c.id}`} className={buttonClass("secondary", "min-h-11")} onClick={() => onAdd(c)}>
                  <span aria-hidden className="text-emerald-700">+</span>
                  {c.label}
                </button>
              ))}
          </div>
        </div>
      ))}
      <Button variant="ghost" className="mt-6" data-testid="reset-layout" onClick={() => window.confirm(t("widget.resetSure")) && onReset()}>
        ↺ {t("widget.reset")}
      </Button>
    </section>
  );
}

/** Holds the place of a widget whose numbers are on their way. */
export function WidgetLoading() {
  return <div aria-hidden className="h-28 animate-pulse rounded-xl border border-stone-200 bg-stone-100" />;
}
