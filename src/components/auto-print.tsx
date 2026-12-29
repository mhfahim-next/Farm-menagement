"use client";

import { useEffect } from "react";

/** Opens the print / save-as-PDF window once the page and its Bangla font are ready. `name` becomes the file's name. */
export function AutoPrint({ name }: { name: string }) {
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The browser names the PDF after the page's title.
    const title = document.title;
    document.title = name;
    document.fonts.ready.then(() => {
      if (!stop) timer = setTimeout(() => window.print(), 400);
    });
    return () => {
      stop = true;
      clearTimeout(timer);
      document.title = title;
    };
  }, [name]);
  return null;
}
