/* use-escape-close.ts — the kit Modal has no Escape handling, so consumers add
   a document keydown listener. On unmount, focus returns to the element that
   was focused when the modal mounted. */
"use client";

import { useEffect, useRef } from "react";

export function useEscapeClose(onClose: () => void, enabled = true) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!enabled) return;
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [enabled]);
}
