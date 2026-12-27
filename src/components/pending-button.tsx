"use client";

import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { Button, Spinner } from "./ui";

/** Submit button for a plain `<form action={…}>`: shows a spinner while the action runs. */
export function PendingButton({ children, ...props }: ComponentProps<typeof Button>) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} {...props}>
      {pending && <Spinner className="mr-2" />}
      {children}
    </Button>
  );
}
