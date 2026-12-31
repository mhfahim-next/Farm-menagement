"use client";

import { catchError, type ErrorInfo } from "next/error";
import { useI18n } from "./i18n-provider";
import { Button } from "./ui";

/** One widget that can't be shown says so in its own place; the rest of the overview stays. */
function Failed(_: object, { retry }: ErrorInfo) {
  const { t } = useI18n();
  return (
    <div role="alert" className="flex flex-col items-start justify-center gap-2 rounded-xl border border-stone-200 bg-white p-4 text-sm text-stone-600 shadow-sm">
      {t("widget.failed")}
      <Button type="button" variant="secondary" onClick={() => retry()}>{t("widget.retry")}</Button>
    </div>
  );
}

export const WidgetBoundary = catchError(Failed);
