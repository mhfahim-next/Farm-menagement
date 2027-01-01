import type { ActionState } from "@/lib/types";
import { ConfirmForm } from "./confirm-form";
import { ButtonLink } from "./ui";

const icon = (d: string) => (
  <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-[18px] shrink-0">
    <path d={d} />
  </svg>
);
const PENCIL = icon("M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z");
const BIN = icon("M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1L5 6M10 11v6M14 11v6");

/** Correct and delete, as icons at the end of a line in a list. */
export const EditIcon = ({ href, label }: { href: string; label: string }) => (
  <ButtonLink href={href} variant="secondary" aria-label={label} title={label} className="size-10 p-0">{PENCIL}</ButtonLink>
);
export const DeleteIcon = ({ action, id, label, confirm }: { action: (state: ActionState, formData: FormData) => Promise<ActionState>; id: string; label: string; confirm: string }) => (
  <ConfirmForm action={action} fields={{ id }} label={label} icon={BIN} confirm={confirm} variant="dangerSoft" />
);
