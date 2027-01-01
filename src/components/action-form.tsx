"use client";

import { useRouter } from "next/navigation";
import { Fragment, startTransition, useActionState, useContext, useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { addEntry, fieldsOf, isNetworkError, newId, type OutboxKind } from "@/lib/offline/outbox";
import type { ActionState } from "@/lib/types";
import { FormSlot } from "./form-slot";
import { useFarmChanged } from "./farm-tab";
import { useI18n } from "./i18n-provider";
import { announceNavigation } from "./nav-progress";
import { useResultToast } from "./toast";
import { Button, Spinner, type ButtonVariant } from "./ui";
import { useReadOnly } from "./read-only";

export function SubmitButton({
  children,
  variant,
  className,
  pending,
  form,
}: {
  children: ReactNode;
  variant?: ButtonVariant;
  className?: string;
  pending: boolean;
  /** Id of the form, when the button stands outside it. */
  form?: string;
}) {
  const { t } = useI18n();
  return (
    <Button type="submit" form={form} disabled={pending} variant={variant} className={className}>
      {pending && <Spinner className="mr-2" />}
      {pending ? t("common.saving") : children}
    </Button>
  );
}

type State = (NonNullable<ActionState> & { saves: number }) | null;

/** Lets a form keep working without internet: the entry is saved on the phone and sent later. */
export type OfflineOptions = {
  kind: OutboxKind;
  farmId: string;
  farmName: string;
  userId: string;
  /** Summary for the waiting list, built from what was typed. */
  label: (formData: FormData) => string;
};

/**
 * A form bound to a server action that returns { error } or { success }.
 *
 * It submits through onSubmit rather than the `action` prop on purpose:
 * React 19 resets every field after an action finishes, which would wipe what
 * the user typed when a save is rejected, and leaves controlled fields out of
 * sync. Here the fields are kept on errors and the whole field set is
 * remounted (fresh defaults) only after a successful save.
 */
export function ActionForm({
  action,
  submitLabel = "Save",
  submitVariant,
  className = "grid gap-4",
  fullWidthSubmit = false,
  successHref,
  successDay,
  offline,
  submit,
  children,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel?: string;
  submitVariant?: ButtonVariant;
  className?: string;
  fullWidthSubmit?: boolean;
  /** Go here after a successful save (used by the dedicated "add" pages). */
  successHref?: string;
  /** Name of the date field: successHref then opens on that day (?day=…). */
  successDay?: string;
  offline?: OfflineOptions;
  /**
   * Your own submit buttons in place of the single one, e.g. two buttons with
   * name/value that save different kinds. The button pressed is sent with the form.
   */
  submit?: (pending: boolean) => ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();
  const { t } = useI18n();
  const readOnly = useReadOnly();
  const farmChanged = useFarmChanged();
  const [state, dispatch, pending] = useActionState<State, FormData>(async (prev, formData) => {
    const saves = prev?.saves ?? 0;
    // Offline entries carry their farm themselves (below).
    const other = offline ? null : farmChanged();
    if (other) return { error: other, saves };
    if (offline) {
      // The farm it was made for, and an id so a repeat send is recognised.
      formData.set("_farm", offline.farmId);
      if (!formData.get("client_id")) formData.set("client_id", newId());
    }
    const keepOnPhone = async (): Promise<State> => {
      try {
        await addEntry({
          kind: offline!.kind,
          label: offline!.label(formData),
          farmId: offline!.farmId,
          farmName: offline!.farmName,
          userId: offline!.userId,
          fields: fieldsOf(formData),
        });
        return { success: t("offline.savedOnPhone"), saves: saves + 1 };
      } catch {
        return { error: t("offline.cannotStore"), saves };
      }
    };
    if (offline && !navigator.onLine) return keepOnPhone();
    let result: ActionState;
    try {
      result = await action(prev, formData);
    } catch (e) {
      if (offline && isNetworkError(e)) return keepOnPhone();
      throw e;
    }
    // Navigate from here, not an effect: a save can re-render the page so this form unmounts
    // (e.g. the plan limit is now reached) before an effect would run.
    if (result?.success && successHref) {
      announceNavigation();
      const day = successDay && formData.get(successDay);
      router.push(day ? `${successHref}?day=${day}` : successHref);
    }
    return result ? { ...result, saves: result.success ? saves + 1 : saves } : null;
  }, null);

  useResultToast(state);

  // After the toast: the page around the form may put a fresh form in its place.
  const id = useId();
  const slot = useContext(FormSlot);
  const saved = useRef(0);
  useEffect(() => {
    if (!state || state.saves === saved.current) return;
    saved.current = state.saves;
    slot?.onSaved();
  }, [state, slot]);

  if (readOnly) return null;
  const end = (
    <>
      {!pending && state?.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      {submit ? (
        submit(pending)
      ) : (
        <div>
          <SubmitButton variant={submitVariant} pending={pending} form={slot ? id : undefined} className={fullWidthSubmit ? "w-full" : undefined}>
            {submitLabel}
          </SubmitButton>
        </div>
      )}
    </>
  );
  return (
    <form
      id={slot ? id : undefined}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const submitter = (e.nativeEvent as SubmitEvent).submitter;
        const formData = new FormData(e.currentTarget, submitter instanceof HTMLButtonElement ? submitter : undefined);
        startTransition(() => dispatch(formData));
      }}
    >
      <Fragment key={state?.saves ?? 0}>{children}</Fragment>
      {slot ? slot.place && createPortal(<div className="grid gap-3">{end}</div>, slot.place) : end}
    </form>
  );
}
