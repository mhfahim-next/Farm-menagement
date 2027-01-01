"use client";

import { createContext } from "react";

/**
 * Lets a page put the save button of the form inside it somewhere else (beside the form, say)
 * and hear when it was saved. `place` is null until that spot is on the page.
 */
export const FormSlot = createContext<{ place: HTMLElement | null; onSaved: () => void } | null>(null);
